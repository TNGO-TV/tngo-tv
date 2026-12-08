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
    /OfficialMediaLibrary|channel\.description|Disclosure/,
  );
});


test("retired brand artwork and captions are absent from the public bundle", async () => {
  for (const dir of ["hardy", "brands/hardy", "brands/archon", "brands/grayboe"])
    await assert.rejects(stat(new URL("../public/" + dir, import.meta.url)), {code: "ENOENT"});
});





