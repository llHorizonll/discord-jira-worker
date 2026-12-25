import { listZohoTools, withZohoClient } from "../src/zoho/mcp.js";

try {
  const tools = await withZohoClient(process.env, listZohoTools);
  console.log(JSON.stringify(tools.map(({ name, annotations }) => ({ name, readOnlyHint: annotations?.readOnlyHint ?? null })), null, 2));
} catch { console.error("Cannot list Zoho MCP tools. Check the secret URL and Connections authorization."); process.exitCode = 1; }
