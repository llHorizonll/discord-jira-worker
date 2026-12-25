// Upstream URLs, response bodies and transport error messages can contain credentials.
const openAIErrorCodes = new Set(["expired_secret_key", "invalid_api_key", "insufficient_quota", "rate_limit_exceeded"]);

export class ServiceError extends Error {
  constructor(service, status = 0, code = "") {
    super(`${service} failed${status ? ` (HTTP ${status})` : ""}${code ? ` [${code}]` : ""}`);
    this.status = status;
    this.code = code;
  }
}

export async function request(service, url, options = {}, timeout = 30000) {
  try {
    const response = await fetch(url, {
      ...options, redirect: "manual", signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) {
      let code = "";
      try {
        const body = await response.json();
        const candidate = body.code || body.errorCode || body.error?.code;
        if (typeof candidate === "string"
          && (/^[A-Z_]{1,60}$/.test(candidate) || (service === "OpenAI" && openAIErrorCodes.has(candidate)))) code = candidate;
      } catch { /* Keep only the HTTP status when the error is not JSON. */ }
      throw new ServiceError(service, response.status, code);
    }
    return response;
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError(service);
  }
}

export async function jsonRequest(service, url, options, timeout) {
  const response = await request(service, url, options, timeout);
  if (response.status === 204) return null;
  try { return await response.json(); }
  catch { throw new ServiceError(`${service}: invalid JSON`); }
}
