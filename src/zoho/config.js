import { ServiceError } from "./http.js";

export function required(env, name) {
  const value = env[name]?.trim();
  if (!value) throw new ServiceError(`Missing configuration: ${name}`);
  return value;
}

export function ids(value = "") {
  const result = value.split(",").map((v) => v.trim()).filter(Boolean);
  if (result.some((v) => !/^\d{17,20}$/.test(v))) throw new Error("Invalid Discord ID configuration");
  return result;
}

export function discordId(env, name) {
  const value = required(env, name);
  if (ids(value).length !== 1) throw new Error(`Invalid configuration: ${name}`);
  return value;
}

export function allowedGuildIds(env) {
  const raw = env.ALLOWED_GUILD_IDS?.trim() || required(env, "DISCORD_GUILD_ID");
  const guilds = ids(raw);
  if (!guilds.length) throw new Error("Configure ALLOWED_GUILD_IDS or DISCORD_GUILD_ID");
  return guilds;
}

export function canUseLicenseExport(interaction, env) {
  const guilds = allowedGuildIds(env);
  return typeof interaction.guild_id === "string" && guilds.includes(interaction.guild_id);
}

export function canUseCommands(interaction, env) {
  const guild = discordId(env, "DISCORD_GUILD_ID");
  const channels = ids(required(env, "ALLOWED_CHANNEL_IDS"));
  const roles = ids(env.ALLOWED_ROLE_IDS);
  const users = ids(env.ALLOWED_USER_IDS);
  if (!roles.length && !users.length) throw new Error("Configure ALLOWED_ROLE_IDS or ALLOWED_USER_IDS");
  return interaction.guild_id === guild && channels.includes(interaction.channel_id)
    && (users.includes(interaction.member?.user?.id)
      || interaction.member?.roles?.some((role) => roles.includes(role)) === true);
}

export function bangkokDate(time = Date.now()) {
  return new Date(new Date(time).getTime() + 7 * 3600000).toISOString().slice(0, 10);
}
