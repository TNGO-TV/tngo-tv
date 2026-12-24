import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const { readCatalogue } = await load("lib/server/live-shopping.ts");
const product = (values) => ({
  id: "ARCHON-TYPE-B",
  name: "Archon Type B",
  brand: "Archon Firearms",
  price: { amount: "1150.00", currency: "USD" },
  msrp_cents: 115000,
  show_price_cents: 109500,
  ...values,
});

test("the channel shows Zin.Zan's list price, not the price kept for a show", () => {
  const listings = readCatalogue({ videos: [{ products: [product()] }] });
  assert.deepEqual(listings.get("ARCHON-TYPE-B"), {
    name: "Archon Type B",
    brand: "Archon Firearms",
    priceMinor: 115000,
    currency: "USD",
    requiresFfl: true,
  });
  const upper = readCatalogue({ videos: [{ products: [product({ requires_ffl: false })] }] });
  assert.equal(upper.get("ARCHON-TYPE-B").requiresFfl, false);
});

test("a listing without a real price or name is left out, and a broken answer is empty", () => {
  const broken = [
    product({ msrp_cents: 0 }),
    product({ msrp_cents: "115000" }),
    product({ msrp_cents: undefined }),
    product({ price: { currency: "dollars" } }),
    product({ price: null }),
    product({ name: " " }),
    product({ id: 7 }),
    null,
  ];
  assert.equal(readCatalogue({ videos: [{ products: broken }, { products: null }, null] }).size, 0);
  for (const body of [null, [], "", { videos: {} }]) assert.equal(readCatalogue(body).size, 0);
});
