import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Account hub uses matte broadcast charcoal without FigmaLayoutView", () => {
  const pageSrc = read("app/account/page.tsx");
  const frameSrc = read("app/account/account-frame.tsx");

  assert.doesNotMatch(pageSrc, /<SiteHeader/);
  assert.match(pageSrc, /AgeGateBoundary/);
  assert.match(frameSrc, /tngo-acct-r1/);
  assert.doesNotMatch(frameSrc, /FigmaLayoutView|figma-layouts/);
});
