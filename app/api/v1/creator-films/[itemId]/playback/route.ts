import { getPublicCreatorPlayback } from "../../../../../../lib/server/public-creator-film";
import {
  createStreamPlaybackToken,
  streamSignedHlsUrl,
} from "../../../../../../lib/server/cloudflare-stream";
import { issueMuxPlayback } from "../../../../../../lib/server/mux-playback";
import { getD1 } from "../../../../../../db";
type Context = { params: Promise<{ itemId: string }> };
export async function GET(_request: Request, context: Context) {
  const media = await getPublicCreatorPlayback((await context.params).itemId);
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
  } catch {
    return Response.json(
      { error: "CREATOR_PLAYBACK_UNAVAILABLE" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
