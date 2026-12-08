import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(`../${relative}`, import.meta.url), "utf8");

test("public official-media cards use a genuine compact play action without technical badges", async () => {
  const library = await read("app/manufacturers/official-media-library.tsx");
  const cards = library.slice(library.indexOf("const visual ="), library.indexOf("{images.length > 0"));

  assert.doesNotMatch(cards, /officialMediaType|orientation\.toUpperCase|FILM \{/);
  assert.match(cards, /officialPlayCue/);
  assert.match(cards, /aria-label={`Play \$\{cleanTitle\(item\.title\)\} in the TNGO player`}/);
  assert.match(cards, /officialMediaVisualPending/);
  assert.match(cards, /Processing/);
  assert.match(library, /videos\.some\(item => !isPlaybackReady\(item\)\) &&/);
  assert.match(library, /<span>Processing<\/span>/);
  assert.doesNotMatch(library, /pendingVideos \?\? "—"}<\/strong><span>Preparing<\/span>/);
});

test("Channel Studio separates image artwork from private video playback processing", async () => {
  const page = await read("app/brand-studio/studio-app.tsx");
  const cards = page.slice(page.indexOf("data.media.map((media)"), page.indexOf("{canAdminister", page.indexOf("data.media.map((media)")));

  assert.doesNotMatch(cards, /humanize\(media\.orientation|>IMAGE<|>FILM<|bsImageMark/);
  assert.match(cards, /isVideo && privatePlaybackReady/);
  assert.match(cards, /isVideo && formatDuration/);
  // Media without artwork leaves its neutral tile empty: no placeholder words or made-up mark.
  assert.match(cards, /\{artwork && <img src=\{artwork\} alt="" \/>\}/);
  assert.doesNotMatch(cards, /Placecard/);
  assert.doesNotMatch(cards, /aria-label="Video coming soon"/);
  assert.match(cards, /!isVideo\s*\? "Channel artwork\. No video processing applies\."/);
  assert.match(cards, /!isVideo\s*\? media\.releaseStatus \|\| "private_artwork"/);
});

test("owner media review keeps play cues, artwork names, and release controls without orientation badges", async () => {
  const page = await read("app/studio/media-review/page.tsx");

  assert.match(page, /mediaReviewPlayCue/);
  assert.match(page, /<span>{option\.label}<\/span>/);
  assert.doesNotMatch(page, /<em>{item\.media\.orientation}<\/em>|<small>{option\.orientation}<\/small>/);
  for (const control of ["Save draft", "Approve curation", "RELEASE SEPARATE"]) {
    assert.match(page, new RegExp(control));
  }
});
