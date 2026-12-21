/**
 * Stateless HMAC-SHA256 anti-CSRF tokens for public browser forms.
 * Uses Web Crypto so the same helper runs in Cloudflare Workers and Node 22 tests.
 */

export type CsrfEnvironment = {
  TRIGGER_SESSION_SECRET?: string;
  TNGO_MEDIA_SOURCE_SIGNING_SECRET?: string;
};

const CSRF_TTL_SECONDS = 2 * 60 * 60;
const DOMAIN_PREFIX = "tngo-csrf-v1:";
const TOKEN_RE = /^v1\.(\d{10,12})\.([0-9a-f]{32})\.([0-9a-f]{64})$/;

let ephemeralSecret: string | undefined;

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function resolveKeyMaterial(env?: CsrfEnvironment): string {
  const configured =
    env?.TRIGGER_SESSION_SECRET?.trim() || env?.TNGO_MEDIA_SOURCE_SIGNING_SECRET?.trim();
  if (configured) return DOMAIN_PREFIX + configured;
  if (!ephemeralSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    ephemeralSecret = DOMAIN_PREFIX + toHex(bytes);
  }
  return ephemeralSecret;
}

async function signPayload(payload: string, env?: CsrfEnvironment): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(resolveKeyMaterial(env)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return toHex(new Uint8Array(sig));
}

export async function issueCsrfToken(env?: CsrfEnvironment, nowMs = Date.now()): Promise<string> {
  const exp = Math.floor(nowMs / 1000) + CSRF_TTL_SECONDS;
  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);
  const nonce = toHex(nonceBytes);
  const payload = `v1.${exp}.${nonce}`;
  const sig = await signPayload(payload, env);
  return `${payload}.${sig}`;
}

export async function verifyCsrfToken(
  token: string | null | undefined,
  env?: CsrfEnvironment,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!token || typeof token !== "string") return false;
  const match = TOKEN_RE.exec(token.trim());
  if (!match) return false;
  const exp = Number(match[1]);
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isFinite(exp) || exp < nowSec || exp > nowSec + CSRF_TTL_SECONDS + 300) {
    return false;
  }
  const expected = await signPayload(`v1.${match[1]}.${match[2]}`, env);
  return timingSafeEqualHex(match[3], expected);
}
