import { getD1 } from "../../../../db";
import { launchManufacturerChannels } from "../../../../lib/domain/manufacturer-channels";
import { requireActor, requireSameOrigin, requestId } from "../../../../lib/server/request";

const destinations = [
  ["destination_tngo", "TNGO first-party", "tngo", "owned", "ready", "first_party"],
  ["destination_youtube", "YouTube", "youtube", "oauth", "not_connected", "automatic_policy_gate"],
  ["destination_facebook", "Facebook", "facebook", "oauth", "not_connected", "automatic_policy_gate"],
  ["destination_instagram", "Instagram Live", "instagram", "operator_assisted", "not_connected", "manual_review"],
  ["destination_x", "X Live", "x", "operator_assisted", "not_connected", "manual_review"],
] as const;

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = requireActor(request);
  if (auth.response) return auth.response;

  const db = getD1();
  const now = new Date().toISOString();
  const rid = requestId(request);
  const statements = [
    db
      .prepare(`
        INSERT OR IGNORE INTO organizations
          (id, slug, name, kind, status, version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind("org_tngo", "tngo", "TNGO TV", "platform", "active", 1, now, now),
    db
      .prepare(`
        INSERT OR IGNORE INTO organization_memberships
          (id, organization_id, user_email, role, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .bind(
        `membership_${crypto.randomUUID()}`,
        "org_tngo",
        auth.actor,
        "owner",
        "active",
        now,
      ),
    db
      .prepare(`
        INSERT OR IGNORE INTO channels
          (id, organization_id, slug, name, description, channel_type,
           verification_status, publishing_status, version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        "channel_tngo_originals",
        "org_tngo",
        "tngo-originals",
        "TNGO Originals",
        "Independent original programming commissioned and governed by TNGO.",
        "platform",
        "verified",
        "active",
        1,
        now,
        now,
      ),
    db
      .prepare(`
        INSERT OR IGNORE INTO channels
          (id, organization_id, slug, name, description, channel_type,
           verification_status, publishing_status, version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        "channel_firearms_101",
        "org_tngo",
        "firearms-101",
        "Firearms 101",
        "A permanent safety, maintenance and responsible-familiarisation library.",
        "platform",
        "verified",
        "active",
        1,
        now,
        now,
      ),
    ...launchManufacturerChannels.map((channel) =>
      db
        .prepare(`
          INSERT OR IGNORE INTO channels
            (id, organization_id, slug, name, description, channel_type,
             verification_status, publishing_status, version, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'manufacturer', 'pending', 'draft', 1, ?, ?)
        `)
        .bind(
          channel.id,
          "org_tngo",
          channel.slug,
          channel.name,
          channel.description,
          now,
          now,
        ),
    ),
    ...launchManufacturerChannels
      .filter((channel) => channel.relationshipDisclosure)
      .map((channel) =>
        db
          .prepare(`
            INSERT OR IGNORE INTO channel_relationship_disclosures
              (id, organization_id, channel_id, disclosure_kind, disclosure_text,
               legal_entity_name, version, status, recorded_by, effective_from, created_at)
            VALUES (?, 'org_tngo', ?, 'related_party_distribution', ?, NULL,
                    1, 'draft', ?, ?, ?)
          `)
          .bind(
            `relationship_${channel.slug}_us_distribution_v1`,
            channel.id,
            channel.relationshipDisclosure,
            auth.actor,
            now,
            now,
          ),
      ),
    ...destinations.map(([id, name, provider, authMode, status, policyMode]) =>
      db
        .prepare(`
          INSERT OR IGNORE INTO distribution_destinations
            (id, organization_id, name, provider, auth_mode, status,
             policy_mode, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .bind(id, "org_tngo", name, provider, authMode, status, policyMode, now, now),
    ),
    db
      .prepare(`
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        `audit_${crypto.randomUUID()}`,
        "org_tngo",
        auth.actor,
        "studio.bootstrap",
        "organization",
        "org_tngo",
        rid,
        JSON.stringify({
          destinations: destinations.length,
          channels: 2 + launchManufacturerChannels.length,
        }),
        now,
      ),
  ];

  await db.batch(statements);

  return Response.json({ initialized: true }, { status: 201 });
}
