import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

test("every placeholder kind shows its Figma label from one source, visible to everyone", async () => {
  const { MEDIA_PLACEHOLDERS } = await load("lib/domain/media-placeholders.ts");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  for (const [kind, { label }] of Object.entries(MEDIA_PLACEHOLDERS))
    assert.ok(css.includes(`[data-placeholder-kind="${kind}"]::after{content:"${label}"}`), kind);
  assert.equal(MEDIA_PLACEHOLDERS.film.label, "Film 16:9 · 1920×1080");
  assert.equal(MEDIA_PLACEHOLDERS.story.label, "Story 9:16 · 1080×1920");
  assert.equal(MEDIA_PLACEHOLDERS.flare.label, "Flare 4:5 · 1080×1350");
  assert.equal(MEDIA_PLACEHOLDERS.banner.label, "Banner 2560×1440");
  assert.equal(MEDIA_PLACEHOLDERS.logo.label, "Logo 1800×600");
  assert.equal(MEDIA_PLACEHOLDERS.mark.label, "Mark 1200×1200");
  assert.doesNotMatch(css, /data-layout-labels/, "no switch hides placeholders or labels");
});
