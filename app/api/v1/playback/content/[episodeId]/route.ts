import { visitorPlaybackResponse } from "../../../../../../lib/server/public-visitor";
import { getD1 } from "../../../../../../db";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError } from "../../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../../lib/server/storage";

type RouteContext = { params: Promise<{ episodeId: string }> };
type ByteRange = { offset: number; length: number; end: number };

function parseRange(value: string | null, size: number): ByteRange | null | "invalid" {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match) return "invalid";

  const [, startText, endText] = match;
  if (!startText && !endText) return "invalid";

  if (!startText) {
    const suffixLength = Number(endText);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return "invalid";
    const length = Math.min(suffixLength, size);
    return { offset: size - length, length, end: size - 1 };
  }

  const offset = Number(startText);
  const requestedEnd = endText ? Number(endText) : size - 1;
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(requestedEnd) ||
    offset < 0 ||
    offset >= size ||
    requestedEnd < offset
  ) {
    return "invalid";
  }

  const end = Math.min(requestedEnd, size - 1);
  return { offset, length: end - offset + 1, end };
}

async function serveMedia(request: Request, context: RouteContext, includeBody: boolean) {
  const denied = await visitorPlaybackResponse(request);
  if (denied) return denied;
  const { episodeId } = await context.params;
  const sessionToken = new URL(request.url).searchParams.get("session") ?? "";
  if (!episodeId || !sessionToken || sessionToken.length > 100) {
    return apiError("INVALID_PLAYBACK_SESSION", "A valid playback session is required.", 401);
  }

  const tokenHash = await sha256Hex(sessionToken);
  const now = new Date().toISOString();
  const media = await getD1()
    .prepare(
      `
      SELECT ma.storage_key AS storageKey, ma.mime_type AS mimeType
      FROM playback_sessions ps
      JOIN episodes e ON e.id = ps.episode_id AND e.status = 'published'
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
      WHERE ps.token_hash = ? AND ps.episode_id = ?
        AND ps.expires_at > ? AND ps.revoked_at IS NULL
      LIMIT 1
    `,
    )
    .bind(tokenHash, episodeId, now)
    .first<{ storageKey: string | null; mimeType: string }>();

  if (!media?.storageKey) {
    return apiError(
      "PLAYBACK_SESSION_EXPIRED",
      "The playback session is invalid, expired or no longer playable.",
      401,
    );
  }

  const bucket = getMediaBucket();
  const head = await bucket.head(media.storageKey);
  if (!head) return apiError("MEDIA_NOT_FOUND", "The archived media object was not found.", 404);

  const range = parseRange(request.headers.get("range"), head.size);
  if (range === "invalid") {
    return new Response(null, {
      status: 416,
      headers: {
        "accept-ranges": "bytes",
        "content-range": `bytes */${head.size}`,
        "cache-control": "private, no-store",
      },
    });
  }

  const headers = new Headers({
    "accept-ranges": "bytes",
    "cache-control": "private, no-store",
    "content-type": media.mimeType || "video/mp4",
    "content-length": String(range?.length ?? head.size),
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  });
  if (head.httpEtag) headers.set("etag", head.httpEtag);
  if (range) headers.set("content-range", `bytes ${range.offset}-${range.end}/${head.size}`);

  if (!includeBody) return new Response(null, { status: range ? 206 : 200, headers });

  const object = range
    ? await bucket.get(media.storageKey, { range: { offset: range.offset, length: range.length } })
    : await bucket.get(media.storageKey);
  if (!object) return apiError("MEDIA_NOT_FOUND", "The archived media object was not found.", 404);

  return new Response(object.body, { status: range ? 206 : 200, headers });
}

export function GET(request: Request, context: RouteContext) {
  return serveMedia(request, context, true);
}

export function HEAD(request: Request, context: RouteContext) {
  return serveMedia(request, context, false);
}
