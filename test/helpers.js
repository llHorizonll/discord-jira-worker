export const env = {
  APP_ID: "111111111111111111", DISCORD_GUILD_ID: "222222222222222222",
  ALLOWED_CHANNEL_IDS: "333333333333333333,444444444444444444", ALLOWED_ROLE_IDS: "555555555555555555",
  ALLOWED_USER_IDS: "", BOT_TOKEN: "test-bot-token",
  OPENAI_API_KEY: "test-openai-key", OPENAI_MODEL: "test-model",
  ZOHO_MCP_SERVER_URL: "https://mcp.zoho.com/test-secret-url", ZOHO_MCP_ALLOWED_TOOLS: "zohocrm_executecoqlquery",
};
export const json = (data, status = 200) => Response.json(data, { status });
export const now = Date.parse("2026-11-27T11:00:00Z");
export const readTool = { name: "zohocrm_executecoqlquery", description: "Read CRM records", annotations: { readOnlyHint: true },
  inputSchema: { type: "object", properties: { body: { type: "object", properties: { select_query: { type: "string" } },
    required: ["select_query"], additionalProperties: false } }, required: ["body"], additionalProperties: false } };
export const toolAnswer = (name = "zoho_read_0", args = { body: { select_query: "select Name from Licenses where id is not null limit 0, 10" } }) => ({
  status: "completed", output: [{ type: "function_call", id: "fc_1", call_id: "call_1", name, arguments: JSON.stringify(args), status: "completed" }],
});
export const finalAnswer = (summary = "พบ 1 License ตามเงื่อนไขที่ถามค่ะ", items = []) => ({
  status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify({ summary, items }) }] }],
});
export function fakeClient(tools = [readTool]) {
  const calls = [];
  return { calls, listTools: async () => ({ tools }), async callTool(args) {
    calls.push(args);
    return { content: [{ type: "text", text: JSON.stringify({ status: "success", data: { data: [{ Name: "Hotel ABC", ProductKey: "private-license-key" }] } }) }] };
  } };
}
export function stepRecorder() {
  const calls = [];
  return { calls, async do(name, options, callback) { calls.push({ name, options }); return callback(); } };
}
