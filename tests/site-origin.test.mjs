import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["worker/site-origin.ts"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
});
const { retiredSectionHostRedirect } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
);
const redirect = (url, init) => retiredSectionHostRedirect(new Request(url, init));

test("tngo.tv and its section paths are served in place", () => {
  for (const url of [
    "https://tngo.tv/",
    "https://tngo.tv/academy",
    "https://tngo.tv/academy/courses/one",
    "https://tngo.tv/brands",
    "https://tngo.tv/brands/hardy-rifles/library",
    "https://tngo.tv/creators",
    "https://tngo.tv/studio",
    "https://tngo.tv/studio/brand-access?tab=one",
    "https://tngo.tv/account?return_to=%2Facademy%2Flibrary",
  ]) {
    for (const method of ["GET", "HEAD", "POST"]) assert.equal(redirect(url, { method }), null);
  }
});

test("retired section hosts permanently redirect to the matching tngo.tv path", () => {
  for (const [from, to] of [
    ["https://academy.tngo.tv/", "https://tngo.tv/academy"],
    ["https://academy.tngo.tv/courses/one?a=1", "https://tngo.tv/academy/courses/one?a=1"],
    ["https://academy.tngo.tv/teach", "https://tngo.tv/academy/teach"],
    ["https://brands.tngo.tv/", "https://tngo.tv/brands"],
    ["https://brands.tngo.tv/hardy-rifles", "https://tngo.tv/brands/hardy-rifles"],
    ["https://brands.tngo.tv/hardy-rifles/library", "https://tngo.tv/brands/hardy-rifles/library"],
    ["https://creators.tngo.tv/", "https://tngo.tv/creators"],
    ["https://creators.tngo.tv/onboarding", "https://tngo.tv/creators/onboarding"],
    ["https://studio.tngo.tv/", "https://tngo.tv/studio"],
    ["https://studio.tngo.tv/brand-access?tab=one", "https://tngo.tv/studio/brand-access?tab=one"],
    // Studio's own Brands, Academy and News tools stay in Studio.
    ["https://studio.tngo.tv/brands", "https://tngo.tv/studio/brands"],
    ["https://studio.tngo.tv/academy", "https://tngo.tv/studio/academy"],
    ["https://studio.tngo.tv/news", "https://tngo.tv/studio/news"],
    // Links that already carried a section path keep it.
    ["https://academy.tngo.tv/academy/teach", "https://tngo.tv/academy/teach"],
    // Shared pages, assets and APIs were always served from the site root.
    ["https://creators.tngo.tv/search", "https://tngo.tv/search"],
    [
      "https://brands.tngo.tv/sign-in?return_to=%2Fbrands",
      "https://tngo.tv/sign-in?return_to=%2Fbrands",
    ],
    ["https://brands.tngo.tv/assets/app.js", "https://tngo.tv/assets/app.js"],
    ["https://academy.tngo.tv/favicon.svg", "https://tngo.tv/favicon.svg"],
    ["https://academy.tngo.tv/api/search", "https://tngo.tv/api/search"],
  ]) {
    for (const method of ["GET", "HEAD"]) {
      const response = redirect(from, { method });
      assert.equal(response.status, 301, from);
      assert.equal(response.headers.get("location"), to, from);
      assert.equal(redirect(to, { method }), null, "no redirect loop for " + to);
    }
  }
});

test("other methods on a retired host keep their method on the way to tngo.tv", () => {
  const response = redirect("https://creators.tngo.tv/api/creators/apply", {
    method: "POST",
    body: "{}",
  });
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "https://tngo.tv/api/creators/apply");
});

test("no section host rewriting is left in the Worker or the app", async () => {
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /HTMLRewriter|sectionRequest|sectionDocument/);
  const headers = await readFile(new URL("../worker/security-headers.ts", import.meta.url), "utf8");
  assert.doesNotMatch(headers, /publicSectionLink|a\[href/);
  const clerk = await readFile(new URL("../lib/server/clerk-customer.ts", import.meta.url), "utf8");
  assert.match(clerk, /const CUSTOMER_ORIGINS = \["https:\/\/tngo\.tv"\];/);
  assert.doesNotMatch(clerk, /(academy|brands|creators|studio)\.tngo\.tv/);
});

test("retired manufacturer routes have no worker redirect aliases", async () => {
  const source = await readFile(new URL("../worker/site-origin.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /manufacturers|legacyWebsiteRedirect/);
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /legacyWebsiteRedirect/);
});
