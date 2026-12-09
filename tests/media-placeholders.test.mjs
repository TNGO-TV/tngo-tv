import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

test("an empty media slot is a neutral box at its shape, with no size, format or chip text", async () => {
  const { MEDIA_PLACEHOLDERS } = await load("lib/domain/media-placeholders.ts");
  for (const [kind, value] of Object.entries(MEDIA_PLACEHOLDERS))
    assert.deepEqual(Object.keys(value), ["aspect"], kind);
  assert.equal(MEDIA_PLACEHOLDERS.film.aspect, "16 / 9");
  assert.equal(MEDIA_PLACEHOLDERS.story.aspect, "9 / 16");
  assert.equal(MEDIA_PLACEHOLDERS.flare.aspect, "4 / 5");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /\[data-placeholder-kind[^\]]*\]::(?:before|after)/);
  assert.doesNotMatch(css, /1920×1080|1080×1350|● VIDEO/);
  const placecard = await readFile(
    new URL("../app/home-sections/placecard.tsx", import.meta.url),
    "utf8",
  );
  assert.match(placecard, /aria-hidden="true"/);
  assert.doesNotMatch(placecard, /label|figma/i);
});
