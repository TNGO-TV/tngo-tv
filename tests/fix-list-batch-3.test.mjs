import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CS9: free-viewing counts visitor plays on the free line even when PAYWALL_ENFORCED is false", () => {
  const src = read("lib/server/free-viewing.ts");
  assert.match(
    src,
    /PAYWALL_ENFORCED \? \{ tier: "free" \} : \{ tier: "member", verified: false, visitor: true \}/,
  );
  assert.match(src, /if \(tier\.visitor\)/);
  assert.match(src, /audience: "free"/);
});

test("SO1: /studio/intake uses dynamic brands, accurate part counts, and hides Approve public preview on live items", () => {
  const overview = read("app/studio/intake/intake-overview.tsx");
  const queue = read("app/studio/intake/intake-upload-queue.tsx");
  const page = read("app/studio/intake/page.tsx");

  assert.doesNotMatch(overview, /POF USA · HARDY RIFLES · ARCHON FIREARMS · GRAYBOE RIFLE STOCKS/);
  assert.doesNotMatch(queue, /POF, Hardy, Archon or Grayboe/);
  assert.match(queue, /upload\.status === "archive_validated"/);
  assert.match(page, /PUBLIC PREVIEW LIVE/);
});

test("ST3, ST4, ST6: Studio Overview removes fake hard-coded status lines, fake OAuth copy, and developer leftovers", () => {
  const src = read("app/studio/page.tsx");
  assert.doesNotMatch(src, /Resumable R2 active|Mux live \+ VOD active|Shared API active/);
  assert.doesNotMatch(src, /YouTube and Facebook are designed for OAuth automation/);
  assert.doesNotMatch(src, /Install owned playback check|Sync official media/);
});

test("WB3: /brand-channel-guide reflects current Films, Stories, Flares and About brand page model", () => {
  const src = read("app/brand-channel-guide/page.tsx");
  assert.match(src, /Films · 16:9/);
  assert.match(src, /Stories · 9:16/);
  assert.match(src, /Flares · 4:5/);
  assert.doesNotMatch(
    src,
    /Feature Videos · up to three|User Experiences|News, launches & specials/,
  );
});
