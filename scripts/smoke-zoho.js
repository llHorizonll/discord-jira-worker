import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../", import.meta.url));
const wrangler = join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const directory = await mkdtemp(join(tmpdir(), "zoho-discord-smoke-"));
const config = join(directory, "wrangler.json");
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const settings = {
  DISCORD_PUBLIC_KEY: publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex"),
  APP_ID: "111111111111111111", DISCORD_GUILD_ID: "222222222222222222",
  ALLOWED_CHANNEL_IDS: "333333333333333333", ALLOWED_ROLE_IDS: "444444444444444444", ALLOWED_USER_IDS: "",
};
await writeFile(config, JSON.stringify({ name: "zoho-offline-smoke", main: join(root, "src", "index.js"),
  compatibility_date: "2025-01-01", compatibility_flags: ["nodejs_compat"], vars: settings,
  workflows: [{ name: "zoho-offline-smoke-jobs", binding: "ZOHO_CHAT", class_name: "ZohoChatJob" }] }));
const processEnv = Object.fromEntries(Object.entries(process.env)
  .filter(([name]) => !/^(ZOHO_|OPENAI_|DISCORD_|ALLOWED_|APP_ID$|BOT_TOKEN$|JIRA_|CLOUDFLARE_|CF_API)/i.test(name)));
Object.assign(processEnv, { WRANGLER_SEND_METRICS: "false", CI: "true" });
const socket = createServer();
await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
let logs = "";
const child = spawn(process.execPath, [wrangler, "dev", "--local", "--ip", "127.0.0.1", "--port", String(port), "--config", config],
  { cwd: directory, env: processEnv, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
child.stdout.on("data", (chunk) => { logs = (logs + chunk).slice(-50000); });
child.stderr.on("data", (chunk) => { logs = (logs + chunk).slice(-50000); });

function signedRequest(payload) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  return { method: "POST", body, headers: { "x-signature-timestamp": timestamp,
    "x-signature-ed25519": sign(null, Buffer.from(timestamp + body), privateKey).toString("hex") } };
}

async function describe(id) {
  const args = [wrangler, "workflows", "instances", "describe", "zoho-offline-smoke-jobs", id,
    "--local", "--port", String(port), "--config", config, "--json"];
  const command = spawn(process.execPath, args, { cwd: directory, env: processEnv, windowsHide: true });
  let output = "";
  command.stdout.on("data", (chunk) => { output += chunk; });
  command.stderr.on("data", () => {});
  const status = await new Promise((resolve) => command.on("exit", resolve));
  if (status !== 0) return null;
  try { return JSON.parse(output); } catch { return null; }
}

try {
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null) throw new Error("Wrangler exited before readiness");
    try { ready = (await fetch(`${base}/health`)).ok; } catch { /* Wait for local workerd startup. */ }
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, "local Worker must become ready");
  assert.deepEqual(await (await fetch(`${base}/health`)).json(), { ok: true, service: "discord-jira-bot" });
  assert.deepEqual(await (await fetch(`${base}/interactions`, signedRequest({ type: 1 }))).json(), { type: 1 });
  assert.equal((await fetch(`${base}/interactions`, { method: "POST", body: "{}" })).status, 401);
  const id = "999999999999999999";
  const command = { type: 2, id, application_id: settings.APP_ID, guild_id: settings.DISCORD_GUILD_ID,
    channel_id: settings.ALLOWED_CHANNEL_IDS, token: "offline-smoke-token",
    member: { user: { id: "888888888888888888" }, roles: [settings.ALLOWED_ROLE_IDS] },
    data: { name: "zoho", options: [{ name: "ถาม", value: "ขอ ticket ล่าสุด" }] } };
  const denied = await (await fetch(`${base}/interactions`, signedRequest({ ...command, channel_id: "777777777777777777" }))).json();
  assert.equal(denied.data.flags, 64);
  assert.deepEqual(await (await fetch(`${base}/interactions`, signedRequest(command))).json(), { type: 5 });
  let instance;
  for (let attempt = 0; attempt < 10; attempt++) {
    instance = await describe(`interaction-${id}`);
    if (JSON.stringify(instance).includes('"errored"')) break;
    await delay(500);
  }
  assert.ok(JSON.stringify(instance).includes('"errored"'), "real local Workflow must fail safely without service credentials");
  assert.match(logs, /job-failed/);
  console.log("Local workerd: health, signed ping, invalid signature, channel authorization, Workflow enqueue and safe failure passed.");
  console.log("Used isolated synthetic configuration without live credentials; OpenAI and Zoho were not called.");
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  if (process.platform === "win32" && child.exitCode === null) {
    const stop = spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
    await new Promise((resolve) => stop.on("exit", resolve));
  } else child.kill("SIGTERM");
  await delay(500);
  const target = resolve(directory);
  assert.ok(target.startsWith(resolve(tmpdir()) + sep) && target.split(sep).at(-1).startsWith("zoho-discord-smoke-"));
  await rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
