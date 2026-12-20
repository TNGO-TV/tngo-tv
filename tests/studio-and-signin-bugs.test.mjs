import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("sign-in already-signed-in view separates Continue and Switch account into spaced action buttons", async () => {
  const panel = await read("../app/account/account-panel.tsx");
  assert.match(
    panel,
    /<div className="accountChoices">\s*<a className="accountPrimary" href=\{destination\}>\s*Continue\s*<\/a>\s*<TriggerSwitchAccount className="accountSecondary accountSwitch" returnTo=\{destination\} \/>\s*<\/div>/,
  );
});

test("the site chrome bypasses the public site header on Studio routes and renders it everywhere else", async () => {
  const frame = await read("../app/site-chrome.tsx");
  assert.match(
    frame,
    /if \(pathname === "\/studio" \|\| pathname\?\.startsWith\("\/studio\/"\)\)\s+return \(\s*<>\s*<span id="tngo-main-content" tabIndex=\{-1\} \/>\s*\{children\}\s*<\/>\s*\);/,
  );
  assert.match(
    frame,
    /<SiteHeader \/>\s*<span id="tngo-main-content" tabIndex=\{-1\} \/>\s*\{children\}/,
  );
});

test("Studio overview and brand-access loaders normalize missing arrays safely", async () => {
  const [studioPage, brandAccessPage] = await Promise.all([
    read("../app/studio/page.tsx"),
    read("../app/studio/channel-access/access-admin.tsx"),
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
