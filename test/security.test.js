import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { findSecrets } from "../scripts/check-secrets.js";

test("secret-pattern diagnostics identify locations without echoing secret values", () => {
  const token = "z".repeat(68);
  const input = "https://discord.com/api/" + "webhooks/123456789012345678/" + token;
  const findings = findSecrets("example.js", input);
  assert.deepEqual(findings, [{ file: "example.js", line: 1, kind: "discord-webhook" }]);
  assert.ok(!JSON.stringify(findings).includes(token));
  assert.equal(findSecrets("example.js", "sk-proj-" + "x".repeat(60)).length, 1);
});

test("local credential files are ignored by Git", () => {
  const ignored = execFileSync("git", ["check-ignore", ".env", ".dev.vars", ".env.local"], { encoding: "utf8" }).trim().split(/\r?\n/);
  assert.deepEqual(ignored, [".env", ".dev.vars", ".env.local"]);
});
