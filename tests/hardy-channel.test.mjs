import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

test("Hardy official channel contains required provenance and journeys", async () => {
  const source = await readFile(new URL("../app/manufacturers/hardy-rifles/page.tsx", import.meta.url), "utf8");
  const worker = await readFile(new URL("../dist/server/index.js", import.meta.url), "utf8");
  assert.match(source, /Verified Brand/);
  assert.match(source, /From Hardy Rifles’ official channel/);
  assert.match(source, /Project X Carbon Hunter/);
  assert.match(source, /Owner’s Guide/);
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
  const captions = await readFile(new URL("../public/hardy/carbon-hunter.vtt", import.meta.url), "utf8");
  assert.ok(video.size > 1_000_000 && video.size < 10_000_000);
  assert.ok(hero.size > 10_000);
  assert.match(captions, /^WEBVTT/);
  assert.match(captions, /Project X Carbon Hunter/);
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
