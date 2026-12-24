import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { channelMark } from "../lib/domain/brand-presentation.ts";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

test("a store with no products introduces the brands instead of an empty All products shelf", async () => {
  const [page, home, makers] = await Promise.all([
    read("app/shop/page.tsx"),
    read("app/shop/store-homepage.tsx"),
    read("app/shop/store-makers.tsx"),
  ]);
  // Only the plain shop front: a search or a collection with no result keeps its own message.
  assert.match(
    page,
    /showMakers = products\.length === 0 && !query && collection !== "tngo-collabs" && !after/,
  );
  // Real, published channels only, and a failed read still shows the shop.
  assert.match(page, /getVerifiedFoundingBrandChannels\(\)/);
  assert.match(page, /logError\("payments\.shop\.makers"/);
  assert.match(home, /showMakers\s*\?\s*"Meet the makers"\s*:\s*"All products"/);
  assert.match(makers, /data-surface=\{maker\.surface\}/);
  // Wide tiles carry the full logo; a small mark alone does not name the brand.
  assert.match(page, /channelMark\(\{ \.\.\.channel\.logo, compact: undefined \}\)/);
  const mark = channelMark({
    compact: undefined,
    hero: "/api/v1/brand-artwork/keltec/logo_on_dark",
    surface: "light",
  });
  assert.match(mark.logo, /logo_on_dark/);
  assert.equal(mark.surface, "dark");
});
