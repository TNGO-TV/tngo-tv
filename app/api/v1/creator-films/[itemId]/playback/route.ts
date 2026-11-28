import { getPublicCreatorPlayback } from "./eligible";
import { logError } from "../../../../../../lib/server/log";
import {
  createStreamPlaybackToken,
  streamSignedHlsUrl,
} from "../../../../../../lib/server/cloudflare-stream";
import { issueMuxPlayback } from "../../../../../../lib/server/mux-playback";
import { getD1 } from "../../../../../../db";
type Context = { params: Promise<{ itemId: string }> };
export async function GET(request: Request, context: Context) {
  const media = await getPublicCreatorPlayback((await context.params).itemId, request);
  if (media instanceof Response) return media;
  if (!media)
    return Response.json(
      { error: "CREATOR_FILM_NOT_AVAILABLE" },
      { status: 404, headers: { "cache-control": "no-store" } },
    );
  try {
    if (media.videoProvider === "mux") {
      const manifestUrl = await issueMuxPlayback(getD1(), media.assetId);
      if (!manifestUrl) throw new Error("MUX_PLAYBACK_UNAVAILABLE");
      return Response.json(
        { kind: "stream_hls", manifestUrl, mediaRevision: media.mediaRevision },
        {
          headers: {
            "cache-control": "no-store",
            "content-security-policy": "default-src 'none'",
            "referrer-policy": "no-referrer",
          },
        },
      );
    }
    const token = await createStreamPlaybackToken(media.providerAssetId);
    return Response.json(
      {
        kind: "stream_hls",
        manifestUrl: streamSignedHlsUrl(token),
        mediaRevision: media.mediaRevision,
      },
      {
        headers: {
          "cache-control": "no-store",
          "content-security-policy": "default-src 'none'",
          "referrer-policy": "no-referrer",
        },
      },
    );
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.creators.playback", error, { request, status: 503 });
    }

    return Response.json(
      { error: "CREATOR_PLAYBACK_UNAVAILABLE" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
