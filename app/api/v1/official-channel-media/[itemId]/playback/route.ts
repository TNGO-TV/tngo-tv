import { publishedFilm } from "../../../../../../lib/server/published-film";
import { getD1 } from "../../../../../../db";
import {
  createStreamPlaybackToken,
  streamSignedHlsUrl,
} from "../../../../../../lib/server/cloudflare-stream";
import { issueMuxPlayback } from "../../../../../../lib/server/mux-playback";
import { apiError } from "../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ itemId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { itemId } = await context.params;
  const media = await publishedFilm(itemId, null);
  if (!media?.providerAssetId) {
    return apiError("OFFICIAL_MEDIA_NOT_PLAYABLE", "This official-channel film is still being prepared.", 404);
  }

  try {
    let manifestUrl: string;
    if (media.videoProvider === "mux") {
      const mux = await issueMuxPlayback(getD1(), media.assetId);
      if (!mux) throw new Error("MUX_PLAYBACK_UNAVAILABLE");
      manifestUrl = mux;
    } else {
      const token = await createStreamPlaybackToken(media.providerAssetId);
      manifestUrl = streamSignedHlsUrl(token);
    }
    return Response.json(
      { kind: "stream_hls", manifestUrl },
      {
        headers: {
          "cache-control": "no-store",
          "content-security-policy": "default-src 'none'",
          "referrer-policy": "no-referrer",
        },
      },
    );
  } catch {
    return apiError("OFFICIAL_MEDIA_PLAYBACK_UNAVAILABLE", "This official-channel film is temporarily unavailable.", 503);
  }
}
