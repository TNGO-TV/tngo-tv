import { visitorPlaybackResponse } from "../../../../lib/server/public-visitor";
import { getD1 } from "../../../../db";
import { randomToken, sha256Hex } from "../../../../lib/server/crypto";
import { apiError, requireSameOrigin, requireViewer } from "../../../../lib/server/request";

type PlaybackRequest = { episodeId?: string };

export async function POST(request: Request) {
  const originFailure = requireSameOrigin(request);
  if (originFailure) return originFailure;
  const denied = await visitorPlaybackResponse(request);
  if (denied) return denied;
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
      SELECT e.id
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
       AND ma.status = 'ready'
      WHERE e.id = ? AND e.status = 'published'
      LIMIT 1
    `,
    )
    .bind(episodeId)
    .first<{ id: string }>();

  if (!playable) {
    return apiError(
      "PLAYBACK_NOT_AVAILABLE",
      "This title is not published with a ready media asset.",
      404,
    );
  }

  const sessionId = `playback_${crypto.randomUUID()}`;
  const sessionToken = randomToken(32);
  const tokenHash = await sha256Hex(sessionToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);

  await db
    .prepare(
      `
      INSERT INTO playback_sessions
        (id, user_email, device_id, episode_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    )
    .bind(
      sessionId,
      auth.principal.userEmail,
      auth.principal.deviceId,
      episodeId,
      tokenHash,
      expiresAt.toISOString(),
      now.toISOString(),
    )
    .run();

  const origin = new URL(request.url).origin;
  return Response.json(
    {
      sessionId,
      manifestUrl: `${origin}/api/v1/playback/content/${encodeURIComponent(episodeId)}?session=${encodeURIComponent(sessionToken)}`,
      protocol: "mp4",
      drm: null,
      captions: [
        {
          language: "en",
          label: "English",
          url: `${origin}/tngo-system-test.vtt`,
        },
      ],
      heartbeatIntervalSeconds: 5,
      expiresAt: expiresAt.toISOString(),
    },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}
