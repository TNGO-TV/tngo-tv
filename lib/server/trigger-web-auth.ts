import { safeAccountReturnTo } from "../auth/customer";
import {
  triggerConfiguration,
  verifyTriggerJwt,
  type TriggerEnvironment,
} from "./trigger-customer";
import {
  vaultExecutiveContact,
  validateVaultContactInput,
  type ExecutiveVaultEnvironment,
  type VaultContactInput,
} from "./executive-contact-vault";
import { requireSameOrigin } from "./request";
import { readBoundedJson } from "./brand-studio";
import { logError } from "./log";

export interface TriggerWebEnvironment extends TriggerEnvironment, ExecutiveVaultEnvironment {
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
const SESSION_TTL = 60 * 60_000;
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
  const config = triggerConfiguration(env);
  if (
    !config ||
    !env.TRIGGER_CUSTOMER_CLIENT_ID ||
    !env.TRIGGER_CUSTOMER_ORG_ID ||
    typeof env.TRIGGER_AUTH_STATE?.getByName !== "function" ||
    (env.TRIGGER_SESSION_SECRET?.length ?? 0) < 32
  )
    throw new TriggerAuthError("TRIGGER_WEB_NOT_CONFIGURED");
  return { ...config, clientIds: [env.TRIGGER_CUSTOMER_CLIENT_ID] };
}
export function triggerWebEnabled(env: TriggerWebEnvironment) {
  try {
    configuration(env);
    return true;
  } catch {
    return false;
  }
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
async function state<T>(
  env: TriggerWebEnvironment,
  key: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  value?: T,
  expiresAt?: number,
): Promise<T | null> {
  configuration(env);
  try {
    const response = await env.TRIGGER_AUTH_STATE!.getByName(await digest(key)).fetch(
      new Request("https://trigger-state.internal/record", {
        method,
        ...(value === undefined ? {} : { body: JSON.stringify({ value, expiresAt }) }),
      }),
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new TriggerAuthError("TRIGGER_STATE_UNAVAILABLE");
    return response.status === 204 ? null : ((await response.json()) as T);
  } catch {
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
async function discovery(env: TriggerWebEnvironment, fetchImpl: typeof fetch) {
  const config = configuration(env);
  const response = await fetchImpl(`${config.issuer}/.well-known/openid-configuration`, {
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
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
type Flow = {
  state: string;
  nonce: string;
  verifier: string;
  origin: string;
  returnTo: string;
  expiresAt: number;
  contact?: Partial<VaultContactInput>;
};
type StoredSession = {
  sub: string;
  exp: number;
  accessToken: string;
  refreshToken?: string;
  revoked?: boolean;
};
export async function readTriggerWebSession(request: Request, env: TriggerWebEnvironment) {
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
    return { sub: payload.sub, expiresAt: payload.exp, cookie: value };
  } catch (error) {
    if (error instanceof TriggerAuthError && error.status === 503) throw error;
    return null;
  }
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
export async function handleTriggerAuth(
  request: Request,
  env: TriggerWebEnvironment,
  fetchImpl: typeof fetch = fetch,
) {
  try {
    const url = new URL(request.url);
    if (!origins.has(url.origin)) throw new TriggerAuthError("AUTH_ORIGIN_INVALID", 403);
    const path = url.pathname;
    if (path === "/api/auth/session" && request.method === "GET") {
      const session = await readTriggerWebSession(request, env);
      return Response.json(
        {
          signedIn: Boolean(session),
          userId: session?.sub ?? null,
          expiresAt: session?.expiresAt ?? null,
        },
        { headers: privateHeaders },
      );
    }
    configuration(env);
    if (path === "/api/auth/login" && request.method === "POST") {
      const denied = requireSameOrigin(request);
      if (denied) return denied;
      const input = await readBoundedJson<{
        returnTo?: string;
        mode?: string;
        emailAddress?: string;
        phoneNumber?: string;
        firstName?: string;
        lastName?: string;
        commsTermsAccepted?: boolean;
        commsTermsVersion?: string;
      }>(request, 4096);
      let contact: Flow["contact"];
      if (input.mode === "sign-up") {
        contact = {
          accountUserId: "trigger:pending",
          email: input.emailAddress,
          phoneNumber: input.phoneNumber,
          displayName: [input.firstName, input.lastName].filter(Boolean).join(" "),
          commsTermsAccepted: input.commsTermsAccepted,
          commsTermsVersion: input.commsTermsVersion,
          source: "web",
        };
        validateVaultContactInput(contact);
        if (input.commsTermsVersion !== "2026-12-20")
          throw new TriggerAuthError("CONSENT_VERSION_INVALID", 400);
        if (!env.TNGO_VAULT_URL || !env.TNGO_VAULT_INGEST_TOKEN)
          throw new TriggerAuthError("VAULT_NOT_CONFIGURED");
      } else if (input.mode !== "sign-in") throw new TriggerAuthError("AUTH_MODE_INVALID", 400);
      const doc = await discovery(env, fetchImpl),
        flowId = random();
      const flow: Flow = {
        state: random(),
        nonce: random(),
        verifier: random(),
        origin: url.origin,
        returnTo: safeAccountReturnTo(input.returnTo),
        expiresAt: Date.now() + FLOW_TTL,
        ...(contact ? { contact } : {}),
      };
      await state(env, `flow:${flowId}`, "PUT", flow, flow.expiresAt);
      const target = new URL(doc.authorization_endpoint);
      target.search = new URLSearchParams({
        response_type: "code",
        client_id: env.TRIGGER_CUSTOMER_CLIENT_ID!,
        redirect_uri: `${url.origin}/api/auth/callback`,
        scope: "openid offline_access",
        state: flow.state,
        nonce: flow.nonce,
        code_challenge: await digest(flow.verifier),
        code_challenge_method: "S256",
        prompt: "login",
      }).toString();
      const headers = new Headers(privateHeaders);
      headers.append("set-cookie", setCookie(FLOW_COOKIE, flowId, FLOW_TTL / 1000));
      return Response.json({ url: target.href }, { headers });
    }
    if (path === "/api/auth/callback" && request.method === "GET") {
      const flowId = cookie(request, FLOW_COOKIE);
      if (!/^[A-Za-z0-9_-]{43}$/.test(flowId)) throw new TriggerAuthError("AUTH_FLOW_MISSING", 400);
      const pending = await state<Flow>(env, `flow:${flowId}`, "GET");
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
      if (flow.contact)
        await vaultExecutiveContact(
          env,
          { ...flow.contact, accountUserId: identity.user.accountUserId },
          (input, init) => fetchImpl(input, { ...init, redirect: "manual" }),
        );
      const exp = Math.min(Date.now() + SESSION_TTL, identity.expiresAt, access.expiresAt);
      if (exp <= Date.now()) throw new TriggerAuthError("AUTH_TOKEN_EXPIRED", 401);
      const value = await signSession(env, identity.user.accountUserId, exp);
      await state<StoredSession>(
        env,
        `session:${value}`,
        "PUT",
        {
          sub: identity.user.accountUserId,
          exp,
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
    return Response.json(
      { error: error instanceof TriggerAuthError ? error.message : "AUTH_UNAVAILABLE" },
      { status, headers: privateHeaders },
    );
  }
}

/** Private binding only: encrypted record per object, atomic take and expiration alarm. No public Worker route. */
export class TriggerAuthState {
  private ctx: DurableObjectState;
  private env: TriggerWebEnvironment;
  constructor(ctx: DurableObjectState, env: TriggerWebEnvironment) {
    this.ctx = ctx;
    this.env = env;
  }
  async key() {
    if ((this.env.TRIGGER_SESSION_SECRET?.length ?? 0) < 32)
      throw new Error("State encryption unavailable");
    const raw = await crypto.subtle.digest(
      "SHA-256",
      encoder.encode(`tngo-auth-state-v1:${this.env.TRIGGER_SESSION_SECRET}`),
    );
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  }
  async fetch(request: Request) {
    if (new URL(request.url).pathname !== "/record") return new Response(null, { status: 404 });
    if (request.method === "DELETE") {
      await this.ctx.storage.deleteAll();
      return new Response(null, { status: 204 });
    }
    if (request.method === "PUT") {
      const { value, expiresAt } = (await request.json()) as { value: unknown; expiresAt: number };
      if (
        !Number.isSafeInteger(expiresAt) ||
        expiresAt <= Date.now() ||
        expiresAt > Date.now() + SESSION_TTL ||
        JSON.stringify(value).length > 40_000
      )
        return new Response(null, { status: 400 });
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv: nonce, additionalData: encoder.encode(this.ctx.id.toString()) },
          await this.key(),
          encoder.encode(JSON.stringify(value)),
        ),
      );
      await this.ctx.storage.put("record", { expiresAt, nonce: b64(nonce), data: b64(data) });
      await this.ctx.storage.setAlarm(expiresAt);
      return new Response(null, { status: 204 });
    }
    if (!["GET", "POST"].includes(request.method)) return new Response(null, { status: 405 });
    const record = await this.ctx.storage.transaction(async (txn) => {
      const value = await txn.get<{ expiresAt: number; nonce: string; data: string }>("record");
      if (request.method === "POST" || (value && value.expiresAt <= Date.now()))
        await txn.delete("record");
      return value;
    });
    if (!record || record.expiresAt <= Date.now()) return new Response(null, { status: 404 });
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: unb64(record.nonce),
        additionalData: encoder.encode(this.ctx.id.toString()),
      },
      await this.key(),
      unb64(record.data),
    );
    return new Response(new TextDecoder().decode(plain), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
