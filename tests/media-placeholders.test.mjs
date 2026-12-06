import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

// Owner, 6 Dec 2026: an empty media slot is a neat neutral box with no size, format or
// wireframe text. Each kind keeps a plain accessible name and its shape.
test("placeholder boxes draw no size or format text and keep a plain accessible name", async () => {
  const { MEDIA_PLACEHOLDERS } = await load("lib/domain/media-placeholders.ts");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  for (const [kind, { label, aspect }] of Object.entries(MEDIA_PLACEHOLDERS)) {
    assert.doesNotMatch(label, /\d|·|×/, kind);
    assert.match(aspect, /^\d+ \/ \d+$/, kind);
    assert.ok(!css.includes(`[data-placeholder-kind="${kind}"]::after{content:`), kind);
  }
  assert.equal(MEDIA_PLACEHOLDERS.film.label, "Film");
  assert.equal(MEDIA_PLACEHOLDERS.story.aspect, "9 / 16");
  assert.ok(
    css.includes("[data-placeholder-kind]::before,[data-placeholder-kind]::after{content:none}"),
  );
  assert.doesNotMatch(css, /content:"(?:IMAGE|● VIDEO|FLARE|APP SCREEN)"/);
  assert.doesNotMatch(css, /\d{3,4}×\d{3,4}/);
});

test("wireframe drafting text is recognised and never shown", async () => {
  const { isWireframeText, displayText } = await load("lib/domain/wireframe-text.ts");
  for (const text of [
    "Label",
    "Title",
    "Price",
    "DD",
    "MON",
    "IMAGE",
    "▶ VIDEO",
    "mm:ss",
    "16:9 · 1920×1080",
    "Film 16:9 · 1920×1080",
    "390×844",
    "Course title · 2 lines",
    "Channel name · 40 characters",
    "Bio · up to 600 characters",
    "Lessons complete · %",
    "Issued · date",
    "More from [Channel]",
    "·  Course title",
  ])
    assert.equal(isWireframeText(text), true, text);
  for (const text of ["Brands", "Join TNGO", "Sign in", "Bunker", "Save price", "Firearms 101"])
    assert.equal(isWireframeText(text), false, text);
  assert.equal(displayText("Label"), "");
  assert.equal(displayText("Label", "Starts"), "Starts");
  assert.equal(displayText("Brands"), "Brands");
  assert.equal(
    displayText("Account · value  /  Role · value  /  Status · value"),
    "Account  /  Role  /  Status",
  );
});
