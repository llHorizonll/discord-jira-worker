import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const rules = [
  ["discord-webhook", /https:\/\/(?:discord(?:app)?\.com)\/api(?:\/v\d+)?\/webhooks\/\d+\/[A-Za-z0-9_-]{40,}/],
  ["openai-key", /sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}/],
  ["zoho-oauth-token", /1000\.[A-Za-z0-9]{16,}\.[A-Za-z0-9]{16,}/],
  ["private-key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
];

export function findSecrets(file, text) {
  const findings = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    for (const [kind, pattern] of rules) if (pattern.test(line)) findings.push({ file, line: index + 1, kind });
  }
  return findings;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  const findings = files.flatMap((file) => findSecrets(file, readFileSync(file, "utf8")));
  if (findings.length) {
    console.error(JSON.stringify(findings, null, 2));
    process.exitCode = 1;
  } else console.log("Secret-pattern scan passed for tracked and non-ignored files. Values were not printed.");
}
