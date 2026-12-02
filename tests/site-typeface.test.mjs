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
  assert.match(css, /PlusJakartaSans-LatinSymbols\.woff2.*unicode-range:/);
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

const ranges = (value) => value.split(",").map((part) => {
  const [first, last = first] = part.trim().replace(/^U\+/, "").split("-");
  return [parseInt(first, 16), parseInt(last, 16)];
});
const inside = (list, character) => list.some(([first, last]) => first <= character && character <= last);

test("Latin text loads only the LatinSymbols file; the full file is fetched only for other characters it draws", async () => {
  const { woff2Characters } = await import("./support/woff2-cmap.mjs");
  const [full, latin, layout] = await Promise.all([
    read("../public/fonts/PlusJakartaSans-Variable.woff2").then(woff2Characters),
    read("../public/fonts/PlusJakartaSans-LatinSymbols.woff2").then(woff2Characters),
    read("../app/layout.tsx").then((bytes) => bytes.toString("utf8")),
  ]);
  for (const [file, family] of [
    ["../app/globals.css", "Plus Jakarta Sans"],
    ["../app/figma-layouts/figma-layout.css", "TNGO Exact Metrics"],
    ["../app/homepage/approved-homepage.css", "TNGO Homepage Metrics"],
  ]) {
    const css = (await read(file)).toString("utf8").replace(/@media print\s*\{[\s\S]*?\}\s*\}/, "");
    const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)]
      .map(([, body]) => body)
      .filter((body) => body.includes(`"${family}"`) && !/font-style:\s*italic/.test(body));
    assert.equal(faces.length, 2, `${file}: one Latin face and one full face`);
    const latinFace = faces.find((body) => body.includes("PlusJakartaSans-LatinSymbols.woff2"));
    const fullFace = faces.find((body) => body.includes("PlusJakartaSans-Variable.woff2"));
    assert.ok(latinFace && fullFace, file);
    const latinRange = ranges(latinFace.match(/unicode-range:\s*([^;]+)/)[1]);
    const fullRange = ranges(fullFace.match(/unicode-range:\s*([^;]+)/)[1]);
    for (let character = 0; character <= 0x10ffff; character += 1) {
      assert.ok(!(inside(latinRange, character) && inside(fullRange, character)), `${file}: U+${character.toString(16)} in one face only`);
    }
    for (const character of full) {
      const where = inside(latinRange, character) ? latin : inside(fullRange, character) ? full : null;
      assert.ok(where?.has(character), `${file}: U+${character.toString(16)} is drawn by the face whose range holds it`);
    }
    for (const [first, last] of fullRange) {
      for (let character = first; character <= last; character += 1) assert.ok(full.has(character), `${file}: full face range lists only characters the full file draws`);
    }
  }
  assert.match(layout, /rel="preload"[\s\S]*href="\/fonts\/PlusJakartaSans-LatinSymbols\.woff2"/);
  assert.doesNotMatch(layout, /href="\/fonts\/PlusJakartaSans-Variable\.woff2"/);
});
