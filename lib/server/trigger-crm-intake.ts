/**
 * Server-to-server Trigger CRM newsletter intake helper for TNGO TV.
 *
 * Calls Tank's `POST /v1/trigger/crm/intake/{form_id}` route (configured in Tank's
 * `TRIGGER_CRM_INTAKE_FORMS` with `kind: "newsletter"`).
 *
 * Fail-open and non-blocking: missing config or missing email cleanly no-ops,
 * and any timeout, network failure, or non-2xx response never blocks or fails
 * the user's newsletter preference save. Never logs email addresses, names,
 * or bearer tokens.
 */
import { env } from "cloudflare:workers";
import { logEvent } from "./log";

const FORM_ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REF_SANITIZE_RE = /[^A-Za-z0-9._:-]/g;
const DEFAULT_FORM_ID = "tngo-newsletter";
const DEFAULT_TIMEOUT_MS = 3_000;

export type TriggerCrmIntakeConfig = {
  tankOrigin: string;
  token: string;
  formId: string;
};

export type TriggerCrmIntakeResult =
  | { forwarded: true; status: number; pending?: boolean }
  | {
      forwarded: false;
      reason: "unconfigured" | "invalid_email" | "upstream_error" | "timeout" | "network_error";
      status?: number;
    };

type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

function readString(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Resolve Tank intake settings from Worker bindings.
 * Returns null when required settings are missing or malformed so callers cleanly no-op.
 */
export function triggerNewsletterIntakeSettings(
  source: Record<string, unknown>,
): TriggerCrmIntakeConfig | null {
  const rawUrl = readString(source, "TANK_URL");
  const token =
    readString(source, "TRIGGER_CRM_INTAKE_KEY_TNGO_NL") ||
    readString(source, "TRIGGER_CRM_INTAKE_TOKEN");
  const formId = readString(source, "TRIGGER_CRM_INTAKE_FORM_ID") || DEFAULT_FORM_ID;

  if (!rawUrl || !token || /[\r\n]/.test(token) || !FORM_ID_RE.test(formId)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (parsed.pathname !== "/" && parsed.pathname !== "")
  ) {
    return null;
  }

  return { tankOrigin: parsed.origin, token, formId };
}

function splitName(fullName?: string | null): { firstName?: string; lastName?: string } {
  const trimmed = (fullName || "").trim();
  if (!trimmed) return {};
  const parts = trimmed.split(/\s+/);
  const firstName = parts[0]?.slice(0, 255);
  const lastName = parts.slice(1).join(" ").slice(0, 255);
  return {
    ...(firstName ? { firstName } : {}),
    ...(lastName ? { lastName } : {}),
  };
}

function sanitizeRef(value?: string): string {
  const cleaned = (value || "tngo-tv").replace(REF_SANITIZE_RE, "-").slice(0, 64);
  return cleaned || "tngo-tv";
}

/**
 * Build a strict payload matching Tank's `trigger_crm_intake.Submission` (`extra="forbid"`).
 * Returns null if the email address is missing or invalid.
 */
export function buildTriggerNewsletterSubmission(input: {
  email?: string | null;
  name?: string | null;
  ref?: string;
}): Record<string, string> | null {
  const email = (input.email || "").trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return null;
  }
  const { firstName, lastName } = splitName(input.name);
  const payload: Record<string, string> = {
    email,
    ref: sanitizeRef(input.ref),
  };
  if (firstName) payload.first_name = firstName;
  if (lastName) payload.last_name = lastName;
  return payload;
}

async function postIntake(
  config: TriggerCrmIntakeConfig,
  payload: Record<string, string>,
  fetcher: Fetcher,
  signal: AbortSignal,
  request?: Request,
): Promise<TriggerCrmIntakeResult> {
  const response = await fetcher(`${config.tankOrigin}/v1/trigger/crm/intake/${config.formId}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.token}`,
    },
    body: JSON.stringify(payload),
    signal,
  });
  if (!response.ok) {
    logEvent("public.newsletter.trigger_crm", { request, status: response.status });
    return { forwarded: false, status: response.status, reason: "upstream_error" };
  }
  if (response.status === 202) {
    return { forwarded: true, status: response.status, pending: true };
  }
  return { forwarded: true, status: response.status };
}

export async function forwardNewsletterToTriggerCrm(
  input: { email?: string | null; name?: string | null; ref?: string },
  options?: {
    env?: Record<string, unknown>;
    fetcher?: Fetcher;
    timeoutMs?: number;
    request?: Request;
  },
): Promise<TriggerCrmIntakeResult> {
  const source =
    options?.env ??
    (typeof env === "object" && env !== null ? (env as unknown as Record<string, unknown>) : {});
  const config = triggerNewsletterIntakeSettings(source);
  if (!config) {
    return { forwarded: false, reason: "unconfigured" };
  }
  const payload = buildTriggerNewsletterSubmission(input);
  if (!payload) {
    return { forwarded: false, reason: "invalid_email" };
  }

  const fetcher: Fetcher = options?.fetcher ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await postIntake(config, payload, fetcher, controller.signal, options?.request);
  } catch (error) {
    const isAbort =
      timedOut ||
      (error !== null &&
        typeof error === "object" &&
        "name" in error &&
        (error as { name?: string }).name === "AbortError");
    logEvent("public.newsletter.trigger_crm", { request: options?.request, status: 503 });
    return { forwarded: false, reason: isAbort ? "timeout" : "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

const RECONCILE_SUBJECT_RE = /^(?:clerk:user_[A-Za-z0-9]+|trigger:[A-Za-z0-9._:-]{1,180})$/;

export type NewsletterReconcileResult = {
  state: "suppressed" | "blank_contact" | "unconfigured" | "accepted" | "pending" | "unavailable";
  dispatched: boolean;
  version: number;
  status: "subscribed" | "unsubscribed" | "absent";
};

/**
 * Bind downstream CRM reconciliation strictly to a verified opaque account ID.
 * Replaying an older subscribe version after a newer opt-out (or account erasure) stays suppressed.
 */
export async function reconcileTriggerNewsletterChoice(
  input: {
    accountUserId: string;
    intendedVersion: number;
    intendedStatus: "subscribed" | "unsubscribed";
    email?: string | null;
    name?: string | null;
    ref?: string;
  },
  options: {
    db: Pick<D1Database, "prepare">;
    env?: Record<string, unknown>;
    fetcher?: Fetcher;
    timeoutMs?: number;
    request?: Request;
  },
): Promise<NewsletterReconcileResult> {
  if (!RECONCILE_SUBJECT_RE.test(input.accountUserId)) {
    return { state: "suppressed", dispatched: false, version: 0, status: "absent" };
  }
  const deleted = await options.db
    .prepare("SELECT 1 FROM account_deletions WHERE account_user_id = ? LIMIT 1")
    .bind(input.accountUserId)
    .first();
  if (deleted) {
    return { state: "suppressed", dispatched: false, version: 0, status: "unsubscribed" };
  }
  const latest = await options.db
    .prepare(
      "SELECT status, version FROM newsletter_preferences WHERE organization_id = 'org_tngo' AND account_user_id = ? LIMIT 1",
    )
    .bind(input.accountUserId)
    .first<{ status: "subscribed" | "unsubscribed"; version: number }>();

  if (!latest) {
    return { state: "suppressed", dispatched: false, version: 0, status: "absent" };
  }
  if (
    input.intendedStatus !== "subscribed" ||
    latest.status !== "subscribed" ||
    input.intendedVersion < latest.version
  ) {
    return {
      state: "suppressed",
      dispatched: false,
      version: latest.version,
      status: latest.status,
    };
  }
  const cleanedEmail = (input.email ?? "").trim();
  if (!cleanedEmail || !EMAIL_RE.test(cleanedEmail)) {
    return {
      state: "blank_contact",
      dispatched: false,
      version: latest.version,
      status: latest.status,
    };
  }
  const forwarded = await forwardNewsletterToTriggerCrm(
    { email: cleanedEmail, name: input.name, ref: input.ref },
    options,
  );
  if (forwarded.forwarded) {
    return {
      state: forwarded.pending ? "pending" : "accepted",
      dispatched: true,
      version: latest.version,
      status: latest.status,
    };
  }
  return {
    state:
      forwarded.reason === "unconfigured"
        ? "unconfigured"
        : forwarded.reason === "invalid_email"
          ? "blank_contact"
          : "unavailable",
    dispatched: false,
    version: latest.version,
    status: latest.status,
  };
}
