import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import { required } from "./config.js";
import { ServiceError } from "./http.js";

export function mcpUrl(env) {
  const url = new URL(required(env, "ZOHO_MCP_SERVER_URL"));
  if (url.protocol !== "https:" || url.username || url.password
    || !/^(?:[a-z0-9-]+\.)*(?:zoho\.com|zohomcp\.com)$/.test(url.hostname)) {
    throw new Error("Configure an HTTPS Zoho MCP server in the US data center");
  }
  return url;
}

export function allowedToolNames(env) {
  const names = required(env, "ZOHO_MCP_ALLOWED_TOOLS").split(",").map((t) => t.trim().toLowerCase());
  if (names.some((name) => !/^[\w.-]{1,128}$/.test(name)
    || (name !== "zohocrm_executecoqlquery"
      && /create|update|delete|insert|upsert|remove|send|write|execute|workflow|customfunction/i.test(name)))) {
    throw new Error("ZOHO_MCP_ALLOWED_TOOLS must contain only explicit read tool names");
  }
  return [...new Set(names)];
}

export async function withZohoClient(env, callback) {
  const client = new Client({ name: "zoho-discord", version: "0.1.0" }, {
    jsonSchemaValidator: new CfWorkerJsonSchemaValidator(),
  });
  const transport = new StreamableHTTPClientTransport(mcpUrl(env), {
    fetch: async (url, options) => {
      const response = await fetch(url, { ...options, redirect: "manual",
        signal: AbortSignal.any([AbortSignal.timeout(options?.method === "DELETE" ? 5000 : 30000),
          ...(options?.signal ? [options.signal] : [])]),
      });
      if (response.status === 401 || response.status === 403) {
        throw new ServiceError("Zoho MCP", response.status, "ZOHO_MCP_AUTH");
      }
      if (!response.ok) throw new ServiceError("Zoho MCP", response.status);
      return response;
    },
  });
  try {
    await client.connect(transport, { timeout: 30000 });
    return await callback(client);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError("Zoho MCP session");
  } finally {
    try { await transport.terminateSession(); } catch { /* Some servers do not support session deletion. */ }
    try { await client.close(); } catch { /* Never expose a secret MCP URL in cleanup errors. */ }
  }
}

export async function listZohoTools(client) {
  const tools = [];
  let cursor;
  for (let page = 0; page < 10; page++) {
    const result = await client.listTools(cursor ? { cursor } : {}, { timeout: 30000 });
    tools.push(...result.tools);
    if (!result.nextCursor) return tools;
    cursor = result.nextCursor;
  }
  throw new ServiceError("Zoho MCP: too many tool pages");
}

export function sanitizeToolResult(result) {
  if (result.isError) throw new ServiceError("Zoho MCP tool");
  const redact = (value) => {
    if (Array.isArray(value)) return value.map(redact);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value)
        .filter(([key]) => !/password|token|secret|authorization|product_?key|api_?key/i.test(key))
        .map(([key, item]) => [key, redact(item)]));
    }
    return value;
  };
  let value = result.structuredContent;
  if (!value) {
    value = (result.content || []).filter((item) => item.type === "text").map((item) => {
      try { return JSON.parse(item.text); }
      catch { return item.text.replace(/\b(ProductKey|AdminToken|Authorization|Password|ApiKey)\b\s*[:=]\s*\S+/gi, "$1=[REDACTED]"); }
    });
  }
  const payloads = Array.isArray(value) ? value : [value];
  if (payloads.some((item) => item?.status === "failure")) throw new ServiceError("Zoho MCP tool");
  const text = JSON.stringify(redact(value));
  if (!text || text.length > 48000) throw new ServiceError("Zoho MCP: result too large; narrow the query");
  return text;
}
