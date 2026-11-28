import { visitorPlaybackResponse } from "../../../../../../lib/server/public-visitor";
import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { getPublicBusinessPlayback } from "../../../../../../lib/server/public-business-film";
import { issueMuxPlayback } from "../../../../../../lib/server/mux-playback";
import {
  createStreamPlaybackToken,
  streamSignedHlsUrl,
} from "../../../../../../lib/server/cloudflare-stream";
export async function GET(request: Request, context: { params: Promise<{ itemId: string }> }) {
  const denied = await visitorPlaybackResponse(request);
  if (denied) return denied;
  const headers = {
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  };
  const row = await getPublicBusinessPlayback((await context.params).itemId);
  if (!row) return Response.json({ error: "FILM_NOT_AVAILABLE" }, { status: 404, headers });
  try {
    const manifestUrl =
      row.provider === "mux"
        ? await issueMuxPlayback(getD1(), row.assetId)
        : streamSignedHlsUrl(await createStreamPlaybackToken(row.providerId));
    if (!manifestUrl) throw Error("PLAYBACK_UNAVAILABLE");
    return Response.json(
      { kind: "stream_hls", manifestUrl, mediaRevision: row.version },
      { headers },
    );
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.business.playback", error, { request, status: 503 });
    }

    return Response.json({ error: "PLAYBACK_UNAVAILABLE" }, { status: 503, headers });
  }
}
