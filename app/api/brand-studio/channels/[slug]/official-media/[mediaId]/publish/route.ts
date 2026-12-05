import { logError } from "../../../../../../../../lib/server/log";
import { studioPublicationStatements } from "../../../../../../../../lib/server/studio-publication-projection";
import { videoUploadProblem } from "../../../../../../../../lib/domain/upload-standard";
import { isVettedBusiness } from "../../../../../../../../lib/domain/vetted-publish";
import { getD1 } from "../../../../../../../../db";
import { studioMediaMailStatement } from "../../../../../../../../lib/server/studio-media-mail";
import {
  BrandStudioInputError,
  brandStudioError,
  requireBrandChannel,
} from "../../../../../../../../lib/server/brand-studio";

type PublishRow = {
  reviewAllowed: number;
  orientation: string | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  releaseStatus: string;
  inclusionStatus: string;
  automaticPublish: number;
  automaticSyndication: number;
  rightsConfirmed: number | null;
  publicReleaseConfirmed: number | null;
  musicRightsStatus: string | null;
  playbackStatus: string | null;
  assetStatus: string | null;
};

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string; mediaId: string }> },
) {
  try {
    const { slug, mediaId } = await context.params;
    const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
    if (auth.response) return auth.response;
    if (!isVettedBusiness(auth.channel)) {
      throw new BrandStudioInputError(
        "REVIEW_STILL_REQUIRED",
        "This channel still waits for TNGO review. Academy course videos always do.",
        403,
      );
    }
    let payload: { action?: string };
    try {
      payload = (await request.json()) as { action?: string };
    } catch {
      throw new BrandStudioInputError("INVALID_JSON", "The request body must be valid JSON.");
    }
    const action =
      payload.action === "takedown" ? "takedown" : payload.action === "publish" ? "publish" : "";
    if (!action)
      throw new BrandStudioInputError("INVALID_RELEASE_ACTION", "Choose publish or takedown.");
    const row = await getD1()
      .prepare(
        `
      SELECT ocm.orientation, metadata.width AS width, metadata.height AS height, metadata.duration_ms AS durationMs,
             ocm.release_status AS releaseStatus, ocm.inclusion_status AS inclusionStatus,
             ocm.automatic_publish AS automaticPublish, ocm.automatic_syndication AS automaticSyndication,
             mu.rights_confirmed AS rightsConfirmed, mu.public_release_confirmed AS publicReleaseConfirmed,
             mu.music_rights_status AS musicRightsStatus, playback.playback_status AS playbackStatus,
             ma.status AS assetStatus,
             CASE WHEN EXISTS(SELECT 1 FROM channels c WHERE c.id=ocm.channel_id AND c.organization_id=ocm.organization_id AND c.trusted_publisher=1)
               OR EXISTS(SELECT 1 FROM studio_media_reviews review WHERE review.media_id=ocm.id AND review.organization_id=ocm.organization_id
                 AND review.channel_id=ocm.channel_id AND review.asset_id=ocm.archive_asset_id AND review.upload_version=mu.version AND review.status='approved')
               THEN 1 ELSE 0 END AS reviewAllowed
      FROM official_channel_media ocm
      LEFT JOIN media_uploads mu ON mu.target_media_id = ocm.id AND mu.organization_id = ocm.organization_id AND mu.asset_id = ocm.archive_asset_id
      LEFT JOIN media_assets ma ON ma.id = ocm.archive_asset_id AND ma.organization_id = ocm.organization_id
      LEFT JOIN media_asset_video_metadata metadata
        ON metadata.asset_id = ma.id AND metadata.organization_id = ma.organization_id
       AND metadata.provider_asset_id = ma.provider_asset_id
      LEFT JOIN official_channel_media_playback playback ON playback.media_id = ocm.id
      WHERE ocm.id = ? AND ocm.organization_id = 'org_tngo' AND ocm.channel_id = ? AND ocm.media_kind = 'video'
      LIMIT 1
    `,
      )
      .bind(mediaId, auth.channel.id)
      .first<PublishRow>();
    if (!row || row.automaticPublish || row.automaticSyndication) {
      throw new BrandStudioInputError(
        "OFFICIAL_MEDIA_NOT_FOUND",
        "That film was not found on this channel.",
        404,
      );
    }
    const now = new Date().toISOString();
    if (action === "takedown") {
      const takenDown = await getD1()
        .prepare(
          `
        UPDATE official_channel_media
        SET inclusion_status = 'included_private', release_status = 'draft_only',
            public_approved_at = NULL, public_approved_by = NULL, updated_at = ?
        WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
          AND automatic_publish = 0 AND automatic_syndication = 0
          AND release_status = 'public_preview'
      `,
        )
        .bind(now, mediaId, auth.channel.id)
        .run();
      if (!takenDown.meta.changes)
        throw new BrandStudioInputError(
          "TAKEDOWN_NOT_LIVE",
          "Only a live film can be taken down.",
          409,
        );
      return Response.json(
        { id: mediaId, status: "draft_only" },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    if (
      !row.rightsConfirmed ||
      !row.publicReleaseConfirmed ||
      !new Set(["none", "owned", "licensed"]).has(row.musicRightsStatus ?? "")
    ) {
      throw new BrandStudioInputError(
        "RIGHTS_TICK_REQUIRED",
        "Tick the rights box, confirm music rights, and confirm this version may go public.",
        409,
      );
    }
    if (!row.reviewAllowed)
      throw new BrandStudioInputError(
        "REVIEW_STILL_REQUIRED",
        "Submit this upload for review.",
        409,
      );
    if (row.assetStatus !== "ready" || row.playbackStatus !== "stream_ready") {
      throw new BrandStudioInputError(
        "PUBLIC_PLAYBACK_NOT_READY",
        "Playback is still being prepared. Publish again when it is ready.",
        409,
      );
    }
    // Measured by the video provider and stored against this provider asset. The width, height and runtime saved from the browser are not used.
    const formatProblem = videoUploadProblem(
      row.width,
      row.height,
      row.durationMs == null ? null : row.durationMs / 1000,
      row.orientation,
    );
    if (formatProblem) throw new BrandStudioInputError("UPLOAD_STANDARD_REJECTED", formatProblem);
    const db = getD1();
    const publish = db
      .prepare(
        `
      UPDATE official_channel_media
      SET inclusion_status = 'included_public', release_status = 'public_preview',
          public_approved_at = ?, public_approved_by = ?, updated_at = ?
      WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
        AND automatic_publish = 0 AND automatic_syndication = 0
        AND inclusion_status = 'included_private' AND release_status = 'draft_only'
        AND EXISTS(SELECT 1 FROM media_uploads current_upload JOIN media_assets current_asset
          ON current_asset.id=current_upload.asset_id AND current_asset.organization_id=current_upload.organization_id
          JOIN media_asset_video_metadata current_metadata ON current_metadata.asset_id=current_asset.id AND current_metadata.organization_id=current_asset.organization_id AND current_metadata.provider_asset_id=current_asset.provider_asset_id
          WHERE current_upload.target_media_id=official_channel_media.id AND current_upload.organization_id=official_channel_media.organization_id
          AND current_upload.asset_id=official_channel_media.archive_asset_id AND current_upload.rights_confirmed=1 AND current_upload.public_release_confirmed=1
          AND current_upload.music_rights_status IN ('none','owned','licensed') AND current_asset.status='ready'
          AND current_metadata.width=? AND current_metadata.height=? AND current_metadata.duration_ms=?)
        AND (EXISTS(SELECT 1 FROM channels c WHERE c.id=official_channel_media.channel_id AND c.organization_id=official_channel_media.organization_id AND c.trusted_publisher=1)
          OR EXISTS(SELECT 1 FROM studio_media_reviews review JOIN media_uploads upload ON upload.target_media_id=review.media_id
            AND upload.organization_id=review.organization_id AND upload.asset_id=review.asset_id AND upload.version=review.upload_version
            WHERE review.media_id=official_channel_media.id AND review.organization_id=official_channel_media.organization_id
            AND review.channel_id=official_channel_media.channel_id AND review.asset_id=official_channel_media.archive_asset_id AND review.status='approved'))
    `,
      )
      .bind(
        now,
        auth.principal.actor,
        now,
        mediaId,
        auth.channel.id,
        row.width,
        row.height,
        row.durationMs,
      );
    const results = await db.batch([
      publish,
      studioMediaMailStatement(db, {
        id: `published:${mediaId}:${now}`,
        mediaId,
        event: "published",
        note: "",
        at: now,
      }),
      ...(await studioPublicationStatements(db, auth.channel, mediaId, auth.principal.actor, now)),
    ]);
    if (!results[0]?.meta.changes)
      throw new BrandStudioInputError(
        "ALREADY_PUBLISHED",
        "This film is already live or it changed. Refresh and try again.",
        409,
      );
    return Response.json(
      { id: mediaId, status: "public_preview" },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("studio.official-media.publish-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
