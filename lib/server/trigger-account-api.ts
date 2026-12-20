export interface TriggerAccountApiEnvironment {
  /** Tank HTTPS origin; never supplied by a browser request. */
  TRIGGER_ACCOUNT_API_URL?: string;
}

export class TriggerAccountApiError extends Error {
  constructor(
    public code: string,
    public status = 503,
  ) {
    super(code);
  }
}

export function triggerAccountApiOrigin(env: TriggerAccountApiEnvironment): string {
  try {
    const value = env.TRIGGER_ACCOUNT_API_URL?.trim();
    if (!value) throw new Error();
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    )
      throw new Error();
    return url.origin;
  } catch {
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_API_NOT_CONFIGURED");
  }
}

/** The only outbound destinations are the three fixed member-account endpoints. */
export async function requestTriggerAccountApi(
  env: TriggerAccountApiEnvironment,
  bearer: string,
  operation: "delete-account" | "list-sessions" | "revoke-session",
  sessionId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const origin = triggerAccountApiOrigin(env);
  if (!bearer || bearer.length > 16384 || !/^[\x21-\x7e]+$/.test(bearer))
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_AUTH_REQUIRED", 401);
  if (operation === "revoke-session" && !/^[A-Za-z0-9_-]{1,200}$/.test(sessionId ?? ""))
    throw new TriggerAccountApiError("TRIGGER_SESSION_ID_INVALID", 400);
  const path =
    operation === "delete-account"
      ? "/v1/trigger/accounts/me"
      : operation === "list-sessions"
        ? "/v1/trigger/sessions"
        : `/v1/trigger/sessions/${encodeURIComponent(sessionId!)}`;
  let response: Response;
  try {
    response = await fetchImpl(origin + path, {
      method: operation === "list-sessions" ? "GET" : "DELETE",
      headers: { authorization: `Bearer ${bearer}`, accept: "application/json" },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_API_UNAVAILABLE");
  }
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_REDIRECT_REFUSED");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new TriggerAccountApiError(
      "TRIGGER_ACCOUNT_REQUEST_REFUSED",
      response.status === 401 || response.status === 403 ? response.status : 503,
    );
  }
  if (response.status === 204) return null;
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) {
    await response.body?.cancel();
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_RESPONSE_INVALID");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new TriggerAccountApiError("TRIGGER_ACCOUNT_RESPONSE_INVALID");
  let size = 0;
  let text = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 65536) throw new Error();
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text) as unknown;
  } catch {
    await reader.cancel().catch(() => {});
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_RESPONSE_INVALID");
  } finally {
    reader.releaseLock();
  }
}
