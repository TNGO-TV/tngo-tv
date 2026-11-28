import { withFixtureLogger } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

const source = await readFile(
  new URL("../lib/domain/public-image-gallery.ts", import.meta.url),
  "utf8",
);
const moduleUrl =
  "data:text/javascript;base64," +
  Buffer.from(withFixtureLogger(stripTypeScriptTypes(source))).toString("base64");
const { selectPublicGalleryImages } = await import(moduleUrl);
const image = (id, localPreviewPath, extra = {}) => ({
  id,
  localPreviewPath,
  mediaKind: "image",
  ...extra,
});

test("only photographs with a preview enter the gallery, retaining their original orientation and record", () => {
  const portrait = Object.freeze(
    image("portrait", "/photos/portrait.webp", { orientation: "portrait" }),
  );
  const rows = Object.freeze([
    image("film", "/photos/poster.webp", { mediaKind: "video" }),
    image("missing", null),
    image("blank", "  "),
    portrait,
  ]);
  const result = selectPublicGalleryImages(rows, { view: "channel" });
  assert.deepEqual(result, [portrait]);
  assert.equal(result[0], portrait);
  assert.equal(result[0].orientation, "portrait");
});

test("stable media IDs and exact preview identities each render once in source order", () => {
  const first = image("first", "/photos/first.webp");
  const last = image("last", "/photos/last.webp");
  const rows = [
    first,
    image("first", "/photos/alternate.webp"),
    image("duplicate", " /photos/first.webp "),
    last,
  ];
  assert.deepEqual(selectPublicGalleryImages(rows, { view: "channel" }), [first, last]);
});

test("banner exclusion hides every preview of that stable media ID on the channel only", () => {
  const rows = [
    image("hero", "/photos/hero-alternate.webp"),
    image("hero", "/photos/hero.webp"),
    image("other", "/photos/other.webp"),
  ];
  const options = { excludeImagePaths: [null, undefined, " ", " /photos/hero.webp "] };
  assert.deepEqual(selectPublicGalleryImages(rows, { ...options, view: "channel" }), [rows[2]]);
  assert.deepEqual(selectPublicGalleryImages(rows, { ...options, view: "library" }), [
    rows[0],
    rows[2],
  ]);
});

test("different hosts, queries and fragments remain different image identities", () => {
  const paths = [
    "/photos/product.webp",
    "/photos/product.webp?crop=wide",
    "/photos/product.webp?crop=portrait",
    "https://brand-a.test/photos/product.webp",
    "https://brand-b.test/photos/product.webp",
    "/photos/product.webp#detail",
  ];
  const rows = paths.map((path, index) => image(String(index), path));
  assert.deepEqual(selectPublicGalleryImages(rows, { view: "channel" }), rows);
  assert.deepEqual(
    selectPublicGalleryImages(rows, { view: "channel", excludeImagePaths: [paths[3]] }),
    rows.filter((_, index) => index !== 3),
  );
});

test("selection leaves source records, URLs and exclusion inputs unchanged", () => {
  const original = Object.freeze(image("original", " /photos/original.webp "));
  const rows = Object.freeze([
    original,
    Object.freeze(image("duplicate", "/photos/original.webp")),
  ]);
  const excludeImagePaths = Object.freeze(["/photos/banner.webp"]);
  const snapshot = structuredClone(rows);
  const selected = selectPublicGalleryImages(rows, { view: "channel", excludeImagePaths });
  assert.equal(selected[0], original);
  assert.equal(selected[0].localPreviewPath, " /photos/original.webp ");
  assert.deepEqual(rows, snapshot);
  assert.deepEqual(excludeImagePaths, ["/photos/banner.webp"]);
});

test("the existing POF banner photograph is omitted from homepage slots and retained in the library", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../data/official-channel-media.json", import.meta.url), "utf8"),
  );
  const rows = manifest.items.filter((item) => item.channelSlug === "pof-usa");
  const heroPath = "/brands/pof/media/pof-rifle-mountain-rock.webp";
  const hero = rows.find(
    (item) => item.mediaKind === "image" && item.localPreviewPath === heroPath,
  );
  assert.ok(hero, "fixture must contain the actual repeated POF banner image");
  const options = { excludeImagePaths: [heroPath] };
  assert.ok(!selectPublicGalleryImages(rows, { ...options, view: "channel" }).includes(hero));
  assert.ok(selectPublicGalleryImages(rows, { ...options, view: "library" }).includes(hero));
  assert.ok(rows.includes(hero));
});
