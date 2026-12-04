import { shortFormPublicationReadySql } from "../../../../../lib/server/brand-video-library";
import { shortFormEligibleSql } from "../../../../../lib/server/short-form-video";
import { getD1 } from "../../../../../db";
import { requireBrandChannel } from "../../../../../lib/server/brand-studio";
import {
  distributionDestinationReadySql,
  exactPlanDestinationsReadySql,
} from "../../../../../lib/server/distribution-readiness";

type RouteContext = { params: Promise<{ slug: string }> };

type PlanRow = {
  id: string;
  status: string;
  version: number;
  revisionNumber: number;
  mediaId: string | null;
  mediaTitle: string | null;
  distributionKind: string;
  snapshotJson: string;
  title: string;
  description: string;
  privacy: string;
  scheduledFor: string | null;
  screeningStatus: string;
  screeningResultJson: string;
  planVersionId: string;
  ownerApprovalId: string | null;
  ownerApprovalStatus: string | null;
  ownerApprovalAt: string | null;
  finalConfirmationId: string | null;
  finalConfirmationAt: string | null;
  destinationsReady: number;
  updatedAt: string;
};

type PlanDestinationRow = {
  planVersionId: string;
  id: string;
  provider: string;
  name: string;
  status: string;
};

type DestinationRow = {
  id: string;
  provider: string;
  name: string;
  label: string;
  status: string;
  connectionId: string;
  destinationType: string;
  profileUrl: string | null;
  version: number;
  capabilitiesJson: string;
};

export async function GET(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug);
  if (auth.response) return auth.response;
  const db = getD1();
  const currentPlanDestinationsReady = exactPlanDestinationsReadySql("p");
  const availableDestinationReady = distributionDestinationReadySql("d", "c");
  const exactDestinationReady = distributionDestinationReadySql(
    "d",
    "c",
    "CASE WHEN p.distribution_kind = 'vod_publish' THEN 'vod_upload' ELSE 'live_simulcast' END",
  );

  const [
    mediaResult,
    socialResult,
    connectionResult,
    destinationResult,
    planResult,
    planDestinationResult,
  ] = await Promise.all([
    db
      .prepare(
        `
          SELECT ocm.id, ocm.title, ocm.media_kind AS mediaKind,
                 COALESCE(video_details.category, 'general') AS videoCategory,
                 COALESCE(video_details.video_format, 'standard') AS videoFormat,
                 CASE WHEN ${shortFormEligibleSql("ma")} THEN 1 ELSE 0 END AS shortFormEligible,
                 CASE WHEN ${shortFormEligibleSql("ma")} AND ${shortFormPublicationReadySql("ocm")}
                   AND ocm.inclusion_status='included_public' AND ocm.release_status='public_preview'
                   AND ocm.public_approved_at IS NOT NULL AND ocm.automatic_publish=0 AND ocm.automatic_syndication=0
                   AND mu.rights_confirmed=1 AND mu.public_release_confirmed=1
                   AND mu.music_rights_status IN ('none','owned','licensed')
                   THEN 1 ELSE 0 END AS shortFormSelectionReady,
                 COALESCE(video_details.show_on_channel, 0) AS showOnChannel,
                 COALESCE(video_details.version, 0) AS videoCategoryVersion,
                 ocm.orientation, ocm.duration_ms / 1000.0 AS durationSeconds,
                 ocm.release_status AS releaseStatus, ocm.public_approved_at AS publicApprovedAt,
                 omp.card_artwork_path AS artworkUrl,
                 ocmp.playback_status AS playbackStatus,
                 mpj.status AS processingStatus,
                 mpj.id AS processingJobId,
                 mpj.last_error_code AS processingErrorCode,
                 COALESCE(working_editorial.version, 0) AS workingEditorialVersion,
                 COALESCE(working_editorial.status, 'unedited') AS workingEditorialStatus,
                 working_editorial.curated_title AS workingEditorialTitle,
                 COALESCE(published_editorial.version, 0) AS publishedEditorialVersion,
                 published_editorial.curated_title AS publishedEditorialTitle,
                 mu.id AS uploadId,
                 mu.rights_owner AS rightsOwner,
                 mu.rights_confirmed AS rightsConfirmed,
                 mu.music_rights_status AS musicRightsStatus,
                 mu.public_release_confirmed AS publicReleaseConfirmed,
                 (SELECT MAX(declaration_version) FROM media_rights_declarations rights
                  WHERE rights.upload_id = mu.id AND rights.organization_id = mu.organization_id)
                    AS rightsDeclarationVersion,
                 CASE WHEN EXISTS (
                   SELECT 1 FROM stream_direct_uploads direct_identity
                   WHERE direct_identity.upload_id = mu.id
                     AND direct_identity.organization_id = mu.organization_id
                     AND direct_identity.media_id = ocm.id
                     AND direct_identity.asset_id = ma.id
                 ) THEN 1 ELSE 0 END AS directStream,
                 CASE
                   WHEN ocm.media_kind = 'video'
                    AND ma.status = 'ready'
                    AND ma.video_provider = 'cloudflare_stream'
                    AND LENGTH(ma.provider_asset_id) = 32
                    AND ma.stream_access_policy = 'signed_required'
                    AND mpj.provider = 'cloudflare_stream'
                    AND mpj.status = 'ready'
                    AND ocmp.playback_status = 'stream_ready'
                    AND (
                      (
                        ma.archive_provider = 'r2_owned'
                        AND mu.status = 'archive_validated'
                        AND mu.archive_verification_status = 'verified'
                        AND mu.archive_verified_at IS NOT NULL
                        AND (
                          (length(lower(ma.sha256)) = 64
                           AND lower(ma.sha256) NOT GLOB '*[^0-9a-f]*')
                          OR
                          (length(lower(mu.integrity_manifest_sha256)) = 64
                           AND lower(mu.integrity_manifest_sha256) NOT GLOB '*[^0-9a-f]*')
                        )
                      )
                      OR
                      (
                        ma.archive_provider = 'cloudflare_stream'
                        AND EXISTS (
                           SELECT 1 FROM stream_direct_uploads direct
                           WHERE direct.upload_id = mu.id
                             AND direct.organization_id = mu.organization_id
                             AND direct.channel_id = mu.channel_id
                             AND direct.media_id = ocm.id
                             AND direct.asset_id = ma.id
                             AND direct.provider_asset_id = ma.provider_asset_id
                             AND mu.status = 'complete'
                             AND mu.archive_verification_status = 'provider_managed'
                             AND mu.provider_upload_id = 'stream-tus:' || direct.provider_asset_id
                             AND direct.status = 'ready'
                         )
                      )
                    )
                     AND mu.rights_confirmed = 1
                     AND mu.public_release_confirmed = 1
                     AND mu.music_rights_status IN ('none', 'owned', 'licensed')
                     AND ocm.automatic_publish = 0
                    AND ocm.automatic_syndication = 0
                   THEN 1 ELSE 0
                 END AS distributionReady,
                 CASE
                   WHEN ocm.media_kind='video' AND ma.status='ready' AND ma.video_provider='mux' AND ma.stream_access_policy='signed_required'
                     AND ma.kind='video_master' AND ma.archive_provider='r2_owned' AND mu.status='archive_validated'
                     AND mu.archive_verification_status='verified' AND mu.archive_verified_at IS NOT NULL
                     AND mu.rights_confirmed=1 AND mu.music_rights_status IN ('none','owned','licensed')
                     AND ocmp.playback_status='stream_ready' AND ocmp.source_kind='mux'
                     AND EXISTS(SELECT 1 FROM media_asset_mux_playback mux WHERE mux.asset_id=ma.id AND mux.organization_id=ma.organization_id
                       AND mux.mux_asset_id=ma.provider_asset_id AND mux.status='ready' AND mux.playback_policy='signed')
                     AND ocm.automatic_publish=0 AND ocm.automatic_syndication=0
                   THEN 1
                   WHEN ocm.media_kind = 'video'
                    AND ma.status = 'ready'
                    AND ma.video_provider = 'cloudflare_stream'
                    AND LENGTH(ma.provider_asset_id) = 32
                    AND ma.stream_access_policy = 'signed_required'
                    AND mpj.provider = 'cloudflare_stream'
                    AND mpj.status = 'ready'
                    AND ocmp.playback_status = 'stream_ready'
                    AND mu.rights_confirmed = 1
                    AND mu.music_rights_status IN ('none', 'owned', 'licensed')
                    AND ocm.automatic_publish = 0
                    AND ocm.automatic_syndication = 0
                    AND (
                      (
                        ma.archive_provider = 'r2_owned'
                        AND mu.status = 'archive_validated'
                        AND mu.archive_verification_status = 'verified'
                        AND mu.archive_verified_at IS NOT NULL
                      )
                      OR
                      (
                        ma.archive_provider = 'cloudflare_stream'
                        AND mu.status = 'complete'
                        AND mu.archive_verification_status = 'provider_managed'
                        AND EXISTS (
                          SELECT 1 FROM stream_direct_uploads private_direct
                          WHERE private_direct.upload_id = mu.id
                            AND private_direct.organization_id = mu.organization_id
                            AND private_direct.channel_id = mu.channel_id
                            AND private_direct.media_id = ocm.id
                            AND private_direct.asset_id = ma.id
                            AND private_direct.provider_asset_id = ma.provider_asset_id
                            AND private_direct.provider = 'cloudflare_stream'
                            AND private_direct.status = 'ready'
                            AND mu.provider_upload_id = 'stream-tus:' || private_direct.provider_asset_id
                        )
                      )
                    )
                   THEN 1 ELSE 0
                 END AS privatePlaybackReady,
                 COALESCE(mu.archive_verification_status, 'awaiting_archive') AS archiveStatus
          FROM official_channel_media ocm
          LEFT JOIN official_channel_video_details video_details
            ON video_details.media_id = ocm.id AND video_details.organization_id = ocm.organization_id
           AND video_details.channel_id = ocm.channel_id
          LEFT JOIN official_channel_media_editorial_versions working_editorial
            ON working_editorial.media_id = ocm.id
           AND working_editorial.version = (
             SELECT MAX(current.version) FROM official_channel_media_editorial_versions current
             WHERE current.media_id = ocm.id
           )
          LEFT JOIN official_channel_media_editorial_versions published_editorial
            ON published_editorial.media_id = ocm.id AND published_editorial.status = 'approved'
           AND published_editorial.version = (
             SELECT MAX(approved.version) FROM official_channel_media_editorial_versions approved
             WHERE approved.media_id = ocm.id AND approved.status = 'approved'
           )
          LEFT JOIN official_channel_media_presentation omp ON omp.media_id = ocm.id
          LEFT JOIN official_channel_media_playback ocmp ON ocmp.media_id = ocm.id
          LEFT JOIN media_uploads mu
            ON mu.organization_id = ocm.organization_id
           AND mu.channel_id = ocm.channel_id
           AND mu.target_media_id = ocm.id
           AND mu.asset_id = ocm.archive_asset_id
          LEFT JOIN media_assets ma
            ON ma.id = ocm.archive_asset_id AND ma.organization_id = ocm.organization_id
          LEFT JOIN media_processing_jobs mpj
            ON mpj.asset_id = ma.id AND mpj.organization_id = ma.organization_id
           AND mpj.job_type = 'adaptive_package'
          WHERE ocm.organization_id = 'org_tngo' AND ocm.channel_id = ?
            AND ocm.inclusion_status IN ('included_private', 'included_public')
            AND ocm.release_status IN ('draft_only', 'public_preview')
            AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
          ORDER BY ocm.sort_order ASC, ocm.title ASC
          LIMIT 250
        `,
      )
      .bind(auth.channel.id)
      .all(),
    db
      .prepare(
        `
          SELECT id, provider, label, handle, profile_url AS profileUrl,
                 visibility, version
          FROM channel_social_links
          WHERE organization_id = 'org_tngo' AND channel_id = ?
          ORDER BY sort_order ASC, created_at DESC
          LIMIT 50
        `,
      )
      .bind(auth.channel.id)
      .all(),
    db
      .prepare(
        `
          SELECT id, provider, display_name AS displayName, auth_mode AS authMode,
                  CASE
                    WHEN auth_mode = 'oauth' AND status = 'connected'
                     AND (token_expires_at IS NULL OR datetime(token_expires_at) <= datetime('now'))
                    THEN 'reauthorization_required'
                    ELSE status
                  END AS status,
                  profile_url AS profileUrl, last_verified_at AS lastVerifiedAt,
                 last_error_code AS lastErrorCode, version
          FROM channel_distribution_connections
          WHERE organization_id = 'org_tngo' AND channel_id = ?
            AND status <> 'revoked'
          ORDER BY provider ASC, created_at DESC
          LIMIT 50
        `,
      )
      .bind(auth.channel.id)
      .all(),
    db
      .prepare(
        `
          SELECT d.id, c.provider, d.display_name AS name, d.display_name AS label,
                  CASE
                    WHEN d.status <> 'ready' THEN d.status
                    WHEN c.status <> 'connected' THEN c.status
                    WHEN ${availableDestinationReady} THEN 'ready'
                    WHEN c.auth_mode = 'oauth' THEN 'reauthorization_required'
                    ELSE 'credential_unavailable'
                  END AS status,
                  d.connection_id AS connectionId, d.destination_type AS destinationType,
                  d.profile_url AS profileUrl, d.version,
                  d.capabilities_json AS capabilitiesJson
          FROM channel_distribution_destinations d
          JOIN channel_distribution_connections c
            ON c.id = d.connection_id
           AND c.organization_id = d.organization_id
           AND c.channel_id = d.channel_id
          WHERE d.organization_id = 'org_tngo' AND d.channel_id = ?
            AND d.status <> 'revoked' AND c.status <> 'revoked'
          ORDER BY c.provider ASC, d.display_name ASC
          LIMIT 100
        `,
      )
      .bind(auth.channel.id)
      .all<DestinationRow>(),
    db
      .prepare(
        `
          SELECT p.id, p.status, p.version, pv.revision_number AS revisionNumber,
                 p.media_id AS mediaId,
                 ocm.title AS mediaTitle,
                 p.distribution_kind AS distributionKind,
                 pv.snapshot_json AS snapshotJson,
                 pv.destination_title AS title,
                 pv.destination_description AS description,
                 pv.privacy_status AS privacy,
                 pv.scheduled_for AS scheduledFor,
                 pv.screening_status AS screeningStatus,
                 pv.screening_result_json AS screeningResultJson,
                 pv.id AS planVersionId,
                 ae.id AS ownerApprovalId,
                 ae.event_type AS ownerApprovalStatus,
                 ae.created_at AS ownerApprovalAt,
                  fc.id AS finalConfirmationId,
                  fc.created_at AS finalConfirmationAt,
                  CASE WHEN ${currentPlanDestinationsReady} THEN 1 ELSE 0 END AS destinationsReady,
                  p.updated_at AS updatedAt
          FROM media_distribution_plans p
          JOIN media_distribution_plan_versions pv
            ON pv.plan_id = p.id
           AND pv.organization_id = p.organization_id
           AND pv.channel_id = p.channel_id
           AND pv.revision_number = p.current_version_number
          LEFT JOIN official_channel_media ocm
            ON ocm.id = p.media_id
           AND ocm.organization_id = p.organization_id
           AND ocm.channel_id = p.channel_id
          LEFT JOIN media_distribution_approval_events ae
            ON ae.plan_id = p.id AND ae.plan_version_id = pv.id
           AND ae.event_type = 'approved'
          LEFT JOIN media_distribution_final_confirmations fc
            ON fc.plan_id = p.id AND fc.plan_version_id = pv.id
          WHERE p.organization_id = 'org_tngo' AND p.channel_id = ?
            AND p.distribution_kind IN ('vod_publish', 'live_simulcast')
            AND p.automatic_dispatch = 0
            AND p.status NOT IN ('cancelled', 'revoked')
          ORDER BY p.updated_at DESC
          LIMIT 50
        `,
      )
      .bind(auth.channel.id)
      .all<PlanRow>(),
    db
      .prepare(
        `
          SELECT pvd.plan_version_id AS planVersionId, d.id, c.provider,
                  d.display_name AS name,
                  CASE
                    WHEN d.status <> 'ready' THEN d.status
                    WHEN c.status <> 'connected' THEN c.status
                    WHEN ${exactDestinationReady} THEN 'ready'
                    WHEN c.auth_mode = 'oauth' THEN 'reauthorization_required'
                    ELSE 'credential_or_capability_unavailable'
                  END AS status
          FROM media_distribution_plan_version_destinations pvd
          JOIN media_distribution_plan_versions pv
            ON pv.id = pvd.plan_version_id
           AND pv.organization_id = pvd.organization_id
           AND pv.channel_id = pvd.channel_id
          JOIN media_distribution_plans p
            ON p.id = pv.plan_id
           AND p.organization_id = pv.organization_id
           AND p.channel_id = pv.channel_id
           AND p.current_version_number = pv.revision_number
          JOIN channel_distribution_destinations d
            ON d.id = pvd.destination_id
           AND d.organization_id = pvd.organization_id
           AND d.channel_id = pvd.channel_id
          JOIN channel_distribution_connections c
            ON c.id = d.connection_id
           AND c.organization_id = d.organization_id
           AND c.channel_id = d.channel_id
          WHERE pvd.organization_id = 'org_tngo' AND pvd.channel_id = ?
          ORDER BY pvd.plan_version_id ASC, pvd.position ASC
          LIMIT 500
        `,
      )
      .bind(auth.channel.id)
      .all<PlanDestinationRow>(),
  ]);

  const destinationsByVersion = new Map<string, PlanDestinationRow[]>();
  for (const destination of planDestinationResult.results) {
    const current = destinationsByVersion.get(destination.planVersionId) ?? [];
    current.push(destination);
    destinationsByVersion.set(destination.planVersionId, current);
  }
  const plans = planResult.results.map((plan) => {
    const snapshotMedia = readSnapshotMedia(plan.snapshotJson);
    return {
      id: plan.id,
      status: plan.status,
      version: plan.version,
      revisionNumber: plan.revisionNumber,
      mediaId: plan.mediaId ?? snapshotMedia.id,
      mediaTitle: plan.mediaTitle ?? snapshotMedia.title,
      distributionKind: plan.distributionKind,
      title: plan.title,
      description: plan.description,
      privacy: plan.privacy,
      scheduledFor: plan.scheduledFor,
      screeningStatus: plan.screeningStatus,
      screeningFindings: readScreeningFindings(plan.screeningResultJson),
      destinations: destinationsByVersion.get(plan.planVersionId) ?? [],
      ownerApproval: plan.ownerApprovalId
        ? { status: plan.ownerApprovalStatus, createdAt: plan.ownerApprovalAt }
        : null,
      finalConfirmation: plan.finalConfirmationId
        ? { status: "confirmed", createdAt: plan.finalConfirmationAt }
        : null,
      destinationsReady: Boolean(plan.destinationsReady),
      updatedAt: plan.updatedAt,
    };
  });

  return Response.json(
    {
      channel: {
        ...auth.channel,
        officialChannelDisclosure: `From ${auth.channel.name}’s official channel.`,
      },
      media: mediaResult.results,
      socialLinks: socialResult.results,
      connections: connectionResult.results,
      destinations: destinationResult.results.map((destination) => ({
        ...destination,
        capabilities: readStringArray(destination.capabilitiesJson),
        capabilitiesJson: undefined,
      })),
      plans,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

function readSnapshotMedia(snapshotJson: string) {
  try {
    const parsed = JSON.parse(snapshotJson) as { media?: { id?: unknown; title?: unknown } };
    return {
      id: typeof parsed.media?.id === "string" ? parsed.media.id : null,
      title: typeof parsed.media?.title === "string" ? parsed.media.title : null,
    };
  } catch {
    return { id: null, title: null };
  }
}

function readScreeningFindings(screeningResultJson: string) {
  try {
    const parsed = JSON.parse(screeningResultJson) as {
      findings?: Array<{ code?: unknown; destinationId?: unknown }>;
    };
    if (!Array.isArray(parsed.findings)) return [];
    return parsed.findings.slice(0, 25).flatMap((finding) => {
      if (!finding || typeof finding.code !== "string") return [];
      return [
        {
          code: finding.code.slice(0, 100),
          destinationId:
            typeof finding.destinationId === "string" ? finding.destinationId.slice(0, 200) : null,
        },
      ];
    });
  } catch {
    return [];
  }
}

function readStringArray(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string").slice(0, 20)
      : [];
  } catch {
    return [];
  }
}
