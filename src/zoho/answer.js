import { ServiceError } from "./http.js";

export const answerFormat = {
  type: "json_schema",
  name: "zoho_discord_answer",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["summary", "items"],
    properties: {
      summary: { type: "string" },
      items: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "detail", "url"],
          properties: { title: { type: "string" }, detail: { type: "string" }, url: { type: "string" } },
        },
      },
    },
  },
};

function recordUrl(value, input) {
  if (!value || !input.some((item) => item.type === "function_call_output" && item.output.includes(JSON.stringify(value)))) return "";
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password
      && /^(?:desk|crm)\.zoho\.com$/.test(url.hostname)) return url.href;
  } catch { /* An invalid record URL is omitted. */ }
  return "";
}

export function renderAnswer(text, env, input) {
  let answer;
  try { answer = JSON.parse(text); } catch { throw new ServiceError("OpenAI: invalid answer format"); }

  const redact = (value) => {
    if (typeof value !== "string") throw new ServiceError("OpenAI: invalid answer format");
    let output = value.trim();
    for (const secret of [env.OPENAI_API_KEY, env.ZOHO_MCP_SERVER_URL, env.BOT_TOKEN]) {
      if (secret) output = output.replaceAll(secret, "[REDACTED]");
    }
    return output;
  };

  if (!Array.isArray(answer?.items)) throw new ServiceError("OpenAI: invalid answer format");
  const summary = redact(answer.summary);
  const items = answer.items.map((item) => ({
    title: redact(item?.title).replace(/\s*\r?\n\s*/g, " "),
    detail: redact(item?.detail),
    url: recordUrl(redact(item?.url), input),
  })).filter(({ title }) => title);

  const [record] = items;
  if (items.length === 1 && record.title.length <= 256 && record.detail.length <= 4096 && summary.length <= 1900) {
    return { content: summary, embeds: [{
      title: record.title, color: 0x5865f2,
      ...(record.detail && { description: record.detail }),
      ...(record.url && { url: record.url }),
    }] };
  }

  const lines = items.map(({ title, detail, url }) => {
    const label = title.replace(/[*_~]+/g, "");
    const link = url ? " · [เปิดใน Zoho](<" + url + ">)" : "";
    return "- **" + label + "**" + (detail ? " — " + detail.replace(/\s*\r?\n\s*/g, " · ") : "") + link;
  });
  const content = [summary, lines.join("\n")].filter(Boolean).join("\n\n");
  if (!content) throw new ServiceError("OpenAI: empty answer");
  if (content.length <= 1900) return { content };
  return {
    content: content.slice(0, 1750) + "\n\n…คำตอบฉบับเต็มอยู่ในไฟล์แนบค่ะ",
    file: { name: "zoho-answer.txt", type: "text/plain;charset=utf-8", data: content },
  };
}
