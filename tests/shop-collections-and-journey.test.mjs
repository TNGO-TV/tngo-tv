import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  US_STATE_JOURNEYS,
  SHOP_COLLECTIONS,
  getStateJourney,
  findShopCollection,
} from "../lib/domain/shop-state-journey.ts";
import { buildShopSitemapXml } from "../lib/domain/shop-seo.ts";
import { publicBrowsingPage } from "../lib/domain/public-browsing.ts";

test("US_STATE_JOURNEYS covers all 50 US states with state-specific pickup notes", () => {
  assert.equal(US_STATE_JOURNEYS.length, 50);
  const codes = new Set(US_STATE_JOURNEYS.map((s) => s.code));
  assert.equal(codes.size, 50);

  const tx = getStateJourney("TX");
  assert.equal(tx.tier, "express");
  assert.match(tx.pickupBadge, /No state waiting period/i);

  const ca = getStateJourney("CA");
  assert.equal(ca.tier, "waiting-period");
  assert.match(ca.pickupBadge, /10-Day/i);

  const fl = getStateJourney("FL");
  assert.equal(fl.tier, "waiting-period");
  assert.match(fl.pickupBadge, /CWL/i);

  const il = getStateJourney("IL");
  assert.equal(il.tier, "permit-guided");
  assert.match(il.pickupDetail, /FOID/i);
});

test("SHOP_COLLECTIONS and /shop/ffl-guide are registered in sitemap XML and publicBrowsingPage", () => {
  assert.equal(SHOP_COLLECTIONS.length, 6);
  for (const slug of [
    "tngo-collabs",
    "firearms",
    "optics",
    "ammunition",
    "accessories",
    "apparel",
  ]) {
    assert.ok(findShopCollection(slug), `Missing collection ${slug}`);
    assert.equal(publicBrowsingPage(`/shop/collections/${slug}`), true);
  }
  assert.equal(publicBrowsingPage("/shop/ffl-guide"), true);
  assert.equal(publicBrowsingPage("/shop/cms"), false);
  assert.equal(publicBrowsingPage("/shop/cart"), false);
  assert.equal(publicBrowsingPage("/shop/orders"), false);

  const xml = buildShopSitemapXml([]);
  assert.match(xml, /\/shop\/ffl-guide<\/loc>/);
  assert.match(xml, /\/shop\/collections\/tngo-collabs<\/loc>/);
  assert.match(xml, /\/shop\/collections\/firearms<\/loc>/);
});

test("all JSON-LD entry points escape via safeJsonLd", () => {
  const root = process.cwd();
  for (const rel of [
    "app/shop/collections/[slug]/page.tsx",
    "app/shop/ffl-guide/page.tsx",
    "app/shop/[product]/page.tsx",
    "app/calendar/event-links.tsx",
    "app/news/[slug]/page.tsx",
    "app/manufacturers/brand-page.tsx",
  ]) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.match(src, /safeJsonLd\(/, `${rel} must use safeJsonLd`);
    assert.doesNotMatch(src, /JSON\.stringify\(/, `${rel} must not use raw JSON.stringify`);
  }
});

test("shop.tngo.tv shorthand rewrites cover /cms, /collections/*, and /ffl-guide and Age Gate enforces high contrast", () => {
  const root = process.cwd();
  const workerSrc = fs.readFileSync(path.join(root, "worker/index.ts"), "utf8");
  assert.match(workerSrc, /url\.pathname === "\/cms"/);
  assert.match(workerSrc, /url\.pathname\.startsWith\("\/collections\/"\)/);
  assert.match(workerSrc, /url\.pathname === "\/ffl-guide"/);

  const globalsCss = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
  assert.match(globalsCss, /dialog\.age\s*\{[^}]*color:\s*#ffffff/);
  assert.match(globalsCss, /dialog\.age \.ageCard h1\s*\{[^}]*color:\s*#ffffff/);
});
