import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import worker from "../src/worker.js";
import { env as chatEnv } from "./helpers.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const key = publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
const appId = "111111111111111111";
function signed(payload, path = "/") {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  return new Request(`http://localhost${path}`, { method: "POST", body, headers: {
    "x-signature-timestamp": timestamp,
    "x-signature-ed25519": sign(null, Buffer.from(timestamp + body), privateKey).toString("hex"),
  } });
}
function fixture() {
  const jobs = [];
  return { jobs, env: { ...chatEnv, APP_ID: appId, DISCORD_PUBLIC_KEY: key,
    ZOHO_CHAT: { async create(job) { jobs.push(job); return { id: job.id }; } } } };
}
const command = (name = "zoho") => ({ type: 2, id: "666666666666666666", application_id: appId,
  guild_id: chatEnv.DISCORD_GUILD_ID, channel_id: "333333333333333333", token: "test.interaction-token",
  member: { user: { id: "777777777777777777" }, roles: [chatEnv.ALLOWED_ROLE_IDS] },
  data: { name, options: [{ name: "ถาม", value: "ขอ ticket ล่าสุด 5 รายการ" }] } });

test("the existing root Discord endpoint routes /zoho to the merged Workflow", async () => {
  const { env, jobs } = fixture();
  const response = await worker.fetch(signed(command()), env, {});
  assert.deepEqual(await response.json(), { type: 5 });
  assert.equal(jobs[0].params.question, "ขอ ticket ล่าสุด 5 รายการ");
});

test("legacy /help and Discord ping keep their existing handlers", async () => {
  const { env, jobs } = fixture();
  assert.deepEqual(await (await worker.fetch(signed({ type: 1 }), env, {})).json(), { type: 1 });
  const result = await (await worker.fetch(signed(command("help")), env, {})).json();
  assert.equal(result.type, 4);
  assert.match(JSON.stringify(result), /Jira Bot/);
  assert.match(JSON.stringify(result), /\/create/);
  assert.equal(jobs.length, 0);
});

test("invalid signatures and unauthorized /zoho requests do not create jobs", async () => {
  const { env, jobs } = fixture();
  const invalid = new Request("http://localhost/", { method: "POST", body: "{}" });
  assert.equal((await worker.fetch(invalid, env, {})).status, 401);
  const payload = command(); payload.channel_id = "888888888888888888";
  assert.equal((await (await worker.fetch(signed(payload), env, {})).json()).data.flags, 64);
  assert.equal(jobs.length, 0);
});

test("license export with ProductKey is restricted to configured Discord servers only", async (t) => {
  const { env } = fixture();
  const multiGuildEnv = { ...env, ALLOWED_GUILD_IDS: "1131488897990393886,1123152413105328148" };

  // Unauthorized guild, DM (missing guild_id), and empty guild config must fail closed
  const foreignGuild = command("getlicenselist");
  foreignGuild.guild_id = "999999999999999999";
  const deniedGuild = await (await worker.fetch(signed(foreignGuild), multiGuildEnv, {})).json();
  assert.equal(deniedGuild.data.flags, 64);
  assert.match(deniedGuild.data.content, /restricted/);

  const dmPayload = command("getlicenselist");
  delete dmPayload.guild_id;
  const deniedDm = await (await worker.fetch(signed(dmPayload), multiGuildEnv, {})).json();
  assert.equal(deniedDm.data.flags, 64);
  assert.match(deniedDm.data.content, /restricted/);

  const blankEnv = { ...env, ALLOWED_GUILD_IDS: "", DISCORD_GUILD_ID: "" };
  const deniedBlank = await (await worker.fetch(signed(command("getlicenselist")), blankEnv, {})).json();
  assert.equal(deniedBlank.data.flags, 64);

  // Any channel/thread and any member inside either approved server is allowed
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = String(input);
    if (url.includes("accounts.zoho.com")) return Response.json({ access_token: "test-zoho-token" });
    if (url.includes("zohoapis.com/crm/v8/coql")) return new Response(null, { status: 204 });
    return Response.json({ id: "updated" });
  });
  for (const guildId of ["1131488897990393886", "1123152413105328148"]) {
    const allowed = command("getlicenselist");
    allowed.guild_id = guildId;
    allowed.channel_id = "888888888888888888";
    allowed.member.roles = [];
    allowed.data.options = [{ name: "product", value: "Carmen 4Cloud" }];
    const pending = [];
    const res = await (await worker.fetch(signed(allowed), multiGuildEnv, { waitUntil(p) { pending.push(p); } })).json();
    await Promise.all(pending);
    assert.deepEqual(res, { type: 5 });
  }
});

test("retired Zoho license webhook returns 404 without forwarding to Discord", async (t) => {
  const send = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  const request = new Request("http://localhost/webhook/zoho-license", { method: "POST", body: '{"account":"Example"}' });
  assert.equal((await worker.fetch(request, {}, {})).status, 404);
  assert.equal(send.mock.callCount(), 0);
});
