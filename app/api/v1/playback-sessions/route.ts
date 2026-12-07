import { getD1 } from "../../../../db";
import { logError } from "../../../../lib/server/log";
import { issueMuxPlayback, MUX_PLAYBACK_TOKEN_SECONDS } from "../../../../lib/server/mux-playback";
import { apiError, requireSameOrigin, requireViewer } from "../../../../lib/server/request";

type PlaybackRequest = { episodeId?: string };

export async function POST(request: Request) {
  const originFailure = requireSameOrigin(request);
  if (originFailure) return originFailure;
  const auth = await requireViewer(request);
  if (auth.response) return auth.response;

  let payload: PlaybackRequest;
  try {
    payload = (await request.json()) as PlaybackRequest;
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }

  const episodeId = payload.episodeId?.trim() ?? "";
  if (!episodeId || episodeId.length > 160) {
    return apiError("INVALID_EPISODE", "A valid episode identifier is required.");
  }

  const db = getD1();
  const playable = await db
    .prepare(
      `
      SELECT ma.id AS assetId
      FROM episodes e
      JOIN programmes p
        ON p.id = e.programme_id AND p.organization_id = e.organization_id
       AND p.status = 'published' AND p.rights_confirmed = 1
      JOIN channels c
        ON c.id = p.channel_id AND c.organization_id = e.organization_id
       AND c.publishing_status = 'active'
      JOIN content_revisions cr
        ON cr.id = e.published_revision_id AND cr.organization_id = e.organization_id
       AND cr.subject_type = 'episode' AND cr.subject_id = e.id
       AND cr.status = 'approved'
      JOIN media_bindings mb
        ON mb.episode_id = e.id AND mb.organization_id = e.organization_id
       AND mb.role = 'primary_video' AND mb.language = 'en' AND mb.ordinal = 0
      JOIN media_assets ma
        ON ma.id = mb.asset_id AND ma.organization_id = e.organization_id
       AND ma.status = 'ready' AND ma.video_provider = 'mux'
      WHERE e.id = ? AND e.status = 'published'
      LIMIT 1
    `,
    )
    .bind(episodeId)
    .first<{ assetId: string }>();

  if (!playable) {
    return apiError(
      "PLAYBACK_NOT_AVAILABLE",
      "This title is not published with a ready media asset.",
      404,
    );
  }

  // The signed Mux manifest is the playback credential; it expires with its token.
  const issuedAt = Date.now();
  let manifestUrl: string | null;
  try {
    manifestUrl = await issueMuxPlayback(db, playable.assetId);
  } catch (error) {
    logError("tv.playback", error, { request, status: 503 });
    manifestUrl = null;
  }
  if (!manifestUrl) {
    return apiError("PLAYBACK_UNAVAILABLE", "This title cannot be played right now.", 503);
  }
  return Response.json(
    {
      manifestUrl,
      protocol: "hls",
      heartbeatIntervalSeconds: 5,
      expiresAt: new Date(issuedAt + MUX_PLAYBACK_TOKEN_SECONDS * 1000).toISOString(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
