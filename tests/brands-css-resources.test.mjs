import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import manifest from "../dist/server/__vite_rsc_assets_manifest.js";

const assets = resolve(import.meta.dirname, "../dist/client");
const stylesFor = async (...modules) => {
  const urls = [...new Set(modules.flatMap(module => {
    const entry = manifest.serverResources[module];
    assert.ok(entry, `Built CSS resources exist for ${module}`);
    return entry.css;
  }))];
  return (await Promise.all(urls.map(url => readFile(resolve(assets, `.${url}`), "utf8")))).join("\n");
};

test("built Brands layout styles retain the gate and carousel without unrelated route styles", async () => {
  const css = await stylesFor("app/layout.tsx", "app/brands/layout.tsx", "app/manufacturers/not-found.tsx");
  for (const selector of [".ageCard", ".siteHeader", ".brandsSpace", ".brandsCarousel", ".brandRecovery"]) assert.ok(css.includes(selector), selector);
  for (const selector of [".socialComposerFields", ".academyPage", ".wx{"]) assert.ok(!css.includes(selector), `${selector} belongs to another route`);
});

test("built brand detail styles retain the frame and lazy-player presentation without other routes", async () => {
  const css = await stylesFor("app/layout.tsx", "app/brands/layout.tsx", "app/manufacturers/not-found.tsx");
  // The channel player is a client component: its styles ship with its client reference.
  const player = Object.values(manifest.clientReferenceDeps).flatMap(deps => deps.css).filter(url => /channel-media/.test(url));
  assert.ok(player.length, "Built CSS resources exist for the channel player");
  const all = css + (await Promise.all([...new Set(player)].map(url => readFile(resolve(assets, `.${url}`), "utf8")))).join("\n");
  for (const selector of [".channelPlayerStage", ".channelPlayer"]) assert.ok(all.includes(selector), selector);
  for (const selector of [".socialComposerFields", ".academyPage", ".wx{"]) assert.ok(!all.includes(selector), `${selector} belongs to another route`);
});

test("route-specific CSS remains available in the built resource graph", async () => {
  for (const [module, selector] of [
    ["app/academy/layout.tsx", ".academyPage"],
    ["app/social/layout.tsx", ".socialComposerFields"],
    ["app/watch/layout.tsx", ".wx{"],
    ["app/legal/layout.tsx", ".tngo-legal-r1"],
  ]) assert.ok((await stylesFor("app/layout.tsx", module)).includes(selector), `${module} retains ${selector}`);
});

test("all built client and server stylesheet references resolve to emitted assets", async () => {
  const urls = [...new Set([...Object.values(manifest.serverResources), ...Object.values(manifest.clientReferenceDeps)].flatMap(entry => entry.css))];
  assert.ok(urls.length > 0);
  for (const url of urls) {
    assert.match(url, /^\/assets\/[^/]+\.css$/);
    assert.ok((await readFile(resolve(assets, `.${url}`))).length > 0, url);
  }
});
