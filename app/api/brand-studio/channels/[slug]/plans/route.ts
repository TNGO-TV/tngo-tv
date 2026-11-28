import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
import { sha256Hex } from "../../../../../../lib/server/crypto";

type RouteContext = { params: Promise<{ slug: string }> };
type PlanInput = {
  mediaId?: string;
  destinationIds?: unknown;
  mode?: string;
  privacy?: string;
  scheduledFor?: string | null;
  title?: string;
  description?: string;
};

type MediaRow = {
  id: string;
  title: string;
  archiveAssetId: string;
  archiveProvider: string;
  videoProvider: string | null;
  streamAccessPolicy: string | null;
  archiveSha256: string | null;
  integrityManifestSha256: string | null;
  providerAssetId: string | null;
  providerUploadId: string | null;
  directStatus: string | null;
  assetStatus: string;
  processingStatus: string | null;
  playbackStatus: string | null;
  archiveByteSize: number;
  durationMs: number | null;
  orientation: string;
  uploadStatus: string;
  archiveVerificationStatus: string;
  archiveVerifiedAt: string | null;
  rightsConfirmed: number;
  publicReleaseConfirmed: number;
  musicRightsStatus: string;
  automaticPublish: number;
  automaticSyndication: number;
};

type DestinationRow = {
  id: string;
  provider: string;
  displayName: string;
  authMode: string;
  destinationStatus: string;
  connectionStatus: string;
  credentialReady: number;
  lastVerifiedAt: string | null;
  capabilitiesJson: string;
};

export async function POST(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    const payload = await readBoundedJson<PlanInput>(request, 32 * 1024);
    const mediaId = payload.mediaId?.trim() ?? "";
    const title = payload.title?.trim() ?? "";
    const description = payload.description?.trim() ?? "";
    const privacy = payload.privacy?.trim() ?? "private";
    const mode = payload.mode?.trim().toLowerCase() ?? "";
    const destinationIds = normalizeDestinationIds(payload.destinationIds);
    const scheduledFor = normalizeSchedule(payload.scheduledFor);
    if (!mediaId || mediaId.length > 180) {
      throw new BrandStudioInputError(
        "PLAN_MEDIA_REQUIRED",
        "Choose ready official-channel video.",
      );
    }
    if (title.length < 1 || title.length > 100) {
      throw new BrandStudioInputError(
        "PLAN_TITLE_INVALID",
        "Use a programme title of no more than 100 characters.",
      );
    }
    if (description.length < 1 || description.length > 5000) {
      throw new BrandStudioInputError(
        "PLAN_DESCRIPTION_INVALID",
        "Use a description between 1 and 5,000 characters.",
      );
    }
    if (!new Set(["private", "unlisted", "public"]).has(privacy)) {
      throw new BrandStudioInputError(
        "PLAN_PRIVACY_INVALID",
        "Choose private, unlisted or public.",
      );
    }
    if (!new Set(["vod", "live"]).has(mode)) {
      throw new BrandStudioInputError(
        "PLAN_MODE_INVALID",
        "Choose on-demand upload or live simulcast.",
      );
    }

    const db = getD1();
    const media = await db
      .prepare(
        `
        SELECT ocm.id, ocm.title, ocm.archive_asset_id AS archiveAssetId,
               ma.archive_provider AS archiveProvider,
               ma.video_provider AS videoProvider,
               ma.stream_access_policy AS streamAccessPolicy,
               ma.sha256 AS archiveSha256,
               mu.integrity_manifest_sha256 AS integrityManifestSha256,
               ma.provider_asset_id AS providerAssetId,
               mu.provider_upload_id AS providerUploadId,
               direct.status AS directStatus,
               ma.status AS assetStatus,
               mpj.status AS processingStatus,
               playback.playback_status AS playbackStatus,
               ma.byte_size AS archiveByteSize,
               COALESCE(ocm.duration_ms, ma.duration_ms) AS durationMs,
               ocm.orientation, mu.status AS uploadStatus,
               mu.archive_verification_status AS archiveVerificationStatus,
               mu.archive_verified_at AS archiveVerifiedAt,
               mu.rights_confirmed AS rightsConfirmed,
               mu.public_release_confirmed AS publicReleaseConfirmed,
               mu.music_rights_status AS musicRightsStatus,
               ocm.automatic_publish AS automaticPublish,
               ocm.automatic_syndication AS automaticSyndication
        FROM official_channel_media ocm
        JOIN media_assets ma
          ON ma.id = ocm.archive_asset_id AND ma.organization_id = ocm.organization_id
        JOIN media_uploads mu
          ON mu.organization_id = ocm.organization_id
         AND mu.channel_id = ocm.channel_id
         AND mu.target_media_id = ocm.id
         AND mu.asset_id = ocm.archive_asset_id
        LEFT JOIN media_processing_jobs mpj
          ON mpj.asset_id = ma.id AND mpj.organization_id = ma.organization_id
         AND mpj.job_type = 'adaptive_package'
        LEFT JOIN official_channel_media_playback playback
          ON playback.media_id = ocm.id
        LEFT JOIN stream_direct_uploads direct
          ON direct.upload_id = mu.id AND direct.organization_id = mu.organization_id
         AND direct.channel_id = mu.channel_id AND direct.asset_id = mu.asset_id
         AND direct.media_id = mu.target_media_id AND direct.provider = 'cloudflare_stream'
         AND direct.provider_asset_id = ma.provider_asset_id
        WHERE ocm.id = ? AND ocm.organization_id = 'org_tngo'
          AND ocm.channel_id = ? AND ocm.media_kind = 'video'
          AND ocm.inclusion_status IN ('included_private', 'included_public')
          AND ocm.release_status IN ('draft_only', 'public_preview')
        ORDER BY mu.updated_at DESC
        LIMIT 1
      `,
      )
      .bind(mediaId, auth.channel.id)
      .first<MediaRow>();
    if (!media || !isMediaReady(media)) {
      throw new BrandStudioInputError(
        "PLAN_MEDIA_NOT_READY",
        "This film is not privately prepared and rights-ready for distribution planning.",
        409,
      );
    }

    const placeholders = destinationIds.map(() => "?").join(", ");
    const credentialsValidAt = new Date().toISOString();
    const destinationResult = await db
      .prepare(
        `
        SELECT d.id, c.provider, d.display_name AS displayName,
               c.auth_mode AS authMode, d.status AS destinationStatus,
               c.status AS connectionStatus,
               CASE
                 WHEN c.auth_mode = 'oauth' AND c.current_secret_ref IS NOT NULL
                  AND c.token_expires_at IS NOT NULL
                  AND datetime(c.token_expires_at) > datetime(?) THEN 1
                 WHEN c.auth_mode = 'manual_live' AND d.secret_ref IS NOT NULL THEN 1
                 ELSE 0
               END AS credentialReady,
               d.last_verified_at AS lastVerifiedAt,
               d.capabilities_json AS capabilitiesJson
        FROM channel_distribution_destinations d
        JOIN channel_distribution_connections c
          ON c.id = d.connection_id
         AND c.organization_id = d.organization_id
         AND c.channel_id = d.channel_id
        WHERE d.organization_id = 'org_tngo' AND d.channel_id = ?
          AND d.id IN (${placeholders})
        ORDER BY d.id ASC
      `,
      )
      .bind(credentialsValidAt, auth.channel.id, ...destinationIds)
      .all<DestinationRow>();
    if (
      destinationResult.results.length !== destinationIds.length ||
      destinationResult.results.some(
        (destination) =>
          destination.destinationStatus !== "ready" ||
          destination.connectionStatus !== "connected" ||
          !destination.credentialReady,
      )
    ) {
      throw new BrandStudioInputError(
        "PLAN_DESTINATION_NOT_READY",
        "One or more selected destinations is outside this brand channel or not securely connected.",
        409,
      );
    }

    const destinations = destinationResult.results.map((destination) => ({
      id: destination.id,
      provider: destination.provider,
      displayName: destination.displayName,
      authMode: destination.authMode,
      capabilities: parseCapabilities(destination.capabilitiesJson),
    }));
    const requiredCapability = mode === "vod" ? "vod_upload" : "live_simulcast";
    const distributionKind = mode === "vod" ? "vod_publish" : "live_simulcast";
    if (
      !destinations.every((destination) => destination.capabilities.includes(requiredCapability))
    ) {
      throw new BrandStudioInputError(
        "PLAN_DESTINATION_CAPABILITY_MISMATCH",
        mode === "vod"
          ? "Every selected destination must support on-demand video upload."
          : "Every selected destination must have a secure live simulcast endpoint.",
        409,
      );
    }
    if (distributionKind === "live_simulcast" && !scheduledFor) {
      throw new BrandStudioInputError(
        "LIVE_PLAN_SCHEDULE_REQUIRED",
        "Choose a programme time when using an RTMPS or SRT live destination.",
      );
    }
    const findings = destinationResult.results.flatMap((destination) =>
      destination.authMode === "manual_live" && !destination.lastVerifiedAt
        ? [{ code: "MANUAL_ENDPOINT_NOT_EXTERNALLY_VERIFIED", destinationId: destination.id }]
        : [],
    );
    const screeningStatus = findings.length ? "warning" : "passed";
    const screeningPolicyVersion = "tngo-social-preflight-v1";
    const snapshot = {
      schemaVersion: 1,
      organizationId: "org_tngo",
      channelId: auth.channel.id,
      distributionKind,
      media: {
        id: media.id,
        title: media.title,
        archiveAssetId: media.archiveAssetId,
        archiveSha256: media.archiveSha256,
        archiveIntegrity:
          media.archiveProvider === "cloudflare_stream"
            ? null
            : {
                scheme: media.archiveSha256 ? "sha256_full_object" : "sha256_ordered_part_manifest",
                digest: media.archiveSha256 ?? media.integrityManifestSha256,
              },
        providerCustody:
          media.archiveProvider === "cloudflare_stream"
            ? {
                scheme: "cloudflare_stream_asset_uid",
                providerAssetId: media.providerAssetId,
                uploadTransport: "tus",
              }
            : null,
        archiveByteSize: media.archiveByteSize,
        durationMs: media.durationMs,
        orientation: media.orientation,
      },
      metadata: { title, description, privacy, scheduledFor, timezone: "UTC" },
      destinations,
      automaticDispatch: false,
    };
    const snapshotJson = JSON.stringify(snapshot);
    const snapshotSha256 = await sha256Hex(snapshotJson);
    const destinationSetSha256 = await sha256Hex(JSON.stringify(destinationIds));
    const screeningResultJson = JSON.stringify({
      status: screeningStatus,
      policyVersion: screeningPolicyVersion,
      findings,
      checked: [
        "exact_media_archive",
        "rights_declaration",
        "channel_scope",
        "destination_credentials",
        "metadata_limits",
        "automatic_dispatch_disabled",
      ],
    });
    const planId = `media_distribution_plan_${crypto.randomUUID()}`;
    const planVersionId = `media_distribution_version_${crypto.randomUUID()}`;
    // prettier-ignore
    const liveEventId = distributionKind === "live_simulcast"
      ? `brand_live_event_${crypto.randomUUID()}` : null;
    const now = new Date().toISOString();
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: auth.channel.role,
      channelId: auth.channel.id,
      action: "media_distribution_plan.created",
      entityType: "media_distribution_plan",
      entityId: planId,
      request,
      payload: {
        planVersionId,
        snapshotSha256,
        destinationSetSha256,
        screeningStatus,
        distributionKind,
        automaticDispatch: false,
      },
    });
    await db.batch([
      ...(liveEventId
        ? [
            db
              .prepare(
                `
                INSERT INTO live_events
                  (id, organization_id, channel_id, title, scheduled_start,
                   status, ingest_provider, version, created_by, created_at, updated_at)
                VALUES (?, 'org_tngo', ?, ?, ?, 'draft', 'cloudflare_stream', 1, ?, ?, ?)
              `,
              )
              .bind(
                liveEventId,
                auth.channel.id,
                title,
                scheduledFor,
                auth.principal.actor,
                now,
                now,
              ),
          ]
        : []),
      db
        .prepare(
          `
          INSERT INTO media_distribution_plans
            (id, organization_id, channel_id, media_id, live_event_id, distribution_kind,
             status, current_version_number, automatic_dispatch, version,
             created_by, updated_by, created_at, updated_at)
          VALUES (?, 'org_tngo', ?, ?, ?, ?, 'draft', 1, 0, 1, ?, ?, ?, ?)
        `,
        )
        .bind(
          planId,
          auth.channel.id,
          distributionKind === "vod_publish" ? media.id : null,
          liveEventId,
          distributionKind,
          auth.principal.actor,
          auth.principal.actor,
          now,
          now,
        ),
      db
        .prepare(
          `
          INSERT INTO media_distribution_plan_versions
            (id, organization_id, channel_id, plan_id, revision_number,
             destination_title, destination_description, privacy_status,
             scheduled_for, timezone, screening_status, screening_policy_version,
             screening_result_json, snapshot_json, snapshot_sha256,
             destination_set_sha256, created_by, created_at)
          VALUES (?, 'org_tngo', ?, ?, 1, ?, ?, ?, ?, 'UTC', ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        )
        .bind(
          planVersionId,
          auth.channel.id,
          planId,
          title,
          description,
          privacy,
          scheduledFor,
          screeningStatus,
          screeningPolicyVersion,
          screeningResultJson,
          snapshotJson,
          snapshotSha256,
          destinationSetSha256,
          auth.principal.actor,
          now,
        ),
      ...destinationResult.results.map((destination, position) =>
        db
          .prepare(
            `
            INSERT INTO media_distribution_plan_version_destinations
              (id, organization_id, channel_id, plan_version_id,
               destination_id, position, created_at)
            VALUES (?, 'org_tngo', ?, ?, ?, ?, ?)
          `,
          )
          .bind(
            `media_distribution_version_destination_${crypto.randomUUID()}`,
            auth.channel.id,
            planVersionId,
            destination.id,
            position,
            now,
          ),
      ),
      audit,
    ]);
    return Response.json(
      {
        plan: {
          id: planId,
          status: "draft",
          version: 1,
          title,
          mediaId: media.id,
          destinationIds,
          privacy,
          scheduledFor,
          screeningStatus,
          distributionKind,
        },
        dispatch: { enabled: false, state: "not_sent" },
      },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.plans.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

function parseCapabilities(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function normalizeDestinationIds(value: unknown) {
  if (!Array.isArray(value)) {
    throw new BrandStudioInputError(
      "PLAN_DESTINATIONS_REQUIRED",
      "Choose at least one destination.",
    );
  }
  const ids = [...new Set(value.map((item) => (typeof item === "string" ? item.trim() : "")))]
    .filter((item) => item.length > 0 && item.length <= 180)
    .sort();
  if (ids.length < 1 || ids.length > 50 || ids.length !== value.length) {
    throw new BrandStudioInputError(
      "PLAN_DESTINATIONS_INVALID",
      "Choose between 1 and 50 distinct connected destinations.",
    );
  }
  return ids;
}

function normalizeSchedule(value: string | null | undefined) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() < Date.now() - 60_000) {
    throw new BrandStudioInputError(
      "PLAN_SCHEDULE_INVALID",
      "Choose a valid future distribution time.",
    );
  }
  return parsed.toISOString();
}

function isMediaReady(media: MediaRow) {
  const streamReady =
    media.assetStatus === "ready" &&
    media.videoProvider === "cloudflare_stream" &&
    media.streamAccessPolicy === "signed_required" &&
    media.processingStatus === "ready" &&
    media.playbackStatus === "stream_ready" &&
    typeof media.providerAssetId === "string" &&
    /^[a-f0-9]{32}$/.test(media.providerAssetId);
  const providerCustodyReady =
    media.archiveProvider === "cloudflare_stream" &&
    media.uploadStatus === "complete" &&
    media.archiveVerificationStatus === "provider_managed" &&
    media.directStatus === "ready" &&
    media.providerUploadId === `stream-tus:${media.providerAssetId}`;
  const archiveCustodyReady =
    media.archiveProvider === "r2_owned" &&
    media.uploadStatus === "archive_validated" &&
    media.archiveVerificationStatus === "verified" &&
    Boolean(media.archiveVerifiedAt) &&
    ((typeof media.archiveSha256 === "string" && /^[a-f0-9]{64}$/.test(media.archiveSha256)) ||
      (typeof media.integrityManifestSha256 === "string" &&
        /^[a-f0-9]{64}$/.test(media.integrityManifestSha256)));
  return (
    streamReady &&
    (archiveCustodyReady || providerCustodyReady) &&
    Boolean(media.rightsConfirmed) &&
    Boolean(media.publicReleaseConfirmed) &&
    new Set(["none", "owned", "licensed"]).has(media.musicRightsStatus) &&
    !media.automaticPublish &&
    !media.automaticSyndication &&
    Number(media.archiveByteSize) > 0
  );
}
