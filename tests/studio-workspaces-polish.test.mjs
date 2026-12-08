import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Studio billing routes render native studioWorkspace without Figma layout frames", () => {
  const routes = [
    "app/studio/enquiries/page.tsx",
    "app/studio/settlements/page.tsx",
    "app/studio/advertising/page.tsx",
    "app/channel-studio/settlements/page.tsx",
    "app/course-studio/bookings/page.tsx",
  ];
  for (const route of routes) {
    const source = read(route);
    assert.match(source, /\bstudioWorkspace\b/, `${route} should enable studioWorkspace`);
    assert.doesNotMatch(
      source,
      /figma-layouts/,
      `${route} should not import retired figma-layouts JSON`,
    );
  }
});

test("BillingPage draws no Figma layout, public chrome or wireframe placeholders", () => {
  const source = read("app/billing-page.tsx");
  assert.match(source, /billingStudioWorkspace/);
  assert.match(source, /<PageHead/);
  assert.doesNotMatch(
    source,
    /FoundationsHeader|HomeBottomNav|FigmaLayoutView|TextPlaceholder|figma/i,
  );
  assert.doesNotMatch(source, /placeholder="Label"/);
});

test("ShopShell draws no header or bottom nav of its own; the site header is the only one", () => {
  const source = read("app/shop/shop-shell.tsx");
  assert.doesNotMatch(source, /ShopHeader|shopBottom|<nav/);
});

test("Operations overview reflects Mux live + VOD engine status", () => {
  const source = read("app/studio/page.tsx");
  assert.match(source, /Mux live \+ VOD active/);
  assert.doesNotMatch(source, /Provider contract pending/);
});
