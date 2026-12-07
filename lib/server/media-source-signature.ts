import { env } from "cloudflare:workers";
import { constantTimeEqual, hmacSha256Hex } from "./crypto";

/**
 * Short-lived signed URLs that let Mux fetch a retained original from TNGO's private R2 bucket
 * (`/api/internal/original-source/{originalId}`). The signing secret never leaves the Worker.
 */
function sourceSigningSecret() {
  const secret = env.TNGO_MEDIA_SOURCE_SIGNING_SECRET?.trim() ?? "";
  if (secret.length < 32) throw new Error("MEDIA_SOURCE_SIGNING_NOT_CONFIGURED");
  return secret;
}

export async function createMediaSourceSignature(subject: string, expiresAt: number) {
  return hmacSha256Hex(sourceSigningSecret(), `${subject}.${expiresAt}`);
}

export async function verifyMediaSourceSignature(
  subject: string,
  expiresAt: number,
  signature: string,
) {
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + 48 * 60 * 60)
    return false;
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = await createMediaSourceSignature(subject, expiresAt);
  return constantTimeEqual(expected, signature.toLowerCase());
}

/** The signed source URL for one retained original, valid for 24 hours. */
export async function signedOriginalSourceUrl(originalId: string, origin: string) {
  const expires = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
  const signature = await createMediaSourceSignature(`original:${originalId}`, expires);
  const source = new URL(`/api/internal/original-source/${encodeURIComponent(originalId)}`, origin);
  source.searchParams.set("exp", String(expires));
  source.searchParams.set("sig", signature);
  return source.toString();
}

/** The signed source URL for one verified R2 master that a processing job submitted to Mux. */
export async function signedAssetSourceUrl(assetId: string, origin: string) {
  const expires = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
  const signature = await createMediaSourceSignature(`asset:${assetId}`, expires);
  const source = new URL(`/api/internal/asset-source/${encodeURIComponent(assetId)}`, origin);
  source.searchParams.set("exp", String(expires));
  source.searchParams.set("sig", signature);
  return source.toString();
}
