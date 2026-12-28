export interface TriggerAccountApiEnvironment {
  /** Tank HTTPS origin; never supplied by a browser request. */
  TRIGGER_ACCOUNT_API_URL?: string;
  TRIGGER_ACCOUNT_API_APP_KEY?: string;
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
    if (
      !value ||
      !/^[\x21-\x7e]{8,256}$/.test(env.TRIGGER_ACCOUNT_API_APP_KEY ?? "") ||
      env.TRIGGER_ACCOUNT_API_APP_KEY!.includes(",")
    )
      throw new Error();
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
  if (!bearer || bearer.length > 16384 || bearer.includes(",") || !/^[\x21-\x7e]+$/.test(bearer))
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_AUTH_REQUIRED", 401);
  if (operation === "revoke-session" && !/^[A-Za-z0-9_-]{1,64}$/.test(sessionId ?? ""))
    throw new TriggerAccountApiError("TRIGGER_SESSION_NOT_FOUND", 404);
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
      headers: {
        authorization: `Bearer ${bearer}`,
        "X-Trigger-App-Key": env.TRIGGER_ACCOUNT_API_APP_KEY!,
        accept: "application/json",
        ...(operation === "delete-account"
          ? { "content-type": "application/json", "X-Trigger-Session-Receipt": "subject" }
          : {}),
      },
      ...(operation === "delete-account" ? { body: JSON.stringify({ confirm: "DELETE" }) } : {}),
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_API_UNAVAILABLE");
  }
  if ((response.status >= 300 && response.status < 400) || response.headers.has("location")) {
    await response.body?.cancel();
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_REDIRECT_REFUSED");
  }
  if (!response.ok) {
    const allowed: Record<number, readonly string[]> = {
      400: ["TRIGGER_DELETE_NOT_CONFIRMED"],
      401: ["TRIGGER_APP_KEY_REQUIRED", "TRIGGER_APP_KEY_REFUSED", "TRIGGER_SIGNED_OUT"],
      403: ["TRIGGER_ORIGIN_REFUSED", "TRIGGER_ORGANISATION_REFUSED"],
      404: ["TRIGGER_SESSION_NOT_FOUND"],
      502: ["TRIGGER_ISSUER_UNAVAILABLE"],
      503: [
        "TRIGGER_ACCOUNTS_NOT_CONFIGURED",
        "TRIGGER_VAULT_UNAVAILABLE",
        "TRIGGER_ISSUER_UNAVAILABLE",
      ],
    };
    let errorCode = "TRIGGER_ACCOUNT_REQUEST_REFUSED";
    try {
      const value = await boundedResponseJson(response);
      if (
        object(value) &&
        object(value.detail) &&
        typeof value.detail.error === "string" &&
        allowed[response.status]?.includes(value.detail.error)
      )
        errorCode = value.detail.error;
    } catch {
      /* Return only our controlled error, never upstream text. */
    }
    throw new TriggerAccountApiError(errorCode, allowed[response.status] ? response.status : 503);
  }
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new TriggerAccountApiError("TRIGGER_ACCOUNT_RESPONSE_INVALID");
  }
  return boundedResponseJson(response);
}
async function boundedResponseJson(response: Response): Promise<unknown> {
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

type Session = {
  id: string;
  createdAt: string | null;
  lastActiveAt: string | null;
  expiresAt: string | null;
  device: string | null;
  current: boolean;
};
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function invalid(): never {
  throw new TriggerAccountApiError("TRIGGER_ACCOUNT_RESPONSE_INVALID");
}
function timestamp(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === "string" &&
      value.length <= 40 &&
      /^\d{4}-\d\d-\d\dT/.test(value) &&
      Number.isFinite(Date.parse(value)))
  );
}
export function verifiedTriggerDeletion(value: unknown, accountUserId: string) {
  if (
    !object(value) ||
    value.deleted !== true ||
    value.userId !== accountUserId ||
    !object(value.steps) ||
    Object.keys(value.steps).some((key) => !["identity", "vault", "sessions"].includes(key)) ||
    (value.steps.vault !== "purged" && value.steps.vault !== "not_applicable") ||
    (value.steps.identity !== "deleted" && value.steps.identity !== "already_deleted")
  )
    invalid();
  const rawSessions = value.steps.sessions;
  if (rawSessions !== "revoked" && rawSessions !== "already_absent") invalid();
  return {
    deleted: true as const,
    userId: accountUserId,
    steps: {
      vault: value.steps.vault as "purged" | "not_applicable",
      identity: value.steps.identity as "deleted" | "already_deleted",
      sessions: rawSessions,
    },
  };
}
const SYSTEMS = /^(iPhone|iPad|Android|Windows|mac ?OS|iOS|Chrome OS|Chromium OS|Ubuntu|Linux)$/i;
/** Sign-in describes a browser as "Chrome, 159.0, , , Blink, 159.0, , Windows, 10, ". Say "Chrome on Windows". */
function deviceName(value: string | null): string | null {
  const parts = value?.split(",").map((part) => part.trim()) ?? [];
  const system = parts.slice(1).find((part) => SYSTEMS.test(part));
  if (!parts[0] || !system) return value;
  return `${parts[0].replace(/^Mobile (?=\w)/, "")} on ${system.replace(/^mac ?os$/i, "Mac")}`;
}
export function verifiedTriggerSessions(value: unknown): Session[] {
  if (!object(value) || !Array.isArray(value.sessions) || value.sessions.length > 100) invalid();
  const ids = new Set<string>();
  let current = 0;
  return value.sessions.map((row: unknown) => {
    if (
      !object(row) ||
      typeof row.id !== "string" ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(row.id) ||
      ids.has(row.id) ||
      !timestamp(row.createdAt) ||
      !timestamp(row.lastActiveAt) ||
      !timestamp(row.expiresAt) ||
      !(
        row.device === null ||
        (typeof row.device === "string" &&
          Array.from(row.device).length <= 120 &&
          !/[\x00-\x1f\x7f-\x9f]/.test(row.device))
      ) ||
      typeof row.current !== "boolean"
    )
      invalid();
    ids.add(row.id);
    if (row.current && ++current > 1) invalid();
    // Explicit projection: never return extra provider fields, IPs or contact data.
    return {
      id: row.id,
      createdAt: row.createdAt,
      lastActiveAt: row.lastActiveAt,
      expiresAt: row.expiresAt,
      device: deviceName(row.device),
      current: row.current,
    } as Session;
  });
}
export function verifiedTriggerRevocation(value: unknown, id: string) {
  if (!object(value) || value.revoked !== true || value.id !== id) invalid();
  return { revoked: true as const, id };
}
