import { env } from "cloudflare:workers";

export function getMediaBucket() {
  if (!env.BUCKET) throw new Error("Cloudflare R2 binding `BUCKET` is unavailable.");
  return env.BUCKET;
}

export function getStaticAssets() {
  if (!env.ASSETS) throw new Error("Static asset binding `ASSETS` is unavailable.");
  return env.ASSETS;
}
