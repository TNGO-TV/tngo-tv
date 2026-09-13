import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

test("Hardy official channel contains required provenance and journeys", async () => {
  const source = await readFile(new URL("../app/manufacturers/hardy-rifles/page.tsx", import.meta.url), "utf8");
  const worker = await readFile(new URL("../dist/server/index.js", import.meta.url), "utf8");
  assert.match(source, /Verified Brand/);
  assert.match(source, /hardyChannel\.officialChannelDisclosure/);
  assert.doesNotMatch(source, /Hardy Rifles’s official channel/);
  assert.match(source, /<h1>HARDY RIFLES\.<\/h1>/);
  assert.match(source, /OfficialMediaLibrary/);
  const library = await readFile(new URL("../app/manufacturers/official-media-library.tsx", import.meta.url), "utf8");
  assert.match(source, /showHardyJourney/);
  assert.match(library, /Meet the line up/);
  assert.match(library, /How it’s made/);
  assert.match(library, /Class Hardy/);
  assert.match(source, /Contact Hardy/);
  assert.match(source, /hardy-logo-white\.png/);
  assert.doesNotMatch(source, /<video|autoPlay|autoplay/);
  assert.doesNotMatch(source, /hardyMark"><strong>HARDY/);
  assert.doesNotMatch(source, />Manufacturer Published</);
  assert.match(worker, /hardy-rifles/);
});

test("Hardy manifest is allowlisted, draft-only and permanently excludes strategy", async () => {
  const manifest = JSON.parse(await readFile(new URL("../data/hardy-drive-manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.summary.filesDiscovered, 277);
  assert.equal(manifest.summary.videos, 21);
  assert.equal(manifest.summary.images, 256);
  assert.equal(manifest.summary.failures, 0);
  assert.equal(manifest.policy.driveMutation, false);
  assert.equal(manifest.policy.automaticPublish, false);
  assert.equal(manifest.policy.automaticSyndication, false);
  assert.equal(manifest.exclusions.permanent, true);
  assert.equal(manifest.exclusions.folders[0].path, "Hardy Rifles/01. Strategy");
  assert.ok(manifest.items.every((item) => item.path.startsWith("Hardy Rifles/") && !item.path.includes("/01. Strategy/")));
  assert.ok(manifest.items.every((item) => item.publicationStatus === "draft_only" && item.automaticPublish === false));
});

test("Hardy playback assets are real, bounded and captioned", async () => {
  const video = await stat(new URL("../public/hardy/carbon-hunter.mp4", import.meta.url));
  const hero = await stat(new URL("../public/hardy/carbon-hunter-hero.webp", import.meta.url));
  const logoBlack = await stat(new URL("../public/hardy/hardy-logo-black.png", import.meta.url));
  const logoWhite = await stat(new URL("../public/hardy/hardy-logo-white.png", import.meta.url));
  const captions = await readFile(new URL("../public/hardy/carbon-hunter.vtt", import.meta.url), "utf8");
  assert.ok(video.size > 1_000_000 && video.size < 10_000_000);
  assert.ok(hero.size > 10_000);
  assert.ok(logoBlack.size > 1_000);
  assert.ok(logoWhite.size > 1_000);
  assert.match(captions, /^WEBVTT/);
  assert.match(captions, /Project X Carbon Hunter/);
});

test("Hardy logo and short-form format retain internal Drive provenance", async () => {
  const provenance = JSON.parse(await readFile(new URL("../data/hardy-asset-provenance.json", import.meta.url), "utf8"));
  const logo = provenance.assets.find((asset) => asset.role === "hardy_official_logo");
  const short = provenance.assets.find((asset) => asset.role === "hardy_archive_short");
  assert.equal(logo.sourceFileId, "1ofy1EGOmMpP3t622iOTgfBSMr00vrfbP");
  assert.match(logo.extraction, /no redrawing or text substitution/i);
  assert.equal(short.sourceDimensions, "676x1280");
  assert.equal(short.displayPolicy, "vertical_short_only_no_16_9_crop");
  assert.equal(provenance.policy.driveMutation, false);
  assert.equal(provenance.policy.automaticPublish, false);
});

test("Drive intake migration contains resumable and fail-closed controls", async () => {
  const sql = await readFile(new URL("../drizzle/0003_secret_absorbing_man.sql", import.meta.url), "utf8");
  assert.match(sql, /CREATE TABLE `drive_intake_sources`/);
  assert.match(sql, /`access_mode` text DEFAULT 'read_only' NOT NULL/);
  assert.match(sql, /`automatic_publish` integer DEFAULT false NOT NULL/);
  assert.match(sql, /`cursor` integer DEFAULT 0 NOT NULL/);
  assert.match(sql, /drive_intake_items_source_dedup_unique/);
});

test("Drive intake planner skips duplicates and never mutates the source", async () => {
  const manifest = JSON.parse(await readFile(new URL("../data/hardy-drive-manifest.json", import.meta.url), "utf8"));
  const domain = await import(new URL("../lib/domain/drive-intake.ts", import.meta.url));
  const first = manifest.items[0];
  const plan = domain.buildResumableCopyPlan(manifest.items, 0, new Set([first.dedupKey]), 5);
  assert.equal(plan.batch.length, 5);
  assert.equal(plan.nextCursor, 6);
  assert.equal(plan.deduplicated, 1);
  assert.equal(plan.outputStatus, "draft_only");
  assert.equal(plan.sourceMutation, false);
  assert.equal(plan.automaticPublish, false);
  assert.equal(domain.isAllowlistedHardyPath("Hardy Rifles/01. Strategy/plan.pdf"), false);
});

test("Hardy Studio uses owner-only persistent intake controls", async () => {
  const [route, service, page] = await Promise.all([
    readFile(new URL("../app/api/studio/hardy-intake/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/server/hardy-drive-intake.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/studio/hardy/page.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(route, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(service, /automatic_publish = 0/);
  assert.match(service, /automatic_syndication = 0/);
  assert.match(service, /'classified_draft'/);
  assert.match(service, /status = 'paused'/);
  assert.match(service, /dedup_key/);
  assert.match(page, /Persistent manifest classification/);
  assert.match(page, /Process next 25/);
});

test("Private archive attachment requires validated bytes and remains draft-only", async () => {
  const route = await readFile(
    new URL("../app/api/studio/hardy-intake/items/[sourceFileId]/attach-upload/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(route, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(route, /archive_validated/);
  assert.doesNotMatch(route, /upload\.status !== "uploaded_unverified"/);
  assert.match(route, /upload\.mimeType !== item\.mimeType/);
  assert.match(route, /upload\.byteSize !== item\.byteSize/);
  assert.match(route, /copied_draft_unverified/);
  assert.match(route, /publicationStatus: "draft_only"/);
  assert.match(route, /DRIVE_ITEM_ALREADY_ATTACHED/);
  assert.match(route, /ds\.automatic_publish = 0 AND ds\.automatic_syndication = 0/);
});
