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

test("BillingPage studioWorkspace branch omits public chrome and wireframe placeholders", () => {
  const source = read("app/billing-page.tsx");
  const start = source.indexOf("if (p.studioWorkspace)");
  const end = source.indexOf("if (p.layouts)");
  assert.ok(start > 0 && end > start, "studioWorkspace branch should appear before layouts branch");
  const branch = source.slice(start, end);
  assert.match(branch, /billingStudioWorkspace/);
  assert.doesNotMatch(branch, /FoundationsHeader|HomeBottomNav|FigmaLayoutView|TextPlaceholder/);
  assert.doesNotMatch(branch, /placeholder="Label"/);
});

test("ShopShell omits public ShopHeader and bottom nav in studio mode", () => {
  const source = read("app/shop/shop-shell.tsx");
  assert.match(source, /!studio\s*\?\s*<ShopHeader\s*\/>/);
  assert.match(source, /!studio\s*\?\s*\(\s*<nav className="shopBottom"/);
});

test("Operations overview reflects Mux live + VOD engine status", () => {
  const source = read("app/studio/page.tsx");
  assert.match(source, /Mux live \+ VOD active/);
  assert.doesNotMatch(source, /Provider contract pending/);
});
