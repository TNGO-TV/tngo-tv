import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("Version 11 migrations are additive and idempotent", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  for (const migration of [
    "../drizzle/0000_material_millenium_guard.sql",
    "../drizzle/0001_chubby_lionheart.sql",
    "../drizzle/0002_yielding_shockwave.sql",
    "../drizzle/0003_secret_absorbing_man.sql",
  ]) {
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
      ('channel_manufacturer_c0628219d1c60484', 'org_tngo', 'archon-firearms', 'Archon Firearms', '', 'manufacturer', 'pending', 'draft', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
      ('channel_unrelated', 'org_tngo', 'unchanged-channel', 'Unchanged Channel', 'Do not alter', 'creator', 'verified', 'active', 7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

    INSERT INTO channel_relationship_disclosures
      (id, organization_id, channel_id, disclosure_kind, disclosure_text,
       legal_entity_name, version, status, recorded_by, effective_from, created_at)
    VALUES
      ('relationship_hardy-rifles_us_distribution_v1', 'org_tngo',
       'channel_manufacturer_079d83040836190d', 'related_party_distribution',
       'Earlier disclosure.', NULL, 1, 'draft', 'owner@example.com', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
  `);

  const beforeContent = contentCounts(db);
  const v11Channels = (await read("../drizzle/0004_careful_marvel_apes.sql")).replaceAll("--> statement-breakpoint", "");
  const v11Media = (await read("../drizzle/0005_needy_black_tom.sql")).replaceAll("--> statement-breakpoint", "");
  const v11Presentation = (await read("../drizzle/0006_sleepy_wraith.sql")).replaceAll("--> statement-breakpoint", "");
  const v11Playback = (await read("../drizzle/0007_petite_big_bertha.sql")).replaceAll("--> statement-breakpoint", "");

  db.exec(v11Channels);
  db.exec(v11Media);
  db.exec(v11Presentation);
  db.exec(v11Playback);
  const firstState = databaseState(db);
  db.exec(v11Channels);
  db.exec(v11Media);
  db.exec(v11Presentation);
  db.exec(v11Playback);
  const secondState = databaseState(db);

  assert.deepEqual(secondState, firstState, "a second Version 11 migration pass must not change rows or versions");
  assert.deepEqual(contentCounts(db), beforeContent, "channel migration must not fabricate programmes, episodes or media");

  const brands = db.prepare(`
    SELECT slug, verification_status, publishing_status
    FROM channels
    WHERE organization_id = 'org_tngo' AND channel_type = 'manufacturer'
    ORDER BY slug
  `).all();
  assert.deepEqual(brands.map((row) => row.slug), ["archon-firearms", "grayboe-rifle-stocks", "hardy-rifles", "pof-usa"]);
  assert.ok(brands.every((row) => row.verification_status === "verified" && row.publishing_status === "active"));

  const hierarchy = db.prepare(`
    SELECT parent.slug AS parent, child.slug AS child, h.position
    FROM channel_hierarchy h
    JOIN channels parent ON parent.id = h.parent_channel_id
    JOIN channels child ON child.id = h.child_channel_id
  `).get();
  assert.deepEqual({ ...hierarchy }, { parent: "academy", child: "firearms-101", position: 0 });

  const authorship = db.prepare(`
    SELECT c.slug, d.disclosure_text
    FROM channel_relationship_disclosures d
    JOIN channels c ON c.id = d.channel_id
    WHERE d.disclosure_kind = 'official_channel_authorship' AND d.status = 'active'
    ORDER BY c.slug
  `).all();
  assert.deepEqual(authorship.map((row) => ({ ...row })), [
    { slug: "archon-firearms", disclosure_text: "From Archon Firearms’ official channel." },
    { slug: "grayboe-rifle-stocks", disclosure_text: "From Grayboe Rifle Stocks’ official channel." },
    { slug: "hardy-rifles", disclosure_text: "From Hardy Rifles’ official channel." },
    { slug: "pof-usa", disclosure_text: "From POF USA’s official channel." },
  ]);

  const hardyRelationship = db.prepare(`
    SELECT version, status FROM channel_relationship_disclosures
    WHERE channel_id = 'channel_manufacturer_079d83040836190d'
      AND disclosure_kind = 'related_party_distribution'
    ORDER BY version
  `).all();
  assert.deepEqual(hardyRelationship.map((row) => ({ ...row })), [{ version: 1, status: "draft" }, { version: 2, status: "active" }]);
  assert.deepEqual({ ...db.prepare("SELECT name, description, channel_type, version FROM channels WHERE id = 'channel_unrelated'").get() }, {
    name: "Unchanged Channel",
    description: "Do not alter",
    channel_type: "creator",
    version: 7,
  });

  db.close();
});

test("Version 11 homepage implements the supplied brief and recorded adjustments", async () => {
  const [homepage, styles, manufacturerConfig, apiContract] = await Promise.all([
    read("../app/page.tsx"),
    read("../app/v11.css"),
    read("../lib/domain/manufacturer-channels.ts"),
    read("../contracts/tngo-platform.openapi.yaml"),
  ]);

  const expectedNavigation = ["Watch", "Academy", "Creators", "Brands", "Shooting Sports", "Events"];
  let previous = -1;
  for (const label of expectedNavigation) {
    const position = homepage.indexOf(`>${label}<`);
    assert.ok(position > previous, `${label} must appear in the required navigation order`);
    previous = position;
  }
  assert.match(homepage, /<summary>Academy<\/summary>[\s\S]*?<a href="#firearms-101">Firearms 101<\/a>/);
  assert.match(homepage, /Independent by design\. Fair in coverage\. Truthful in reporting\./);
  assert.match(homepage, /Built for Freedom\.[\s\S]*Built for Independence\.[\s\S]*Built for Shooters\./);
  assert.match(homepage, /Embed the TNGO player into your own website/);
  assert.match(homepage, /No tiers\. No artificial milestones\. No pay-to-reach gates\./);
  assert.match(homepage, /Your channel is yours\./);
  assert.match(homepage, /WHY BRANDS JOIN/);
  assert.match(homepage, /ILLUSTRATIVE OPEN SCORECARD/);
  assert.match(styles, /\.playerSection/);
  assert.match(styles, /\.brandBenefits/);
  assert.doesNotMatch(homepage, /slice\(0,\s*1\)/);
  assert.equal((manufacturerConfig.match(/pilotLabel: "Verified Brand"/g) ?? []).length, 4);
  assert.equal((manufacturerConfig.match(/officialChannelDisclosure: "From /g) ?? []).length, 4);
  assert.match(apiContract, /https:\/\/tngotv\.com\/api/);
  assert.doesNotMatch(apiContract, /tngo\.tv/);
});

test("official brand libraries are database-controlled, private and source-labelled", async () => {
  const [manifestText, api, sourceRoute, bootstrap, library, libraryStyles, contactForm, manufacturerConfig, homepage] = await Promise.all([
    read("../data/official-channel-media.json"),
    read("../app/api/v1/channels/[slug]/official-media/route.ts"),
    read("../app/api/v1/official-channel-media/[itemId]/source/route.ts"),
    read("../app/api/studio/bootstrap/route.ts"),
    read("../app/manufacturers/official-media-library.tsx"),
    read("../app/manufacturers/official-media-library.css"),
    read("../app/manufacturers/brand-contact-form.tsx"),
    read("../lib/domain/manufacturer-channels.ts"),
    read("../app/page.tsx"),
  ]);
  const manifest = JSON.parse(manifestText);

  assert.equal(manifest.summary.canonicalVideos, 40);
  assert.equal(manifest.summary.aliasVideoSources, 13);
  assert.equal(manifest.summary.selectedImages, 23);
  assert.equal(manifest.summary.privatePreviewVideos, 4);
  assert.equal(manifest.items.length, 76);
  assert.equal(manifest.items.filter((item) => item.mediaKind === "video").length, 53);
  assert.equal(manifest.policy.driveAccess, "read_only");
  assert.equal(manifest.policy.releaseStatus, "draft_only");
  assert.equal(manifest.policy.automaticPublish, false);
  assert.equal(manifest.policy.automaticSyndication, false);
  assert.ok(manifest.items.every((item) => item.releaseStatus === "draft_only" && !item.automaticPublish && !item.automaticSyndication));
  assert.ok(manifest.items.every((item) => !item.sourcePath.split(/[\\/]/).includes("01. Strategy")));
  assert.ok(manifest.items.every((item) => !manifest.policy.excludedFileIds.includes(item.sourceFileId)));
  assert.equal(manifest.items.filter((item) => item.channelSlug === "pof-usa" && item.mediaKind === "video").length, 3);
  assert.ok(manifest.items.filter((item) => item.channelSlug === "pof-usa" && item.mediaKind === "video").every((item) => item.orientation === "landscape" && item.width === 1280 && item.height === 542));
  assert.equal(manifest.items.filter((item) => item.channelSlug === "archon-firearms" && item.inclusionStatus === "source_alias_private").length, 7);
  assert.equal(manifest.items.filter((item) => item.channelSlug === "grayboe-rifle-stocks" && item.inclusionStatus === "source_alias_private").length, 6);
  assert.ok(manifest.items.filter((item) => item.mediaKind === "image").every((item) => item.localPreviewPath?.startsWith("/brands/") && !item.localPreviewPath.includes("/public/")));
  assert.ok(manifest.items.filter((item) => item.mediaKind === "video").every((item) => item.cardArtworkPath?.startsWith("/brands/") && item.artworkDisclosure === "Brand-supplied channel artwork"));
  assert.ok(manifest.items.filter((item) => item.mediaKind === "video").every((item) => item.channelSection));
  assert.equal(manifest.items.filter((item) => item.playbackStatus === "private_preview_ready").length, 4);
  assert.equal(manifest.items.filter((item) => item.channelSlug === "pof-usa" && item.playbackStatus === "private_preview_ready").length, 3);
  assert.equal(manifest.items.filter((item) => item.channelSlug === "hardy-rifles" && item.playbackStatus === "private_preview_ready").length, 1);
  assert.ok(manifest.items.filter((item) => item.playbackStatus === "private_preview_ready").every((item) => /^\/.+\.mp4$/.test(item.previewPlaybackPath)));
  assert.deepEqual(
    Object.fromEntries(["Meet the line up", "How it’s made", "Class Hardy"].map((section) => [section, manifest.items.filter((item) => item.channelSlug === "hardy-rifles" && item.mediaKind === "video" && item.channelSection === section).length])),
    { "Meet the line up": 7, "How it’s made": 7, "Class Hardy": 7 },
  );

  assert.match(api, /FROM official_channel_media/);
  assert.match(api, /LEFT JOIN official_channel_media_presentation/);
  assert.match(api, /LEFT JOIN official_channel_media_playback/);
  assert.match(api, /safePrivatePreviewPath/);
  assert.match(api, /ocm\.release_status = 'draft_only'/);
  assert.match(api, /automatic_publish = 0/);
  assert.match(api, /automatic_syndication = 0/);
  assert.match(sourceRoute, /requireStudioOwner/);
  assert.match(sourceRoute, /SOURCE_ROUTE_RETIRED/);
  assert.match(sourceRoute, /\n\s*410,/);
  assert.doesNotMatch(sourceRoute, /drive\.google\.com|Location|redirect/);
  assert.match(library, /Films worth watching\. Stories worth keeping\./);
  assert.match(library, /Brand-supplied channel artwork/);
  assert.match(library, /Every film remains a draft\. Nothing is automatically published or syndicated\./);
  assert.match(library, /TNGO PLAYER/);
  assert.match(library, /officialPlayCue/);
  assert.match(library, /officialPlayerControls/);
  assert.match(library, /officialMediaType film/);
  assert.match(library, /officialMediaType photo/);
  assert.match(library, /Private archive intake pending/);
  assert.match(library, /<video/);
  assert.doesNotMatch(library, /<video[\s\S]{0,500}\n\s+controls(?:\s|>)/);
  assert.doesNotMatch(library, /sourceUrl|target="_blank"|Open official source/);
  assert.match(libraryStyles, /\.officialPlayCue i[\s\S]*?height:\s*25px/);
  assert.match(libraryStyles, /\.officialPlayerControls[\s\S]*?bottom:\s*0/);
  assert.doesNotMatch(library, /officialMediaLogo/);
  let priorHardySection = -1;
  for (const section of ["Meet the line up", "How it’s made", "Class Hardy"]) {
    const position = library.indexOf(`"${section}"`);
    assert.ok(position > priorHardySection, `${section} must appear in Hardy's requested display order`);
    priorHardySection = position;
  }
  assert.match(bootstrap, /INSERT INTO official_channel_media_presentation/);
  assert.match(bootstrap, /INSERT INTO official_channel_media_playback/);
  assert.match(bootstrap, /ON CONFLICT\(media_id\) DO UPDATE/);
  for (const email of ["sales@hardyrifle.co.nz", "int@hardyrifle.co.nz", "sales@pof-usa.com", "technical@pof-usa.com", "info@archonfirearms.com", "support@grayboe.com", "sales@grayboe.com"]) {
    assert.match(manufacturerConfig, new RegExp(email.replace(".", "\\.")));
  }
  assert.match(contactForm, /mailto:/);
  assert.match(contactForm, /name="enquiryRoute"/);
  assert.match(contactForm, /aria-live="polite"/);
  assert.match(contactForm, /TNGO does not receive, store or forward your message/);
  assert.doesNotMatch(`${homepage}\n${library}\n${contactForm}`, />Manufacturer Published</i);
});

test("selected official stills are present and match their recorded hashes", async () => {
  const selected = JSON.parse(await read("../data/selected-brand-media.json"));
  assert.equal(selected.items.length, 23);

  for (const item of selected.items) {
    const bytes = await readFile(new URL(`..${item.outputPath}`, import.meta.url));
    assert.equal(bytes.byteLength, item.outputBytes, item.outputPath);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), item.sha256, item.outputPath);
    assert.match(item.outputPath, /^\/public\/brands\/(hardy|pof|archon|grayboe)\/media\/.+\.webp$/);
  }
});

function contentCounts(db) {
  return {
    programmes: db.prepare("SELECT COUNT(*) AS count FROM programmes").get().count,
    episodes: db.prepare("SELECT COUNT(*) AS count FROM episodes").get().count,
    mediaAssets: db.prepare("SELECT COUNT(*) AS count FROM media_assets").get().count,
    mediaBindings: db.prepare("SELECT COUNT(*) AS count FROM media_bindings").get().count,
  };
}

function databaseState(db) {
  return {
    channels: db.prepare("SELECT id, slug, verification_status, publishing_status, version FROM channels ORDER BY id").all(),
    hierarchy: db.prepare("SELECT * FROM channel_hierarchy ORDER BY id").all(),
    disclosures: db.prepare("SELECT id, channel_id, disclosure_kind, disclosure_text, version, status FROM channel_relationship_disclosures ORDER BY id").all(),
    audits: db.prepare("SELECT id, action, payload_json FROM audit_events ORDER BY id").all(),
  };
}
