import { logError } from "../../../../../lib/server/log";
import { BRAND_STILL_WIDTHS } from "../../../../../lib/domain/brand-presentation";
import { resolveBrandStill } from "../../../../../lib/server/brand-presentation";
import { muxSigningKey, signMuxPlaybackToken } from "../../../../../lib/server/mux-playback";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const url = new URL(request.url),
    width = Number(url.searchParams.get("width") || 2560);
  const unavailable = (status: number) =>
    new Response(null, { status, headers: { "cache-control": "no-store" } });
  if (!/^[a-z0-9-]{1,100}$/.test(slug) || !BRAND_STILL_WIDTHS.some((size) => size === width))
    return unavailable(400);
  const still = await resolveBrandStill(
    slug,
    url.searchParams.get("item"),
    url.searchParams.get("shape") === "portrait",
  );
  if (!still) return unavailable(404);
  if (url.searchParams.has("v") && url.searchParams.get("v") !== still.version)
    return unavailable(404);
  const key = muxSigningKey();
  if (!key) return unavailable(503);
  try {
    // Byte caching follows the live publication check above, so withdrawing an
    // item also revokes an already cached image. No signing token enters the key.
    const cache =
      typeof caches === "undefined"
        ? undefined
        : (caches as CacheStorage & { default?: Cache }).default;
    const cacheUrl = new URL(request.url);
    cacheUrl.search = new URLSearchParams({
      item: still.id,
      v: still.version,
      width: String(width),
    }).toString();
    const cached = await cache?.match(cacheUrl.toString());
    const publicHeaders = {
      "content-type": "image/webp",
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=0, must-revalidate",
      "referrer-policy": "no-referrer",
    };
    if (cached) return new Response(cached.body, { headers: publicHeaders });
    // Signed Mux options belong in JWT claims, not unsigned query parameters.
    const token = await signMuxPlaybackToken(still.playbackId, key, "t", Date.now(), {
      width,
      time: still.time,
    });
    const image = await fetch(
      `https://image.mux.com/${still.playbackId}/thumbnail.webp?token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!image.ok || !image.headers.get("content-type")?.startsWith("image/"))
      return unavailable(502);
    const response = new Response(image.body, { headers: publicHeaders });
    if (cache) {
      const copy = response.clone();
      await cache
        .put(
          cacheUrl.toString(),
          new Response(copy.body, {
            headers: { ...publicHeaders, "cache-control": "public, max-age=86400" },
          }),
        )
        .catch((error) => {
          const failure = error as { name?: string; status?: number } | null;
          if (
            !request?.signal?.aborted &&
            failure?.name !== "AbortError" &&
            !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
          ) {
            logError("public.brands.cache", error, { request });
          }
        });
    }
    return response;
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.brands.still", error, { request, status: 503 });
    }

    return unavailable(503);
  }
}
