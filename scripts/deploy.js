import { mkdtempSync, writeFileSync, rmSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { allowedGuildIds, discordId, ids, required } from "../src/zoho/config.js";
import { allowedToolNames, mcpUrl } from "../src/zoho/mcp.js";

export function deploymentPlan(env) {
  const vars = {
    DISCORD_GUILD_ID: discordId(env, "DISCORD_GUILD_ID"),
    ALLOWED_GUILD_IDS: allowedGuildIds(env).join(","),
    ALLOWED_CHANNEL_IDS: ids(required(env, "ALLOWED_CHANNEL_IDS")).join(","),
    ALLOWED_ROLE_IDS: ids(env.ALLOWED_ROLE_IDS).join(","),
    ALLOWED_USER_IDS: ids(env.ALLOWED_USER_IDS).join(","),
    OPENAI_MODEL: required(env, "OPENAI_MODEL"),
    ZOHO_MCP_ALLOWED_TOOLS: allowedToolNames(env).join(","),
  };
  if (!vars.ALLOWED_CHANNEL_IDS) throw new Error("Configure ALLOWED_CHANNEL_IDS");
  if (!vars.ALLOWED_ROLE_IDS && !vars.ALLOWED_USER_IDS) throw new Error("Configure ALLOWED_USER_IDS or ALLOWED_ROLE_IDS before deploying");
  mcpUrl(env);
  const secrets = {
    OPENAI_API_KEY: required(env, "OPENAI_API_KEY"),
    ZOHO_MCP_SERVER_URL: required(env, "ZOHO_MCP_SERVER_URL"),
    APP_ID: discordId(env, "APP_ID"),
    DISCORD_PUBLIC_KEY: required(env, "DISCORD_PUBLIC_KEY"),
  };
  if (!/^[a-f0-9]{64}$/i.test(secrets.DISCORD_PUBLIC_KEY)) throw new Error("Invalid DISCORD_PUBLIC_KEY configuration");
  return { vars, secrets };
}

export function redactOutput(text, secrets) {
  for (const value of Object.values(secrets)) text = text.replaceAll(value, "[REDACTED]");
  return text;
}

export function deploy(env, dryRun) {
  const { vars, secrets } = deploymentPlan(env);
  const root = fileURLToPath(new URL("../", import.meta.url));
  const directory = mkdtempSync(join(tmpdir(), "zoho-deploy-"));
  const file = join(directory, "secrets.json");
  try {
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
    const args = [join(root, "node_modules", "wrangler", "bin", "wrangler.js"), "deploy", "--secrets-file", file];
    for (const [name, value] of Object.entries(vars)) args.push("--var", `${name}:${value}`);
    if (dryRun) args.push("--dry-run");
    // Only the temporary JSON file carries secrets; exclude local app credentials from the child environment.
    const childEnv = Object.fromEntries(Object.entries(env).filter(([name]) => !/^(OPENAI_|ZOHO_|DISCORD_|ALLOWED_|APP_ID$|BOT_TOKEN$|JIRA_|THREAD_)/i.test(name)));
    childEnv.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = "false";
    const result = spawnSync(process.execPath, args, { cwd: root, env: childEnv, windowsHide: true, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
    process.stdout.write(redactOutput(result.stdout || "", secrets));
    process.stderr.write(redactOutput(result.stderr || "", secrets));
    if (result.error) throw new Error("Unable to execute Wrangler");
    return result.status ?? 1;
  } finally {
    // Delete only the file and empty directory this invocation created.
    rmSync(file, { force: true });
    rmdirSync(directory);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = deploy(process.env, process.argv.includes("--dry-run")); }
  catch { console.error("Deploy stopped. Check required IDs, OPENAI_API_KEY, ZOHO_MCP_SERVER_URL and at least one allowed user/role. No secret values were printed."); process.exitCode = 1; }
}
