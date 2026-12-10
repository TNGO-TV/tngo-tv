import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = process.cwd();

test("SO7: duplicate brand route entrypoints are deleted while canonical channel routes remain", () => {
  for (const deleted of [
    "app/brand-studio/page.tsx",
    "app/brand-studio/layout.tsx",
    "app/brand-access/page.tsx",
    "app/studio/brand-access/page.tsx",
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, deleted)), false, `${deleted} should be deleted`);
  }
  for (const kept of [
    "app/channel-studio/page.tsx",
    "app/channel-studio/layout.tsx",
    "app/channel-access/page.tsx",
    "app/studio/channel-access/page.tsx",
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, kept)), true, `${kept} should remain`);
  }
});

test("SO7: deleted duplicate routes are removed from access map, routes.json and Studio nav", () => {
  const access = fs.readFileSync(path.join(ROOT, "lib/domain/access.ts"), "utf8");
  const routes = JSON.parse(
    fs.readFileSync(path.join(ROOT, "tests/fixtures/pages/routes.json"), "utf8"),
  );
  const nav = fs.readFileSync(path.join(ROOT, "app/studio/studio-navigation.tsx"), "utf8");

  for (const route of ["/brand-studio", "/brand-access", "/studio/brand-access"]) {
    assert.ok(!access.includes(`"${route}":`), `${route} should not be in access.ts`);
    assert.equal(routes.pages[route], undefined, `${route} should not be in routes.json`);
  }
  assert.ok(
    !nav.includes("/studio/brand-access"),
    "Studio nav should not link /studio/brand-access",
  );
  assert.ok(
    nav.includes("/studio/channel-access"),
    "Studio nav should keep /studio/channel-access",
  );
});
