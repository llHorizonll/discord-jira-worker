import { test } from "node:test";
import assert from "node:assert/strict";
import { deploymentPlan, redactOutput } from "../scripts/deploy.js";
import { env } from "./helpers.js";

const settings = { ...env, ZOHO_WEBHOOK_SECRET: "test-webhook-secret", BOT_TOKEN: "legacy-bot-secret", JIRA_API_TOKEN: "legacy-jira-secret", DISCORD_PUBLIC_KEY: "ab".repeat(32), ZOHO_REFRESH_TOKEN: "legacy-secret-that-must-stay-local" };

test("deployment sends only required secrets and reads non-secret vars from local configuration", () => {
  const plan = deploymentPlan(settings);
  assert.deepEqual(Object.keys(plan.secrets), ["OPENAI_API_KEY", "ZOHO_MCP_SERVER_URL", "APP_ID", "DISCORD_PUBLIC_KEY"]);
  assert.equal(plan.vars.ALLOWED_GUILD_IDS, env.DISCORD_GUILD_ID);
  assert.equal(plan.vars.ALLOWED_CHANNEL_IDS, env.ALLOWED_CHANNEL_IDS);
  assert.equal(plan.vars.ALLOWED_ROLE_IDS, env.ALLOWED_ROLE_IDS);
  const multiGuildPlan = deploymentPlan({ ...settings, ALLOWED_GUILD_IDS: "1131488897990393886, 1123152413105328148" });
  assert.equal(multiGuildPlan.vars.ALLOWED_GUILD_IDS, "1131488897990393886,1123152413105328148");
  assert.throws(() => deploymentPlan({ ...settings, ALLOWED_GUILD_IDS: "invalid-id" }), /Invalid Discord ID/);
  assert.ok(!("BOT_TOKEN" in plan.secrets));
  assert.ok(!("ZOHO_REFRESH_TOKEN" in plan.secrets));
  assert.ok(!("JIRA_API_TOKEN" in plan.secrets));
  assert.ok(!("OPENAI_API_KEY" in plan.vars));
  assert.ok(!("ZOHO_MCP_SERVER_URL" in plan.vars));
});

test("deployment refuses missing role/user allowlists and missing secrets", () => {
  assert.throws(() => deploymentPlan({ ...settings, ALLOWED_ROLE_IDS: "", ALLOWED_USER_IDS: "" }), /ALLOWED_USER_IDS/);
  assert.throws(() => deploymentPlan({ ...settings, OPENAI_API_KEY: "" }), /OPENAI_API_KEY/);
  assert.throws(() => deploymentPlan({ ...settings, DISCORD_PUBLIC_KEY: "invalid" }), /PUBLIC_KEY/);
});

test("Wrangler output is filtered before displaying configured secret values", () => {
  const { secrets } = deploymentPlan(settings);
  const output = redactOutput(Object.values(secrets).join("\n"), secrets);
  assert.equal(output, Array(Object.keys(secrets).length).fill("[REDACTED]").join("\n"));
});
