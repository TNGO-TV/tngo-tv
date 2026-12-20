import { actorUserId } from "../../../../lib/server/request";
import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { studioMediaMailStatement } from "../../../../lib/server/studio-media-mail";
import { requireStudioOwner } from "../../../../lib/server/studio";
import {
  REMOVAL_REASON_REQUIRED,
  contentCheckState,
  isContentCheckOutcome,
  storedReviewStatus,
} from "../../../../lib/domain/content-check";
import {
  BrandStudioInputError,
  brandStudioError,
  readBoundedJson,
} from "../../../../lib/server/brand-studio";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const result = await getD1()
    .prepare(
      `SELECT media.id,media.title,channel.name AS channelName,
    review.note,COALESCE(review.version,0) AS version,
    CASE WHEN review.asset_id=media.archive_asset_id AND review.upload_version=upload.version THEN review.status ELSE 'pending' END AS status
    FROM official_channel_media media JOIN channels channel ON channel.id=media.channel_id AND channel.organization_id=media.organization_id
    JOIN media_uploads upload ON upload.target_media_id=media.id AND upload.asset_id=media.archive_asset_id AND upload.organization_id=media.organization_id
    LEFT JOIN studio_media_reviews review ON review.media_id=media.id AND review.organization_id=media.organization_id
    WHERE media.organization_id=? AND media.source_provider='tngo_portal' AND channel.channel_type IN ('manufacturer','business')
    AND media.inclusion_status='included_private' AND media.release_status='draft_only'
    ORDER BY media.created_at DESC,media.id LIMIT 200`,
    )
    .bind(auth.organizationId)
    .all();
  return Response.json(
    {
      items: result.results.map((item) => ({
        ...item,
        status: contentCheckState(item.status as string),
      })),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = await readBoundedJson<{
      mediaId?: unknown;
      status?: unknown;
      note?: unknown;
      version?: unknown;
    }>(request);
    if (typeof body.mediaId !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(body.mediaId))
      throw new BrandStudioInputError("MEDIA_INVALID", "Select media.");
    if (!isContentCheckOutcome(body.status))
      throw new BrandStudioInputError("REVIEW_INVALID", "Clear it or remove it as illegal.");
    const outcome = body.status;
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length > 2000 || (outcome === "removed" && !note))
      throw new BrandStudioInputError("REVIEW_NOTE_REQUIRED", REMOVAL_REASON_REQUIRED);
    if (!Number.isSafeInteger(body.version) || Number(body.version) < 0)
      throw new BrandStudioInputError("REVIEW_VERSION_REQUIRED", "Refresh this review.", 409);
    const db = getD1();
    const now = new Date().toISOString();
    const update = db
      .prepare(
        `INSERT INTO studio_media_reviews(media_id,organization_id,channel_id,asset_id,upload_version,status,note,version,reviewed_by,reviewed_at)
      SELECT media.id,media.organization_id,media.channel_id,media.archive_asset_id,upload.version,?,?,1,?,?
      FROM official_channel_media media JOIN channels channel ON channel.id=media.channel_id AND channel.organization_id=media.organization_id
      JOIN media_uploads upload ON upload.target_media_id=media.id AND upload.asset_id=media.archive_asset_id AND upload.organization_id=media.organization_id
      WHERE media.id=? AND media.organization_id=? AND media.source_provider='tngo_portal'
      AND channel.channel_type IN ('manufacturer','business') AND media.inclusion_status='included_private' AND media.release_status='draft_only'
      AND COALESCE((SELECT version FROM studio_media_reviews WHERE media_id=media.id),0)=?
      AND EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id=media.organization_id AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner'))
      ON CONFLICT(media_id) DO UPDATE SET asset_id=excluded.asset_id,upload_version=excluded.upload_version,status=excluded.status,note=excluded.note,
      version=studio_media_reviews.version+1,reviewed_by=excluded.reviewed_by,reviewed_at=excluded.reviewed_at`,
      )
      .bind(
        storedReviewStatus(outcome),
        note,
        auth.actor,
        now,
        body.mediaId,
        auth.organizationId,
        body.version,
        actorUserId(),
      );
    const results = await db.batch([
      update,
      ...(outcome === "removed"
        ? [
            studioMediaMailStatement(db, {
              id: `review:${body.mediaId}:${Number(body.version) + 1}`,
              mediaId: body.mediaId,
              event: "removed",
              note,
              at: now,
            }),
          ]
        : []),
    ]);
    if (!results[0]?.meta.changes)
      throw new BrandStudioInputError("REVIEW_CONFLICT", "Media or review changed. Refresh.", 409);
    return Response.json(
      { status: outcome, version: Number(body.version) + 1 },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.media-upload-reviews.post", error, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
