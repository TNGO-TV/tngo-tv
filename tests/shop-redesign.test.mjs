import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Shop catalogue and ShopApp use matte broadcast charcoal without wireframe placeholders", () => {
  const pageSrc = read("app/shop/page.tsx");
  const appSrc = read("app/shop/shop-app.tsx");

  assert.match(pageSrc, /tv-surface/);
  assert.doesNotMatch(pageSrc, /<SiteHeader/);
  assert.match(pageSrc, /AgeGateBoundary/);

  assert.match(appSrc, /tv-surface/);
  assert.doesNotMatch(appSrc, /TextPlaceholder/);
});

test("OrderJourney renders one 50/50 US map and accessible step tabs without oversized slideshow cards", () => {
  const jsx = read("app/shop/order-journey.tsx");
  const css = read("app/shop/order-journey.css");

  assert.match(jsx, /\/shop-journey\/us-map\.svg/);
  assert.match(jsx, /role="tablist"/);
  assert.match(jsx, /role="tab"/);
  assert.match(jsx, /role="tabpanel"/);
  assert.match(jsx, /href="\/shop\/dealers"/);
  assert.match(jsx, /href="\/shop\/ffl-guide"/);

  // Old bloated slideshow artifacts must be gone
  assert.doesNotMatch(jsx, /ojTrack|ojOrder|ojParcel|journey-order|rifle\.webp|scope\.webp/);
  assert.doesNotMatch(jsx, /setInterval|setTimeout/);

  // 50/50 split grid on desktop
  assert.match(css, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/);
});

test("StoreHomepage leads with compact editorial hero, instant search, and Live Shopping without withdrawn configurator links", () => {
  const src = read("app/shop/store-homepage.tsx");

  assert.doesNotMatch(src, /<PhotoHero/);
  assert.doesNotMatch(src, /\/shop\/configurator/);
  assert.match(src, /sfLux-editorialHero/);
  assert.match(src, /sfLux-heroSearch/);
  assert.match(src, /href="\/live-shopping"/);
  assert.match(src, /<OrderJourney\s*\/>/);
});
