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

test("Shop storefront and product pages are open to public visitors with Member Perks and TNGO Collabs", () => {
  const access = read("lib/domain/access.ts");
  assert.match(access, /"\/shop": "visitor"/);
  assert.match(access, /"\/shop\/\[product\]": "visitor"/);

  const pageSrc = read("app/shop/page.tsx");
  assert.match(pageSrc, /TNGO COLLABS/);
  assert.match(pageSrc, /Loyalty Points/);
  assert.match(pageSrc, /Cerakote/);
});
