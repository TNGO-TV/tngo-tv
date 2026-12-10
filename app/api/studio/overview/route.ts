import { getD1 } from "../../../../db";
import { getVerifiedFoundingBrandChannels } from "../../../../lib/server/founding-brand-channels";
import { listPlayableBrandTitleIds } from "../../../../lib/server/public-watch-film";
import { requireStudioOwner } from "../../../../lib/server/studio";

type BrandTitleRow = {
  id: string;
  title: string;
  channelName: string;
  channelSlug: string;
  format: string;
  playbackStatus: string | null;
  rightsConfirmed: number;
  updatedAt: string;
};

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;

  const db = getD1();
  const [
    counts,
    channelRows,
    programmeRows,
    destinationRows,
    auditRows,
    brandChannels,
    playable,
    brandTitleRows,
    flareRows,
  ] = await Promise.all([
    db
      .prepare(
        `
          SELECT
            (SELECT COUNT(*) FROM organizations WHERE id = ?) AS organizations,
            (SELECT COUNT(*) FROM broadcast_events WHERE organization_id = ? AND status NOT IN ('stopped', 'error')) AS "liveEvents",
            (SELECT COUNT(*) FROM media_uploads WHERE organization_id = ?) AS "mediaUploads",
            (SELECT COUNT(*) FROM media_processing_jobs WHERE organization_id = ? AND status IN ('awaiting_provider', 'blocked_rights', 'queued', 'processing'))
              + (SELECT COUNT(*) FROM studio_mux_uploads WHERE organization_id = ? AND status IN ('reserved', 'processing')) AS "processingQueue",
            (SELECT COUNT(*) FROM studio_flare_reviews WHERE organization_id = ? AND status = 'pending') AS "flaresInReview",
            (SELECT COUNT(*) FROM media_assets WHERE organization_id = ? AND id = 'asset_owner_playback_check' AND status = 'ready') AS "systemTestReady"
        `,
      )
      .bind(...Array(7).fill(auth.organizationId))
      .first<Record<string, number>>(),
    db
      .prepare(
        `
          SELECT id, name, slug, channel_type AS channelType,
                 verification_status AS verificationStatus,
                 publishing_status AS publishingStatus,
                 (SELECT disclosure_text
                   FROM channel_relationship_disclosures crd
                   WHERE crd.channel_id = channels.id
                     AND crd.organization_id = channels.organization_id
                     AND crd.disclosure_kind = 'official_channel_authorship'
                     AND crd.status = 'active'
                   ORDER BY crd.version DESC LIMIT 1) AS officialChannelDisclosure,
                 (SELECT disclosure_text
                   FROM channel_relationship_disclosures crd
                   WHERE crd.channel_id = channels.id
                     AND crd.organization_id = channels.organization_id
                     AND crd.disclosure_kind = 'related_party_distribution'
                     AND crd.status = 'active'
                   ORDER BY crd.version DESC LIMIT 1) AS relationshipDisclosure,
                 (SELECT status
                    FROM channel_relationship_disclosures crd
                   WHERE crd.channel_id = channels.id
                     AND crd.disclosure_kind = 'related_party_distribution'
                   ORDER BY crd.version DESC LIMIT 1) AS relationshipDisclosureStatus
          FROM channels
          WHERE organization_id = ?
          ORDER BY name ASC
        `,
      )
      .bind(auth.organizationId)
      .all(),
    db
      .prepare(
        `
          SELECT p.id, p.title, p.slug, p.classification, p.status,
                 p.rights_confirmed AS rightsConfirmed, p.updated_at AS updatedAt,
                 c.name AS channelName
          FROM programmes p
          JOIN channels c ON c.id = p.channel_id AND c.organization_id = p.organization_id
          WHERE p.organization_id = ?
          ORDER BY p.updated_at DESC, p.created_at DESC
          LIMIT 20
        `,
      )
      .bind(auth.organizationId)
      .all(),
    db
      .prepare(
        `
          SELECT id, name, provider, auth_mode AS authMode,
                 status, policy_mode AS policyMode
          FROM distribution_destinations
          WHERE organization_id = ?
          ORDER BY CASE provider
            WHEN 'tngo' THEN 0
            WHEN 'youtube' THEN 1
            WHEN 'facebook' THEN 2
            WHEN 'instagram' THEN 3
            WHEN 'x' THEN 4
            ELSE 5 END
        `,
      )
      .bind(auth.organizationId)
      .all(),
    db
      .prepare(
        `
          SELECT action, entity_type AS entityType, entity_id AS entityId,
                 actor_email AS actorEmail, created_at AS occurredAt
          FROM audit_events
          WHERE organization_id = ?
          ORDER BY created_at DESC
          LIMIT 8
        `,
      )
      .bind(auth.organizationId)
      .all(),
    // "Verified channels" means the brand channels a visitor can open on /brands, nothing else.
    getVerifiedFoundingBrandChannels(),
    listPlayableBrandTitleIds(),
    db
      .prepare(
        `
          SELECT ocm.id,
                 COALESCE(NULLIF(trim(ocm.studio_title), ''),
                   (SELECT e.curated_title FROM official_channel_media_editorial_versions e
                     WHERE e.media_id = ocm.id ORDER BY e.version DESC LIMIT 1),
                   ocm.title) AS title,
                 c.name AS channelName, c.slug AS channelSlug,
                 COALESCE(d.video_format, 'standard') AS format,
                 (SELECT pb.playback_status FROM official_channel_media_playback pb
                   WHERE pb.media_id = ocm.id) AS playbackStatus,
                 EXISTS (SELECT 1 FROM media_uploads u
                   WHERE u.target_media_id = ocm.id AND u.organization_id = ocm.organization_id
                     AND u.rights_confirmed = 1) AS rightsConfirmed,
                 ocm.updated_at AS updatedAt
          FROM official_channel_media ocm
          JOIN channels c ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
          LEFT JOIN official_channel_video_details d
            ON d.media_id = ocm.id AND d.organization_id = ocm.organization_id
          WHERE ocm.organization_id = ? AND ocm.media_kind = 'video'
            AND ocm.inclusion_status IN ('included_private', 'included_public')
          ORDER BY ocm.updated_at DESC, ocm.id DESC
        `,
      )
      .bind(auth.organizationId)
      .all<BrandTitleRow>(),
    db
      .prepare(
        `
          SELECT c.slug, COUNT(*) AS count
          FROM brand_flares f
          JOIN channels c ON c.id = f.channel_id AND c.organization_id = f.organization_id
          WHERE f.organization_id = ? AND f.status = 'live'
            AND f.image_width >= 1080 AND f.image_width * 5 = f.image_height * 4
          GROUP BY c.slug
        `,
      )
      .bind(auth.organizationId)
      .all<{ slug: string; count: number }>(),
  ]);

  const liveSlugs = new Set(brandChannels.map((channel) => channel.slug));
  const films = new Set(playable.films);
  const stories = new Set(playable.stories);
  const titles = brandTitleRows.results.map((row) => {
    const live = films.has(row.id) || stories.has(row.id);
    return {
      id: row.id,
      title: row.title,
      channelName: row.channelName,
      format: row.format === "short_form" ? "Story" : "Film",
      status: live ? "live" : row.playbackStatus === "stream_ready" ? "in_review" : "processing",
      rightsConfirmed: Number(row.rightsConfirmed) === 1,
      updatedAt: row.updatedAt,
    };
  });
  const flaresLive = flareRows.results.reduce(
    (total, row) => (liveSlugs.has(row.slug) ? total + Number(row.count) : total),
    0,
  );

  const stats = {
    organizations: Number(counts?.organizations ?? 0),
    channels: brandChannels.length,
    films: films.size,
    stories: stories.size,
    flares: flaresLive,
    inReview:
      titles.filter((title) => title.status === "in_review").length +
      Number(counts?.flaresInReview ?? 0),
    liveEvents: Number(counts?.liveEvents ?? 0),
    mediaUploads: Number(counts?.mediaUploads ?? 0),
    processingQueue: Number(counts?.processingQueue ?? 0),
    // The owner's playback self-test file, shown under Production boundaries; not a title.
    systemTestReady: Number(counts?.systemTestReady ?? 0),
  };

  const nowIso = new Date().toISOString();
  const [pendingInvitationsRow, pendingVerificationsRow, openReportsRow] = await Promise.all([
    db
      .prepare(
        "SELECT COUNT(*) AS count FROM channel_invitations WHERE organization_id = ? AND status = 'pending' AND expires_at > ?",
      )
      .bind(auth.organizationId, nowIso)
      .first<{ count: number }>()
      .catch(() => ({ count: 0 })),
    db
      .prepare("SELECT COUNT(*) AS count FROM community_verifications WHERE status = 'pending'")
      .first<{ count: number }>()
      .catch(() => ({ count: 0 })),
    db
      .prepare(
        "SELECT (SELECT COUNT(*) FROM social_reports WHERE status = 'pending') + (SELECT COUNT(*) FROM social_message_reports WHERE status = 'pending') AS count",
      )
      .first<{ count: number }>()
      .catch(() => ({ count: 0 })),
  ]);

  const needsAction = {
    inReview: stats.inReview,
    processingQueue: stats.processingQueue,
    pendingInvitations: Number(pendingInvitationsRow?.count ?? 0),
    pendingVerifications: Number(pendingVerificationsRow?.count ?? 0),
    openReports: Number(openReportsRow?.count ?? 0),
  };

  const channels = (channelRows.results as Array<Record<string, unknown>>).map((channel) => ({
    ...channel,
    publicLive: liveSlugs.has(String(channel.slug ?? "")),
  }));

  return Response.json(
    {
      initialized: Number(stats.organizations) > 0,
      stats,
      needsAction,
      channels,
      titles,
      programmes: programmeRows.results,
      destinations: destinationRows.results,
      audit: auditRows.results,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
