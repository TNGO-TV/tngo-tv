import { getD1 } from "../../../../db";
import { requireActor } from "../../../../lib/server/request";

export async function GET(request: Request) {
  const auth = requireActor(request);
  if (auth.response) return auth.response;

  const db = getD1();
  const [counts, channelRows, programmeRows, destinationRows, auditRows] =
    await Promise.all([
      db
        .prepare(`
          SELECT
            (SELECT COUNT(*) FROM organizations) AS organizations,
            (SELECT COUNT(*) FROM channels) AS channels,
            (SELECT COUNT(*) FROM programmes) AS programmes,
            (SELECT COUNT(*) FROM programmes WHERE status = 'draft') AS drafts,
            (SELECT COUNT(*) FROM programmes WHERE status IN ('metadata_check', 'rights_review', 'safety_review', 'editorial_review')) AS "inReview",
            (SELECT COUNT(*) FROM live_events WHERE status IN ('scheduled', 'provisioning', 'ready', 'live')) AS "liveEvents",
            (SELECT COUNT(*) FROM media_assets WHERE id = 'asset_system_test' AND status = 'ready') AS "systemTestReady",
            (SELECT COUNT(*) FROM media_uploads) AS "mediaUploads",
            (SELECT COUNT(*) FROM media_processing_jobs WHERE status IN ('awaiting_provider', 'blocked_rights', 'queued', 'processing')) AS "processingQueue"
        `)
        .first<Record<string, number>>(),
      db
        .prepare(`
          SELECT id, name, slug, channel_type AS channelType,
                 verification_status AS verificationStatus,
                 publishing_status AS publishingStatus,
                 (SELECT disclosure_text
                    FROM channel_relationship_disclosures crd
                   WHERE crd.channel_id = channels.id
                     AND crd.disclosure_kind = 'official_channel_authorship'
                     AND crd.status = 'active'
                   ORDER BY crd.version DESC LIMIT 1) AS officialChannelDisclosure,
                 (SELECT disclosure_text
                    FROM channel_relationship_disclosures crd
                   WHERE crd.channel_id = channels.id
                     AND crd.disclosure_kind = 'related_party_distribution'
                     AND crd.status = 'active'
                   ORDER BY crd.version DESC LIMIT 1) AS relationshipDisclosure,
                 (SELECT status
                    FROM channel_relationship_disclosures crd
                   WHERE crd.channel_id = channels.id
                     AND crd.disclosure_kind = 'related_party_distribution'
                   ORDER BY crd.version DESC LIMIT 1) AS relationshipDisclosureStatus
          FROM channels
          ORDER BY name ASC
        `)
        .all(),
      db
        .prepare(`
          SELECT p.id, p.title, p.slug, p.classification, p.status,
                 p.rights_confirmed AS rightsConfirmed, p.updated_at AS updatedAt,
                 c.name AS channelName
          FROM programmes p
          JOIN channels c ON c.id = p.channel_id
          ORDER BY p.updated_at DESC, p.created_at DESC
          LIMIT 20
        `)
        .all(),
      db
        .prepare(`
          SELECT id, name, provider, auth_mode AS authMode,
                 status, policy_mode AS policyMode
          FROM distribution_destinations
          ORDER BY CASE provider
            WHEN 'tngo' THEN 0
            WHEN 'youtube' THEN 1
            WHEN 'facebook' THEN 2
            WHEN 'instagram' THEN 3
            WHEN 'x' THEN 4
            ELSE 5 END
        `)
        .all(),
      db
        .prepare(`
          SELECT action, entity_type AS entityType, entity_id AS entityId,
                 actor_email AS actorEmail, created_at AS occurredAt
          FROM audit_events
          ORDER BY created_at DESC
          LIMIT 8
        `)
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

  return Response.json({
    initialized: Number(stats.organizations) > 0,
    stats,
    channels: channelRows.results,
    programmes: programmeRows.results,
    destinations: destinationRows.results,
    audit: auditRows.results,
  });
}
