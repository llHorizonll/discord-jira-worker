import { answerZohoQuestion } from "./ai.js";
import { replyToInteraction } from "./discord.js";
import { ServiceError } from "./http.js";

const once = { retries: { limit: 0, delay: "1 second" }, timeout: "10 minutes" };
const delivery = { retries: { limit: 2, delay: "2 seconds", backoff: "exponential" }, timeout: "1 minute" };

export async function runJob(event, step, env) {
  const job = event.payload;
  try {
    const result = await step.do("answer-question", once, async () => {
      if (Date.now() - job.time > 2 * 60000) throw new Error("Interaction expired before processing");
      return answerZohoQuestion(env, job.question, job.time);
    });
    await step.do("reply-discord", delivery, () => replyToInteraction(env, job.token, result));
    return { ok: true };
  } catch (error) {
    // Workflow step errors preserve the message, but lose custom error fields.
    const authStatus = /^Zoho MCP failed \(HTTP (401|403)\) \[ZOHO_MCP_AUTH\]$/.exec(error?.message)?.[1];
    const openAI = /^OpenAI failed \(HTTP ([1-5]\d{2})\)(?: \[(expired_secret_key|invalid_api_key|insufficient_quota|rate_limit_exceeded)\])?$/.exec(error?.message);
    const reason = openAI ? `OpenAI HTTP ${openAI[1]}${openAI[2] ? ` [${openAI[2]}]` : ""}`
      : authStatus ? `Zoho MCP HTTP ${authStatus}`
      : error instanceof ServiceError ? error.message : "ตรวจ configuration และสิทธิ์ Zoho MCP";
    console.error(JSON.stringify({ event: "job-failed", reason }));
    let content;
    if (openAI) {
      const [, status, code] = openAI;
      const guidance = code === "expired_secret_key" ? "OpenAI API key หมดอายุแล้วค่ะ ให้ผู้ดูแลเปลี่ยน OPENAI_API_KEY ใน Worker Secrets"
        : status === "401" ? "OpenAI ปฏิเสธ API key (HTTP 401) ค่ะ ให้ผู้ดูแลตรวจ OPENAI_API_KEY ใน Worker Secrets"
        : status === "403" ? "OpenAI ปฏิเสธสิทธิ์ (HTTP 403) ค่ะ ให้ผู้ดูแลตรวจสิทธิ์ API key และ model"
        : code === "insufficient_quota" ? "OpenAI quota ไม่เพียงพอค่ะ ให้ผู้ดูแลตรวจยอดใช้งานและ billing ของ API project"
        : status === "429" ? "OpenAI จำกัดอัตราการเรียกใช้งาน (HTTP 429) ค่ะ กรุณารอสักครู่แล้วลองใหม่"
        : `OpenAI ตอบกลับ HTTP ${status} ค่ะ กรุณาลองใหม่ หากยังเกิดซ้ำให้ผู้ดูแลตรวจระบบ`;
      content = `❌ ${guidance}`;
    } else {
      content = authStatus
        ? `❌ Zoho MCP ปฏิเสธสิทธิ์ (HTTP ${authStatus}) ให้ผู้ดูแลตรวจ Connection → Authorize via Connections และ Server URL ใน Zoho MCP Console ค่ะ`
        : `❌ ยังอ่านข้อมูล Zoho ไม่สำเร็จค่ะ\n${reason}`;
    }
    try {
      await step.do("notify-failure", delivery, () => replyToInteraction(env, job.token, { content }));
    } catch (replyError) {
      const detail = replyError instanceof ServiceError ? replyError.message : "Unknown Discord reply error";
      console.error(JSON.stringify({ event: "failure-notification-failed", reason: detail }));
    }
    throw new Error("Zoho chat job failed");
  }
}
