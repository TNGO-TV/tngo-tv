import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;

  const db = getD1();
  const [counts, channelRows, programmeRows, destinationRows, auditRows] = await Promise.all([
    db
      .prepare(
        `
          SELECT
            (SELECT COUNT(*) FROM organizations WHERE id = ?) AS organizations,
            (SELECT COUNT(*) FROM channels WHERE organization_id = ?) AS channels,
            (SELECT COUNT(*) FROM programmes WHERE organization_id = ?) AS programmes,
            (SELECT COUNT(*) FROM programmes WHERE organization_id = ? AND status = 'draft') AS drafts,
            (SELECT COUNT(*) FROM programmes WHERE organization_id = ? AND status IN ('metadata_check', 'rights_review', 'safety_review', 'editorial_review')) AS "inReview",
            (SELECT COUNT(*) FROM live_events WHERE organization_id = ? AND status IN ('scheduled', 'provisioning', 'ready', 'live')) AS "liveEvents",
            (SELECT COUNT(*) FROM media_assets WHERE organization_id = ? AND id = 'asset_owner_playback_check' AND status = 'ready') AS "systemTestReady",
            (SELECT COUNT(*) FROM media_uploads WHERE organization_id = ?) AS "mediaUploads",
            (SELECT COUNT(*) FROM media_processing_jobs WHERE organization_id = ? AND status IN ('awaiting_provider', 'blocked_rights', 'queued', 'processing')) AS "processingQueue",
            (SELECT COUNT(*) FROM media_processing_jobs WHERE organization_id = ? AND status = 'processing') AS "streamProcessing",
            (SELECT COUNT(*) FROM media_processing_jobs WHERE organization_id = ? AND status = 'ready') AS "streamReady",
            (SELECT COUNT(*) FROM media_processing_jobs WHERE organization_id = ? AND status IN ('failed', 'provider_error')) AS "streamFailed"
        `,
      )
      .bind(...Array(12).fill(auth.organizationId))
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
  ]);

  const stats = counts ?? {
    organizations: 0,
    channels: 0,
    programmes: 0,
    drafts: 0,
    inReview: 0,
    liveEvents: 0,
    systemTestReady: 0,
    mediaUploads: 0,
    processingQueue: 0,
  };

  return Response.json(
    {
      initialized: Number(stats.organizations) > 0,
      stats,
      channels: channelRows.results,
      programmes: programmeRows.results,
      destinations: destinationRows.results,
      audit: auditRows.results,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
