import { freeMediaKey } from "../../../../../../lib/domain/free-viewing";
import { authorizeFilmPlayback, playbackResponse } from "../../../../../../lib/server/free-viewing";
import { getPublicCreatorPlayback } from "../../../../../../lib/server/public-creator-film";
import { logError } from "../../../../../../lib/server/log";
import { issueMuxPlayback } from "../../../../../../lib/server/mux-playback";
import { getD1 } from "../../../../../../db";
type Context = { params: Promise<{ itemId: string }> };
export async function GET(request: Request, context: Context) {
  const media = await getPublicCreatorPlayback((await context.params).itemId);
  if (!media)
    return Response.json(
      { error: "CREATOR_FILM_NOT_AVAILABLE" },
      { status: 404, headers: { "cache-control": "no-store" } },
    );
  const access = await authorizeFilmPlayback(request, {
    mediaKey: freeMediaKey("creator", (await context.params).itemId),
    durationMs: media.durationMs,
    membersOnly: media.shortForm,
  });
  if (access.response) return access.response;
  try {
    const manifestUrl =
      media.videoProvider === "mux"
        ? await issueMuxPlayback(getD1(), media.assetId, access.grant.limits)
        : null;
    if (!manifestUrl) throw new Error("MUX_PLAYBACK_UNAVAILABLE");
    return playbackResponse(
      // Marked sponsor reads: labelled for everyone, skippable for members only.
      {
        kind: "stream_hls",
        manifestUrl,
        mediaRevision: media.mediaRevision,
        sponsorReads: media.sponsorReads,
      },
      access.grant,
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
