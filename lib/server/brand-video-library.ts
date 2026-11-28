import { getD1 } from "../../db";
import { getBrandCapabilities } from "./brand-capabilities";
import { BrandStudioInputError, channelAuditStatement, type BrandStudioRole } from "./brand-studio";
import type { BrandVideoCategory } from "../domain/brand-video-library";
export type { BrandVideoCategory } from "../domain/brand-video-library";

import type { BrandVideoFormat } from "../domain/short-form-video";
export type BrandVideoDetails = {
  videoFormat: BrandVideoFormat;
  shortFormEligible: boolean;
  category: BrandVideoCategory;
  version: number;
  showOnChannel: boolean;
  selectedAt: string | null;
};
type DetailsRow = Omit<BrandVideoDetails, "showOnChannel" | "shortFormEligible"> & {
  mediaId: string;
  showOnChannel: number;
  shortFormEligible: number;
};
const categories = new Set<string>(["instructional", "product", "brand_story", "general"]);
const bucket = (category: BrandVideoCategory, format: BrandVideoFormat = "standard") =>
  format === "short_form"
    ? "short_form"
    : category === "instructional"
      ? "instructional"
      : category === "product"
        ? "product"
        : "featured";
const eligible = `EXISTS (
  SELECT 1 FROM media_assets asset JOIN media_asset_video_metadata metadata
    ON metadata.asset_id=asset.id AND metadata.organization_id=asset.organization_id
      AND metadata.provider_asset_id=asset.provider_asset_id
  WHERE asset.id=media.archive_asset_id AND asset.organization_id=media.organization_id
    AND asset.status='ready' AND asset.video_provider IN ('cloudflare_stream','mux')
    AND asset.stream_access_policy='signed_required'
    AND metadata.width>0 AND metadata.height>0 AND metadata.width*16=metadata.height*9
    AND metadata.duration_ms>0 AND metadata.duration_ms<=180000
)`;

// Selecting an existing release is not permission to publish a draft or to bypass playback rights.
const selectable = `EXISTS (
  SELECT 1 FROM official_channel_media media
  JOIN channels channel ON channel.id=media.channel_id AND channel.organization_id=media.organization_id
  JOIN official_channel_media_playback playback ON playback.media_id=media.id
  WHERE media.id=? AND media.channel_id=? AND media.organization_id='org_tngo' AND media.media_kind='video'
    AND channel.channel_type='manufacturer' AND channel.verification_status='verified' AND channel.publishing_status='active'
    AND EXISTS (SELECT 1 FROM channel_studio_workspaces workspace WHERE workspace.channel_id=channel.id AND workspace.organization_id=channel.organization_id AND workspace.status='active')
    AND media.inclusion_status='included_public' AND media.release_status='public_preview'
    AND media.public_approved_at IS NOT NULL AND media.automatic_publish=0 AND media.automatic_syndication=0
    AND (
      (playback.playback_status='public_preview_ready' AND playback.source_kind='public_site_asset' AND playback.preview_path LIKE '/%')
      OR (playback.playback_status='stream_ready' AND playback.source_kind IN ('cloudflare_stream','mux') AND EXISTS (
        SELECT 1 FROM media_assets asset JOIN media_uploads upload
          ON upload.asset_id=asset.id AND upload.organization_id=asset.organization_id
          AND upload.channel_id=media.channel_id AND upload.target_media_id=media.id
        WHERE asset.id=media.archive_asset_id AND asset.organization_id=media.organization_id
          AND asset.status='ready' AND asset.video_provider IN ('cloudflare_stream','mux')
          AND asset.stream_access_policy='signed_required' AND asset.provider_asset_id IS NOT NULL
          AND upload.rights_confirmed=1 AND upload.public_release_confirmed=1
          AND upload.music_rights_status IN ('none','owned','licensed')
      ))
    )
)`;

/** Server-owned alias only; mirrors the public short-form watch prerequisites. */
export function shortFormPublicationReadySql(mediaAlias: string) {
  if (!/^[a-z_]+$/.test(mediaAlias)) throw new Error("Invalid internal media alias");
  const whitespace = [
    ...Array.from({ length: 31 }, (_, index) => `char(${index + 1})`),
    "char(127)",
    "' '",
  ].join("||");
  return `EXISTS (SELECT 1 FROM official_channel_media_editorial_versions editorial
    WHERE editorial.media_id=${mediaAlias}.id AND editorial.status='approved'
      AND editorial.version=(SELECT MAX(current.version) FROM official_channel_media_editorial_versions current
        WHERE current.media_id=${mediaAlias}.id AND current.status='approved')
      AND length(trim(editorial.curated_title, ${whitespace}))>0)
    AND EXISTS (SELECT 1 FROM channel_relationship_disclosures disclosure
      WHERE disclosure.channel_id=${mediaAlias}.channel_id AND disclosure.organization_id=${mediaAlias}.organization_id
        AND disclosure.disclosure_kind='official_channel_authorship' AND disclosure.status='active'
        AND disclosure.version=(SELECT MAX(current.version) FROM channel_relationship_disclosures current
          WHERE current.channel_id=disclosure.channel_id AND current.organization_id=disclosure.organization_id
            AND current.disclosure_kind='official_channel_authorship' AND current.status='active')
        AND length(trim(disclosure.disclosure_text, ${whitespace}))>0)
    AND EXISTS (SELECT 1 FROM official_channel_media_playback playback
      WHERE playback.media_id=${mediaAlias}.id AND playback.playback_status='stream_ready'
        AND playback.source_kind IN ('cloudflare_stream','mux'))`;
}
const shortFormSelectable = `${selectable} AND EXISTS (SELECT 1 FROM official_channel_media media
  WHERE media.id=? AND media.channel_id=? AND media.organization_id='org_tngo'
    AND ${eligible} AND ${shortFormPublicationReadySql("media")})`;

export async function getCategoryMap(
  channelId: string,
): Promise<Record<string, BrandVideoDetails>> {
  const rows = await getD1()
    .prepare(
      `
    SELECT details.media_id AS mediaId, details.category, details.version, details.video_format AS videoFormat,
      CASE WHEN ${eligible} THEN 1 ELSE 0 END AS shortFormEligible,
      details.show_on_channel AS showOnChannel, details.selected_at AS selectedAt
    FROM official_channel_video_details details
    JOIN official_channel_media media ON media.id=details.media_id
      AND media.organization_id=details.organization_id AND media.channel_id=details.channel_id
    WHERE details.organization_id='org_tngo' AND details.channel_id=? AND media.media_kind='video'
  `,
    )
    .bind(channelId)
    .all<DetailsRow>();
  return Object.fromEntries(
    rows.results.map(
      ({
        mediaId,
        category,
        version,
        showOnChannel,
        selectedAt,
        videoFormat,
        shortFormEligible,
      }) => [
        mediaId,
        {
          category,
          version,
          showOnChannel: showOnChannel === 1,
          selectedAt,
          videoFormat,
          shortFormEligible: shortFormEligible === 1,
        },
      ],
    ),
  );
}

export async function getVideoDetails(channelId: string, mediaId: string) {
  const row = await getD1()
    .prepare(
      `
    SELECT media.id AS mediaId, COALESCE(details.category,'general') AS category,
      COALESCE(details.video_format,'standard') AS videoFormat,
      CASE WHEN ${eligible} THEN 1 ELSE 0 END AS shortFormEligible,
      COALESCE(details.version,0) AS version, COALESCE(details.show_on_channel,0) AS showOnChannel,
      details.selected_at AS selectedAt, CASE WHEN ${selectable} THEN 1 ELSE 0 END AS standardSelectionReady,
      CASE WHEN ${shortFormSelectable} THEN 1 ELSE 0 END AS shortFormSelectionReady
    FROM official_channel_media media
    LEFT JOIN official_channel_video_details details ON details.media_id=media.id
      AND details.organization_id=media.organization_id AND details.channel_id=media.channel_id
    WHERE media.id=? AND media.organization_id='org_tngo' AND media.channel_id=? AND media.media_kind='video'
  `,
    )
    .bind(mediaId, channelId, mediaId, channelId, mediaId, channelId, mediaId, channelId)
    .first<DetailsRow & { standardSelectionReady: number; shortFormSelectionReady: number }>();
  if (!row)
    throw new BrandStudioInputError(
      "VIDEO_NOT_FOUND",
      "This video is outside the channel or is unavailable.",
      404,
    );
  return {
    ...row,
    shortFormEligible: row.shortFormEligible === 1,
    showOnChannel: row.showOnChannel === 1,
    standardSelectionReady: row.standardSelectionReady === 1,
    shortFormSelectionReady: row.shortFormSelectionReady === 1,
    selectionReady:
      (row.videoFormat === "short_form"
        ? row.shortFormSelectionReady
        : row.standardSelectionReady) === 1,
  };
}

export async function saveCategory(
  channelId: string,
  mediaId: string,
  actor: string,
  request: Request,
  input: {
    expectedVersion: number;
    category: BrandVideoCategory;
    showOnChannel?: boolean;
    videoFormat?: BrandVideoFormat;
  },
  actorRole: BrandStudioRole = "brand_editor",
) {
  if (!input || !categories.has(input.category))
    throw new BrandStudioInputError("VIDEO_CATEGORY_INVALID", "Choose a video category.");
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0) {
    throw new BrandStudioInputError(
      "VIDEO_VERSION_REQUIRED",
      "Refresh this video before saving.",
      409,
    );
  }
  if (input.showOnChannel !== undefined && typeof input.showOnChannel !== "boolean") {
    throw new BrandStudioInputError(
      "VIDEO_SELECTION_INVALID",
      "Choose whether this video appears on the channel.",
    );
  }
  if (
    input.videoFormat !== undefined &&
    !new Set(["standard", "short_form"]).has(input.videoFormat)
  ) {
    throw new BrandStudioInputError("VIDEO_FORMAT_INVALID", "Choose a valid video format.");
  }
  const db = getD1();
  const media = await db
    .prepare(
      `SELECT id FROM official_channel_media
    WHERE id=? AND organization_id='org_tngo' AND channel_id=? AND media_kind='video' LIMIT 1
  `,
    )
    .bind(mediaId, channelId)
    .first<{ id: string }>();
  if (!media)
    throw new BrandStudioInputError(
      "VIDEO_NOT_FOUND",
      "This video is outside the channel or is unavailable.",
      404,
    );
  const rows = (
    await db
      .prepare(
        `SELECT media_id AS mediaId, category, version, video_format AS videoFormat,
      show_on_channel AS showOnChannel, selected_at AS selectedAt
    FROM official_channel_video_details WHERE organization_id='org_tngo' AND channel_id=?
      AND (media_id=? OR show_on_channel=1)
  `,
      )
      .bind(channelId, mediaId)
      .all<DetailsRow>()
  ).results;
  const previous = rows.find((row) => row.mediaId === mediaId);
  const { expectedVersion, category } = input;
  const videoFormat = input.videoFormat ?? previous?.videoFormat ?? "standard";
  const formatEligible =
    videoFormat !== "short_form" ||
    Boolean(
      await db
        .prepare(
          `SELECT 1 FROM official_channel_media media
    WHERE media.id=? AND media.organization_id='org_tngo' AND media.channel_id=? AND ${eligible}`,
        )
        .bind(mediaId, channelId)
        .first(),
    );
  if (!formatEligible)
    throw new BrandStudioInputError(
      "SHORT_FORM_NOT_ELIGIBLE",
      "Short-form video requires provider-confirmed 9:16 dimensions and a runtime of three minutes or less. Process or reconcile this video first.",
      409,
    );
  const conflict = () =>
    new BrandStudioInputError(
      "VIDEO_VERSION_CONFLICT",
      "This video or channel selection changed. Refresh before saving again.",
      409,
    );
  if ((previous?.version ?? 0) !== expectedVersion) throw conflict();
  const showOnChannel = input.showOnChannel ?? previous?.showOnChannel === 1;
  const selectionGuard = videoFormat === "short_form" ? shortFormSelectable : selectable;
  const selectionBinds =
    videoFormat === "short_form" ? [mediaId, channelId, mediaId, channelId] : [mediaId, channelId];
  if (
    showOnChannel &&
    !(await db
      .prepare(`SELECT 1 AS allowed WHERE ${selectionGuard}`)
      .bind(...selectionBinds)
      .first())
  ) {
    throw new BrandStudioInputError(
      "VIDEO_SELECTION_NOT_READY",
      "Only approved, playable public videos can appear on the channel. Short-form also requires approved editorial details and official authorship disclosure. You can still save this video in the library.",
      409,
    );
  }
  const capabilities = showOnChannel ? await getBrandCapabilities(channelId) : null;
  const selectionLimit =
    videoFormat === "short_form" || category === "instructional"
      ? 3
      : category === "product"
        ? (capabilities?.productLimit ?? 3)
        : (capabilities?.featuredLimit ?? 3);
  const now = new Date().toISOString();
  const selectedAt = !showOnChannel
    ? null
    : previous?.showOnChannel === 1 &&
        bucket(previous.category, previous.videoFormat) === bucket(category, videoFormat)
      ? previous.selectedAt
      : now;
  const selected = rows.filter(
    (row) =>
      row.showOnChannel === 1 &&
      bucket(row.category, row.videoFormat) === bucket(category, videoFormat),
  );
  const others = selected
    .filter((row) => row.mediaId !== mediaId)
    .sort(
      (a, b) =>
        (b.selectedAt ?? "").localeCompare(a.selectedAt ?? "") ||
        a.mediaId.localeCompare(b.mediaId),
    );
  const displaced = showOnChannel ? others.slice(selectionLimit - 1) : [];
  const bucketCondition =
    videoFormat === "short_form"
      ? "video_format='short_form'"
      : `video_format='standard' AND ${category === "instructional" ? "category='instructional'" : category === "product" ? "category='product'" : "category NOT IN ('instructional','product')"}`;
  const guards = [
    `EXISTS(SELECT 1 FROM official_channel_media WHERE id=? AND organization_id='org_tngo' AND channel_id=? AND media_kind='video')`,
  ];
  const binds: Array<string | number> = [mediaId, channelId];
  guards.push(
    expectedVersion === 0
      ? `NOT EXISTS(SELECT 1 FROM official_channel_video_details WHERE media_id=?)`
      : `EXISTS(SELECT 1 FROM official_channel_video_details WHERE media_id=? AND version=?)`,
  );
  binds.push(mediaId, ...(expectedVersion ? [expectedVersion] : []));
  if (videoFormat === "short_form") {
    guards.push(
      `EXISTS(SELECT 1 FROM official_channel_media media WHERE media.id=? AND media.channel_id=? AND media.organization_id='org_tngo' AND ${eligible})`,
    );
    binds.push(mediaId, channelId);
  }
  if (showOnChannel && capabilities) {
    guards.push(
      capabilities.version === 0
        ? "NOT EXISTS(SELECT 1 FROM brand_capabilities WHERE organization_id='org_tngo' AND channel_id=?)"
        : "EXISTS(SELECT 1 FROM brand_capabilities WHERE organization_id='org_tngo' AND channel_id=? AND version=? AND plan=?)",
    );
    binds.push(
      channelId,
      ...(capabilities.version ? [capabilities.version, capabilities.plan] : []),
    );
    guards.push(selectionGuard);
    binds.push(...selectionBinds);
    guards.push(
      `(SELECT COUNT(*) FROM official_channel_video_details WHERE organization_id='org_tngo' AND channel_id=? AND show_on_channel=1 AND ${bucketCondition})=?`,
    );
    binds.push(channelId, selected.length);
    for (const row of selected) {
      guards.push(
        `EXISTS(SELECT 1 FROM official_channel_video_details WHERE media_id=? AND version=? AND show_on_channel=1 AND ${bucketCondition})`,
      );
      binds.push(row.mediaId, row.version);
    }
  }
  const assertions = db
    .prepare(
      `SELECT json(CASE WHEN ${guards.join(" AND ")} THEN '{}' ELSE 'video selection conflict' END)`,
    )
    .bind(...binds);
  const mutation =
    expectedVersion === 0
      ? db
          .prepare(
            `INSERT INTO official_channel_video_details
        (media_id,organization_id,channel_id,category,video_format,show_on_channel,selected_at,version,updated_by,updated_at)
        VALUES (?,'org_tngo',?,?,?,?,?,1,?,?)
      `,
          )
          .bind(
            mediaId,
            channelId,
            category,
            videoFormat,
            Number(showOnChannel),
            selectedAt,
            actor,
            now,
          )
      : db
          .prepare(
            `UPDATE official_channel_video_details
        SET category=?,video_format=?,show_on_channel=?,selected_at=?,version=version+1,updated_by=?,updated_at=?
        WHERE media_id=? AND organization_id='org_tngo' AND channel_id=? AND version=?
      `,
          )
          .bind(
            category,
            videoFormat,
            Number(showOnChannel),
            selectedAt,
            actor,
            now,
            mediaId,
            channelId,
            expectedVersion,
          );
  const audit = await channelAuditStatement(db, {
    actor,
    actorRole,
    channelId,
    request,
    action: "channel_video.category_saved",
    entityType: "official_channel_video_details",
    entityId: mediaId,
    payload: {
      category,
      videoFormat,
      version: expectedVersion + 1,
      showOnChannel,
      selectedAt,
      displacedMediaIds: displaced.map((row) => row.mediaId),
    },
  });
  const statements = [assertions, mutation, audit];
  for (const row of displaced) {
    statements.push(
      db
        .prepare(
          `UPDATE official_channel_video_details
      SET show_on_channel=0,selected_at=NULL,version=version+1,updated_by=?,updated_at=?
      WHERE media_id=? AND organization_id='org_tngo' AND channel_id=? AND version=?
    `,
        )
        .bind(actor, now, row.mediaId, channelId, row.version),
    );
    statements.push(
      await channelAuditStatement(db, {
        actor,
        actorRole,
        channelId,
        request,
        action: "channel_video.returned_to_library",
        entityType: "official_channel_video_details",
        entityId: row.mediaId,
        payload: {
          selectedMediaId: mediaId,
          category: row.category,
          version: row.version + 1,
          showOnChannel: false,
        },
      }),
    );
  }
  // A downgrade clips public presentation immediately but preserves other selection history.
  // Enforce the shelf being explicitly edited, without deleting media or unrelated selections.
  if (showOnChannel)
    statements.push(
      db
        .prepare(
          `SELECT json(CASE WHEN (
    SELECT COUNT(*) FROM official_channel_video_details WHERE organization_id='org_tngo' AND channel_id=? AND show_on_channel=1 AND ${bucketCondition}
  ) <= ? THEN '{}' ELSE 'video selection overflow' END)`,
        )
        .bind(channelId, selectionLimit),
    );
  try {
    await db.batch(statements);
  } catch (reason) {
    if (
      reason instanceof Error &&
      /malformed JSON|video selection conflict|video selection overflow/i.test(reason.message)
    )
      throw conflict();
    throw reason;
  }
  return {
    mediaId,
    category,
    videoFormat,
    version: expectedVersion + 1,
    showOnChannel,
    selectedAt,
    displacedMediaIds: displaced.map((row) => row.mediaId),
  };
}
