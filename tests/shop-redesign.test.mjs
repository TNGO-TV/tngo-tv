import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Shop catalogue and ShopApp use matte broadcast charcoal without FigmaLayoutView or wireframe placeholders", () => {
  const pageSrc = read("app/shop/page.tsx");
  const appSrc = read("app/shop/shop-app.tsx");

  assert.match(pageSrc, /tngo-shop-r1/);
  assert.doesNotMatch(pageSrc, /<SiteHeader/);
  assert.match(pageSrc, /AgeGateBoundary/);
  assert.doesNotMatch(pageSrc, /FigmaLayoutView|figma-layouts/);

  assert.match(appSrc, /tngo-shop-r1/);
  assert.doesNotMatch(appSrc, /FigmaLayoutView|figma-layouts|TextPlaceholder/);
});
