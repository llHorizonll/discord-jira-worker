import { canUseCommands, discordId } from "./config.js";

const reply = (content) => Response.json({ type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } });

export async function enqueueChat(env, id, params) {
  try { return await env.ZOHO_CHAT.create({ id, params }); }
  catch (error) {
    try {
      const existing = await env.ZOHO_CHAT.get(id);
      await existing.status();
      return existing;
    } catch { throw error; }
  }
}

// The shared Worker verifies the original Discord request before calling this handler.
export async function handleZohoCommand(interaction, env) {
  try {
    if (interaction.application_id !== discordId(env, "APP_ID")) return reply("Discord application ไม่ตรงกับ configuration ค่ะ");
    if (!canUseCommands(interaction, env)) return reply("ใช้ /zoho ได้เฉพาะ server/channel และผู้ใช้ที่ได้รับสิทธิ์ค่ะ");
    if (!/^\d{17,20}$/.test(interaction.id || "") || !/^[\w.-]{1,1024}$/.test(interaction.token || "")) return reply("ข้อมูลคำสั่งไม่ถูกต้องค่ะ");
    const options = interaction.data?.options || [];
    if (!Array.isArray(options)) return reply("รูปแบบ options ไม่ถูกต้องค่ะ");
    const question = options.find((option) => option.name === "ถาม")?.value;
    if (typeof question !== "string" || !question.trim() || question.length > 1000) return reply("กรุณาระบุคำถามไม่เกิน 1,000 ตัวอักษรค่ะ");
    await enqueueChat(env, `interaction-${interaction.id}`, { question, token: interaction.token, time: Date.now() });
    return Response.json({ type: 5 });
  } catch {
    return reply("ยังเริ่มงานไม่ได้ค่ะ กรุณาตรวจ configuration และสถานะ Zoho Workflow");
  }
}
