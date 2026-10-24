import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const read = (relative) => readFile(new URL(relative, import.meta.url));

test("Plus Jakarta Sans is the bundled site typeface and the colour tokens stay", async () => {
  const [css, account, roman, italic, compressedRoman, compressedItalic] = await Promise.all([
    read("../app/globals.css").then((bytes) => bytes.toString("utf8")),
    read("../app/account/account-panel.tsx").then((bytes) => bytes.toString("utf8")),
    read("../public/fonts/PlusJakartaSans-Variable.ttf"),
    read("../public/fonts/PlusJakartaSans-Italic-Variable.ttf"),
    read("../public/fonts/PlusJakartaSans-Variable.woff2"),
    read("../public/fonts/PlusJakartaSans-Italic-Variable.woff2"),
  ]);
  assert.match(css, /font-family:"Plus Jakarta Sans";src:url\("\/fonts\/PlusJakartaSans-Variable\.woff2"\)/);
  assert.match(css, /font-family:"Plus Jakarta Sans";src:url\("\/fonts\/PlusJakartaSans-Italic-Variable\.woff2"\)/);
  assert.match(css, /--display:"Plus Jakarta Sans",Arial,sans-serif/);
  assert.match(css, /--body:"Plus Jakarta Sans",Arial,sans-serif/);
  assert.doesNotMatch(css, /font-family:Inter|Barlow Condensed/);
  assert.match(css, /PlusJakartaSans-Latin\.woff2.*unicode-range:/);
  assert.match(css, /--accent:#C5DA20/);
  assert.match(css, /--page:#0B0D0C/);
  assert.match(css, /--text:#F4F5EF/);
  assert.match(account, /fontFamily: '"Plus Jakarta Sans", Arial, sans-serif'/);
  assert.doesNotMatch(account, /font-inter|Inter,/);
  for (const [compressed, original] of [[compressedRoman, roman], [compressedItalic, italic]]) {
    assert.equal(compressed.toString("ascii", 0, 4), "wOF2");
    assert.ok(compressed.length < original.length);
  }
  assert.match(css, /PlusJakartaSans-Variable\.ttf/);
  assert.match(css, /PlusJakartaSans-Italic-Variable\.ttf/);
  for (const file of [roman, italic]) assert.equal(file.readUInt32BE(0), 0x00010000);
});
