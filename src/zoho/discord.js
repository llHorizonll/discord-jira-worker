import { discordId } from "./config.js";
import { request } from "./http.js";

export function message(content, file, embeds) {
  const payload = { content, allowed_mentions: { parse: [] }, ...(embeds?.length && { embeds }) };
  if (!file) return { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
  const form = new FormData();
  form.append("payload_json", JSON.stringify({ ...payload, attachments: [{ id: 0, filename: file.name }] }));
  form.append("files[0]", new Blob([file.data], { type: file.type }), file.name);
  return { body: form };
}

export async function replyToInteraction(env, token, result) {
  const appId = discordId(env, "APP_ID");
  if (!/^[\w.-]{1,1024}$/.test(token)) throw new Error("Invalid interaction token");
  await request("Discord reply", `https://discord.com/api/v10/webhooks/${appId}/${token}/messages/@original`, {
    method: "PATCH", ...message(result.content, result.file, result.embeds),
  });
}
