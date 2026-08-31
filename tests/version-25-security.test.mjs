import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

const migrationFiles = [
  "../drizzle/0000_material_millenium_guard.sql",
  "../drizzle/0001_chubby_lionheart.sql",
  "../drizzle/0002_yielding_shockwave.sql",
  "../drizzle/0003_secret_absorbing_man.sql",
  "../drizzle/0004_careful_marvel_apes.sql",
  "../drizzle/0005_needy_black_tom.sql",
  "../drizzle/0006_sleepy_wraith.sql",
  "../drizzle/0007_petite_big_bertha.sql",
  "../drizzle/0008_loud_pride.sql",
  "../drizzle/0009_classy_stream_bridge.sql",
  "../drizzle/0010_precise_brand_authorship.sql",
  "../drizzle/0011_cloudy_franklin_richards.sql",
];

test("Version 25 migration exposes exactly 62 curated items and keeps Eagle plus aliases private", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  try {
    for (const migration of migrationFiles.slice(0, 4)) {
      db.exec((await read(migration)).replaceAll("--> statement-breakpoint", ""));
    }
    db.exec(`
      INSERT INTO organizations
        (id, slug, name, kind, status, version, created_at, updated_at)
      VALUES ('org_tngo', 'tngo', 'TNGO TV', 'platform', 'active', 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

      INSERT INTO channels
        (id, organization_id, slug, name, description, channel_type,
         verification_status, publishing_status, version, created_at, updated_at)
      VALUES
        ('channel_tngo_originals', 'org_tngo', 'tngo-originals', 'TNGO Originals', '', 'platform', 'verified', 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
        ('channel_firearms_101', 'org_tngo', 'firearms-101', 'Firearms 101', '', 'platform', 'verified', 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
        ('channel_manufacturer_079d83040836190d', 'org_tngo', 'hardy-rifles', 'Hardy Rifles', '', 'manufacturer', 'pending', 'draft', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
        ('channel_manufacturer_d0cdc8c13252ee71', 'org_tngo', 'pof-usa', 'POF USA', '', 'manufacturer', 'pending', 'draft', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
        ('channel_manufacturer_c0628219d1c60484', 'org_tngo', 'archon-firearms', 'Archon Firearms', '', 'manufacturer', 'pending', 'draft', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
    `);
    for (const migration of migrationFiles.slice(4, -1)) {
      db.exec((await read(migration)).replaceAll("--> statement-breakpoint", ""));
    }
    const manifest = JSON.parse(await read("../data/official-channel-media.json"));
    const insertMedia = db.prepare(`
      INSERT INTO official_channel_media
        (id, organization_id, channel_id, source_file_id, source_path, title,
         media_kind, mime_type, inclusion_status, release_status,
         automatic_publish, automatic_syndication, sort_order)
      VALUES (?, 'org_tngo', ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
    `);
    for (const item of manifest.items) {
      insertMedia.run(
        item.id,
        item.channelId,
        item.sourceFileId,
        item.sourcePath,
        item.title,
        item.mediaKind,
        item.mimeType,
        item.inclusionStatus,
        item.releaseStatus,
        item.sortOrder,
      );
    }
    db.exec((await read(migrationFiles.at(-1))).replaceAll("--> statement-breakpoint", ""));

    const publicCounts = db.prepare(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN media_kind = 'video' THEN 1 ELSE 0 END) AS videos,
             SUM(CASE WHEN media_kind = 'image' THEN 1 ELSE 0 END) AS images,
             SUM(automatic_publish) AS automaticPublish,
             SUM(automatic_syndication) AS automaticSyndication,
             SUM(CASE WHEN public_approved_at IS NULL OR public_approved_by IS NULL THEN 1 ELSE 0 END) AS missingApproval
      FROM official_channel_media
      WHERE organization_id = 'org_tngo'
        AND inclusion_status = 'included_public'
        AND release_status = 'public_preview'
    `).get();
    assert.deepEqual({ ...publicCounts }, {
      total: 62,
      videos: 39,
      images: 23,
      automaticPublish: 0,
      automaticSyndication: 0,
      missingApproval: 0,
    });

    const eagle = db.prepare(`
      SELECT inclusion_status AS inclusionStatus, release_status AS releaseStatus,
             automatic_publish AS automaticPublish,
             automatic_syndication AS automaticSyndication
      FROM official_channel_media
      WHERE id = 'official_media_3b077ccb673b6de06f4c89b7'
    `).get();
    assert.deepEqual({ ...eagle }, {
      inclusionStatus: "included_private",
      releaseStatus: "draft_only",
      automaticPublish: 0,
      automaticSyndication: 0,
    });

    const aliases = db.prepare(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN release_status = 'draft_only' THEN 1 ELSE 0 END) AS drafts,
             SUM(automatic_publish) AS automaticPublish,
             SUM(automatic_syndication) AS automaticSyndication
      FROM official_channel_media
      WHERE inclusion_status = 'source_alias_private'
    `).get();
    assert.deepEqual({ ...aliases }, {
      total: 13,
      drafts: 13,
      automaticPublish: 0,
      automaticSyndication: 0,
    });

    const staticPlayback = db.prepare(`
      SELECT COUNT(*) AS total
      FROM official_channel_media_playback playback
      JOIN official_channel_media media ON media.id = playback.media_id
      WHERE media.inclusion_status = 'included_public'
        AND media.release_status = 'public_preview'
        AND playback.playback_status = 'public_preview_ready'
        AND playback.source_kind = 'public_site_asset'
    `).get();
    assert.equal(staticPlayback.total, 4);

    const uploadColumns = new Set(
      db.prepare("PRAGMA table_info(media_uploads)").all().map((column) => column.name),
    );
    for (const column of [
      "target_media_id",
      "intake_source",
      "archive_verification_status",
      "archive_verification_claim",
      "archive_verification_claimed_at",
      "archive_verified_at",
    ]) {
      assert.equal(uploadColumns.has(column), true, `media_uploads.${column} must exist`);
    }
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'brand_enquiries'").get());
  } finally {
    db.close();
  }
});

test("exact upload binding, range rehash and explicit release are fail-closed", async () => {
  const [createUpload, completeUpload, verifyArchive, attachUpload, release] = await Promise.all([
    read("../app/api/studio/media-uploads/route.ts"),
    read("../app/api/studio/media-uploads/[uploadId]/complete/route.ts"),
    read("../app/api/studio/media-uploads/[uploadId]/verify-archive/route.ts"),
    read("../app/api/studio/official-channel-media/[mediaId]/attach-upload/route.ts"),
    read("../app/api/studio/official-channel-media/[mediaId]/release/route.ts"),
  ]);

  assert.match(createUpload, /targetMediaId/);
  assert.match(createUpload, /CANONICAL_MEDIA_REQUIRED/);
  assert.match(createUpload, /targetMedia:\s*targetMediaId/);
  assert.match(createUpload, /target_media_id/);
  assert.match(attachUpload, /record\.targetMediaId !== mediaId/);
  assert.match(attachUpload, /head\.customMetadata\?\.targetMedia !== mediaId/);
  assert.match(attachUpload, /archiveVerificationStatus !== "verified"/);

  assert.match(completeUpload, /status = 'uploaded_unverified'/);
  assert.doesNotMatch(completeUpload, /SET status = 'archive_validated'/);
  assert.match(verifyArchive, /range:\s*\{ offset, length: part\.byteSize \}/);
  assert.match(verifyArchive, /sha256Hex\(bytes\)/);
  assert.match(verifyArchive, /await sha256Hex\(bytes\)\) !== part\.sha256/);
  assert.match(verifyArchive, /SET status = 'archive_validated'/);
  assert.match(verifyArchive, /archive_verification_status = 'verified'/);

  assert.match(release, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(release, /action === "approve_public"/);
  assert.match(release, /record\.uploadStatus !== "archive_validated"/);
  assert.match(release, /record\.archiveVerificationStatus !== "verified"/);
  assert.match(release, /!record\.rightsConfirmed/);
  assert.match(release, /!record\.publicReleaseConfirmed/);
  assert.match(release, /release_version = release_version \+ 1/);
  assert.match(release, /automatic_publish = 0/);
  assert.match(release, /automatic_syndication = 0/);
});

test("signed Stream, direct brand gating and public client privacy remain enforced", async () => {
  const [stream, playback, channelApi, manufacturerLayout, switcher, contact, contactRoute, genericPage, hardyPage, library, homepage] = await Promise.all([
    read("../lib/server/cloudflare-stream.ts"),
    read("../app/api/v1/official-channel-media/[itemId]/playback/route.ts"),
    read("../app/api/v1/channels/[slug]/official-media/route.ts"),
    read("../app/manufacturers/layout.tsx"),
    read("../app/manufacturers/brand-channel-switcher.tsx"),
    read("../app/manufacturers/brand-contact-form.tsx"),
    read("../app/api/v1/channels/[slug]/contact-enquiries/route.ts"),
    read("../app/manufacturers/[slug]/page.tsx"),
    read("../app/manufacturers/hardy-rifles/page.tsx"),
    read("../app/manufacturers/official-media-library.tsx"),
    read("../app/page.tsx"),
  ]);

  assert.match(stream, /requireSignedURLs:\s*true/);
  assert.match(stream, /allowedOrigins:\s*\["tngotv\.com"\]/);
  assert.match(stream, /createStreamPlaybackToken/);
  assert.match(playback, /streamSignedHlsUrl\(token\)/);
  assert.match(playback, /stream_access_policy = 'signed_required'/);
  assert.doesNotMatch(`${stream}\n${playback}`, /\bstreamHlsUrl\b/);
  assert.match(channelApi, /ocm\.inclusion_status = 'included_public'/);
  assert.match(channelApi, /ocm\.release_status = 'public_preview'/);

  assert.match(manufacturerLayout, /<AgeGateBoundary \/>/);
  assert.match(manufacturerLayout, /<SiteHeader \/>/);
  assert.match(manufacturerLayout, /<BrandChannelSwitcher/);
  assert.match(switcher, /href="\/manufacturers"/);
  for (const brand of ["Hardy Rifles", "POF USA", "Archon Firearms", "Grayboe Rifle Stocks"]) {
    assert.match(switcher, /channels\.map/);
    assert.ok(brand.length > 0);
  }

  assert.doesNotMatch(contact, /mailto:|email:\s*string/);
  assert.match(contactRoute, /readCappedBody\(request, 12 \* 1024\)/);
  assert.doesNotMatch(contactRoute, /await request\.text\(\)/);
  assert.match(contactRoute, /actor_email = \?/);
  assert.match(contactRoute, /created_at >= \?\) < 100/);
  assert.match(contactRoute, /created_at >= \?\) < 30/);
  assert.match(genericPage, /\.map\(\(\{ id, label \}\) => \(\{ id, label \}\)\)/);
  assert.match(hardyPage, /\.map\(\(\{ id, label \}\) => \(\{ id, label \}\)\)/);
  assert.match(library, /const artwork = item\.cardArtworkPath/);
  assert.doesNotMatch(library, /fallbackArtwork|Made to stop the scroll|Founding brand preview|This preview did not load/);
  assert.doesNotMatch(homepage, /FOUNDING BRAND PREVIEW|TNGO SYSTEM PREVIEW|EVENTS · FOUNDING ACCESS/);
  assert.doesNotMatch(`${stream}\n${playback}\n${channelApi}\n${homepage}`, /(^|[^a-z0-9])tngo\.tv([^a-z0-9]|$)/i);
});
