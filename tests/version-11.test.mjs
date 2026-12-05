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
  const v11Channels = (await read("../drizzle/0004_careful_marvel_apes.sql")).replaceAll(
    "--> statement-breakpoint",
    "",
  );
  const v11Media = (await read("../drizzle/0005_needy_black_tom.sql")).replaceAll(
    "--> statement-breakpoint",
    "",
  );
  const v11Presentation = (await read("../drizzle/0006_sleepy_wraith.sql")).replaceAll(
    "--> statement-breakpoint",
    "",
  );
  const v11Playback = (await read("../drizzle/0007_petite_big_bertha.sql")).replaceAll(
    "--> statement-breakpoint",
    "",
  );
  const v11Partners = (await read("../drizzle/0008_loud_pride.sql")).replaceAll(
    "--> statement-breakpoint",
    "",
  );
  const preciseAuthorship = (await read("../drizzle/0010_precise_brand_authorship.sql")).replaceAll(
    "--> statement-breakpoint",
    "",
  );

  db.exec(v11Channels);
  db.exec(v11Media);
  db.exec(v11Presentation);
  db.exec(v11Playback);
  db.exec(v11Partners);
  db.exec(preciseAuthorship);
  const firstState = databaseState(db);
  db.exec(v11Channels);
  db.exec(v11Media);
  db.exec(v11Presentation);
  db.exec(v11Playback);
  db.exec(v11Partners);
  db.exec(preciseAuthorship);
  const secondState = databaseState(db);

  assert.deepEqual(
    secondState,
    firstState,
    "a second Version 11 migration pass must not change rows or versions",
  );
  assert.deepEqual(
    contentCounts(db),
    beforeContent,
    "channel migration must not fabricate programmes, episodes or media",
  );

  const brands = db
    .prepare(
      `
    SELECT slug, verification_status, publishing_status
    FROM channels
    WHERE organization_id = 'org_tngo' AND channel_type = 'manufacturer'
    ORDER BY slug
  `,
    )
    .all();
  assert.deepEqual(
    brands.map((row) => row.slug),
    ["archon-firearms", "grayboe-rifle-stocks", "hardy-rifles", "pof-usa"],
  );
  assert.ok(
    brands.every(
      (row) => row.verification_status === "verified" && row.publishing_status === "active",
    ),
  );

  const hierarchy = db
    .prepare(
      `
    SELECT parent.slug AS parent, child.slug AS child, h.position
    FROM channel_hierarchy h
    JOIN channels parent ON parent.id = h.parent_channel_id
    JOIN channels child ON child.id = h.child_channel_id
  `,
    )
    .get();
  assert.deepEqual({ ...hierarchy }, { parent: "academy", child: "firearms-101", position: 0 });

  const authorship = db
    .prepare(
      `
    SELECT c.slug, d.disclosure_text
    FROM channel_relationship_disclosures d
    JOIN channels c ON c.id = d.channel_id
    WHERE d.disclosure_kind = 'official_channel_authorship' AND d.status = 'active'
      AND d.version = (
        SELECT MAX(latest.version)
        FROM channel_relationship_disclosures latest
        WHERE latest.channel_id = d.channel_id
          AND latest.disclosure_kind = d.disclosure_kind
          AND latest.status = 'active'
      )
    ORDER BY c.slug
  `,
    )
    .all();
  assert.deepEqual(
    authorship.map((row) => ({ ...row })),
    [
      { slug: "archon-firearms", disclosure_text: "From Archon Firearms’s official channel." },
      {
        slug: "grayboe-rifle-stocks",
        disclosure_text: "From Grayboe Rifle Stocks’s official channel.",
      },
      { slug: "hardy-rifles", disclosure_text: "From Hardy Rifles’s official channel." },
      { slug: "pof-usa", disclosure_text: "From POF USA’s official channel." },
    ],
  );

  const authorshipVersions = db
    .prepare(
      `
    SELECT c.slug, d.version, d.status
    FROM channel_relationship_disclosures d
    JOIN channels c ON c.id = d.channel_id
    WHERE d.disclosure_kind = 'official_channel_authorship'
    ORDER BY c.slug, d.version
  `,
    )
    .all();
  assert.deepEqual(
    authorshipVersions.map((row) => ({ ...row })),
    [
      { slug: "archon-firearms", version: 1, status: "active" },
      { slug: "archon-firearms", version: 2, status: "active" },
      { slug: "grayboe-rifle-stocks", version: 1, status: "active" },
      { slug: "grayboe-rifle-stocks", version: 2, status: "active" },
      { slug: "hardy-rifles", version: 1, status: "active" },
      { slug: "hardy-rifles", version: 2, status: "active" },
      { slug: "pof-usa", version: 1, status: "active" },
    ],
  );

  const hardyRelationship = db
    .prepare(
      `
    SELECT version, status FROM channel_relationship_disclosures
    WHERE channel_id = 'channel_manufacturer_079d83040836190d'
      AND disclosure_kind = 'related_party_distribution'
    ORDER BY version
  `,
    )
    .all();
  assert.deepEqual(
    hardyRelationship.map((row) => ({ ...row })),
    [
      { version: 1, status: "draft" },
      { version: 2, status: "active" },
    ],
  );
  assert.deepEqual(
    {
      ...db
        .prepare(
          "SELECT name, description, channel_type, version FROM channels WHERE id = 'channel_unrelated'",
        )
        .get(),
    },
    {
      name: "Unchanged Channel",
      description: "Do not alter",
      channel_type: "creator",
      version: 7,
    },
  );

  const placements = db
    .prepare(
      `
    SELECT id, slot_key, disclosure_label, status, desktop_asset_id
    FROM partner_messages
    ORDER BY slot_key
  `,
    )
    .all();
  assert.deepEqual(
    placements.map((row) => ({ ...row })),
    [
      {
        id: "partner_house_field_v11",
        slot_key: "home_after_hunting",
        disclosure_label: "tngo_house_message",
        status: "active",
        desktop_asset_id: null,
      },
      {
        id: "partner_house_origin_v11",
        slot_key: "home_after_origin",
        disclosure_label: "tngo_house_message",
        status: "active",
        desktop_asset_id: null,
      },
      {
        id: "partner_house_brands_v11",
        slot_key: "home_before_events",
        disclosure_label: "tngo_house_message",
        status: "active",
        desktop_asset_id: null,
      },
    ],
  );

  db.close();
});

test("Version 11 homepage implements the supplied brief and recorded adjustments", async () => {
  const [homepage, siteHeader, styles, player, placements, manufacturerConfig, apiContract] =
    await Promise.all([
      Promise.all([
        read("../app/page.tsx"),
        read("../app/homepage-view.tsx"),
        read("../lib/domain/homepage.ts"),
      ]).then((parts) => parts.join("\n")),
      read("../app/site-header.tsx"),
      read("../app/v11.css"),
      read("../app/home-media-player.tsx"),
      read("../app/homepage-partner-slot.tsx"),
      read("../lib/domain/manufacturer-channels.ts"),
      read("../contracts/tngo-platform.openapi.yaml"),
    ]);

  const expectedNavigation = [
    "Watch",
    "Academy",
    "Community",
    "Creators",
    "Brands",
    "Shooting Sports",
    "Events",
  ];
  let previous = -1;
  for (const label of expectedNavigation) {
    const position = siteHeader.indexOf(`>${label}<`);
    assert.ok(position > previous, `${label} must appear in the required navigation order`);
    previous = position;
  }
  assert.match(siteHeader, /href="\/academy"[^>]*>Academy<\/a>/);
  assert.doesNotMatch(siteHeader, /My library|<summary>Academy/);
  assert.doesNotMatch(
    homepage,
    /Northline M2|FORMAT CONCEPT|ILLUSTRATIVE OPEN SCORECARD|Membership pool/,
  );
  assert.match(styles, /\.playerSection/);
  assert.match(styles, /\.brandBenefits/);
  assert.doesNotMatch(homepage, /coming soon|in development|IN PREPARATION/i);
  assert.match(player, /poster = "\/branding\/tngo-white\.png"/);
  assert.match(player, /poster=\{poster\}/);
  assert.match(player, /homePlayerPosterArtwork/);
  assert.match(player, /source && artwork/);
  assert.match(player, /homePlayerPlayCue/);
  assert.match(player, /role="group"\s+aria-label="TNGO player controls"/);
  assert.match(styles, /\.homePlayerStage video\s*\{[\s\S]*?object-fit:\s*contain/);
  assert.doesNotMatch(player, /<video[\s\S]{0,500}\scontrols(?:\s|>)/);
  assert.doesNotMatch(player, /autoPlay|autoplay/);
  // Home v3.1 (thread 1) supersedes the v11 single-film frame: the featured film leads Stories, Features follow the owner order.
  assert.match(homepage, /<EditorialHeader active="Home"/);
  assert.doesNotMatch(homepage, /<CardWheel /);
  assert.doesNotMatch(homepage, /carbon-hunter|HomepagePartnerSlot/);
  assert.match(homepage, /visibleHomeMedia/);
  assert.match(homepage, /<HomeNewsSection /);
  assert.match(placements, /IntersectionObserver/);
  assert.match(placements, /intersectionRatio >= 0\.5/);
  assert.match(placements, /1_000/);
  assert.match(styles, /\.sitePrimaryNav > a,[\s\S]*?font-size:\s*15px/);
  assert.match(styles, /@media \(max-width: 1100px\)[\s\S]*?font-size:\s*14px/);
  assert.match(
    styles,
    /@media \(max-width: 900px\)[\s\S]*?\.sitePrimaryNav > a,[\s\S]*?font-size:\s*14px/,
  );
  assert.doesNotMatch(styles, /\.sitePrimaryNav > a,[\s\S]{0,180}?font-size:\s*10px/);
  assert.match(
    styles,
    /@media \(max-width: 900px\)[\s\S]*?\.sitePrimaryNav \{[\s\S]*?display:\s*flex/,
  );
  assert.match(styles, /\.academyNav\[open\][\s\S]*?display:\s*flex/);
  assert.match(styles, /\.partnerPlacementPair \.homepagePartnerPlacement:only-child/);
  assert.doesNotMatch(homepage, /slice\(0,\s*1\)/);
  assert.equal((manufacturerConfig.match(/pilotLabel: "Verified Brand"/g) ?? []).length, 4);
  assert.equal((manufacturerConfig.match(/officialChannelDisclosure: "From /g) ?? []).length, 4);
  assert.doesNotMatch(manufacturerConfig, /(?:Rifles|Firearms|Stocks)\u2019s official channel/);
  assert.match(apiContract, /https:\/\/tngo\.tv\/api/);
});

test("all four brand suites inherit the same responsive primary navigation", async () => {
  const [
    siteHeader,
    manufacturerLayout,
    genericPage,
    hardyPage,
    globals,
    styles,
    genericStyles,
    hardyStyles,
    libraryStyles,
  ] = await Promise.all([
    read("../app/site-header.tsx"),
    read("../app/manufacturers/layout.tsx"),
    read("../app/brands/[slug]/page.tsx"),
    read("../app/brands/[slug]/page.tsx"),
    read("../app/globals.css"),
    read("../app/v11.css"),
    read("../app/manufacturers/[slug]/official-channel.css"),
    read("../app/manufacturers/hardy-rifles/hardy.css"),
    read("../app/manufacturers/official-media-library.css"),
  ]);

  assert.match(siteHeader, /href="\/watch"/);
  for (const target of ["creators", "shooting-sports"]) {
    assert.ok(
      siteHeader.includes(`href="/${target}"`),
      `${target} must have a dedicated public destination`,
    );
  }
  assert.ok(siteHeader.includes('destination("events")'));
  assert.match(siteHeader, /home \? "" : "\/"/);
  assert.match(siteHeader, /const brandsDestination = "\/brands"/);
  assert.match(siteHeader, /href=\{brandsDestination\}[^>]*>Brands/);
  assert.match(manufacturerLayout, /<SiteHeader \/>/);
  assert.match(manufacturerLayout, /<AgeGateBoundary \/>/);
  assert.match(manufacturerLayout, /<BrandChannelSwitcher/);
  assert.doesNotMatch(genericPage, /contact\.recipients/);
  assert.match(hardyPage, /<BrandPage channel=\{channel\}/);
  assert.doesNotMatch(genericPage, /officialTopbar|Official channel navigation/);
  assert.doesNotMatch(hardyPage, /hardyTopbar|Hardy official channel navigation/);
  assert.doesNotMatch(
    `${genericStyles}\n${hardyStyles}`,
    /(?:officialTopbar|hardyTopbar)[\s\S]{0,80}display:\s*none/,
  );
  assert.doesNotMatch(`${globals}\n${styles}`, /(?:^|[}\s])header\s*\{/m);
  assert.doesNotMatch(`${globals}\n${styles}`, /(?:^|[}\s])nav\s*\{/m);
  assert.match(
    styles,
    /@media \(max-width: 900px\)[\s\S]*?\.sitePrimaryNav \{[\s\S]*?overflow-x:\s*auto/,
  );
  assert.match(globals, /\.siteHeader a:focus-visible/);
  assert.match(globals, /min-height:44px/);
  assert.match(libraryStyles, /\.officialFilmSectionHead[\s\S]*?position:\s*static/);
  assert.match(libraryStyles, /\.officialPlayerHead[\s\S]*?position:\s*static/);
  assert.match(genericPage, /<BrandPage /);
  assert.match(hardyStyles, /grid-template-columns:repeat\(4,1fr\)/);
});

test("first-party homepage placements are owner-controlled and fail closed", async () => {
  const [
    migration,
    listRoute,
    detailRoute,
    uploadRoute,
    publicRoute,
    publicAsset,
    impression,
    click,
    studioPage,
  ] = await Promise.all([
    read("../drizzle/0008_loud_pride.sql"),
    read("../app/api/studio/partner-messages/route.ts"),
    read("../app/api/studio/partner-messages/[messageId]/route.ts"),
    read("../app/api/studio/partner-assets/route.ts"),
    read("../app/api/v1/partners/home/route.ts"),
    read("../app/api/v1/partners/assets/[assetId]/route.ts"),
    read("../app/api/v1/partners/[messageId]/impression/route.ts"),
    read("../app/api/v1/partners/[messageId]/click/route.ts"),
    read("../app/studio/partners/page.tsx"),
  ]);

  assert.match(migration, /CREATE TABLE IF NOT EXISTS `partner_messages`/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS `partner_events`/);
  assert.match(migration, /INSERT OR IGNORE INTO `partner_messages`/);
  assert.equal((migration.match(/'tngo_house_message'/g) ?? []).length >= 3, true);
  assert.match(listRoute, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(listRoute, /INSERT OR IGNORE INTO partner_messages/);
  assert.match(listRoute, /createdNow/);
  assert.match(detailRoute, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(uploadRoute, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(uploadRoute, /partner_banner_image/);
  assert.match(uploadRoute, /PNG, JPEG or WebP/);
  assert.match(uploadRoute, /SVG, GIF and HTML are not accepted/);
  assert.match(uploadRoute, /pngDimensions/);
  assert.match(uploadRoute, /jpegDimensions/);
  assert.match(uploadRoute, /webpDimensions/);
  assert.match(uploadRoute, /validDimensions/);
  assert.match(publicRoute, /pm\.status IN \('active', 'scheduled'\)/);
  assert.match(publicRoute, /pm\.starts_at IS NULL OR pm\.starts_at <= \?/);
  assert.match(publicRoute, /pm\.ends_at IS NULL OR pm\.ends_at > \?/);
  assert.match(publicAsset, /pm\.status IN \('active', 'scheduled'\)/);
  assert.match(impression, /requireSameOrigin/);
  assert.match(impression, /INSERT OR IGNORE INTO partner_events/);
  assert.match(click, /SELECT destination_url AS destinationUrl/);
  assert.doesNotMatch(publicRoute, /dangerouslySetInnerHTML|script|remote.*creative/i);
  assert.match(studioPage, /New message/);
  assert.match(studioPage, /Pause/);
  assert.match(studioPage, /Archive/);
  assert.match(studioPage, /Delete/);
  assert.match(studioPage, /type="datetime-local"/);
  assert.match(studioPage, /URL\.createObjectURL/);
  assert.match(studioPage, /setForm\(emptyForm\(\)\)/);
  assert.doesNotMatch(`${studioPage}\n${publicRoute}`, /dangerouslySetInnerHTML/);
});

test("source imports stay private while approved brand libraries are public and source-labelled", async () => {
  const [
    manifestText,
    api,
    sourceRoute,
    bootstrap,
    library,
    libraryStyles,
    contactForm,
    manufacturerConfig,
    homepage,
  ] = await Promise.all([
    read("../data/official-channel-media.json"),
    read("../app/api/v1/channels/[slug]/official-media/route.ts"),
    read("../app/api/v1/official-channel-media/[itemId]/source/route.ts"),
    read("../app/api/studio/bootstrap/route.ts"),
    read("../app/manufacturers/official-media-library.tsx"),
    read("../app/manufacturers/official-media-library.css"),
    read("../app/manufacturers/brand-contact-form.tsx"),
    read("../lib/domain/manufacturer-channels.ts"),
    Promise.all([
      read("../app/page.tsx"),
      read("../app/homepage-view.tsx"),
      read("../lib/domain/homepage.ts"),
    ]).then((parts) => parts.join("\n")),
  ]);
  const manifest = JSON.parse(manifestText);

  assert.equal(manifest.summary.canonicalVideos, 40);
  assert.equal(manifest.summary.aliasVideoSources, 13);
  assert.equal(manifest.summary.selectedImages, 23);
  assert.equal(manifest.summary.publicMedia, 62);
  assert.equal(manifest.summary.publicVideos, 39);
  assert.equal(manifest.summary.canonicalDraftVideos, 1);
  assert.equal(manifest.summary.publicPreviewVideos, 0);
  assert.equal(manifest.items.length, 76);
  assert.equal(manifest.items.filter((item) => item.mediaKind === "video").length, 53);
  assert.equal(manifest.policy.driveAccess, "read_only");
  assert.equal(manifest.policy.defaultReleaseStatus, "draft_only");
  assert.equal(manifest.policy.automaticPublish, false);
  assert.equal(manifest.policy.automaticSyndication, false);
  assert.ok(
    manifest.items.every(
      (item) =>
        item.releaseStatus === "draft_only" && !item.automaticPublish && !item.automaticSyndication,
    ),
  );
  assert.ok(
    manifest.items.every((item) => !item.sourcePath.split(/[\\/]/).includes("01. Strategy")),
  );
  assert.ok(
    manifest.items.every((item) => !manifest.policy.excludedFileIds.includes(item.sourceFileId)),
  );
  assert.equal(
    manifest.items.filter((item) => item.channelSlug === "pof-usa" && item.mediaKind === "video")
      .length,
    3,
  );
  assert.ok(
    manifest.items
      .filter((item) => item.channelSlug === "pof-usa" && item.mediaKind === "video")
      .every(
        (item) => item.orientation === "landscape" && item.width === 1280 && item.height === 542,
      ),
  );
  assert.equal(
    manifest.items.filter(
      (item) =>
        item.channelSlug === "archon-firearms" && item.inclusionStatus === "source_alias_private",
    ).length,
    7,
  );
  assert.equal(
    manifest.items.filter(
      (item) =>
        item.channelSlug === "grayboe-rifle-stocks" &&
        item.inclusionStatus === "source_alias_private",
    ).length,
    6,
  );
  assert.ok(
    manifest.items
      .filter((item) => item.mediaKind === "image")
      .every(
        (item) =>
          item.localPreviewPath?.startsWith("/brands/") &&
          !item.localPreviewPath.includes("/public/"),
      ),
  );
  assert.ok(
    manifest.items
      .filter((item) => item.mediaKind === "video")
      .every(
        (item) =>
          item.cardArtworkPath?.startsWith("/brands/") &&
          item.artworkDisclosure === "Brand-supplied channel artwork",
      ),
  );
  assert.ok(
    manifest.items
      .filter((item) => item.mediaKind === "video")
      .every((item) => item.channelSection),
  );
  assert.ok(manifest.items.every((item) => item.previewPlaybackPath === null));
  assert.ok(manifest.items.every((item) => item.playbackStatus !== "private_preview_ready"));
  assert.deepEqual(
    Object.fromEntries(
      ["Meet the line up", "How it’s made", "Class Hardy"].map((section) => [
        section,
        manifest.items.filter(
          (item) =>
            item.channelSlug === "hardy-rifles" &&
            item.mediaKind === "video" &&
            item.channelSection === section,
        ).length,
      ]),
    ),
    { "Meet the line up": 7, "How it’s made": 7, "Class Hardy": 7 },
  );

  assert.match(api, /FROM official_channel_media/);
  assert.match(api, /LEFT JOIN official_channel_media_presentation/);
  assert.match(api, /LEFT JOIN official_channel_media_playback/);
  assert.doesNotMatch(api, /previewPlaybackPath|public_site_asset/);
  assert.match(api, /safeImageAssetPath/);
  assert.match(api, /hasConsistentDeclaredMediaType/);
  assert.doesNotMatch(api, /\.\.\.item/);
  assert.match(api, /title:\s*Number\(item\.editorialVersion\) > 0/);
  assert.match(api, /:\s*publicMediaTitle\(item\.publicTitle\)/);
  assert.match(api, /playbackStatus:\s*streamReady \? "ready" : "preparing"/);
  assert.match(api, /playableVideos/);
  assert.match(api, /pendingVideos/);
  assert.doesNotMatch(api, /rejectedTypeMismatches|sourceRecords|videoSourceRecords|aliases/);
  assert.match(api, /ocm\.inclusion_status = 'included_public'/);
  assert.match(api, /ocm\.release_status = 'public_preview'/);
  assert.match(api, /automatic_publish = 0/);
  assert.match(api, /automatic_syndication = 0/);
  assert.match(sourceRoute, /requireStudioOwner/);
  assert.match(sourceRoute, /SOURCE_ROUTE_RETIRED/);
  assert.match(sourceRoute, /\n\s*410,/);
  assert.doesNotMatch(sourceRoute, /drive\.google\.com|Location|redirect/);
  assert.match(library, />Videos<\/h2>/);
  assert.match(library, /Brand-supplied channel artwork/);
  assert.doesNotMatch(
    library,
    /Owner provenance note|source records|private R2 hashing|syndicated automatically/,
  );
  assert.doesNotMatch(library, /The master remains safely archived/);
  assert.match(library, /TNGO PLAYER/);
  assert.match(library, /const artwork = item\.cardArtworkPath/);
  assert.doesNotMatch(library, /fallbackArtwork/);
  assert.match(library, /officialPlayCue/);
  assert.match(library, /officialPlayerControls/);
  assert.doesNotMatch(library, /officialMediaType|>Photo<|>PHOTO|\.toUpperCase\(\)\} VIDEO/);
  assert.match(library, /Processing/);
  assert.match(library, /officialMediaVisualPending/);
  assert.match(library, /if \(!isPlaybackReady\(item\)\) return/);
  assert.match(library, /onError=/);
  assert.doesNotMatch(library, /Private archive intake pending/);
  assert.match(library, /<video/);
  assert.doesNotMatch(library, /<video[\s\S]{0,500}\n\s+controls(?:\s|>)/);
  assert.doesNotMatch(library, /sourceUrl|Open official source/);
  // Full-size photographs may open separately; imported source URLs stay private.
  const newTabLinks = [...library.matchAll(/<a\b[^>]*\btarget="_blank"[^>]*>/g)];
  assert.equal(newTabLinks.length, 1);
  assert.match(newTabLinks[0][0], /href=\{item\.localPreviewPath!\}/);
  assert.match(newTabLinks[0][0], /rel="noopener noreferrer"/);
  assert.match(libraryStyles, /\.officialPlayCue i[\s\S]*?height:\s*25px/);
  assert.match(libraryStyles, /\.officialPendingCue i[\s\S]*?height:\s*25px/);
  assert.match(libraryStyles, /\.officialPlayerError/);
  assert.match(libraryStyles, /\.officialPlayerControls[\s\S]*?bottom:\s*0/);
  assert.doesNotMatch(library, /officialMediaLogo/);
  assert.doesNotMatch(library, /showHardyJourney|preferredOrder/);
  assert.match(bootstrap, /INSERT INTO official_channel_media_presentation/);
  assert.match(bootstrap, /INSERT INTO official_channel_media_playback/);
  assert.match(bootstrap, /ON CONFLICT\(media_id\) DO UPDATE/);
  for (const email of [
    "sales@hardyrifle.co.nz",
    "int@hardyrifle.co.nz",
    "sales@pof-usa.com",
    "technical@pof-usa.com",
    "info@archonfirearms.com",
    "support@grayboe.com",
    "sales@grayboe.com",
  ]) {
    assert.match(manufacturerConfig, new RegExp(email.replace(".", "\\.")));
  }
  assert.doesNotMatch(contactForm, /mailto:|email:\s*string/);
  assert.match(contactForm, /fetch\([\s\S]*?\/contact-enquiries/);
  assert.match(contactForm, /"idempotency-key": submissionKey\.current/);
  assert.match(contactForm, /name="enquiryRoute"/);
  assert.match(contactForm, /name="consentConfirmed"/);
  assert.match(contactForm, /aria-live="polite"/);
  assert.match(contactForm, /Allow TNGO to store this enquiry and pass it to/);
  assert.doesNotMatch(`${homepage}\n${library}\n${contactForm}`, />Manufacturer Published</i);
});

test("retained official stills match their recorded hashes and retired files are absent", async () => {
  const selected = JSON.parse(await read("../data/selected-brand-media.json"));
  assert.equal(selected.items.length, 23);

  for (const item of selected.items) {
    const file = new URL(`..${item.outputPath}`, import.meta.url);
    if (/^\/public\/brands\/(?:archon|grayboe|hardy)\//.test(item.outputPath)) {
      await assert.rejects(readFile(file), { code: "ENOENT" });
      continue;
    }
    const bytes = await readFile(file);
    assert.equal(bytes.byteLength, item.outputBytes, item.outputPath);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), item.sha256, item.outputPath);
    assert.match(
      item.outputPath,
      /^\/public\/brands\/(hardy|pof|archon|grayboe)\/media\/.+\.webp$/,
    );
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
    channels: db
      .prepare(
        "SELECT id, slug, verification_status, publishing_status, version FROM channels ORDER BY id",
      )
      .all(),
    hierarchy: db.prepare("SELECT * FROM channel_hierarchy ORDER BY id").all(),
    disclosures: db
      .prepare(
        "SELECT id, channel_id, disclosure_kind, disclosure_text, version, status FROM channel_relationship_disclosures ORDER BY id",
      )
      .all(),
    audits: db.prepare("SELECT id, action, payload_json FROM audit_events ORDER BY id").all(),
    partnerMessages: db
      .prepare("SELECT id, slot_key, status, version FROM partner_messages ORDER BY id")
      .all(),
    partnerEvents: db
      .prepare("SELECT id, message_id, event_type FROM partner_events ORDER BY id")
      .all(),
  };
}
