import { base64url, createLocalJWKSet, jwtVerify, type JWTPayload } from "jose";
import { TRIGGER_REDIRECT_URI, projectClientId, type TriggerConfig } from "./trigger-config.ts";

export type Discovery = {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  revocationEndpoint: string;
  jwksUri: string;
};
export type TokenResponse = {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  tokenType: string;
  expiresIn?: number;
};
export type Session = {
  issuer: string;
  clientId: string;
  userId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  nonce: string;
};
export const authFailure = () => new Error("Customer sign-in could not be verified.");
/** The issuer could not be reached or is failing. This says nothing about the saved session. */
export class AuthUnavailable extends Error {}
/** The server allows the same difference between its clock and the issuer's. */
const CLOCK_TOLERANCE_SECONDS = 60;
export function opaqueSubject(value: unknown): value is string {
  return (
    typeof value === "string" && /^[A-Za-z0-9_-]{1,180}$/.test(value) && !/^\d{7,15}$/.test(value)
  );
}
export async function oidcJSON(url: string, send: typeof fetch): Promise<Record<string, unknown>> {
  const response = await send(url, {
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
    throw authFailure();
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) throw authFailure();
  return body as Record<string, unknown>;
}
export async function discover(config: TriggerConfig, send: typeof fetch): Promise<Discovery> {
  const body = await oidcJSON(`${config.issuer}/.well-known/openid-configuration`, send);
  if (
    body.issuer !== config.issuer ||
    !Array.isArray(body.code_challenge_methods_supported) ||
    !body.code_challenge_methods_supported.includes("S256") ||
    !Array.isArray(body.response_types_supported) ||
    !body.response_types_supported.includes("code") ||
    !Array.isArray(body.token_endpoint_auth_methods_supported) ||
    !body.token_endpoint_auth_methods_supported.includes("none")
  )
    throw authFailure();
  const endpoint = (value: unknown) => {
    if (typeof value !== "string") throw authFailure();
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.origin !== new URL(config.issuer).origin ||
      url.username ||
      url.password ||
      url.hash ||
      url.search
    )
      throw authFailure();
    return value;
  };
  return {
    issuer: config.issuer,
    authorizationEndpoint: endpoint(body.authorization_endpoint),
    tokenEndpoint: endpoint(body.token_endpoint),
    revocationEndpoint: endpoint(body.revocation_endpoint),
    jwksUri: endpoint(body.jwks_uri),
  };
}
export function authorizationCode(url: string, state: string, issuer: string): string {
  const callback = new URL(url);
  if (
    url.split("?")[0] !== TRIGGER_REDIRECT_URI ||
    callback.hash ||
    callback.username ||
    callback.password ||
    callback.searchParams.getAll("state").length !== 1 ||
    callback.searchParams.get("state") !== state ||
    callback.searchParams.has("error") ||
    callback.searchParams.getAll("code").length !== 1 ||
    (callback.searchParams.has("iss") &&
      (callback.searchParams.getAll("iss").length !== 1 ||
        callback.searchParams.get("iss") !== issuer))
  )
    throw authFailure();
  const code = callback.searchParams.get("code");
  if (!code || code.length > 4096) throw authFailure();
  return code;
}
const ORGANIZATION = "urn:zitadel:iam:user:resourceowner";
const accessClaims = new Set([
  "iss",
  "sub",
  "aud",
  "exp",
  "iat",
  "nbf",
  "jti",
  "azp",
  "client_id",
  "scope",
  // The organization that holds the account: TNGO's own ID, name and domain, never the person's.
  `${ORGANIZATION}:id`,
  `${ORGANIZATION}:name`,
  `${ORGANIZATION}:primary_domain`,
]);
/** Do not persist ID tokens, profile claims, custom claims or JWT refresh tokens. */
export function privacySafeAccess(payload: JWTPayload, clientId: string) {
  if (Object.keys(payload).some((key) => !accessClaims.has(key))) throw authFailure();
  for (const [key, value] of Object.entries(payload)) {
    if (["exp", "iat", "nbf"].includes(key)) {
      if (!Number.isSafeInteger(value)) throw authFailure();
    } else {
      const values = Array.isArray(value) && key === "aud" ? value : [value];
      if (
        values.some(
          (item) =>
            typeof item !== "string" ||
            item.length > 512 ||
            (/[@+]/.test(item) &&
              !(
                ["aud", "azp", "client_id"].includes(key) &&
                item === clientId &&
                projectClientId(item)
              )) ||
            (/^[\d ().-]+$/.test(item) &&
              item.replace(/\D/g, "").length >= 7 &&
              item.replace(/\D/g, "").length <= 15),
        )
      )
        throw authFailure();
    }
  }
}
export function issuerKeys(discovery: Discovery, send: typeof fetch) {
  return oidcJSON(discovery.jwksUri, send);
}
export async function verifyTokens(
  config: TriggerConfig,
  discovery: Discovery,
  tokens: TokenResponse,
  send: typeof fetch,
  expected: {
    nonce?: string;
    userId?: string;
    requireIdToken?: boolean;
    keys?: Record<string, unknown>;
  },
  now = Date.now(),
): Promise<Session> {
  if (
    tokens.tokenType.toLowerCase() !== "bearer" ||
    !tokens.accessToken ||
    tokens.accessToken.length > 16384 ||
    (expected.requireIdToken && !tokens.idToken)
  )
    throw authFailure();
  const jwks = expected.keys ?? (await issuerKeys(discovery, send));
  if (!Array.isArray(jwks.keys) || !jwks.keys.length || jwks.keys.length > 32) throw authFailure();
  const keys = createLocalJWKSet(jwks as unknown as Parameters<typeof createLocalJWKSet>[0]);
  const verify = async (token: string) => {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ["RS256", "ES256"],
      issuer: config.issuer,
      audience: config.clientId,
      requiredClaims: ["iss", "sub", "aud", "exp", "iat"],
      currentDate: new Date(now),
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
    });
    // Access tokens name the client only as `client_id`; ID tokens also carry `azp`.
    const party = payload.azp ?? payload.client_id;
    if (
      !opaqueSubject(payload.sub) ||
      !Number.isSafeInteger(payload.iat) ||
      payload.iat! > now / 1000 + CLOCK_TOLERANCE_SECONDS ||
      (payload.azp !== undefined && payload.azp !== config.clientId) ||
      (payload.client_id !== undefined && payload.client_id !== config.clientId) ||
      (Array.isArray(payload.aud) && payload.aud.length > 1 && party !== config.clientId)
    )
      throw authFailure();
    return payload;
  };
  const access = await verify(tokens.accessToken);
  privacySafeAccess(access, config.clientId);
  if (
    access.exp! - access.iat! > 3600 ||
    access.exp! * 1000 <= now + 30000 ||
    (config.orgId && access[`${ORGANIZATION}:id`] !== config.orgId)
  )
    throw authFailure();
  if (tokens.idToken) {
    const identity = await verify(tokens.idToken);
    if (identity.at_hash !== undefined) {
      const digest = await globalThis.crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(tokens.accessToken),
      );
      if (identity.at_hash !== base64url.encode(new Uint8Array(digest).slice(0, 16)))
        throw authFailure();
    }
    if (
      identity.sub !== access.sub ||
      (expected.nonce &&
        (expected.requireIdToken || identity.nonce !== undefined) &&
        identity.nonce !== expected.nonce)
    )
      throw authFailure();
  }
  const userId = `trigger:${access.sub}`;
  if (expected.userId && expected.userId !== userId) throw authFailure();
  if (
    tokens.refreshToken !== undefined &&
    (!/^[A-Za-z0-9_-]{32,2048}$/.test(tokens.refreshToken) || /^\d+$/.test(tokens.refreshToken))
  )
    throw authFailure();
  if (
    tokens.expiresIn !== undefined &&
    (!Number.isFinite(tokens.expiresIn) || tokens.expiresIn <= 30)
  )
    throw authFailure();
  return {
    nonce: expected.nonce ?? "",
    issuer: config.issuer,
    clientId: config.clientId,
    userId,
    accessToken: tokens.accessToken,
    ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
    expiresAt: Math.min(access.exp! * 1000, now + (tokens.expiresIn ?? 3600) * 1000),
  };
}
