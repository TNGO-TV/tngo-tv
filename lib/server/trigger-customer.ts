import type { CustomerUser } from "../auth/customer";

/**
 * Tervory Trigger Customer Sign-In (OIDC + PKCE) JWT verifier for Cloudflare Workers.
 * Uses native WebCrypto (`crypto.subtle`) with zero Node-only dependencies so it runs
 * identically in workerd and Node 22 tests.
 *
 * Security invariants:
 * - Identity is strictly the opaque verified `sub` (`trigger:<sub>`), never email.
 * - Rejects `alg: "none"`, symmetric algorithms (`HS*`), malformed tokens, and tokens > 16 KB.
 * - Verifies `iss`, `aud`, the client (`azp` or `client_id`), `exp`, `nbf`, `iat`, and optional
 *   native `org` pin.
 * - Never logs raw JWTs, secrets, emails, or phone numbers.
 */
export interface TriggerEnvironment {
  TRIGGER_CUSTOMER_ISSUER?: string;
  TRIGGER_CUSTOMER_CLIENT_ID?: string;
  TRIGGER_CUSTOMER_MOBILE_CLIENT_ID?: string;
  TRIGGER_CUSTOMER_ORG_ID?: string;
  TRIGGER_OWNER_SUBJECTS?: string;
}

export type TriggerConfig = {
  issuer: string;
  clientIds: string[];
  orgId: string | null;
  ownerSubjects: Set<string>;
};

export type JsonWebKeyWithMeta = JsonWebKey & {
  kid?: string;
  alg?: string;
  use?: string;
};

type CachedJwks = {
  jwksUri: string;
  keys: JsonWebKeyWithMeta[];
  fetchedAt: number;
};

const JWKS_TTL_MS = 5 * 60 * 1000;
const CLOCK_SKEW_SEC = 60;
const MAX_JWT_CHARS = 16_384;
const ALLOWED_ALGS = new Set(["RS256", "ES256", "EdDSA"]);
const SUB_PATTERN = /^[A-Za-z0-9._:-]{1,180}$/;

/**
 * Scopes every TNGO sign-in asks for. ZITADEL puts the organization on ID and access tokens only
 * when it is requested, and verifyTriggerJwt refuses a token without the configured one. Naming
 * the organization also keeps new accounts out of the issuer's default organization.
 */
export function triggerSignInScope(orgId: string | null, details = false) {
  return [
    "openid",
    // Only a sign-up reads the name and email address, to store them with the member's consent.
    ...(details ? ["profile", "email"] : []),
    "offline_access",
    "urn:zitadel:iam:user:resourceowner",
    ...(orgId ? [`urn:zitadel:iam:org:id:${orgId}`] : []),
  ].join(" ");
}

const jwksCache = new Map<string, CachedJwks>();

export function clearTriggerJwksCache() {
  jwksCache.clear();
}

export function triggerConfiguration(env: TriggerEnvironment): TriggerConfig | null {
  const rawIssuer = (env.TRIGGER_CUSTOMER_ISSUER ?? "").trim().replace(/\/+$/, "");
  if (!rawIssuer) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawIssuer);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  )
    return null;
  const clientIds = [env.TRIGGER_CUSTOMER_CLIENT_ID, env.TRIGGER_CUSTOMER_MOBILE_CLIENT_ID]
    .map((v) => (v ?? "").trim())
    .filter((v) => v.length > 0 && v.length <= 200);
  if (!clientIds.length) return null;
  const orgId = (env.TRIGGER_CUSTOMER_ORG_ID ?? "").trim() || null;
  const ownerSubjects = new Set(
    (env.TRIGGER_OWNER_SUBJECTS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => SUB_PATTERN.test(s)),
  );
  return {
    issuer: parsed.origin + parsed.pathname.replace(/\/+$/, ""),
    clientIds,
    orgId,
    ownerSubjects,
  };
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded =
    input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  try {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function decodeJsonSegment<T>(segment: string): T | null {
  const raw = base64UrlToBytes(segment);
  if (!raw) return null;
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as T;
  } catch {
    return null;
  }
}

async function importVerificationKey(
  jwk: JsonWebKeyWithMeta,
  alg: string,
): Promise<CryptoKey | null> {
  try {
    if (alg === "RS256" && jwk.kty === "RSA") {
      return await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
    }
    if (alg === "ES256" && jwk.kty === "EC" && jwk.crv === "P-256") {
      return await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"],
      );
    }
    if (alg === "EdDSA" && jwk.kty === "OKP" && jwk.crv === "Ed25519") {
      return await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["verify"]);
    }
  } catch {
    return null;
  }
  return null;
}

function verifyAlgorithmFor(alg: string): AlgorithmIdentifier | EcdsaParams {
  if (alg === "RS256") return { name: "RSASSA-PKCS1-v1_5" };
  if (alg === "ES256") return { name: "ECDSA", hash: "SHA-256" };
  return { name: "Ed25519" };
}

async function loadJwks(
  issuer: string,
  fetchImpl: typeof fetch,
  forceRefresh: boolean,
  nowMs: number,
  signal?: AbortSignal,
): Promise<JsonWebKeyWithMeta[]> {
  const cached = jwksCache.get(issuer);
  if (!forceRefresh && cached && nowMs - cached.fetchedAt < JWKS_TTL_MS) {
    return cached.keys;
  }
  const fetchSignal = signal ?? AbortSignal.timeout(10_000);
  const discoveryUrl = `${issuer}/.well-known/openid-configuration`;
  const discoveryRes = await fetchImpl(discoveryUrl, {
    method: "GET",
    redirect: "manual",
    headers: { accept: "application/json" },
    signal: fetchSignal,
  });
  if (!discoveryRes.ok) throw new Error("TRIGGER_DISCOVERY_UNAVAILABLE");
  const discovery = (await discoveryRes.json()) as { issuer?: string; jwks_uri?: string };
  const discoveredIssuer = (discovery.issuer ?? "").trim().replace(/\/+$/, "");
  if (discoveredIssuer !== issuer) throw new Error("TRIGGER_ISSUER_MISMATCH");
  const jwksUri = (discovery.jwks_uri ?? "").trim();
  const parsedJwks = new URL(jwksUri);
  const parsedIssuer = new URL(issuer);
  if (parsedJwks.protocol !== "https:" || parsedJwks.origin !== parsedIssuer.origin) {
    throw new Error("TRIGGER_JWKS_ORIGIN_MISMATCH");
  }
  const jwksRes = await fetchImpl(jwksUri, {
    method: "GET",
    redirect: "manual",
    headers: { accept: "application/json" },
    signal: fetchSignal,
  });
  if (!jwksRes.ok) throw new Error("TRIGGER_JWKS_UNAVAILABLE");
  const body = (await jwksRes.json()) as { keys?: JsonWebKeyWithMeta[] };
  if (!Array.isArray(body.keys) || body.keys.length === 0 || body.keys.length > 64) {
    throw new Error("TRIGGER_JWKS_INVALID");
  }
  jwksCache.set(issuer, { jwksUri, keys: body.keys, fetchedAt: nowMs });
  return body.keys;
}

export type VerifiedTriggerSession = {
  user: CustomerUser;
  sub: string;
  orgId: string | null;
  expiresAt: number;
  isOwner: boolean;
  /** Confirmed address, present only when the sign-in asked for it. Never an identity. */
  confirmedEmail: string | null;
};

export async function verifyTriggerJwt(
  token: string,
  config: TriggerConfig,
  options: {
    fetchImpl?: typeof fetch;
    jwks?: JsonWebKeyWithMeta[];
    nowMs?: number;
    nonce?: string;
    signal?: AbortSignal;
  } = {},
): Promise<VerifiedTriggerSession | null> {
  if (typeof token !== "string" || !token || token.length > MAX_JWT_CHARS) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeJsonSegment<{ alg?: string; kid?: string; typ?: string }>(headerSeg);
  const payload = decodeJsonSegment<Record<string, unknown>>(payloadSeg);
  const signature = base64UrlToBytes(sigSeg);
  if (!header || !payload || !signature) return null;
  if (header && "crit" in header) return null;
  if (typeof header.alg !== "string" || !ALLOWED_ALGS.has(header.alg)) return null;

  const nowMs = options.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);

  // Strict claim validation before crypto verification.
  const iss = typeof payload.iss === "string" ? payload.iss : "";
  if (iss !== config.issuer) return null;
  if (
    options.nonce !== undefined &&
    (payload.nonce !== options.nonce || typeof payload.iat !== "number")
  )
    return null;

  const sub = typeof payload.sub === "string" ? payload.sub : "";
  if (!SUB_PATTERN.test(sub)) return null;
  // Explicit negative issuer assertions never grant access. This does not infer
  // current issuer status from an old token or replace lifecycle invalidation.
  if (
    payload.banned === true ||
    payload.locked === true ||
    payload.email_verified === false ||
    (payload.session_status !== undefined && payload.session_status !== "active")
  )
    return null;

  const exp = typeof payload.exp === "number" ? payload.exp : NaN;
  if (!Number.isSafeInteger(exp) || exp <= nowSec - CLOCK_SKEW_SEC) return null;
  if (payload.nbf !== undefined) {
    const nbf = typeof payload.nbf === "number" ? payload.nbf : NaN;
    if (!Number.isSafeInteger(nbf) || nbf > nowSec + CLOCK_SKEW_SEC) return null;
  }
  if (payload.iat !== undefined) {
    const iat = typeof payload.iat === "number" ? payload.iat : NaN;
    if (!Number.isSafeInteger(iat) || iat > nowSec + CLOCK_SKEW_SEC) return null;
  }

  // Audience and authorized party checks.
  const audList =
    typeof payload.aud === "string"
      ? [payload.aud]
      : Array.isArray(payload.aud)
        ? payload.aud.filter((v): v is string => typeof v === "string")
        : [];
  const allowedAud = audList.some((a) => config.clientIds.includes(a));
  if (!allowedAud) return null;
  // ZITADEL names the client as `azp` and `client_id` on ID tokens, but only as `client_id` on
  // access tokens. At least one is required, and each one present must be a TNGO client.
  const parties = [payload.azp, payload.client_id].filter((value) => value !== undefined);
  if (
    !parties.length ||
    parties.some(
      (party) =>
        typeof party !== "string" || !config.clientIds.includes(party) || !audList.includes(party),
    )
  )
    return null;

  // Optional native organization pinning (Zitadel / Trigger org claim).
  const tokenOrg =
    typeof payload["urn:zitadel:iam:user:resourceowner:id"] === "string"
      ? payload["urn:zitadel:iam:user:resourceowner:id"]
      : typeof payload.org_id === "string"
        ? payload.org_id
        : null;
  if (config.orgId && tokenOrg !== config.orgId) return null;

  const signingInput = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
  const verifyWithKeys = async (keys: JsonWebKeyWithMeta[]) => {
    const candidates = header.kid
      ? keys.filter((k) => k.kid === header.kid && (!k.use || k.use === "sig"))
      : keys.filter((k) => !k.use || k.use === "sig");
    for (const jwk of candidates) {
      if (jwk.alg && jwk.alg !== header.alg) continue;
      const key = await importVerificationKey(jwk, header.alg!);
      if (!key) continue;
      const sigBytes = new Uint8Array(signature);
      const valid = await crypto.subtle.verify(
        verifyAlgorithmFor(header.alg!),
        key,
        sigBytes,
        signingInput,
      );
      if (valid) return true;
    }
    return false;
  };

  let verified = false;
  if (options.jwks) {
    verified = await verifyWithKeys(options.jwks);
  } else {
    const fetchImpl = options.fetchImpl ?? fetch;
    try {
      const keys = await loadJwks(config.issuer, fetchImpl, false, nowMs, options.signal);
      verified = await verifyWithKeys(keys);
      if (!verified && header.kid) {
        const refreshed = await loadJwks(config.issuer, fetchImpl, true, nowMs, options.signal);
        verified = await verifyWithKeys(refreshed);
      }
    } catch {
      return null;
    }
  }
  if (!verified) return null;

  const given = typeof payload.given_name === "string" ? payload.given_name.trim() : "";
  const family = typeof payload.family_name === "string" ? payload.family_name.trim() : "";
  const rawName =
    typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim()
      : [given, family].filter(Boolean).join(" ").trim();
  const fullName = rawName ? rawName.slice(0, 120) : null;

  return {
    sub,
    orgId: tokenOrg,
    expiresAt: exp * 1000,
    isOwner: config.ownerSubjects.has(sub),
    confirmedEmail:
      payload.email_verified === true && typeof payload.email === "string" ? payload.email : null,
    user: {
      accountUserId: `trigger:${sub}`,
      // Zero operational email dependence: contact emails live strictly in the Offsite Executive Contact Vault.
      email: "",
      fullName,
      displayName: fullName ?? `Member ${sub.slice(0, 8)}`,
      provider: "trigger",
    },
  };
}
