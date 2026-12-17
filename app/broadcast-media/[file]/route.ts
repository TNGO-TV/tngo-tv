import { logError } from "../../../lib/server/log";
import { serveR2Range } from "../../../lib/server/r2-range";
import { getMediaBucket } from "../../../lib/server/storage";

export const dynamic = "force-dynamic";

const ALLOWED_FILE = /^[a-z0-9-]+\.(mp4|webm)$/;
const CACHE_CONTROL = "public, max-age=31536000, immutable";

async function serve(
  request: Request,
  context: { params: Promise<{ file: string }> },
  includeBody: boolean,
) {
  const { file } = await context.params;
  if (!ALLOWED_FILE.test(file)) {
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  }
  try {
    const bucket = getMediaBucket();
    const mimeType = file.endsWith(".webm") ? "video/webm" : "video/mp4";
    return await serveR2Range({
      request,
      bucket,
      storageKey: `broadcast-media/${file}`,
      mimeType,
      includeBody,
      cacheControl: CACHE_CONTROL,
    });
  } catch (error) {
    logError("public.broadcast_media", error, { request, status: 503 });
    return new Response("Unavailable", { status: 503, headers: { "cache-control": "no-store" } });
  }
}

export function GET(request: Request, context: { params: Promise<{ file: string }> }) {
  return serve(request, context, true);
}

export function HEAD(request: Request, context: { params: Promise<{ file: string }> }) {
  return serve(request, context, false);
}
