import { triggerWebConfiguration } from "./trigger-web-config";
export { triggerWebEnabled } from "./trigger-web-config";
import { safeAccountReturnTo } from "../auth/customer";
import {
  triggerConfiguration,
  triggerSignInScope,
  verifyTriggerJwt,
  type TriggerEnvironment,
} from "./trigger-customer";
import {
  vaultExecutiveContact,
  purgeExecutiveContact,
  normalizeE164Phone,
  type ExecutiveVaultEnvironment,
  type VaultContactInput,
} from "./executive-contact-vault";
import { requireSameOrigin } from "./request";
import { readBoundedJson } from "./brand-studio";
import { logError } from "./log";
import type { TriggerAccountApiEnvironment } from "./trigger-account-api";
import {
  verifyPinnedSignUpPolicies,
  type PinnedSignUpPolicySelection,
} from "../../app/legal/pinned-policies";

export interface TriggerWebEnvironment
  extends TriggerEnvironment, ExecutiveVaultEnvironment, TriggerAccountApiEnvironment {
  TRIGGER_SESSION_SECRET?: string;
  TRIGGER_AUTH_STATE?: { getByName(name: string): { fetch(request: Request): Promise<Response> } };
  /** Dedicated, authenticated service binding. No public URL or caller-supplied subject lookup. */
  TRIGGER_ACCOUNT_ADMIN?: Fetcher;
}
const SESSION_COOKIE = "__Host-tngo-session";
const FLOW_COOKIE = "__Host-tngo-auth-flow";
const encoder = new TextEncoder();
const origins = new Set(["https://tngo.tv", "https://shop.tngo.tv"]);
const FLOW_TTL = 10 * 60_000;
// The issuer's access tokens last 15 minutes. A session outlives them by renewing with the refresh
// token, so a member stays signed in as they do in the app and a revoked account stops at the next renewal.
const SESSION_TTL = 30 * 24 * 60 * 60_000;
const RENEW_BEFORE = 60_000;
/** While the issuer cannot be reached, an already verified member keeps their session this long. */
const RENEW_GRACE = 60 * 60_000;
const privateHeaders = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
export class TriggerAuthError extends Error {
  status: number;
  constructor(code: string, status = 503) {
    super(code);
    this.status = status;
  }
}
function b64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}
function unb64(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new TriggerAuthError("AUTH_INVALID", 401);
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
function random() {
  return b64(crypto.getRandomValues(new Uint8Array(32)));
}
async function digest(value: string) {
  return b64(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}
function configuration(env: TriggerWebEnvironment) {
  const config = triggerWebConfiguration(env);
  if (!config) throw new TriggerAuthError("TRIGGER_WEB_NOT_CONFIGURED");
  return config;
}
async function signingKey(env: TriggerWebEnvironment) {
  configuration(env);
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(env.TRIGGER_SESSION_SECRET!),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
async function signSession(env: TriggerWebEnvironment, sub: string, exp: number) {
  const body = b64(encoder.encode(JSON.stringify({ sub, exp })));
  const salt = random();
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(env),
    encoder.encode(`${body}.${salt}`),
  );
  return `${body}.${salt}.${b64(new Uint8Array(signature))}`;
}
function cookie(request: Request, name: string) {
  const values = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.startsWith(`${name}=`));
  return values.length === 1 ? values[0].slice(name.length + 1) : "";
}
function setCookie(name: string, value: string, seconds: number) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
}
export function clearTriggerCookies(headers: Headers) {
  headers.append("set-cookie", setCookie(SESSION_COOKIE, "", 0));
  headers.append("set-cookie", setCookie(FLOW_COOKIE, "", 0));
}
/** Strictly shorter than TriggerAuthState LEASE_TTL (20s) so renewal cannot outlast its lease. */
const RENEWAL_BUDGET_MS = 15_000;

async function state<T>(
  env: TriggerWebEnvironment,
  key: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  value?: T,
  expiresAt?: number,
  leaseToken?: string,
): Promise<T | null> {
  configuration(env);
  try {
    const response = await env.TRIGGER_AUTH_STATE!.getByName(await digest(key)).fetch(
      new Request("https://trigger-state.internal/record", {
        method,
        ...(method === "DELETE" && leaseToken
          ? { headers: { "x-trigger-lease": leaseToken } }
          : {}),
        ...(value === undefined
          ? {}
          : {
              body: JSON.stringify(
                leaseToken === undefined ? { value, expiresAt } : { value, expiresAt, leaseToken },
              ),
            }),
      }),
    );
    if (response.status === 404) return null;
    if (leaseToken !== undefined && response.status === 409) {
      throw new TriggerAuthError("TRIGGER_LEASE_STALE");
    }
    if (!response.ok) throw new TriggerAuthError("TRIGGER_STATE_UNAVAILABLE");
    return response.status === 204 ? null : ((await response.json()) as T);
  } catch (error) {
    if (error instanceof TriggerAuthError && error.message === "TRIGGER_LEASE_STALE") throw error;
    // A storage outage is not proof that the member has signed out.
    throw new TriggerAuthError("TRIGGER_STATE_UNAVAILABLE");
  }
}

type Discovery = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  revocation_endpoint: string;
  code_challenge_methods_supported?: string[];
};
async function discovery(
  env: TriggerWebEnvironment,
  fetchImpl: typeof fetch,
  signal: AbortSignal = AbortSignal.timeout(10000),
) {
  const config = configuration(env);
  const response = await fetchImpl(`${config.issuer}/.well-known/openid-configuration`, {
    redirect: "manual",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new TriggerAuthError("TRIGGER_DISCOVERY_UNAVAILABLE");
  const doc = (await response.json()) as Discovery;
  if (doc.issuer !== config.issuer || !doc.code_challenge_methods_supported?.includes("S256"))
    throw new TriggerAuthError("TRIGGER_DISCOVERY_INVALID");
  for (const key of ["authorization_endpoint", "token_endpoint", "revocation_endpoint"] as const) {
    const url = new URL(doc[key]);
    if (
      url.protocol !== "https:" ||
      url.origin !== new URL(config.issuer).origin ||
      url.username ||
      url.password ||
      url.hash ||
      url.search
    )
      throw new TriggerAuthError("TRIGGER_ENDPOINT_INVALID");
  }
  return doc;
}
// Marks a sign-in started by the callback itself, so it can never start another.
const RESUMED = "resumed.";
type Flow = {
  state: string;
  nonce: string;
  verifier: string;
  origin: string;
  returnTo: string;
  expiresAt: number;
  contact?: Partial<VaultContactInput>;
  policyAcceptance?: PinnedSignUpPolicySelection;
};
type StoredSession = {
  sub: string;
  exp: number;
  accessExp?: number;
  accessToken: string;
  refreshToken?: string;
  revoked?: boolean;
};
/** Null when another request is already renewing this session. */
async function claimRenewal(env: TriggerWebEnvironment, key: string): Promise<string | null> {
  try {
    const response = await env
      .TRIGGER_AUTH_STATE!.getByName(await digest(key))
      .fetch(new Request("https://trigger-state.internal/record", { method: "PATCH" }));
    if (response.status !== 204) return null;
    return response.headers.get("x-trigger-lease") || null;
  } catch {
    throw new TriggerAuthError("TRIGGER_STATE_UNAVAILABLE");
  }
}
/** The session with a fresh access token, or null when the issuer has ended it. */
async function renewSession(
  env: TriggerWebEnvironment,
  value: string,
  record: StoredSession,
  fetchImpl: typeof fetch,
): Promise<StoredSession | null> {
  const key = `session:${value}`;
  // Re-read after every delayed failure. Grace never overrides logout or a newer lease.
  const currentSession = async () => {
    const current = await state<StoredSession>(env, key, "GET");
    if (
      !current ||
      current.revoked ||
      current.sub !== record.sub ||
      current.exp !== record.exp ||
      current.exp <= Date.now() ||
      current.accessExp === undefined ||
      current.accessExp + RENEW_GRACE <= Date.now()
    )
      return null;
    return current;
  };
  if (!record.refreshToken) return record.accessExp! > Date.now() ? record : null;
  const leaseToken = await claimRenewal(env, key);
  if (!leaseToken) {
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const latest = await state<StoredSession>(env, key, "GET");
      if (!latest || latest.revoked) return null;
      if (latest.accessExp! > record.accessExp!) return latest;
    }
    return currentSession();
  }
  const deadline = AbortSignal.timeout(RENEWAL_BUDGET_MS);
  const refuse = async () => {
    try {
      await state(env, key, "DELETE", undefined, undefined, leaseToken);
      return null;
    } catch (error) {
      if (error instanceof TriggerAuthError && error.message === "TRIGGER_LEASE_STALE")
        return currentSession();
      throw error;
    }
  };
  let response: Response;
  try {
    const doc = await discovery(env, fetchImpl, deadline);
    response = await fetchImpl(doc.token_endpoint, {
      method: "POST",
      redirect: "manual",
      cache: "no-store",
      signal: deadline,
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: record.refreshToken,
        client_id: env.TRIGGER_CUSTOMER_CLIENT_ID!,
      }),
    });
  } catch {
    return currentSession();
  }
  if (deadline.aborted) return currentSession();
  if (response.status === 400 || response.status === 401) return refuse();
  if (!response.ok) return currentSession();
  let tokens: { access_token?: string; refresh_token?: string };
  try {
    tokens = (await response.json()) as typeof tokens;
  } catch (error) {
    if (
      deadline.aborted ||
      (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"))
    )
      return currentSession();
    throw error;
  }
  const access =
    typeof tokens.access_token === "string"
      ? await verifyTriggerJwt(tokens.access_token, configuration(env), {
          fetchImpl,
          signal: deadline,
        })
      : null;
  if (deadline.aborted) return currentSession();
  // The old refresh token is spent, so an answer that does not verify ends the session.
  if (!access || access.user.accountUserId !== record.sub) {
    return refuse();
  }
  const renewed: StoredSession = {
    ...record,
    accessToken: tokens.access_token!,
    accessExp: access.expiresAt,
    refreshToken: tokens.refresh_token ?? record.refreshToken,
  };
  // A sign-out or newer renewal during our flight wins atomically via leaseToken verification.
  const latest = await state<StoredSession>(env, key, "GET");
  if (!latest || latest.revoked) return null;
  if (deadline.aborted) return currentSession();
  try {
    await state<StoredSession>(env, key, "PUT", renewed, record.exp, leaseToken);
    return renewed;
  } catch (error) {
    if (error instanceof TriggerAuthError && error.message === "TRIGGER_LEASE_STALE") {
      return currentSession();
    }
    throw error;
  }
}
export async function readTriggerWebSession(
  request: Request,
  env: TriggerWebEnvironment,
  fetchImpl: typeof fetch = fetch,
) {
  const value = cookie(request, SESSION_COOKIE);
  if (!value) return null;
  configuration(env);
  if (value.length > 2048) return null;
  try {
    const [body, salt, sig, extra] = value.split(".");
    if (
      extra ||
      !/^[A-Za-z0-9_-]{43}$/.test(salt) ||
      !(await crypto.subtle.verify(
        "HMAC",
        await signingKey(env),
        unb64(sig),
        encoder.encode(`${body}.${salt}`),
      ))
    )
      return null;
    const payload = JSON.parse(new TextDecoder().decode(unb64(body))) as {
      sub: string;
      exp: number;
    };
    if (
      !/^trigger:[A-Za-z0-9._:-]{1,180}$/.test(payload.sub) ||
      !Number.isSafeInteger(payload.exp) ||
      payload.exp <= Date.now()
    )
      return null;
    const record = await state<StoredSession>(env, `session:${value}`, "GET");
    if (!record || record.revoked || record.sub !== payload.sub || record.exp !== payload.exp)
      return null;
    if (
      record.accessExp !== undefined &&
      record.accessExp <= Date.now() + RENEW_BEFORE &&
      !(await renewSession(env, value, record, fetchImpl))
    )
      return null;
    return { sub: payload.sub, expiresAt: payload.exp, cookie: value };
  } catch (error) {
    if (error instanceof TriggerAuthError && error.status === 503) throw error;
    return null;
  }
}
/** Server-only member access token, bound to the already authenticated account. */
export async function triggerAccountAccessToken(
  request: Request,
  env: TriggerWebEnvironment,
  accountUserId: string,
): Promise<string> {
  if (!/^trigger:[A-Za-z0-9._:-]{1,180}$/.test(accountUserId))
    throw new TriggerAuthError("TRIGGER_ACCOUNT_AUTH_REQUIRED", 401);
  if (request.headers.has("authorization")) {
    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    // A bearer comes from the mobile app, whose client is not the website's.
    const config = triggerConfiguration(env);
    const verified = token && config && (await verifyTriggerJwt(token, config));
    if (!verified || verified.user.accountUserId !== accountUserId)
      throw new TriggerAuthError("TRIGGER_ACCOUNT_AUTH_REQUIRED", 401);
    return token!;
  }
  const session = await readTriggerWebSession(request, env);
  if (!session || session.sub !== accountUserId)
    throw new TriggerAuthError("TRIGGER_ACCOUNT_AUTH_REQUIRED", 401);
  const record = await state<StoredSession>(env, `session:${session.cookie}`, "GET");
  if (
    !record ||
    record.revoked ||
    record.sub !== accountUserId ||
    record.exp <= Date.now() ||
    !record.accessToken
  )
    throw new TriggerAuthError("TRIGGER_ACCOUNT_AUTH_REQUIRED", 401);
  return record.accessToken;
}

/** Remove this browser's private session after Tank has confirmed revocation/deletion. */
export async function forgetTriggerWebSession(request: Request, env: TriggerWebEnvironment) {
  const value = cookie(request, SESSION_COOKIE);
  if (value) await state(env, `session:${value}`, "DELETE");
}

export async function revokeTriggerWebSession(
  request: Request,
  env: TriggerWebEnvironment,
  fetchImpl: typeof fetch = fetch,
) {
  const value = cookie(request, SESSION_COOKIE);
  if (!value) return;
  const record = await state<StoredSession>(env, `session:${value}`, "GET");
  if (!record) return;
  // Disable locally before any network operation. Keep the encrypted tokens for a retry on failure.
  await state(env, `session:${value}`, "PUT", { ...record, revoked: true }, record.exp);
  const doc = await discovery(env, fetchImpl);
  for (const [token, hint] of [
    [record.refreshToken, "refresh_token"],
    [record.accessToken, "access_token"],
  ]) {
    if (!token) continue;
    const response = await fetchImpl(doc.revocation_endpoint, {
      method: "POST",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        token,
        token_type_hint: hint!,
        client_id: env.TRIGGER_CUSTOMER_CLIENT_ID!,
      }),
    });
    if (!response.ok) throw new TriggerAuthError("TRIGGER_REVOCATION_PENDING");
  }
  await state(env, `session:${value}`, "DELETE");
}
/** This explicit service contract must be implemented and verified by the identity owner before deletion is enabled. */
export async function deleteTriggerIdentity(env: TriggerWebEnvironment, accountId: string) {
  if (!/^trigger:[A-Za-z0-9._:-]{1,180}$/.test(accountId))
    throw new TriggerAuthError("HISTORICAL_IDENTITY_UNMAPPED", 409);
  if (!env.TRIGGER_ACCOUNT_ADMIN) throw new TriggerAuthError("TRIGGER_DELETION_NOT_CONFIGURED");
  const response = await env.TRIGGER_ACCOUNT_ADMIN.fetch(
    new Request("https://trigger-admin.internal/v1/account/delete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accountUserId: accountId, revokeSessions: true }),
    }),
  );
  // No assumption that a 404 from an unimplemented service means an account was deleted.
  if (!response.ok) throw new TriggerAuthError("TRIGGER_DELETION_PENDING");
  const result = (await response.json()) as {
    deleted?: boolean;
    sessionsRevoked?: boolean;
    accountUserId?: string;
  };
  if (
    result.accountUserId !== accountId ||
    result.deleted !== true ||
    result.sessionsRevoked !== true
  )
    throw new TriggerAuthError("TRIGGER_DELETION_UNCONFIRMED");
}
/** Retry the entire account-bound chain; a prior vault failure must never be
 * skipped by the scheduler. No missing/404 identity endpoint counts as an ACK. */
export async function completeTriggerAccountErasure(
  env: TriggerWebEnvironment,
  accountUserId: string,
  fetchImpl: typeof fetch = fetch,
) {
  if (!/^trigger:[A-Za-z0-9._:-]{1,180}$/.test(accountUserId))
    throw new TriggerAuthError("HISTORICAL_IDENTITY_UNMAPPED", 409);
  const vault = await purgeExecutiveContact(env, accountUserId, async (input, init) => {
    const response = await fetchImpl(input, { ...init, redirect: "manual" });
    if (response.status >= 300 && response.status < 400)
      throw new TriggerAuthError("VAULT_ERASURE_PENDING");
    return response;
  });
  if (!vault.purged) throw new TriggerAuthError("VAULT_ERASURE_PENDING");
  const vaultPurgedAt = new Date().toISOString();
  await deleteTriggerIdentity(env, accountUserId);
  const issuerDeletedAt = new Date().toISOString();
  return {
    accountUserId,
    vaultPurged: true,
    issuerDeleted: true,
    sessionsRevoked: true,
    vaultStatus: "tngo_purged",
    issuerStatus: "deleted",
    sessionsStatus: "issuer_revoked",
    vaultPurgedAt,
    issuerDeletedAt,
    sessionsRevokedAt: issuerDeletedAt,
    receipt: {
      source: "trigger_account_admin",
      vault: "purged",
      identity: "deleted",
      sessions: "revoked",
    },
  };
}
// Our own outage keeps its error status, so monitoring sees it.
const UNAVAILABLE_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Sign in | TNGO TV</title><body style="font:18px/1.5 Barlow,sans-serif;margin:15vh auto;max-width:30em;padding:0 24px;color:#111315">
<h1>We couldn't finish signing you in</h1><p>Something on our side didn't answer. Wait a minute, then
<a href="/sign-in" style="color:#111315">try again</a>.</p></body></html>`;
/** Starts one sign-in: keeps its secrets on the server and names it in a short-lived cookie. */
async function beginFlow(
  env: TriggerWebEnvironment,
  origin: string,
  returnTo: string | undefined,
  fetchImpl: typeof fetch,
  {
    prompt,
    contact,
    policyAcceptance,
    resumed = false,
  }: Pick<Flow, "contact" | "policyAcceptance"> & { prompt?: string; resumed?: boolean },
) {
  const doc = await discovery(env, fetchImpl),
    flowId = random();
  const flow: Flow = {
    state: (resumed ? RESUMED : "") + random(),
    nonce: random(),
    verifier: random(),
    origin,
    returnTo: safeAccountReturnTo(returnTo),
    expiresAt: Date.now() + FLOW_TTL,
    ...(contact ? { contact } : {}),
    ...(policyAcceptance ? { policyAcceptance } : {}),
  };
  await state(env, `flow:${flowId}`, "PUT", flow, flow.expiresAt);
  const target = new URL(doc.authorization_endpoint);
  target.search = new URLSearchParams({
    response_type: "code",
    client_id: env.TRIGGER_CUSTOMER_CLIENT_ID!,
    redirect_uri: `${origin}/api/auth/callback`,
    scope: triggerSignInScope(configuration(env).orgId, Boolean(contact)),
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: await digest(flow.verifier),
    code_challenge_method: "S256",
    ...(prompt ? { prompt } : {}),
  }).toString();
  return { url: target.href, cookie: setCookie(FLOW_COOKIE, flowId, FLOW_TTL / 1000) };
}
export async function handleTriggerAuth(
  request: Request,
  env: TriggerWebEnvironment,
  fetchImpl: typeof fetch = fetch,
) {
  try {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/api/auth/session" && request.method === "GET") {
      // Public status outside the canonical hosts is always anonymous. Do not inspect
      // cookies or contact the issuer/state store for an unsupported host.
      const session = origins.has(url.origin)
        ? await readTriggerWebSession(request, env, fetchImpl)
        : null;
      return Response.json(
        {
          signedIn: Boolean(session),
          userId: session?.sub ?? null,
          expiresAt: session?.expiresAt ?? null,
        },
        { headers: privateHeaders },
      );
    }
    if (!origins.has(url.origin)) throw new TriggerAuthError("AUTH_ORIGIN_INVALID", 403);
    configuration(env);
    if (path === "/api/auth/login" && request.method === "POST") {
      const denied = requireSameOrigin(request);
      if (denied) return denied;
      const input = await readBoundedJson<{
        returnTo?: string;
        mode?: string;
        phoneNumber?: string;
        commsTermsAccepted?: boolean;
        commsTermsVersion?: string;
        policyAcceptance?: unknown;
      }>(request, 4096);
      let contact: Flow["contact"];
      let policyAcceptance: PinnedSignUpPolicySelection | undefined;
      if (input.mode === "sign-up") {
        // The name and email address are typed once, on the sign-in page, and arrive confirmed.
        const phoneNumber = normalizeE164Phone(input.phoneNumber);
        if (input.commsTermsAccepted !== true)
          throw new TriggerAuthError("VAULT_CONSENT_REQUIRED", 400);
        if (!phoneNumber) throw new TriggerAuthError("VAULT_INVALID_PHONE", 400);
        contact = {
          phoneNumber,
          commsTermsAccepted: true,
          commsTermsVersion: input.commsTermsVersion,
          source: "web",
        };
        if (input.commsTermsVersion !== "2026-12-20")
          throw new TriggerAuthError("CONSENT_VERSION_INVALID", 400);
        if (input.policyAcceptance !== undefined) {
          if (
            typeof verifyPinnedSignUpPolicies !== "function" ||
            !verifyPinnedSignUpPolicies(input.policyAcceptance)
          )
            throw new TriggerAuthError("POLICY_VERSION_CHANGED", 409);
          policyAcceptance = input.policyAcceptance;
        }
        if (!env.TNGO_VAULT_URL || !env.TNGO_VAULT_INGEST_TOKEN)
          throw new TriggerAuthError("VAULT_NOT_CONFIGURED");
      } else if (input.mode !== "sign-in") throw new TriggerAuthError("AUTH_MODE_INVALID", 400);
      // A new member goes straight to creating an account, not to a sign-in page.
      const started = await beginFlow(env, url.origin, input.returnTo, fetchImpl, {
        prompt: contact ? "create" : "login",
        contact,
        policyAcceptance,
      });
      const headers = new Headers(privateHeaders);
      headers.append("set-cookie", started.cookie);
      return Response.json({ url: started.url }, { headers });
    }
    if (path === "/api/auth/callback" && request.method === "GET") {
      const flowId = cookie(request, FLOW_COOKIE);
      const known = /^[A-Za-z0-9_-]{43}$/.test(flowId);
      const pending = known ? await state<Flow>(env, `flow:${flowId}`, "GET") : null;
      // The emailed link was opened in another browser, or long after. This answer belongs to a
      // sign-in this browser never started, so it is not used: start this browser's own, once.
      // Whoever has just confirmed their address here is let straight in.
      if (!pending && !(url.searchParams.get("state") ?? "").startsWith(RESUMED)) {
        const started = await beginFlow(env, url.origin, undefined, fetchImpl, { resumed: true });
        const headers = new Headers({ ...privateHeaders, location: started.url });
        headers.append("set-cookie", started.cookie);
        return new Response(null, { status: 303, headers });
      }
      if (!known) throw new TriggerAuthError("AUTH_FLOW_MISSING", 400);
      if (
        !pending ||
        pending.expiresAt <= Date.now() ||
        pending.origin !== url.origin ||
        url.searchParams.getAll("state").length !== 1 ||
        url.searchParams.get("state") !== pending.state
      )
        throw new TriggerAuthError("AUTH_STATE_INVALID", 400);
      // Atomic consume prevents concurrent callback replay across isolates.
      const flow = await state<Flow>(env, `flow:${flowId}`, "POST");
      if (!flow || flow.state !== pending.state) throw new TriggerAuthError("AUTH_FLOW_USED", 400);
      const code = url.searchParams.get("code");
      if (
        !code ||
        code.length > 4096 ||
        url.searchParams.getAll("code").length !== 1 ||
        url.searchParams.has("error")
      )
        throw new TriggerAuthError("AUTH_CODE_INVALID", 400);
      const doc = await discovery(env, fetchImpl);
      const response = await fetchImpl(doc.token_endpoint, {
        method: "POST",
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          client_id: env.TRIGGER_CUSTOMER_CLIENT_ID!,
          redirect_uri: `${url.origin}/api/auth/callback`,
          code_verifier: flow.verifier,
        }),
      });
      if (!response.ok) throw new TriggerAuthError("AUTH_EXCHANGE_FAILED", 401);
      const tokens = (await response.json()) as {
        id_token?: string;
        access_token?: string;
        refresh_token?: string;
        token_type?: string;
      };
      const config = configuration(env);
      const identity =
        typeof tokens.id_token === "string"
          ? await verifyTriggerJwt(tokens.id_token, config, { fetchImpl, nonce: flow.nonce })
          : null;
      const access =
        typeof tokens.access_token === "string"
          ? await verifyTriggerJwt(tokens.access_token, config, { fetchImpl })
          : null;
      if (
        !identity ||
        !access ||
        identity.sub !== access.sub ||
        tokens.token_type?.toLowerCase() !== "bearer"
      )
        throw new TriggerAuthError("AUTH_TOKEN_INVALID", 401);
      if (flow.contact) {
        if (
          flow.policyAcceptance !== undefined &&
          typeof verifyPinnedSignUpPolicies === "function" &&
          !verifyPinnedSignUpPolicies(flow.policyAcceptance)
        )
          throw new TriggerAuthError("POLICY_VERSION_CHANGED", 409);
        if (!identity.confirmedEmail) throw new TriggerAuthError("AUTH_EMAIL_MISSING");
        await vaultExecutiveContact(
          env,
          {
            ...flow.contact,
            accountUserId: identity.user.accountUserId,
            email: identity.confirmedEmail,
            displayName: identity.user.fullName,
          },
          (input, init) => fetchImpl(input, { ...init, redirect: "manual" }),
        );
      }
      const accessExp = access.expiresAt;
      if (Math.min(identity.expiresAt, accessExp) <= Date.now())
        throw new TriggerAuthError("AUTH_TOKEN_EXPIRED", 401);
      // Without a refresh token nothing can be renewed: the session ends with its access token.
      const exp = tokens.refresh_token
        ? Date.now() + SESSION_TTL
        : Math.min(Date.now() + SESSION_TTL, accessExp);
      const value = await signSession(env, identity.user.accountUserId, exp);
      await state<StoredSession>(
        env,
        `session:${value}`,
        "PUT",
        {
          sub: identity.user.accountUserId,
          exp,
          accessExp,
          accessToken: tokens.access_token!,
          ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
        },
        exp,
      );
      const headers = new Headers({ ...privateHeaders, location: flow.returnTo });
      headers.append(
        "set-cookie",
        setCookie(SESSION_COOKIE, value, Math.floor((exp - Date.now()) / 1000)),
      );
      headers.append("set-cookie", setCookie(FLOW_COOKIE, "", 0));
      return new Response(null, { status: 303, headers });
    }
    if (path === "/api/auth/logout" && request.method === "POST") {
      const denied = requireSameOrigin(request);
      if (denied) return denied;
      await revokeTriggerWebSession(request, env, fetchImpl);
      const headers = new Headers(privateHeaders);
      clearTriggerCookies(headers);
      return Response.json({ signedOut: true }, { headers });
    }
    return Response.json({ error: "METHOD_NOT_ALLOWED" }, { status: 405, headers: privateHeaders });
  } catch (error) {
    const status =
      error instanceof TriggerAuthError
        ? error.status
        : Number((error as { status?: number })?.status) || 503;
    if (status >= 500)
      logError("public.trigger.auth", new Error("Authentication dependency unavailable"), {
        status,
      });
    // A person coming back from sign-in sees the sign-in page and a plain sentence, never this data.
    if (
      new URL(request.url).pathname === "/api/auth/callback" &&
      request.headers.get("accept")?.includes("text/html")
    )
      return status < 500
        ? new Response(null, {
            status: 303,
            headers: { ...privateHeaders, location: "/sign-in?retry=1" },
          })
        : new Response(UNAVAILABLE_PAGE, {
            status,
            headers: { ...privateHeaders, "content-type": "text/html; charset=utf-8" },
          });
    return Response.json(
      { error: error instanceof TriggerAuthError ? error.message : "AUTH_UNAVAILABLE" },
      { status, headers: privateHeaders },
    );
  }
}

export { TriggerAuthState } from "./trigger-auth-state";
