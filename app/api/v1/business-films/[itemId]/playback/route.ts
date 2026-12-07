import { freeMediaKey } from "../../../../../../lib/domain/free-viewing";
import { authorizeFilmPlayback, playbackResponse } from "../../../../../../lib/server/free-viewing";
import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { getPublicBusinessPlayback } from "../../../../../../lib/server/public-business-film";
import { issueMuxPlayback } from "../../../../../../lib/server/mux-playback";
export async function GET(request: Request, context: { params: Promise<{ itemId: string }> }) {
  const headers = {
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  };
  const row = await getPublicBusinessPlayback((await context.params).itemId);
  if (!row) return Response.json({ error: "FILM_NOT_AVAILABLE" }, { status: 404, headers });
  // Portrait business videos are Stories, which are for members.
  const access = await authorizeFilmPlayback(request, {
    mediaKey: freeMediaKey("business", row.id),
    durationMs: row.durationMs,
    membersOnly: row.width < row.height,
  });
  if (access.response) return access.response;
  try {
    const manifestUrl =
      row.provider === "mux"
        ? await issueMuxPlayback(getD1(), row.assetId, access.grant.limits)
        : null;
    if (!manifestUrl) throw Error("PLAYBACK_UNAVAILABLE");
    return playbackResponse(
      { kind: "stream_hls", manifestUrl, mediaRevision: row.version },
      access.grant,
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
