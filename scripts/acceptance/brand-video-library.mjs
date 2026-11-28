// Actual React, scoped handlers and migrated SQLite. Synthetic identity/provider ingress only.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { brandLibraryAcceptanceFixture } from "../../tests/helpers/brand-library-acceptance-fixture.mjs";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/brand-video-library"),
  before = process.env.TNGO_CAPTURE_LEGACY_FLARES === "true";
const evidence = resolve(
  root,
  process.env.TNGO_EVIDENCE_DIR ||
    process.argv[2] ||
    "docs/testing/evidence/NEXT15-BRAND-LIBRARY-20261008",
);
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
const fonts = ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"];
const styles = [
  "app/globals.css",
  "app/v11.css",
  "app/broadcast.css",
  "app/manufacturers/official-media-library.css",
  "app/brand-studio/brand-studio.css",
  "app/brand-typography.css",
];
const client =
  styles.map((p) => "import './" + p + "';").join("\n") +
  `
import React from 'react';import{createRoot}from'react-dom/client';
import{BrandCapacityPanel}from'./app/studio/brands/capacity/capacity-panel';
import Profile from'./app/brand-studio/brand-public-profile';
import{BrandVideoCategoryEditor}from'./app/brand-studio/brand-video-category';
import{OfficialMediaLibrary}from'./app/manufacturers/official-media-library';
const init=window.fixtureInitial;window.saved=0;let body;
if(init.error)body=<p role="alert">{init.error}</p>;
else if(location.pathname==='/capacity')body=<BrandCapacityPanel/>;
else if(location.pathname==='/profile')body=<Profile channelSlug={init.slug} canEdit={init.canEdit} isOwner={init.isOwner}/>;
else if(location.pathname==='/editor')body=<BrandVideoCategoryEditor key={init.details.mediaId} channelSlug={init.slug} mediaId={init.details.mediaId} {...init.details} canFeature={init.details.standardSelectionReady} canEdit={init.canEdit} onSaved={()=>{window.saved++}}/>;
else body=<OfficialMediaLibrary slug={init.slug} brandName={init.name} disclosure={init.disclosure} userExperienceIds={init.experienceIds} view={location.pathname.includes('library')?'library':'channel'}/>;
createRoot(document.getElementById('root')).render(<main className={['/profile','/editor','/capacity'].includes(location.pathname)?'bsShell':'officialChannelPage'} style={{display:'block',padding:16}}><p>Synthetic acceptance fixture · isolated database · existing test video</p>{body}</main>);
`;
await build({
  stdin: { contents: client, resolveDir: root, loader: "tsx" },
  conditions: ["style"],
  external: fonts,
  bundle: true,
  format: "esm",
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
});
const mp4 = await readFile(resolve(root, "public/tngo-system-test.mp4"));
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  ...(process.env.TNGO_CHROMIUM_PATH ? { executablePath: process.env.TNGO_CHROMIUM_PATH } : {}),
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [],
  errors = [],
  network = [];
async function makeServer(f) {
  const requests = [];
  let failNextPath = "";
  const server = createServer(async (req, res) => {
    try {
      const base = "http://127.0.0.1:" + server.address().port,
        url = new URL(req.url, base),
        path = url.pathname;
      let response;
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(body.length ? { body } : {}),
      });
      if (path === failNextPath) {
        failNextPath = "";
        response = Response.json(
          { message: "Synthetic temporary transport failure." },
          { status: 503 },
        );
      } else if (path.startsWith("/api/v1/brand-artwork/")) {
        const approved = await f.deps.getPublishedBrandArtwork(f.slug, path.split("/").at(-1));
        response = approved
          ? new Response(
              '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#17212b"/><text x="100" y="460" font-size="70" fill="#ffffff">Synthetic fixture artwork</text></svg>',
              { headers: { "content-type": "image/svg+xml" } },
            )
          : new Response(null, { status: 404 });
      } else if (path.startsWith("/api/")) response = await f.dispatch(request);
      else if (path === "/fixture.js" || path === "/fixture.css")
        response = new Response(await readFile(resolve(scratch, path.slice(1))), {
          headers: { "content-type": path.endsWith("js") ? "text/javascript" : "text/css" },
        });
      else if (fonts.includes(path))
        response = new Response(await readFile(resolve(root, "public" + path)), {
          headers: { "content-type": "font/ttf" },
        });
      else if (path === "/tngo-system-test.mp4") {
        const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/),
          start = range ? Number(range[1]) : 0,
          end = range && range[2] ? Math.min(Number(range[2]), mp4.length - 1) : mp4.length - 1;
        response = new Response(mp4.subarray(start, end + 1), {
          status: range ? 206 : 200,
          headers: {
            "content-type": "video/mp4",
            "accept-ranges": "bytes",
            "content-length": String(end - start + 1),
            ...(range ? { "content-range": "bytes " + start + "-" + end + "/" + mp4.length } : {}),
          },
        });
      } else if (
        [
          "/capacity",
          "/profile",
          "/editor",
          "/channel",
          "/library",
          "/brands/" + f.slug + "/library",
        ].includes(path)
      ) {
        let initial = { slug: f.slug };
        if (path === "/profile" || path === "/editor") {
          const boot = await f.bootstrap(request, url.searchParams.get("media"));
          initial = {
            ...initial,
            ...(boot.ok ? await boot.json() : { error: (await boot.json()).message }),
          };
        } else if (path !== "/capacity") {
          const published = await f.deps.getVerifiedBrandChannel(f.slug);
          initial = published
            ? {
                ...initial,
                name: published.name,
                disclosure: published.officialChannelDisclosure,
                experienceIds: published.userExperienceVideoIds,
              }
            : { ...initial, error: "Channel not published." };
        }
        response = new Response(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script>window.fixtureInitial=' +
            JSON.stringify(initial).replaceAll("<", "\\u003c") +
            '</script><script type="module" src="/fixture.js"></script></body></html>',
          { headers: { "content-type": "text/html" } },
        );
      } else response = new Response(null, { status: 404 });
      if (path.startsWith("/api/") || path.endsWith(".mp4"))
        requests.push({ method: req.method, path, status: response.status });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      errors.push("Fixture handler: " + error.message);
      res.writeHead(500);
      res.end("Synthetic fixture failure");
    }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    base: "http://127.0.0.1:" + server.address().port,
    requests,
    failOnce: (path) => (failNextPath = path),
    close: () => new Promise((done) => server.close(done)),
  };
}
try {
  for (const width of before ? [1440] : [390, 1440]) {
    const f = await brandLibraryAcceptanceFixture(),
      server = await makeServer(f),
      context = await browser.newContext({ viewport: { width, height: 950 } }),
      page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === server.base ? route.continue() : route.abort(),
    );
    const passed = [];
    async function journey(name, fn) {
      await fn();
      passed.push(name);
      console.log(JSON.stringify({ width, passed: name }));
    }
    const goto = (path) => page.goto(server.base + path);
    const api = async (path, method = "GET", body) =>
      page.evaluate(
        async ({ path, method, body }) => {
          const r = await fetch(path, {
            method,
            headers: { "content-type": "application/json" },
            ...(body ? { body: JSON.stringify(body) } : {}),
          });
          return { status: r.status, json: await r.json() };
        },
        { path, method, body },
      );
    async function select(id, category = "general", format = "standard") {
      await goto("/editor?media=" + id);
      await page.getByRole("combobox", { name: "Video type", exact: true }).selectOption(category);
      if (format !== "standard")
        await page
          .getByRole("combobox", { name: "Video format", exact: true })
          .selectOption(format);
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Save video settings", exact: true }).click();
      await page.waitForFunction(() => window.saved === 1);
    }
    try {
      await journey(
        "Owner saves Premium 12+12 through actual capacity panel and reload",
        async () => {
          await goto("/capacity");
          await page.getByRole("combobox", { name: /Brand workspace/ }).selectOption(f.slug);
          await page
            .getByRole("combobox", { name: /Approved plan|Capacity setting/ })
            .selectOption("premium");
          await page
            .getByRole("textbox", { name: /^Reason/ })
            .fill(
              "Synthetic owner acceptance of required Premium 12 Featured and 12 Product capacity.",
            );
          await page.getByRole("button", { name: "Save capacity", exact: true }).click();
          await page.getByRole("status").filter({ hasText: "Brand capacity saved" }).waitFor();
          await page.reload();
          await page.getByRole("combobox", { name: /Brand workspace/ }).selectOption(f.slug);
          assert.equal(
            await page
              .getByRole("combobox", { name: /Approved plan|Capacity setting/ })
              .inputValue(),
            "premium",
          );
          assert.deepEqual(
            {
              ...f.raw
                .prepare("SELECT plan,version FROM brand_capabilities WHERE channel_id=?")
                .get(f.channelId),
            },
            { plan: "premium", version: 1 },
          );
          assert.equal((await api("/api/v1/channels/" + f.slug + "/official-media")).status, 404);
        },
      );
      await journey(
        "Explicit profile review enables public projection; exact editorial routes approve synthetic titles",
        async () => {
          await goto("/profile");
          await page
            .getByLabel(/Official channel authorship disclosure/)
            .fill("Synthetic fixture channel provided only for acceptance tests.");
          await page.getByLabel(/I reviewed the saved profile/).check();
          await page.getByRole("button", { name: "Publish reviewed profile", exact: true }).click();
          await page
            .getByRole("status")
            .filter({ hasText: "Reviewed profile published." })
            .waitFor();
          for (const [index, item] of f.editorial.entries()) {
            const r = await api("/api/studio/media-review/" + item.id, "PATCH", {
              expectedVersion: 0,
              curatedTitle: item.title,
              curatedSynopsis: "Synthetic acceptance fixture; no customer media.",
              channelSection: "Official films",
              cardArtworkPath: "/api/v1/brand-artwork/" + f.slug + "/channel_hero",
              displayOrder: index,
              status: "approved",
            });
            assert.equal(r.status, 200, JSON.stringify(r));
          }
          const r = await api("/api/v1/channels/" + f.slug + "/official-media");
          assert.equal(r.status, 200);
          assert.equal(r.json.capabilities.featuredLimit, 12);
          assert.equal(r.json.capabilities.productLimit, 12);
          assert.equal(
            r.json.items.some((item) => item.id === "private_01"),
            false,
          );
          assert.doesNotMatch(
            JSON.stringify(r.json),
            /sales@brand.example|storage_key|fixture-owner/,
          );
        },
      );
      await journey(
        "Scoped editor selects twelve Featured, twelve Product, Instructional and Flare through real editor",
        async () => {
          f.setIdentity("editor");
          for (const id of f.ids.featured.slice(0, 12)) await select(id);
          for (const id of f.ids.product.slice(0, 12)) await select(id, "product");
          await select("instruction_01", "instructional");
          await select("flare_01", "general", "short_form");
          const map = await f.deps.getCategoryMap(f.channelId);
          assert.equal(
            Object.values(map).filter(
              (i) => i.showOnChannel && i.category === "general" && i.videoFormat === "standard",
            ).length,
            12,
          );
          assert.equal(
            Object.values(map).filter((i) => i.showOnChannel && i.category === "product").length,
            12,
          );
          assert.equal(
            (
              await api(f.categoryPath("private_01"), "PATCH", {
                expectedVersion: 0,
                category: "general",
                videoFormat: "standard",
                showOnChannel: true,
              })
            ).status,
            409,
          );
          assert.equal(
            (
              await api("/api/studio/brand-capabilities/" + f.slug, "PATCH", {
                expectedVersion: 1,
                plan: "premium",
                reason: "Editor cannot grant this",
              })
            ).status,
            403,
          );
        },
      );
      await journey(
        "Editor experience selection stays draft until owner reviews saved profile",
        async () => {
          await goto("/profile");
          await page.getByRole("checkbox", { name: "Synthetic experience", exact: true }).check();
          await page.getByRole("button", { name: "Save profile draft", exact: true }).click();
          await page.getByRole("status").filter({ hasText: "Draft saved." }).waitFor();
          assert.deepEqual(
            (await f.deps.getVerifiedBrandChannel(f.slug)).userExperienceVideoIds,
            undefined,
          );
          f.setIdentity("owner");
          await goto("/profile");
          await page
            .getByLabel(/Official channel authorship disclosure/)
            .fill("Synthetic fixture channel provided only for acceptance tests.");
          await page.getByLabel(/I reviewed the saved profile/).check();
          await page.getByRole("button", { name: "Publish reviewed profile", exact: true }).click();
          await page
            .getByRole("status")
            .filter({ hasText: "Reviewed profile published." })
            .waitFor();
          assert.deepEqual((await f.deps.getVerifiedBrandChannel(f.slug)).userExperienceVideoIds, [
            "experience_01",
          ]);
        },
      );
      await journey(
        before
          ? "Reproduce Flares label and section-order defect"
          : "Four main sections preserve separate twelve-item Featured and Product rails",
        async () => {
          await goto("/channel");
          await page.getByRole("heading", { name: "Feature Videos", exact: true }).waitFor();
          assert.equal(await page.locator("#" + f.slug + "-featured-videos article").count(), 12);
          assert.equal(await page.locator("#" + f.slug + "-product-videos article").count(), 12);
          assert.equal(await page.locator("[data-video-section=featured]").count(), 1);
          assert.equal(await page.locator("[data-video-section=instructional] article").count(), 1);
          assert.equal(await page.locator("[data-video-section=experiences] article").count(), 1);
          assert.equal(await page.locator(".shortFormRail a").count(), 1);
          const order = await page
            .locator("[data-video-section], .shortFormSection")
            .evaluateAll((nodes) =>
              nodes.map(
                (n) => n.getAttribute("data-video-section") || n.querySelector("h2").textContent,
              ),
            );
          assert.deepEqual(
            order,
            before
              ? ["Short-form videos", "featured", "instructional", "experiences"]
              : ["featured", "instructional", "experiences", "Flares"],
          );
          const labels = await page.locator(".officialVideoGrid article h3").allTextContents();
          assert.equal(new Set(labels).size, labels.length);
          assert.equal(
            await page.locator(".shortFormCard").getAttribute("href"),
            "/watch/films/flare_01",
          );
          await page.evaluate(() => document.fonts.ready);
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
            true,
          );
          assert.equal(
            await page
              .locator("h2")
              .evaluateAll((nodes) =>
                nodes.every((node) =>
                  getComputedStyle(node).fontFamily.includes("Barlow Condensed"),
                ),
              ),
            true,
          );
          await page.screenshot({
            path: resolve(evidence, (before ? "before-" : "") + "channel-" + width + ".png"),
            fullPage: true,
          });
        },
      );
      if (before) {
        results.push({ width, passed, mode: "pre-correction reproduction" });
        continue;
      }
      await journey(
        "System-test video loads, plays, pauses and closes by keyboard with focus restored",
        async () => {
          const trigger = page.getByRole("button", {
            name: "Play Synthetic featured 01 in the TNGO player",
            exact: true,
          });
          await trigger.focus();
          await page.keyboard.press("Enter");
          await page.getByRole("dialog").waitFor();
          await page.waitForFunction(
            () => document.querySelector(".officialPlayer video")?.readyState >= 2,
          );
          await page.waitForFunction(() => {
            const v = document.querySelector(".officialPlayer video");
            return v && !v.paused && v.currentTime > 0;
          });
          await page.getByRole("button", { name: "Pause film", exact: true }).click();
          assert.equal(await page.locator(".officialPlayer video").evaluate((v) => v.paused), true);
          await page.screenshot({
            path: resolve(evidence, "player-" + width + ".png"),
            fullPage: true,
          });
          await page.keyboard.press("Escape");
          assert.equal(await page.getByRole("dialog").count(), 0);
          assert.equal(await trigger.evaluate((el) => el === document.activeElement), true);
          assert.ok(
            server.requests.some(
              (r) => r.path === "/tngo-system-test.mp4" && [200, 206].includes(r.status),
            ),
          );
        },
      );
      await journey(
        "Thirteenth selections evict only their own oldest rail and remain in full library",
        async () => {
          f.setIdentity("editor");
          await select("featured_13");
          await select("product_13", "product");
          const map = await f.deps.getCategoryMap(f.channelId);
          assert.equal(map.featured_01.showOnChannel, false);
          assert.equal(map.product_01.showOnChannel, false);
          assert.equal(map.instruction_01.showOnChannel, true);
          assert.equal(map.flare_01.showOnChannel, true);
          await goto("/channel");
          await page.getByRole("link", { name: /^Full media library/ }).click();
          await page.getByRole("heading", { name: "Video library", exact: true }).waitFor();
          assert.equal(
            await page
              .getByRole("button", {
                name: "Play Synthetic featured 01 in the TNGO player",
                exact: true,
              })
              .count(),
            1,
          );
          await page
            .getByRole("combobox", { name: "Video type", exact: true })
            .selectOption("product");
          assert.equal(await page.locator(".officialVideoGrid article").count(), 13);
        },
      );
      await journey(
        "Stale editor preserves choices and refreshes actual saved revision before retry",
        async () => {
          await goto("/editor?media=featured_02");
          await page
            .getByRole("combobox", { name: "Video type", exact: true })
            .selectOption("brand_story");
          const current = await f.deps.getVideoDetails(f.channelId, "featured_02");
          assert.equal(
            (
              await api(f.categoryPath("featured_02"), "PATCH", {
                expectedVersion: current.version,
                category: "general",
                showOnChannel: true,
                videoFormat: "standard",
              })
            ).status,
            200,
          );
          await page.getByRole("button", { name: "Save video settings", exact: true }).click();
          await page.getByRole("button", { name: "Refresh video details", exact: true }).waitFor();
          assert.equal(
            await page.getByRole("combobox", { name: "Video type", exact: true }).inputValue(),
            "brand_story",
          );
          await page.getByRole("button", { name: "Refresh video details", exact: true }).click();
          await page.getByRole("button", { name: "Save video settings", exact: true }).click();
          await page.waitForFunction(() => window.saved === 1);
          assert.equal(
            (await f.deps.getVideoDetails(f.channelId, "featured_02")).category,
            "brand_story",
          );
        },
      );
      await journey(
        "Transport retry, foreign channel, revoked membership and signed-out requests fail safely",
        async () => {
          await goto("/editor?media=featured_03");
          server.failOnce(f.categoryPath("featured_03"));
          await page.getByRole("button", { name: "Save video settings", exact: true }).click();
          await page
            .getByRole("status")
            .filter({ hasText: "Synthetic temporary transport failure." })
            .waitFor();
          await page.getByRole("button", { name: "Save video settings", exact: true }).click();
          await page.waitForFunction(() => window.saved === 1);
          assert.equal(
            (await api(f.categoryPath("featured_03").replace(f.slug, "pof-usa"))).status,
            403,
          );
          const prior = (await f.deps.getVideoDetails(f.channelId, "featured_03")).version;
          f.raw
            .prepare(
              "UPDATE channel_memberships SET status='revoked',version=version+1,revoked_by='owner@fixture.test',revoked_at='2026-10-08T02:00:00Z',revocation_reason='Synthetic acceptance' WHERE id='fixture-editor'",
            )
            .run();
          await page.getByRole("button", { name: "Save video settings", exact: true }).click();
          await page.getByRole("status").filter({ hasText: "not been activated" }).waitFor();
          assert.equal((await f.deps.getVideoDetails(f.channelId, "featured_03")).version, prior);
          assert.equal((await api(f.categoryPath("featured_03"))).status, 403);
          f.setIdentity("signed-out");
          assert.equal((await api(f.categoryPath("featured_03"))).status, 401);
          f.setIdentity("viewer");
          await goto("/editor?media=featured_03");
          assert.equal(
            await page.getByRole("combobox", { name: "Video type", exact: true }).isDisabled(),
            true,
          );
          assert.equal(
            await page.getByRole("button", { name: "Save video settings", exact: true }).count(),
            0,
          );
        },
      );
      await journey(
        "Owner withdrawal removes public projection; retained data survives and library failure retries",
        async () => {
          f.setIdentity("owner");
          server.failOnce("/api/v1/channels/" + f.slug + "/official-media");
          await goto("/channel");
          await page.getByRole("button", { name: "Retry library", exact: true }).click();
          await page.getByRole("heading", { name: "Feature Videos", exact: true }).waitFor();
          await goto("/profile");
          await page.getByLabel(/Withdraw this profile from public discovery/).check();
          await page.getByRole("button", { name: "Withdraw public profile", exact: true }).click();
          await page.getByRole("status").filter({ hasText: "Public profile withdrawn." }).waitFor();
          assert.equal((await api("/api/v1/channels/" + f.slug + "/official-media")).status, 404);
          assert.equal(await f.deps.getVerifiedBrandChannel(f.slug), null);
          assert.equal(
            (await f.deps.getVideoDetails(f.channelId, "featured_13")).showOnChannel,
            true,
          );
          await goto("/channel");
          assert.equal(await page.getByRole("alert").textContent(), "Channel not published.");
        },
      );
      results.push({ width, passed, mode: "actual-handler acceptance" });
    } catch (error) {
      results.push({
        width,
        passed,
        failed: error.message,
        body: (await page.locator("body").innerText()).slice(0, 1800),
      });
      await page.screenshot({
        path: resolve(evidence, "failure-" + width + ".png"),
        fullPage: true,
      });
      throw error;
    } finally {
      network.push({ width, requests: server.requests });
      await context.close();
      await server.close();
      f.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  const report = {
    scope:
      "Actual React, CSS, scoped request/owner guards, handlers and migrated SQLite. Synthetic identity ingress, prerequisite test-media release/artwork and provider metadata only. Existing local system-test.mp4 is the only media fixture. External network blocked. No live data, account, provider or production changes.",
    mode: before ? "pre-correction reproduction" : "acceptance",
    playerChecked: !before,
    standardPolicy:
      "3+3 is an unconfirmed existing fallback; only Premium 12+12 is owner-approved.",
    results,
    browserErrors: errors,
    network,
  };
  await writeFile(
    resolve(evidence, before ? "before.json" : "browser.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
}
console.log(
  JSON.stringify({
    passed: true,
    widths: results.length,
    mode: before ? "pre-correction reproduction" : "acceptance",
  }),
);
