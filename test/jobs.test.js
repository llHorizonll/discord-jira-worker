import { test } from "node:test";
import assert from "node:assert/strict";
import { runJob } from "../src/zoho/jobs.js";
import { message } from "../src/zoho/discord.js";
import { registerCommands } from "../register-command.js";
import { env, json, readTool, toolAnswer, finalAnswer, stepRecorder } from "./helpers.js";

test("full chat Workflow calls MCP + OpenAI then PATCHes the deferred Discord response", async (t) => {
  const step = stepRecorder();
  let inference = 0;
  let reply;
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = String(input);
    if (url === "https://api.openai.com/v1/responses") return json(++inference === 1 ? toolAnswer() : finalAnswer("พบ 1 License", [{ title: "Hotel ABC", detail: "Active", url: "" }]));
    if (url.startsWith("https://discord.com/")) {
      assert.equal(options.method, "PATCH");
      assert.ok(url.endsWith("/messages/@original"));
      reply = JSON.parse(options.body); return json({ id: "reply" });
    }
    assert.equal(url, env.ZOHO_MCP_SERVER_URL);
    const body = JSON.parse(options.body);
    let result;
    if (body.method === "initialize") result = { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "test-zoho", version: "1" } };
    else if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
    else if (body.method === "tools/list") result = { tools: [readTool] };
    else if (body.method === "tools/call") result = { content: [{ type: "text", text: '{"data":[{"Name":"Hotel ABC"}]}' }] };
    else assert.fail(`Unexpected MCP method ${body.method}`);
    return json({ jsonrpc: "2.0", id: body.id, result });
  });
  assert.deepEqual(await runJob({ payload: { question: "ค้นหา Hotel ABC", token: "test.interaction-token", time: Date.now() } }, step, env), { ok: true });
  assert.deepEqual(step.calls.map((call) => call.name), ["answer-question", "reply-discord"]);
  assert.match(reply.content, /พบ 1/);
  assert.deepEqual(reply.embeds, [{ title: "Hotel ABC", color: 0x5865f2, description: "Active" }]);
  assert.deepEqual(reply.allowed_mentions, { parse: [] });
  assert.equal(step.calls[0].options.retries.limit, 0);
  assert.equal(step.calls[1].options.retries.limit, 2);
});

test("failed chat notifies the original interaction and keeps Workflow failed", async (t) => {
  const logs = [];
  const step = stepRecorder();
  const runStep = step.do.bind(step);
  step.do = async (name, options, callback) => {
    try { return await runStep(name, options, callback); }
    catch (error) { throw new Error(error.message); }
  };
  const replies = [];
  t.mock.method(console, "error", (text) => logs.push(text));
  t.mock.method(globalThis, "fetch", async (input, options) => {
    assert.equal(options.redirect, "manual");
    if (!String(input).startsWith("https://discord.com/")) {
      assert.equal(String(input), env.ZOHO_MCP_SERVER_URL);
      return json({ error: "unauthorized" }, 401);
    }
    replies.push(JSON.parse(options.body)); return json({ id: "error" });
  });
  await assert.rejects(runJob({ payload: { question: "query", token: "test.interaction-token", time: Date.now() } }, step, env), /chat job failed/);
  assert.equal(replies.length, 1);
  assert.match(replies[0].content, /Zoho MCP.*401/);
  assert.doesNotMatch(JSON.stringify(logs), /test-secret-url|test-openai-key/);
  assert.deepEqual(step.calls.map((call) => call.name), ["answer-question", "notify-failure"]);
});

test("long text attachments retain their contents and cannot trigger Discord mentions", async () => {
  const result = message("@everyone", { name: "answer.txt", type: "text/plain", data: "คำตอบฉบับเต็ม" });
  assert.equal(await result.body.get("files[0]").text(), "คำตอบฉบับเต็ม");
  assert.deepEqual(JSON.parse(result.body.get("payload_json")).allowed_mentions, { parse: [] });
});

for (const failure of [
  { status: 401, code: "expired_secret_key", expected: /OpenAI.*หมดอายุ/ },
  { status: 401, code: "invalid_api_key", expected: /OpenAI.*401/ },
  { status: 429, code: "insufficient_quota", expected: /OpenAI.*quota/ },
]) {
  test(`Workflow preserves a safe OpenAI ${failure.code} diagnosis after error serialization`, async (t) => {
    const logs = [];
    const replies = [];
    const step = stepRecorder();
    const doStep = step.do.bind(step);
    step.do = async (...args) => {
      try { return await doStep(...args); }
      catch (error) { throw new Error(error.message); }
    };
    t.mock.method(console, "error", (text) => logs.push(text));
    t.mock.method(globalThis, "fetch", async (input, options) => {
      if (String(input).startsWith("https://discord.com/")) {
        replies.push(JSON.parse(options.body)); return json({ id: "reply" });
      }
      if (String(input) === "https://api.openai.com/v1/responses") {
        return json({ error: { code: failure.code, message: `Private upstream error: ${env.OPENAI_API_KEY} ${env.ZOHO_MCP_SERVER_URL}` } }, failure.status);
      }
      assert.equal(String(input), env.ZOHO_MCP_SERVER_URL);
      const body = JSON.parse(options.body);
      if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
      const result = body.method === "initialize"
        ? { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "test", version: "1" } }
        : { tools: [readTool] };
      return json({ jsonrpc: "2.0", id: body.id, result });
    });
    await assert.rejects(runJob({ payload: { question: "ขอดู Thanyabura เอกสาร MA", token: "test.interaction-token", time: Date.now() } }, step, env), /chat job failed/);
    assert.equal(replies.length, 1);
    assert.match(replies[0].content, failure.expected);
    assert.doesNotMatch(replies[0].content, /ตรวจ configuration และสิทธิ์ Zoho MCP/);
    const diagnostics = JSON.stringify({ replies, logs });
    assert.doesNotMatch(diagnostics, /test-openai-key|test-secret-url|Private upstream error/);
  });
}

test("registration keeps all legacy commands and adds /zoho without bulk deletion", async (t) => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url).includes("accounts.zoho.com")) return json({ access_token: "test-token" });
    if (String(url).includes("desk.zoho.com")) return new Response("Ohm\nAke");
    requests.push({ url, method: options.method, body: JSON.parse(options.body) }); return json({ id: "cmd" });
  });
  assert.deepEqual(await registerCommands(env), ["zoho", "create", "sprint", "mytasks", "linkjira", "zohodesk", "reportzoho", "getlicenselist", "updatezoho", "help"]);
  assert.equal(requests.length, 10);
  assert.ok(requests.every((request) => request.method === "POST" && request.url.endsWith(`/applications/${env.APP_ID}/commands`)));
});
