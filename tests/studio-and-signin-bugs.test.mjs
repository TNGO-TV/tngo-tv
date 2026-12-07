import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("sign-in already-signed-in view separates Continue and Switch account into spaced action buttons", async () => {
  const panel = await read("../app/account/account-panel.tsx");
  assert.match(
    panel,
    /<div className="accountChoices">\s*<a className="accountPrimary" href=\{destination\}>\s*Continue\s*<\/a>\s*<ClerkSwitchAccount className="accountSecondary accountSwitch" returnTo=\{destination\} \/>\s*<\/div>/,
  );
});

test("FigmaPageFrame bypasses public site header on Studio routes and wraps lazy SiteHeader in Suspense", async () => {
  const frame = await read("../app/figma-page-frame.tsx");
  assert.match(
    frame,
    /if \(pathname === "\/studio" \|\| pathname\?\.startsWith\("\/studio\/"\)\) return children;/,
  );
  assert.match(frame, /<Suspense fallback=\{null\}>\s*<SiteHeader foundations \/>\s*<\/Suspense>/);
});

test("Studio overview and brand-access loaders normalize missing arrays safely", async () => {
  const [studioPage, brandAccessPage] = await Promise.all([
    read("../app/studio/page.tsx"),
    read("../app/studio/brand-access/page.tsx"),
  ]);
  assert.match(
    studioPage,
    /channels: Array\.isArray\(payload\.channels\) \? payload\.channels : \[\]/,
  );
  assert.match(
    brandAccessPage,
    /channels: Array\.isArray\(payload\.channels\) \? payload\.channels : \[\]/,
  );
});
