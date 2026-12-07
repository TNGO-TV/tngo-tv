import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("the public review build is polished, reviewable and protected from indexing", async () => {
  const [layout, robots, worker, header, homepage, foundingBrandsApi] = await Promise.all([
    read("../app/layout.tsx"),
    read("../app/robots.ts"),
    read("../worker/index.ts"),
    read("../app/site-header.tsx"),
    Promise.all([
      read("../app/page.tsx"),
      read("../app/homepage-view.tsx"),
      read("../lib/domain/homepage.ts"),
    ]).then((parts) => parts.join("\n")),
    read("../app/api/v1/channels/founding-brands/route.ts"),
  ]);

  assert.match(
    layout,
    /robots:\s*\{[\s\S]*?index:\s*false[\s\S]*?follow:\s*false[\s\S]*?nocache:\s*true/,
  );
  assert.match(layout, /noimageindex:\s*true/);
  assert.match(robots, /allow:\s*"\/"/);
  assert.match(worker, /x-robots-tag/);
  assert.match(worker, /noindex, nofollow, noarchive, noimageindex/);
  assert.match(header, />Watch<|>Academy<|>Brands</);
  assert.doesNotMatch(header, /FOUNDING PREVIEW|OWNER PREVIEW/);
  assert.doesNotMatch(header, /href="\/studio"/);
  assert.match(
    homepage,
    /sectionNames: Record<string,string> = \{ hero:'Card wheel', brands:'Brands', academy:'Academy', creators:'Creators', events:'Events', news:'News' \}/,
  );
  assert.doesNotMatch(
    homepage,
    /FOUNDING BRAND PREVIEW|TNGO SYSTEM PREVIEW|EVENTS · FOUNDING ACCESS|OWNER PREVIEW/,
  );
  assert.match(foundingBrandsApi, /channels\.map\(\(channel\) => \(\{/);
  assert.doesNotMatch(foundingBrandsApi, /id:\s*channel\.id|verificationStatus|publishingStatus/);
});

test("Version 12 Studio pages and APIs fail closed to non-owners", async () => {
  const [studioLayout, bootstrap, overview, programmes, playbackTest] = await Promise.all([
    read("../app/studio/layout.tsx"),
    read("../app/api/studio/bootstrap/route.ts"),
    read("../app/api/studio/overview/route.ts"),
    read("../app/api/studio/programmes/route.ts"),
    read("../app/api/studio/playback-test/route.ts"),
  ]);

  assert.match(studioLayout, /requireCustomerUser\("\/studio"\)/);
  assert.match(studioLayout, /role IN \('owner', 'platform_owner'\)/);
  assert.match(studioLayout, /if \(!membership\) \{/);
  assert.match(studioLayout, /ownerCount/);
  assert.match(studioLayout, /TNGO_BOOTSTRAP_OWNER_EMAIL/);
  assert.match(studioLayout, /Number\(ownerCount\?\.count \?\? 0\) === 0/);
  assert.match(studioLayout, /Boolean\(bootstrapOwner\)/);
  assert.match(studioLayout, /user\.email\.trim\(\)\.toLowerCase\(\) === bootstrapOwner/);
  assert.match(studioLayout, /if \(!canBootstrap\) notFound\(\)/);
  assert.doesNotMatch(studioLayout, /if \(!membership\) notFound\(\)/);
  assert.match(bootstrap, /TNGO_BOOTSTRAP_OWNER_EMAIL/);
  assert.match(bootstrap, /BOOTSTRAP_OWNER_FORBIDDEN/);
  assert.match(bootstrap, /auth\.actor !== bootstrapOwner/);
  assert.doesNotMatch(bootstrap, /INSERT INTO official_channel_media_playback/);
  assert.doesNotMatch(bootstrap, /public_site_asset/);
  assert.match(overview, /await requireStudioOwner\(request\)/);
  assert.match(programmes, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(playbackTest, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
});

test("the Hardy Drive manifest is not imported into a public client component", async () => {
  const client = await read("../app/studio/intake/page.tsx");
  assert.doesNotMatch(client, /hardy-drive-manifest/);
  await assert.rejects(read("../lib/server/hardy-drive-intake.ts"), { code: "ENOENT" });
});

test("Mux handoff is explicit, signed and cannot publish or syndicate", async () => {
  const [muxApi, processing, source, attach, submit, webhook, playback, channelApi] =
    await Promise.all([
      read("../lib/server/mux-api.ts"),
      read("../lib/server/mux-processing.ts"),
      read("../app/api/internal/asset-source/[assetId]/route.ts"),
      read("../app/api/studio/official-channel-media/[mediaId]/attach-upload/route.ts"),
      read("../app/api/studio/media-processing/[jobId]/submit/route.ts"),
      read("../app/api/webhooks/mux/route.ts"),
      read("../app/api/v1/official-channel-media/[itemId]/playback/route.ts"),
      read("../app/api/v1/channels/[slug]/official-media/route.ts"),
    ]);

  assert.match(muxApi, /playback_policies: \["signed"\]/);
  assert.match(processing, /MUX_SIGNED_PLAYBACK_REQUIRED/);
  assert.match(processing, /MUX_PROVIDER_IDENTITY_MISMATCH/);
  assert.match(processing, /MUX_STATE_CONFLICT/);
  assert.match(processing, /'signed_required'/);
  assert.doesNotMatch(processing, /UPDATE official_channel_media\s+SET/);
  assert.match(source, /verifyMediaSourceSignature\(`asset:\$\{assetId\}`/);
  assert.match(source, /rights_confirmed = 1/);
  assert.doesNotMatch(source, /public_release_confirmed = 1/);
  assert.match(source, /music_rights_status IN \('none', 'owned', 'licensed'\)/);
  assert.match(source, /mu\.status = 'archive_validated'/);
  assert.match(source, /mu\.archive_verification_status = 'verified'/);
  assert.match(source, /ocm\.inclusion_status = 'included_private'/);
  assert.match(source, /ocm\.release_status = 'draft_only'/);
  assert.match(source, /ocm\.inclusion_status = 'included_public'/);
  assert.match(source, /ocm\.release_status = 'public_preview'/);
  assert.match(source, /serveR2Range/);
  assert.doesNotMatch(source, /drive\.google\.com|source_file_id|source_path/);
  assert.match(attach, /requireBrandMediaUpload\(request, uploadId, "brand_editor"/);
  assert.match(attach, /ARCHIVE_IDENTITY_MISMATCH/);
  assert.match(attach, /record\.targetMediaId !== mediaId/);
  assert.match(attach, /record\.archiveVerificationStatus !== "verified"/);
  assert.match(attach, /automatic_publish = 0/);
  assert.match(attach, /automatic_syndication = 0/);
  assert.match(attach, /INSERT OR IGNORE INTO audit_events/);
  assert.match(submit, /status = 'submitting'/);
  assert.match(submit, /MUX_NOT_CONFIGURED/);
  assert.match(submit, /mux\.findAssets\(muxProcessingPassthrough/);
  assert.match(submit, /signedAssetSourceUrl\(job\.assetId, "https:\/\/tngo\.tv"\)/);
  assert.doesNotMatch(
    submit,
    /UPDATE official_channel_media[\s\S]{0,300}(?:release_status|automatic_publish|automatic_syndication)\s*=/,
  );
  assert.match(webhook, /verifyMuxWebhook\(body, request\.headers\.get\("mux-signature"\)/);
  assert.match(webhook, /MUX_WEBHOOK_TOO_LARGE/);
  assert.match(webhook, /MUX_WEBHOOK_RETRY/);
  assert.doesNotMatch(webhook, /UPDATE official_channel_media\s+SET/);
  assert.match(playback, /issueMuxPlayback\(getD1\(\), media\.assetId, access\.grant\.limits\)/);
  assert.match(playback, /playback\.source_kind = 'mux'/);
  assert.match(playback, /stream_access_policy = 'signed_required'/);
  assert.match(playback, /public_release_confirmed = 1/);
  assert.match(
    playback,
    /try \{[\s\S]*?issueMuxPlayback[\s\S]*?logError\("public\.brands\.playback", error[\s\S]*?503/,
  );
  assert.match(playback, /return playbackResponse\(\{ kind: "stream_hls", manifestUrl \}, access\.grant\)/);
  assert.match(channelApi, /playbackKind/);
  assert.match(channelApi, /stream_hls/);
  assert.match(channelApi, /ocm\.inclusion_status = 'included_public'/);
  assert.match(channelApi, /ocm\.release_status = 'public_preview'/);
  assert.match(channelApi, /ma\.stream_access_policy = 'signed_required'/);
  assert.match(channelApi, /public_upload\.public_release_confirmed = 1/);
});

test("Version 12 Stream bridge migration applies on a fresh chain and safely replays", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  for (const migration of [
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
  ]) {
    db.exec((await read(migration)).replaceAll("--> statement-breakpoint", ""));
  }

  const migration = (await read("../drizzle/0009_classy_stream_bridge.sql")).replaceAll(
    "--> statement-breakpoint",
    "",
  );
  const indexesBeforeReplay = db
    .prepare(
      `
      SELECT name, tbl_name AS tableName, sql
      FROM sqlite_master
      WHERE type = 'index' AND name IN (
        'media_assets_video_provider_asset_unique',
        'official_channel_media_archive_asset_unique'
      )
      ORDER BY name
    `,
    )
    .all()
    .map((row) => ({ ...row }));

  db.exec(migration);
  const indexesAfterReplay = db
    .prepare(
      `
      SELECT name, tbl_name AS tableName, sql
      FROM sqlite_master
      WHERE type = 'index' AND name IN (
        'media_assets_video_provider_asset_unique',
        'official_channel_media_archive_asset_unique'
      )
      ORDER BY name
    `,
    )
    .all()
    .map((row) => ({ ...row }));

  assert.equal(indexesBeforeReplay.length, 2);
  assert.deepEqual(indexesAfterReplay, indexesBeforeReplay);
  assert.ok(indexesBeforeReplay.every((index) => /CREATE UNIQUE INDEX/.test(index.sql)));
  assert.match(indexesBeforeReplay[0].sql, /WHERE .*provider_asset_id.* IS NOT NULL/);

  db.exec(`
    INSERT INTO organizations (id, slug, name, kind)
    VALUES ('org_migration_test', 'migration-test', 'Migration test', 'platform');
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type, verification_status, publishing_status)
    VALUES
      ('channel_migration_test', 'org_migration_test', 'migration-test', 'Migration test',
       'manufacturer', 'verified', 'active');
    INSERT INTO media_assets
      (id, organization_id, kind, video_provider, provider_asset_id, filename, mime_type, created_by)
    VALUES
      ('asset_stream_a', 'org_migration_test', 'video', 'cloudflare_stream', 'provider_uid_a',
       'a.mp4', 'video/mp4', 'owner@example.com'),
      ('asset_unassigned_a', 'org_migration_test', 'video', 'cloudflare_stream', NULL,
       'unassigned-a.mp4', 'video/mp4', 'owner@example.com'),
      ('asset_unassigned_b', 'org_migration_test', 'video', 'cloudflare_stream', NULL,
       'unassigned-b.mp4', 'video/mp4', 'owner@example.com');
    INSERT INTO official_channel_media
      (id, organization_id, channel_id, source_file_id, source_path, title,
       media_kind, mime_type, archive_asset_id)
    VALUES
      ('official_media_a', 'org_migration_test', 'channel_migration_test', 'source-a',
       'Brands/Test/a.mp4', 'A', 'video', 'video/mp4', 'asset_stream_a');
  `);

  assert.throws(
    () =>
      db.exec(`
        INSERT INTO media_assets
          (id, organization_id, kind, video_provider, provider_asset_id, filename, mime_type, created_by)
        VALUES
          ('asset_stream_duplicate', 'org_migration_test', 'video', 'cloudflare_stream',
           'provider_uid_a', 'duplicate.mp4', 'video/mp4', 'owner@example.com');
      `),
    /UNIQUE constraint failed: media_assets\.video_provider, media_assets\.provider_asset_id/,
  );
  assert.throws(
    () =>
      db.exec(`
        INSERT INTO official_channel_media
          (id, organization_id, channel_id, source_file_id, source_path, title,
           media_kind, mime_type, archive_asset_id)
        VALUES
          ('official_media_duplicate', 'org_migration_test', 'channel_migration_test', 'source-b',
           'Brands/Test/b.mp4', 'B', 'video', 'video/mp4', 'asset_stream_a');
      `),
    /UNIQUE constraint failed: official_channel_media\.archive_asset_id/,
  );
});

test("the TNGO player uses hls.js with signed playback", async () => {
  const [library, packageJson, packageLock] = await Promise.all([
    read("../app/manufacturers/official-media-library.tsx"),
    read("../package.json"),
    read("../package-lock.json"),
  ]);
  assert.match(library, /import Hls from "hls\.js"/);
  assert.match(library, /video\.canPlayType\("application\/vnd\.apple\.mpegurl"\)/);
  assert.match(library, /Hls\.isSupported\(\)/);
  assert.match(library, /hls\.attachMedia\(video\)/);
  assert.match(library, /hls\.loadSource/);
  assert.match(
    library,
    /const hls = hlsRef\.current;[\s\S]*?hlsRef\.current = null;[\s\S]*?hls\?\.destroy\(\)/,
  );
  assert.match(library, /type PlayerPhase = "loading" \| "ready" \| "buffering" \| "error"/);
  assert.match(
    library,
    /onCanPlay=\{\(event\) => \{[\s\S]*?setPlayerCanPlay\(true\)[\s\S]*?setPlayerPhase\("ready"\)/,
  );
  assert.match(library, /playerPlayIntentRef\.current[\s\S]*?event\.currentTarget\.play\(\)/);
  assert.match(library, /role="group" aria-label="TNGO player controls"/);
  assert.doesNotMatch(library, /autoPlay|autoplay/);
  assert.match(library, /onWaiting=\{\(\) => \{[\s\S]*?setPlayerPhase\("buffering"\)[\s\S]*?\}\}/);
  assert.match(library, /data\.fatal && !disposed[\s\S]*?failPlayer\(\)/);
  assert.doesNotMatch(library, /previewPlaybackPath|static_mp4/);
  assert.match(library, /item\.playbackKind === "stream_hls"[\s\S]*?item\.playbackEndpoint/);
  assert.match(packageJson, /"hls\.js": "1\.7\.0"/);
  assert.match(packageLock, /"node_modules\/hls\.js"/);
  assert.match(packageLock, /"version": "1\.7\.0"/);
});

test("brand contact forms are bounded, first-party and keep recipient emails server-side", async () => {
  const [contact, route, genericPage, hardyPage] = await Promise.all([
    read("../app/manufacturers/brand-contact-form.tsx"),
    read("../app/api/v1/channels/[slug]/contact-enquiries/route.ts"),
    read("../app/brands/[slug]/page.tsx"),
    read("../app/brands/[slug]/page.tsx"),
  ]);
  assert.doesNotMatch(contact, /mailto:|email:\s*string/);
  assert.match(contact, /fetch\([\s\S]*?\/contact-enquiries/);
  assert.match(contact, /"idempotency-key": submissionKey\.current/);
  for (const limit of [120, 254, 100, 160, 2000]) {
    assert.match(contact, new RegExp(`maxLength=\\{${limit}\\}`));
  }
  assert.match(contact, /name="consentConfirmed"/);
  assert.match(contact, /Keep this reference/);
  assert.match(route, /requireSameOrigin\(request\)/);
  assert.match(route, /readCappedBody\(request, 12 \* 1024\)/);
  assert.doesNotMatch(route, /await request\.text\(\)/);
  assert.match(route, /cf-connecting-ip/);
  assert.match(route, /public-contact\+\$\{clientFingerprint\.slice\(0, 32\)\}/);
  assert.match(route, /channelCount[\s\S]*?< 30/);
  assert.match(route, /totalCount[\s\S]*?< 100/);
  assert.match(route, /configured\.contact\.recipients\.find/);
  assert.match(route, /verification_status = 'verified'/);
  assert.doesNotMatch(
    genericPage,
    /contact\.recipients|BrandContactForm/,
    "the rebuilt brand page carries no contact form or recipients",
  );
  assert.match(hardyPage, /<BrandPage channel=\{channel\}/);
});

test("owner Mux submission is one explicit Studio action without a second browser dialog", async () => {
  const intake = await read("../app/studio/intake/page.tsx");
  const submitStart = intake.indexOf("const submitToMux");
  const submitEnd = intake.indexOf("const rightsDraftFor", submitStart);
  const submitSource = intake.slice(submitStart, submitEnd);

  assert.ok(submitStart >= 0 && submitEnd > submitStart);
  assert.match(submitSource, /method: "POST"/);
  assert.doesNotMatch(submitSource, /window\.confirm/);
});
