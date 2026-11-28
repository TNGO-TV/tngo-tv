import { getD1 } from "../../db";
import { getMediaReviewChannels, type MediaReviewChannel } from "./media-review-channels";

type MediaReviewRow = Record<string, unknown>;

export type MediaReviewItem = ReturnType<typeof mediaReviewItemFromRow>;

export async function loadMediaReviewPayload(organizationId: string, mediaId?: string) {
  const channels = await getMediaReviewChannels();
  const result = await getD1()
    .prepare(
      `
      WITH latest_editorial AS (
        SELECT editorial.*
        FROM official_channel_media_editorial_versions editorial
        JOIN (
          SELECT media_id, MAX(version) AS version
          FROM official_channel_media_editorial_versions
          GROUP BY media_id
        ) latest
          ON latest.media_id = editorial.media_id AND latest.version = editorial.version
      )
      SELECT
        ocm.id,
        ocm.title AS sourceFilename,
        ocm.description AS canonicalDescription,
        ocm.collection,
        ocm.orientation,
        ocm.duration_ms AS durationMs,
        ocm.sort_order AS sortOrder,
        ocm.inclusion_status AS inclusionStatus,
        ocm.release_status AS releaseStatus,
        ocm.release_version AS releaseVersion,
        ocm.public_approved_at AS publicApprovedAt,
        ocm.automatic_publish AS automaticPublish,
        ocm.automatic_syndication AS automaticSyndication,
        channel.id AS channelId,
        channel.slug AS channelSlug,
        channel.name AS channelName,
        presentation.card_artwork_path AS presentationArtworkPath,
        presentation.channel_section AS presentationSection,
        presentation.artwork_disclosure AS presentationDisclosure,
        editorial.curated_title AS curatedTitle,
        editorial.curated_synopsis AS curatedSynopsis,
        editorial.channel_section AS editorialSection,
        editorial.display_order AS editorialDisplayOrder,
        editorial.card_artwork_path AS editorialArtworkPath,
        editorial.artwork_disclosure AS editorialArtworkDisclosure,
        editorial.status AS editorialStatus,
        editorial.version AS editorialVersion,
        editorial.created_at AS editorialUpdatedAt,
        editorial.created_by AS editorialUpdatedBy,
        editorial.approved_at AS editorialApprovedAt,
        (
          SELECT MAX(approved.version)
          FROM official_channel_media_editorial_versions approved
          WHERE approved.media_id = ocm.id AND approved.status = 'approved'
        ) AS approvedVersion,
        playback.playback_status AS playbackStatus,
        playback.source_kind AS playbackSourceKind,
        playback.version AS playbackVersion,
        ocm.archive_asset_id AS archiveAssetId,
        asset.archive_provider AS archiveProvider,
        asset.status AS assetStatus,
        asset.stream_access_policy AS streamAccessPolicy,
        upload.id AS uploadId,
        upload.status AS uploadStatus,
        upload.archive_verification_status AS archiveVerificationStatus,
        upload.archive_verified_at AS archiveVerifiedAt,
        upload.rights_owner AS rightsOwner,
        upload.rights_confirmed AS rightsConfirmed,
        upload.music_rights_status AS musicRightsStatus,
        upload.public_release_confirmed AS publicReleaseConfirmed,
        COALESCE((
          SELECT MAX(rights.declaration_version)
          FROM media_rights_declarations rights
          WHERE rights.organization_id = upload.organization_id
            AND rights.upload_id = upload.id
        ), 0) AS rightsDeclarationVersion,
        processing.id AS processingJobId,
        processing.status AS processingStatus,
        processing.last_error_code AS processingErrorCode
      FROM official_channel_media ocm
      JOIN channels channel
        ON channel.id = ocm.channel_id
       AND channel.organization_id = ocm.organization_id
      LEFT JOIN official_channel_media_presentation presentation
        ON presentation.media_id = ocm.id
      LEFT JOIN latest_editorial editorial
        ON editorial.media_id = ocm.id
      LEFT JOIN official_channel_media_playback playback
        ON playback.media_id = ocm.id
      LEFT JOIN media_uploads upload
        ON upload.id = (
          SELECT newest_upload.id
          FROM media_uploads newest_upload
          WHERE newest_upload.organization_id = ocm.organization_id
            AND newest_upload.channel_id = ocm.channel_id
            AND newest_upload.target_media_id = ocm.id
            AND newest_upload.asset_id = ocm.archive_asset_id
          ORDER BY newest_upload.created_at DESC, newest_upload.id DESC
          LIMIT 1
        )
      LEFT JOIN media_assets asset
        ON asset.id = ocm.archive_asset_id
       AND asset.organization_id = ocm.organization_id
      LEFT JOIN media_processing_jobs processing
        ON processing.id = (
          SELECT newest_job.id
          FROM media_processing_jobs newest_job
          WHERE newest_job.organization_id = ocm.organization_id
            AND newest_job.asset_id = ocm.archive_asset_id
            AND newest_job.job_type = 'adaptive_package'
          ORDER BY newest_job.created_at DESC, newest_job.id DESC
          LIMIT 1
        )
      WHERE ocm.organization_id = ?
        AND channel.slug IN (${channels.map(() => "?").join(", ")})
        AND channel.channel_type = 'manufacturer'
        AND channel.verification_status = 'verified'
        AND channel.publishing_status = 'active'
        AND ocm.media_kind = 'video'
        AND ocm.inclusion_status IN ('included_private', 'included_public')
        AND ocm.automatic_publish = 0
        AND ocm.automatic_syndication = 0
        AND (? IS NULL OR ocm.id = ?)
      ORDER BY channel.name ASC, COALESCE(editorial.display_order, ocm.sort_order) ASC, ocm.title ASC
      LIMIT 250
    `,
    )
    .bind(
      organizationId,
      ...channels.map((channel) => channel.slug),
      mediaId ?? null,
      mediaId ?? null,
    )
    .all<MediaReviewRow>();

  const items = result.results
    .map((row) => mediaReviewItemFromRow(row, channels))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return {
    channels: channels.map((channel) => ({
      id: channel.id,
      slug: channel.slug,
      name: channel.name,
      disclosure: channel.officialChannelDisclosure,
      logo: {
        path: channel.logo.compact,
        alt: channel.logo.alt,
        surface: channel.logo.surface,
      },
      sectionOptions: channel.sectionOptions,
      artworkOptions: channel.artworkOptions,
    })),
    counts: {
      videos: items.length,
      approved: items.filter((item) => item.editorial.status === "approved").length,
      drafts: items.filter((item) => item.editorial.status === "draft").length,
      unedited: items.filter((item) => item.editorial.status === "unedited").length,
      playable: items.filter(mediaReviewItemIsPlayable).length,
      awaitingArchive: items.filter(
        (item) => !item.archive.assetId || item.archive.verificationStatus !== "verified",
      ).length,
    },
    items,
  };
}

function mediaReviewItemFromRow(row: MediaReviewRow, channels: MediaReviewChannel[]) {
  const slug = String(row.channelSlug ?? "");
  const channel = channels.find((channel) => channel.slug === slug);
  if (!channel) return null;
  const editorialVersion = integer(row.editorialVersion, 0);
  const presentationArtwork = String(row.presentationArtworkPath ?? "");
  const editorialArtwork = String(row.editorialArtworkPath ?? "");
  const allowedArtwork = (path: string) =>
    channel.artworkOptions.some((option) => option.path === path);
  const cardArtworkPath = allowedArtwork(editorialArtwork)
    ? editorialArtwork
    : allowedArtwork(presentationArtwork)
      ? presentationArtwork
      : channel.artworkOptions[0].path;
  const latestStatus =
    row.editorialStatus === "approved" || row.editorialStatus === "draft"
      ? row.editorialStatus
      : "unedited";

  return {
    id: String(row.id),
    channel: {
      id: String(row.channelId),
      slug,
      name: String(row.channelName),
    },
    source: {
      filename: safeFilename(row.sourceFilename),
    },
    media: {
      collection: cleanText(row.collection, "Official channel", 120),
      orientation: orientation(row.orientation),
      durationMs:
        row.durationMs === null || row.durationMs === undefined ? null : integer(row.durationMs, 0),
    },
    release: {
      inclusionStatus: String(row.inclusionStatus),
      releaseStatus: String(row.releaseStatus),
      version: integer(row.releaseVersion, 1),
      publicApprovedAt: optionalText(row.publicApprovedAt),
      automaticPublish: false as const,
      automaticSyndication: false as const,
    },
    editorial: {
      curatedTitle: editorialVersion
        ? cleanText(row.curatedTitle, "Official film", 160)
        : publicTitle(row.sourceFilename),
      curatedSynopsis: editorialVersion
        ? cleanMultilineText(row.curatedSynopsis, 4000)
        : cleanMultilineText(row.canonicalDescription, 4000),
      channelSection: editorialVersion
        ? cleanText(row.editorialSection, channel.sectionOptions[0], 80)
        : cleanText(row.presentationSection ?? row.collection, channel.sectionOptions[0], 80),
      displayOrder: editorialVersion
        ? integer(row.editorialDisplayOrder, 0)
        : integer(row.sortOrder, 0),
      cardArtworkPath,
      artworkDisclosure: editorialVersion
        ? cleanText(row.editorialArtworkDisclosure, "Brand-supplied channel artwork", 160)
        : cleanText(row.presentationDisclosure, "Brand-supplied channel artwork", 160),
      status: latestStatus,
      version: editorialVersion,
      approvedVersion: integer(row.approvedVersion, 0),
      updatedAt: optionalText(row.editorialUpdatedAt),
      updatedBy: optionalText(row.editorialUpdatedBy),
      approvedAt: optionalText(row.editorialApprovedAt),
    },
    playback: {
      status: optionalText(row.playbackStatus),
      sourceKind: optionalText(row.playbackSourceKind),
      version: integer(row.playbackVersion, 0),
    },
    archive: {
      assetId: optionalText(row.archiveAssetId),
      provider: optionalText(row.archiveProvider),
      status: optionalText(row.assetStatus ?? row.uploadStatus),
      verificationStatus: optionalText(row.archiveVerificationStatus),
      verifiedAt: optionalText(row.archiveVerifiedAt),
    },
    stream: {
      assetStatus: optionalText(row.assetStatus),
      jobStatus: optionalText(row.processingStatus),
      accessPolicy: optionalText(row.streamAccessPolicy),
      errorCode: optionalText(row.processingErrorCode),
    },
    rights: {
      uploadId: optionalText(row.uploadId),
      owner: optionalText(row.rightsOwner),
      confirmed: Boolean(row.rightsConfirmed),
      musicStatus: optionalText(row.musicRightsStatus),
      publicReleaseConfirmed: Boolean(row.publicReleaseConfirmed),
      declarationVersion: integer(row.rightsDeclarationVersion, 0),
    },
    processingJobId: optionalText(row.processingJobId),
  };
}

export function mediaReviewItemIsPlayable(
  item: NonNullable<ReturnType<typeof mediaReviewItemFromRow>>,
) {
  return (
    (item.playback.status === "stream_ready" &&
      item.playback.sourceKind === "cloudflare_stream" &&
      item.stream.assetStatus === "ready" &&
      item.stream.accessPolicy === "signed_required") ||
    (item.playback.status === "public_preview_ready" &&
      item.playback.sourceKind === "public_site_asset")
  );
}

export function publicTitle(value: unknown) {
  const title = cleanText(value, "", 240)
    .replace(/\.(?:mp4|mov|m4v|webm|mkv)$/i, "")
    .replace(/(?:^|\s)(?:reel spec|final|draft \d+|v\d+)(?:\s|$)/gi, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return title.slice(0, 160) || "Official film";
}

function safeFilename(value: unknown) {
  const filename = cleanText(value, "Official film", 260).split(/[\\/]/).pop() ?? "Official film";
  return filename.slice(0, 260);
}

function cleanText(value: unknown, fallback: string, maximum: number) {
  if (typeof value !== "string") return fallback;
  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized.slice(0, maximum) || fallback;
}

function cleanMultilineText(value: unknown, maximum: number) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, maximum);
}

function optionalText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function integer(value: unknown, fallback: number) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

function orientation(value: unknown) {
  return new Set(["portrait", "landscape", "square"]).has(String(value))
    ? (String(value) as "portrait" | "landscape" | "square")
    : ("unknown" as const);
}
