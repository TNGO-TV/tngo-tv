import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Legal index and policy detail use matte broadcast charcoal without FigmaLayoutView", () => {
  const indexSrc = read("app/legal/page.tsx");
  const policySrc = read("app/legal/[policy]/page.tsx");
  const layoutSrc = read("app/legal/layout.tsx");

  assert.match(indexSrc, /tngo-legal-r1/);
  assert.doesNotMatch(indexSrc, /FigmaLayoutView|figma-layouts\/data/);

  assert.match(policySrc, /tngo-legal-r1/);
  assert.match(policySrc, /data-policy-version/);
  assert.match(policySrc, /data-policy-status/);
  assert.match(policySrc, /data-policy-sha256/);
  assert.doesNotMatch(policySrc, /FigmaLayoutView|figma-layouts\/data/);

  assert.doesNotMatch(layoutSrc, /<SiteHeader/);
  assert.match(layoutSrc, /AgeGateBoundary/);
});
