import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const sources = async (dir) => {
  const found = [];
  for (const entry of await readdir(new URL(dir, root), { withFileTypes: true, recursive: true }))
    if (entry.isFile() && /\.tsx?$/.test(entry.name))
      found.push(`${entry.parentPath}/${entry.name}`);
  return Promise.all(found.map(async (file) => ({ file, text: await readFile(file, "utf8") })));
};

/** Width and height of a WebP file, from its first chunk. */
function webpSize(file) {
  const kind = file.toString("latin1", 12, 16);
  if (kind === "VP8X") return [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
  if (kind === "VP8 ") return [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
  const bits = file.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
}

test("each page photo is named once in the code, comes in the set sizes, and none is left over", async () => {
  const photos = new Map();
  for (const { file, text } of await sources("app/"))
    if (text.includes("ui/photo-page"))
      for (const [, name, banner] of text.matchAll(
        /\bname: "([a-z0-9-]+)",?\s+alt:\s*"[^"]*",?(\s+banner: true)?/g,
      )) {
        assert.ok(!photos.has(name), `${name} is used again in ${file}`);
        photos.set(name, [960, 1920, ...(banner ? [2560] : [])]);
      }
  assert.ok(photos.size >= 7, "the page photos are found");
  for (const [name, widths] of photos)
    for (const width of widths)
      assert.deepEqual(
        webpSize(await readFile(new URL(`public/pages/${name}-${width}.webp`, root))),
        [width, (width * 9) / 16],
        `${name}-${width}.webp is not one of the set sizes`,
      );
  assert.deepEqual(
    (await readdir(new URL("public/pages/", root))).sort(),
    [...photos].flatMap(([name, widths]) => widths.map((w) => `${name}-${w}.webp`)).sort(),
  );
});

test("no frame around a page photo cuts it", async () => {
  for (const file of [
    "app/ui/photo-page.css",
    "app/shop/store-luxury.css",
    "app/shop/order-journey.css",
    "app/shop/ffl-guide/pickup.css",
  ]) {
    const css = await readFile(new URL(file, root), "utf8");
    for (const [rule, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const shape = /aspect-ratio:\s*([^;]+);/.exec(body)?.[1];
      if (shape && /(?:photoHero|photoCardMedia|ojView)/.test(selector))
        assert.match(shape, /^(?:16 \/ 9|auto)$/, `${file}: ${rule.trim()}`);
      if (/(?:photo|dept|oj)\S*(?:\s*>)?\s+img/.test(selector))
        assert.doesNotMatch(body, /object-fit:\s*cover/, `${file}: ${rule.trim()}`);
    }
  }
});

test("pages with their own photos or type hold no blank media boxes", async () => {
  for (const file of [
    "app/advertise/page.tsx",
    "app/shooting-sports/page.tsx",
    "app/contact/page.tsx",
    "app/academy/academy-home-view.tsx",
    "app/academy/_ui/channel-page.tsx",
  ])
    assert.doesNotMatch(
      await readFile(new URL(file, root), "utf8"),
      /tv-neutral-box|<Placecard|SlotTag/,
      file,
    );
});
