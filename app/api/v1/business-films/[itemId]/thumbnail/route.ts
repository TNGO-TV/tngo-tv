import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { getPublicBusinessPlayback } from "../../../../../../lib/server/public-business-film";
import {
  muxPlaybackIdFor,
  muxSigningKey,
  signMuxPlaybackToken,
} from "../../../../../../lib/server/mux-playback";
import {
  createStreamPlaybackToken,
  streamSignedHlsUrl,
} from "../../../../../../lib/server/cloudflare-stream";
export async function GET(request: Request, context: { params: Promise<{ itemId: string }> }) {
  const headers = {
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  };
  try {
    const row = await getPublicBusinessPlayback((await context.params).itemId);
    if (!row || new URL(request.url).searchParams.get("v") !== row.version)
      return new Response(null, { status: 404, headers });
    let url: string;
    if (row.provider === "mux") {
      const id = await muxPlaybackIdFor(getD1(), row.assetId),
        key = muxSigningKey();
      if (!id || !key) return new Response(null, { status: 503, headers });
      url = `https://image.mux.com/${id}/thumbnail.webp?token=${encodeURIComponent(await signMuxPlaybackToken(id, key, "t", Date.now(), { width: 1280, fit_mode: "preserve" }, 120))}`;
    } else {
      const token = await createStreamPlaybackToken(row.providerId);
      url = streamSignedHlsUrl(token).replace(
        "/manifest/video.m3u8",
        `/thumbnails/thumbnail.jpg?width=1280&height=${Math.round((1280 * row.height) / row.width)}&fit=clip`,
      );
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/"))
      return new Response(null, { status: 502, headers });
    return new Response(response.body, {
      headers: { ...headers, "content-type": response.headers.get("content-type")! },
    });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.business.thumbnail", error, { request, status: 503 });
    }

    return new Response(null, { status: 503, headers });
  }
}
