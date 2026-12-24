import { env } from "cloudflare:workers";

/**
 * Mux signed playback. Videos are created with a "signed" playback policy, so a
 * manifest only plays with a short-lived RS256 token made from the Mux signing
 * key held in Worker secrets (never sent to the browser). Scope, review and
 * publication checks stay with the caller; this only turns a stored playback id
 * into a time-limited URL.
 */
const PLAYBACK_ID = /^[A-Za-z0-9]{10,80}$/;
const KEY_ID = /^[A-Za-z0-9]{10,80}$/;
/** Lifetime of a member's signed playback token. */
export const MUX_PLAYBACK_TOKEN_SECONDS = 2 * 60 * 60;
const TOKEN_SECONDS = MUX_PLAYBACK_TOKEN_SECONDS;
/** A live show runs longer than a film, and its picture stops when the token runs out. */
export const MUX_LIVE_TOKEN_SECONDS = 8 * 60 * 60;
const encoder = new TextEncoder();

export type MuxSigningKey = { keyId: string; privateKeyPkcs8Base64: string };

function base64Url(bytes: Uint8Array | string) {
  const raw = typeof bytes === "string" ? encoder.encode(bytes) : bytes;
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function derLength(length: number) {
  if (length < 0x80) return [length];
  const bytes: number[] = [];
  for (let rest = length; rest > 0; rest >>= 8) bytes.unshift(rest & 0xff);
  return [0x80 | bytes.length, ...bytes];
}

/**
 * Accepts the signing key as Mux hands it out (base64 of a PEM file), as the PEM itself, or as
 * base64 DER; PKCS#1 ("RSA PRIVATE KEY") is wrapped into the PKCS#8 that WebCrypto imports.
 */
function pkcs8Bytes(input: string) {
  let text = input.trim();
  if (!text.includes("-----BEGIN")) {
    const compact = text.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/]+=*$/.test(compact)) throw new Error("MUX_SIGNING_KEY_INVALID");
    const decoded = atob(compact);
    if (decoded.includes("-----BEGIN")) text = decoded;
  }
  const body = text.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+=*$/.test(body)) throw new Error("MUX_SIGNING_KEY_INVALID");
  const der = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
  // SEQUENCE { INTEGER 0, ... }: PKCS#8 continues with the algorithm SEQUENCE (0x30), PKCS#1 with INTEGER n (0x02).
  let offset = 1;
  offset += der[offset] & 0x80 ? 1 + (der[offset] & 0x7f) : 1;
  const isPkcs1 = der[0] === 0x30 && der[offset] === 0x02 && der[offset + 3] === 0x02;
  if (!isPkcs1) return der;
  const algorithm = [
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ];
  const octets = [0x04, ...derLength(der.length), ...der];
  const inner = [0x02, 0x01, 0x00, ...algorithm, ...octets];
  return Uint8Array.from([0x30, ...derLength(inner.length), ...inner]);
}

export function muxSigningKey(): MuxSigningKey | null {
  const keyId = env.MUX_SIGNING_KEY_ID?.trim() ?? "";
  const privateKeyPkcs8Base64 = env.MUX_SIGNING_PRIVATE_KEY?.trim() ?? "";
  return KEY_ID.test(keyId) && privateKeyPkcs8Base64.length > 100
    ? { keyId, privateKeyPkcs8Base64 }
    : null;
}

export function muxPlaybackConfigured() {
  return muxSigningKey() !== null;
}

/** Highest rendition a free viewer's manifest may list (Mux playback modifier). */
export type MuxMaxResolution = "720p";

/**
 * Audience "v" = video manifest, "t" = thumbnail image. With a signed playback id, Mux reads
 * playback modifiers only from the token's claims, so a resolution cap travels inside the
 * signature and the viewer cannot remove it from the URL.
 */
export async function signMuxPlaybackToken(
  playbackId: string,
  key: MuxSigningKey,
  audience: "v" | "t" = "v",
  now = Date.now(),
  imageOptions?: { width: number; fit_mode?: "preserve"; time?: number },
  ttlSeconds = TOKEN_SECONDS,
  maxResolution?: MuxMaxResolution,
  /** Only a show, live or recorded, may outlast a film's token. */
  longestSeconds = TOKEN_SECONDS,
) {
  if (maxResolution !== undefined && maxResolution !== "720p")
    throw new Error("MUX_MAX_RESOLUTION_INVALID");
  if (!PLAYBACK_ID.test(playbackId)) throw new Error("MUX_PLAYBACK_ID_INVALID");
  if (!KEY_ID.test(key.keyId)) throw new Error("MUX_SIGNING_KEY_INVALID");
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8Bytes(key.privateKeyPkcs8Base64),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: key.keyId }));
  const ttl = Math.max(30, Math.min(longestSeconds, Math.floor(ttlSeconds)));
  const payload = base64Url(
    JSON.stringify({
      ...(audience === "t" && imageOptions
        ? {
            width: imageOptions.width,
            ...(imageOptions.time === undefined ? {} : { time: imageOptions.time }),
            fit_mode: "preserve",
          }
        : {}),
      ...(audience === "v" && maxResolution ? { max_resolution: maxResolution } : {}),
      sub: playbackId,
      aud: audience,
      exp: Math.floor(now / 1000) + ttl,
      kid: key.keyId,
    }),
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    encoder.encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${base64Url(new Uint8Array(signature))}`;
}

export function muxSignedHlsUrl(playbackId: string, token: string) {
  if (!PLAYBACK_ID.test(playbackId)) throw new Error("MUX_PLAYBACK_ID_INVALID");
  return `https://stream.mux.com/${playbackId}.m3u8?token=${encodeURIComponent(token)}`;
}

/** True only for Mux manifest URLs this module builds. */
export function isMuxManifestUrl(value: unknown) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "stream.mux.com" &&
      /^\/[A-Za-z0-9]{10,80}\.m3u8$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

type Db = {
  prepare(sql: string): { bind(...values: unknown[]): { first<T>(): Promise<T | null> } };
};

/** The ready, signed Mux playback id recorded for a TNGO media asset. */
export async function muxPlaybackIdFor(db: Db, assetId: string) {
  const row = await db
    .prepare(
      `SELECT playback_id AS playbackId FROM media_asset_mux_playback
    WHERE asset_id = ? AND status = 'ready' AND playback_policy = 'signed' LIMIT 1`,
    )
    .bind(assetId)
    .first<{ playbackId: string }>();
  return row && PLAYBACK_ID.test(row.playbackId) ? row.playbackId : null;
}

/** Free viewers get a capped, short-lived manifest; members get the default. */
export type MuxPlaybackLimits = { maxResolution?: MuxMaxResolution; ttlSeconds?: number };

/** Signed HLS manifest URL for an asset, or null when Mux playback is not ready/configured. */
export async function issueMuxPlayback(db: Db, assetId: string, limits: MuxPlaybackLimits = {}) {
  const key = muxSigningKey();
  if (!key) return null;
  const playbackId = await muxPlaybackIdFor(db, assetId);
  if (!playbackId) return null;
  return muxSignedHlsUrl(
    playbackId,
    await signMuxPlaybackToken(
      playbackId,
      key,
      "v",
      Date.now(),
      undefined,
      limits.ttlSeconds ?? TOKEN_SECONDS,
      limits.maxResolution,
    ),
  );
}
