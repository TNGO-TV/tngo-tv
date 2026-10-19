import { ownerIdentityAllowed } from "../../../../lib/server/customer-context";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import officialChannelMedia from "../../../../data/official-channel-media.json";
import { launchManufacturerChannels } from "../../../../lib/domain/manufacturer-channels";
import { housePartnerMessages } from "../../../../lib/domain/partner-messages";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError, requireActor, requireSameOrigin, requestId } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";

const academyChannelSeeds = [
  { id: "channel_academy_range_day", slug: "range-day", name: "Range Day", position: 1 },
  { id: "channel_academy_competition_shooting", slug: "competition-shooting", name: "Competition Shooting", position: 2 },
  { id: "channel_academy_gunsmith", slug: "gunsmith", name: "Gunsmith", position: 3 },
  { id: "channel_academy_skills", slug: "skills", name: "Skills", position: 4 },
] as const;

const destinations = [
  ["destination_tngo", "TNGO first-party", "tngo", "owned", "ready", "first_party"],
  ["destination_youtube", "YouTube", "youtube", "oauth", "not_connected", "automatic_policy_gate"],
  ["destination_facebook", "Facebook", "facebook", "oauth", "not_connected", "automatic_policy_gate"],
  ["destination_instagram", "Instagram Live", "instagram", "operator_assisted", "not_connected", "manual_review"],
  ["destination_x", "X Live", "x", "operator_assisted", "not_connected", "manual_review"],
] as const;

const VERSION_25_LAST_CURATED_SORT_ORDER = 76;
const GRAYBOE_EAGLE_DRAFT_ID = "official_media_3b077ccb673b6de06f4c89b7";

function isVersion25PublicMedia(item: (typeof officialChannelMedia.items)[number]) {
  return (
    item.inclusionStatus === "included_private" &&
    item.sortOrder <= VERSION_25_LAST_CURATED_SORT_ORDER &&
    item.id !== GRAYBOE_EAGLE_DRAFT_ID
  );
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = requireActor(request);
  if (auth.response) return auth.response;

  if (!ownerIdentityAllowed(auth.actor)) return apiError("BOOTSTRAP_OWNER_FORBIDDEN", "An explicitly authorised owner account is required.", 403);
  const db = getD1();
  const ownerCount = await db
    .prepare(`
      SELECT COUNT(*) AS count
      FROM organization_memberships
      WHERE organization_id = 'org_tngo'
        AND status = 'active' AND role IN ('owner', 'platform_owner')
    `)
    .first<{ count: number }>();
  if (Number(ownerCount?.count ?? 0) > 0) {
    const owner = await requireStudioOwner(request);
    if (owner.response) return owner.response;
  } else {
    const bootstrapOwner = env.TNGO_BOOTSTRAP_OWNER_EMAIL?.trim().toLowerCase() ?? "";
    if (!bootstrapOwner || auth.actor !== bootstrapOwner) {
      return apiError(
        "BOOTSTRAP_OWNER_FORBIDDEN",
        "Studio can only be initialised by the configured TNGO owner.",
        403,
      );
    }
  }
  const now = new Date().toISOString();
  const rid = requestId(request);
  const partnerSeeds = await Promise.all(
    housePartnerMessages.map(async (message) => ({
      ...message,
      requestSha256: await sha256Hex(JSON.stringify(message)),
    })),
  );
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
        "channel_academy",
        "org_tngo",
        "academy",
        "Academy",
        "TNGO’s parent learning channel for responsible firearms knowledge and owner education.",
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
    // Academy channels (owner, BUILD-PLAN.md 19 Oct 2026). Firearms 101 is seeded above.
    ...academyChannelSeeds.map((channel) =>
      db
        .prepare(`
          INSERT OR IGNORE INTO channels
            (id, organization_id, slug, name, description, channel_type,
             verification_status, publishing_status, version, created_at, updated_at)
          VALUES (?, 'org_tngo', ?, ?, '', 'platform', 'verified', 'active', 1, ?, ?)
        `)
        .bind(channel.id, channel.slug, channel.name, now, now),
    ),
    ...academyChannelSeeds.map((channel) =>
      db
        .prepare(`
          INSERT OR IGNORE INTO channel_hierarchy
            (id, organization_id, parent_channel_id, child_channel_id,
             position, status, version, created_at, updated_at)
          SELECT ?, 'org_tngo', parent.id, child.id, ?, 'active', 1, ?, ?
          FROM channels parent, channels child
          WHERE parent.organization_id = 'org_tngo' AND parent.slug = 'academy'
            AND child.organization_id = 'org_tngo' AND child.slug = ?
        `)
        .bind(`hierarchy_academy_${channel.slug.replaceAll("-", "_")}`, channel.position, now, now, channel.slug),
    ),
    ...launchManufacturerChannels.map((channel) =>
      db
        .prepare(`
          INSERT OR IGNORE INTO channels
            (id, organization_id, slug, name, description, channel_type,
             verification_status, publishing_status, version, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'manufacturer', 'verified', 'active', 1, ?, ?)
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
    ...launchManufacturerChannels.map((channel) =>
      db
        .prepare(`
          UPDATE channels
          SET channel_type = 'manufacturer',
              verification_status = 'verified',
              publishing_status = 'active',
              version = version + 1,
              updated_at = ?
          WHERE organization_id = 'org_tngo' AND slug = ?
            AND (channel_type <> 'manufacturer'
              OR verification_status <> 'verified'
              OR publishing_status <> 'active')
        `)
        .bind(now, channel.slug),
    ),
    ...launchManufacturerChannels.map((channel) =>
      db
        .prepare(`
          INSERT OR IGNORE INTO channel_studio_workspaces
            (channel_id, organization_id, status, template_key, template_version,
             terms_version, created_by, updated_by, version, created_at, updated_at)
          SELECT c.id, c.organization_id, 'active', 'standard_channel_v1', 1,
                 'manufacturer_media_terms_v1', ?, ?, 1, ?, ?
          FROM channels c
          WHERE c.organization_id = 'org_tngo' AND c.slug = ?
            AND c.channel_type = 'manufacturer'
            AND c.verification_status = 'verified'
            AND c.publishing_status = 'active'
        `)
        .bind(auth.actor, auth.actor, now, now, channel.slug),
    ),
    db
      .prepare(`
        INSERT OR IGNORE INTO channel_hierarchy
          (id, organization_id, parent_channel_id, child_channel_id,
           position, status, version, created_at, updated_at)
        SELECT 'hierarchy_academy_firearms_101', 'org_tngo', parent.id, child.id,
               0, 'active', 1, ?, ?
        FROM channels parent, channels child
        WHERE parent.organization_id = 'org_tngo' AND parent.slug = 'academy'
          AND child.organization_id = 'org_tngo' AND child.slug = 'firearms-101'
      `)
      .bind(now, now),
    ...launchManufacturerChannels.map((channel) =>
      db
        .prepare(`
          INSERT OR IGNORE INTO channel_relationship_disclosures
            (id, organization_id, channel_id, disclosure_kind, disclosure_text,
             legal_entity_name, version, status, recorded_by, effective_from, created_at)
          SELECT ?, 'org_tngo', c.id, 'official_channel_authorship', ?, NULL,
                 1, 'active', ?, ?, ?
          FROM channels c
          WHERE c.organization_id = 'org_tngo' AND c.slug = ?
        `)
        .bind(
          `authorship_${channel.slug}_v1`,
          channel.officialChannelDisclosure,
          auth.actor,
          now,
          now,
          channel.slug,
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
                    1, 'active', ?, ?, ?)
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
    ...partnerSeeds.map((message) =>
      db
        .prepare(`
          INSERT OR IGNORE INTO partner_messages
            (id, organization_id, internal_name, partner_name, disclosure_label,
             headline, body, cta_label, desktop_asset_id, alt_text,
             destination_url, destination_host, slot_key, position,
             presentation_theme, status, starts_at, ends_at,
             create_idempotency_key, create_request_sha256, version,
             created_by, updated_by, created_at, updated_at, archived_at, deleted_at)
          VALUES (?, 'org_tngo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                  1, 'system@tngotv.com', 'system@tngotv.com', ?, ?, NULL, NULL)
        `)
        .bind(
          message.id,
          message.internalName,
          message.partnerName,
          message.disclosureLabel,
          message.headline,
          message.body,
          message.ctaLabel,
          message.desktopAssetId,
          message.altText,
          message.destinationUrl,
          message.destinationHost,
          message.slotKey,
          message.position,
          message.presentationTheme,
          message.status,
          message.startsAt,
          message.endsAt,
          message.createIdempotencyKey,
          message.requestSha256,
          now,
          now,
        ),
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
          channels: 3 + launchManufacturerChannels.length,
          hierarchy: "Academy > Firearms 101",
          officialChannelMedia: officialChannelMedia.summary,
          partnerMessages: partnerSeeds.length,
        }),
        now,
      ),
  ];

  await db.batch(statements);

  const mediaStatements = officialChannelMedia.items.map((item) => {
    const publicLaunch = isVersion25PublicMedia(item);
    return db
      .prepare(`
        INSERT OR IGNORE INTO official_channel_media
          (id, organization_id, channel_id, source_provider, source_file_id,
           source_path, title, description, media_kind, mime_type, byte_size,
           width, height, rotation_degrees, orientation, duration_ms, collection,
           local_preview_path, archive_asset_id, inclusion_status, release_status,
           automatic_publish, automatic_syndication, sort_order,
           release_version, public_approved_at, public_approved_by,
           created_at, updated_at)
        VALUES (?, 'org_tngo', ?, 'google_drive', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                NULL, ?, ?, 0, 0, ?, 1, ?, ?, ?, ?)
      `)
      .bind(
        item.id,
        item.channelId,
        item.sourceFileId,
        item.sourcePath,
        item.title,
        item.description,
        item.mediaKind,
        item.mimeType,
        item.byteSize,
        item.width,
        item.height,
        item.rotationDegrees,
        item.orientation,
        item.durationMs,
        item.collection,
        item.localPreviewPath,
        publicLaunch ? "included_public" : item.inclusionStatus,
        publicLaunch ? "public_preview" : "draft_only",
        item.sortOrder,
        publicLaunch ? now : null,
        publicLaunch ? "system@tngotv.com" : null,
        now,
        now,
      );
  });

  for (let index = 0; index < mediaStatements.length; index += 40) {
    await db.batch(mediaStatements.slice(index, index + 40));
  }

  const presentationStatements = officialChannelMedia.items
    .filter((item) => item.mediaKind === "video" && item.cardArtworkPath && item.channelSection)
    .map((item) =>
      db
        .prepare(`
          INSERT INTO official_channel_media_presentation
            (media_id, card_artwork_path, channel_section, artwork_disclosure,
             version, created_at, updated_at)
          VALUES (?, ?, ?, ?, 1, ?, ?)
          ON CONFLICT(media_id) DO UPDATE SET
            card_artwork_path = excluded.card_artwork_path,
            channel_section = excluded.channel_section,
            artwork_disclosure = excluded.artwork_disclosure,
            updated_at = excluded.updated_at
        `)
        .bind(
          item.id,
          item.cardArtworkPath,
          item.channelSection,
          item.artworkDisclosure,
          now,
          now,
        ),
    );

  for (let index = 0; index < presentationStatements.length; index += 40) {
    await db.batch(presentationStatements.slice(index, index + 40));
  }

  const playbackStatements = officialChannelMedia.items
    .filter((item) => item.mediaKind === "video")
    .map((item) => {
      const publicPreview = isVersion25PublicMedia(item) && Boolean(item.previewPlaybackPath);
      return db
        .prepare(`
          INSERT INTO official_channel_media_playback
            (media_id, playback_status, preview_path, source_kind,
             version, created_at, updated_at)
          VALUES (?, ?, ?, ?, 1, ?, ?)
          ON CONFLICT(media_id) DO UPDATE SET
            playback_status = excluded.playback_status,
            preview_path = excluded.preview_path,
            source_kind = excluded.source_kind,
            updated_at = excluded.updated_at
          WHERE official_channel_media_playback.source_kind IN ('none', 'owner_only_site_asset')
        `)
        .bind(
          item.id,
          publicPreview ? "public_preview_ready" : item.playbackStatus,
          item.previewPlaybackPath,
          item.previewPlaybackPath
            ? publicPreview
              ? "public_site_asset"
              : "owner_only_site_asset"
            : "none",
          now,
          now,
        );
    });

  for (let index = 0; index < playbackStatements.length; index += 40) {
    await db.batch(playbackStatements.slice(index, index + 40));
  }

  return Response.json(
    { initialized: true, officialChannelMedia: officialChannelMedia.summary },
    { status: 201 },
  );
}
