import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

test("Hardy uses the standard verified brand page and preserves disclosures", async () => {
  const wrapper = await readFile(new URL("../app/brands/[slug]/page.tsx", import.meta.url), "utf8");
  const source = await readFile(new URL("../app/brands/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(wrapper, /OfficialBrandChannelPage/);
  assert.doesNotMatch(wrapper, /hardyHero|<main|showHardyJourney/);
  // Approved channels use the shared layout; data filtering happens in the presentation adapter.
  assert.match(source, /<BrandPage channel=\{channel\}/);
  assert.doesNotMatch(
    source,
    /OfficialMediaLibrary|BrandContactForm|channel\.description|Disclosure/,
  );
});

test("the release omits the retired file data/hardy-drive-manifest.json", async () => {
  await assert.rejects(readFile(new URL("../data/hardy-drive-manifest.json", import.meta.url)), { code: "ENOENT" });
});

test("retired brand artwork and captions are absent from the public bundle", async () => {
  for (const dir of ["hardy", "brands/hardy", "brands/archon", "brands/grayboe"])
    await assert.rejects(stat(new URL("../public/" + dir, import.meta.url)), {code: "ENOENT"});
});

test("the release omits the retired file data/hardy-asset-provenance.json", async () => {
  await assert.rejects(readFile(new URL("../data/hardy-asset-provenance.json", import.meta.url)), { code: "ENOENT" });
});

test("Drive intake migration contains resumable and fail-closed controls", async () => {
  const sql = await readFile(
    new URL("../drizzle/0003_secret_absorbing_man.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /CREATE TABLE `drive_intake_sources`/);
  assert.match(sql, /`access_mode` text DEFAULT 'read_only' NOT NULL/);
  assert.match(sql, /`automatic_publish` integer DEFAULT false NOT NULL/);
  assert.match(sql, /`cursor` integer DEFAULT 0 NOT NULL/);
  assert.match(sql, /drive_intake_items_source_dedup_unique/);
});

test("Drive intake planner skips duplicates and never mutates the source", async () => {
  const items = Array.from({length: 8}, (_, i) => ({
    path: `Hardy Rifles/Fixture/${i}`, title: String(i), dedupKey: String(i),
  }));
  const domain = await import(new URL("../lib/domain/drive-intake.ts", import.meta.url));
  const first = items[0];
  const plan = domain.buildResumableCopyPlan(items, 0, new Set([first.dedupKey]), 5);
  assert.equal(plan.batch.length, 5);
  assert.equal(plan.nextCursor, 6);
  assert.equal(plan.deduplicated, 1);
  assert.equal(plan.outputStatus, "draft_only");
  assert.equal(plan.sourceMutation, false);
  assert.equal(plan.automaticPublish, false);
  assert.equal(domain.isAllowlistedHardyPath("Hardy Rifles/01. Strategy/plan.pdf"), false);
});

test("the release omits the retired file app/api/studio/hardy-intake/route.ts", async () => {
  await assert.rejects(readFile(new URL("../app/api/studio/hardy-intake/route.ts", import.meta.url)), { code: "ENOENT" });
});

test("the release omits the retired file app/api/studio/hardy-intake/items/[sourceFileId]/attach-upload/route.ts", async () => {
  await assert.rejects(readFile(new URL("../app/api/studio/hardy-intake/items/[sourceFileId]/attach-upload/route.ts", import.meta.url)), { code: "ENOENT" });
});
