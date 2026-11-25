import { publishedFilm } from "../../../../../../lib/server/published-film";
import {
  createStreamPlaybackToken,
  streamSignedHlsUrl,
} from "../../../../../../lib/server/cloudflare-stream";
import { apiError } from "../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ itemId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { itemId } = await context.params;
  const media = await publishedFilm(itemId, null);
  if (!media?.providerAssetId) {
    return apiError("OFFICIAL_MEDIA_NOT_PLAYABLE", "This official-channel film is still being prepared.", 404);
  }

  try {
    const token = await createStreamPlaybackToken(media.providerAssetId);
    return Response.json(
      { kind: "stream_hls", manifestUrl: streamSignedHlsUrl(token) },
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
