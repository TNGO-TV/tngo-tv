import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { logoOnWhite } from "../lib/domain/brand-presentation.ts";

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
  assert.match(home, /showMakers\s*\?\s*"Brands"\s*:\s*"All products"/);
  // Logos sit straight on the white page, in their version for white; without one, the name shows.
  assert.doesNotMatch(makers, /surface/);
  assert.match(page, /logoOnWhite\(channel\.logo\)/);
  const light = "/api/v1/brand-artwork/keltec/logo_on_light?v=a%3A2";
  const dark = "/api/v1/brand-artwork/keltec/logo_on_dark?v=b%3A2";
  assert.match(logoOnWhite({ hero: dark, card: light }).src, /logo_on_light/);
  assert.equal(logoOnWhite({ hero: dark, card: dark }).src, "");
  assert.equal(
    logoOnWhite({ hero: "/branding/channels/x/logo.webp" }).src,
    "/branding/channels/x/logo.webp",
  );
});
