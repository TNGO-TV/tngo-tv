import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/founding-brand"),
  evidence = resolve(root, process.argv[2] || "docs/testing/evidence/FOUNDING-BRAND-PRESENTATION"),
  catalogueEvidence = resolve(root, "docs/testing/evidence/FOUNDING-BRAND-PRESENTATION");
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
const approvedFonts = ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"];
const styles = [
  "app/globals.css",
  "app/v11.css",
  "app/broadcast.css",
  "app/brand-typography.css",
  "app/manufacturers/manufacturers.css",
  "app/manufacturers/[slug]/official-channel.css",
  "app/manufacturers/official-media-library.css",
  "app/manufacturers/brand-channel-standard.css",
  "app/manufacturers/brand-channel-masthead.css",
  "app/brand-channel-guide/setup-guide.css",
];
const source =
  styles.map((file) => `import './${file}';`).join("\n") +
  `import {SiteHeader} from './app/site-header';import React from 'react';import{createRoot}from'react-dom/client';import Page from './app/manufacturers/[slug]/page';import Library from './app/manufacturers/[slug]/library/page';import Guide from './app/brand-channel-guide/page';import{BrandChannelSwitcher}from'./app/manufacturers/brand-channel-switcher';import{getVerifiedFoundingBrandChannels}from'./lib/server/founding-brand-channels';const parts=location.pathname.split('/');const slug=parts[1]==='brands'?parts[2]:parts.at(-1);const channels=await getVerifiedFoundingBrandChannels();const channel=channels.find(item=>item.slug===slug);if(channel)globalThis.__foundingBrandFixture={name:channel.name,bannerPaths:[channel.hero.image,channel.hero.mobileImage].filter(Boolean),experiences:channel.userExperienceVideoIds?.length??0,updates:channel.updates?.length??0};createRoot(document.getElementById('root')).render(slug==='brand-channel-guide'?<Guide/>:<><SiteHeader/><BrandChannelSwitcher channels={channels}/>{await (parts[3]==='library'?Library:Page)({params:Promise.resolve({slug})})}</>);`;
await build({
  stdin: { contents: source, resolveDir: root, loader: "tsx" },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  conditions: ["style"],
  external: approvedFonts,
  outfile: resolve(scratch, "fixture.js"),
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "isolated-public",
      setup(b) {
        b.onResolve({ filter: /founding-brand-channels$/ }, () => ({
          path: "channels",
          namespace: "fixture",
        }));
        b.onResolve({ filter: /^next\/(navigation|link)$/ }, (a) => ({
          path: a.path,
          namespace: "fixture",
        }));
        b.onResolve({ filter: /account\/account-panel$/ }, () => ({
          path: "account",
          namespace: "fixture",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
          loader: "tsx",
          resolveDir: root,
          contents:
            a.path === "channels"
              ? `import{launchManufacturerChannels}from'./lib/domain/manufacturer-channels';export async function getVerifiedFoundingBrandChannels(){return launchManufacturerChannels;}export async function getVerifiedBrandChannel(slug){return launchManufacturerChannels.find(channel=>channel.slug===slug)??null;}`
              : a.path === "next/navigation"
                ? `export const usePathname=()=>location.pathname;export const notFound=()=>{throw Error('not found')}`
                : a.path === "account"
                  ? `import React from 'react';export const AccountNavigation=()=> <><a href='/account'>My account</a><a className='join' href='/sign-up'>Join TNGO</a></>;`
                  : `import React from 'react';export default function Link(p){return <a {...p}/>}`,
        }));
      },
    },
  ],
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  chromiumSandbox: true,
  executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE,
  env: { ...process.env, TMPDIR: scratch },
});
function photographs(catalogue, bannerPaths = []) {
  const paths = new Set(bannerPaths.map((value) => value.trim()));
  const excludedIds = new Set(
    catalogue.items
      .filter((item) => item.mediaKind === "image" && paths.has(item.localPreviewPath?.trim()))
      .map((item) => item.id),
  );
  const ids = new Set(),
    seenPaths = new Set();
  return catalogue.items.filter((item) => {
    if (item.mediaKind !== "image" || !item.localPreviewPath?.trim() || excludedIds.has(item.id))
      return false;
    const duplicate = ids.has(item.id) || seenPaths.has(item.localPreviewPath.trim());
    ids.add(item.id);
    seenPaths.add(item.localPreviewPath.trim());
    return !duplicate;
  });
}
async function assertPhotographs(page, expected, brandName) {
  assert.ok(
    expected.length > 0,
    "The recorded catalogue must exercise a nonempty photograph gallery.",
  );
  await page.getByRole("heading", { name: "Photographs", exact: true }).waitFor();
  const links = page.locator(".officialStillVisual");
  assert.equal(await links.count(), expected.length);
  assert.equal(await page.locator(".officialStillVisual > span").count(), expected.length);
  for (let index = 0; index < expected.length; index++) {
    const link = links.nth(index),
      item = expected[index],
      alt = await link.locator("img").getAttribute("alt");
    assert.ok(
      alt?.startsWith(brandName + ": ") && alt.slice(brandName.length + 2).trim().length > 0,
    );
    const caption = item.description || alt.slice(brandName.length + 2),
      label = `Open full photograph: ${caption} (new tab)`;
    assert.equal(await link.getAttribute("aria-label"), label);
    assert.ok(
      (await page
        .getByRole("link", { name: label, exact: true })
        .filter({ has: page.locator(`img[src=${JSON.stringify(item.localPreviewPath)}]`) })
        .count()) > 0,
      "Photograph must have its actual accessible link name.",
    );
    assert.equal(await link.getAttribute("href"), item.localPreviewPath);
    assert.equal(await link.locator("img").getAttribute("src"), item.localPreviewPath);
    assert.equal(await link.getAttribute("target"), "_blank");
    assert.match(await link.getAttribute("rel"), /\bnoopener\b/);
    assert.match(await link.getAttribute("rel"), /\bnoreferrer\b/);
  }
  assert.ok(
    await page
      .locator(".officialStillGrid img")
      .evaluateAll(
        (imgs) =>
          imgs.length > 0 &&
          imgs.every((img) => Math.abs(img.clientWidth / img.clientHeight - 4 / 3) < 0.03),
      ),
  );
}
async function assertOptionalProfileSections(page, profile) {
  if (profile.experiences === 0)
    assert.equal(
      await page.getByRole("heading", { name: "User Experiences", exact: true }).count(),
      0,
    );
  if (profile.updates === 0) {
    assert.equal(await page.getByRole("region", { name: "Brand updates", exact: true }).count(), 0);
    assert.equal(await page.locator(".brandUpdates").count(), 0);
  }
}
const results = [];
try {
  for (const width of [320, 390, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const errors = [],
      fontRequests = new Set();
    let catalogueMode = "snapshot";
    page.on("pageerror", (e) => errors.push(e.message));
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname;
      if (url.origin !== "http://127.0.0.1:5198") return route.abort();
      if (!["GET", "HEAD"].includes(route.request().method())) return route.abort();
      if (path === "/fixture.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: await readFile(resolve(scratch, "fixture.js")),
        });
      if (path === "/style.css")
        return route.fulfill({
          contentType: "text/css",
          body: await readFile(resolve(scratch, "fixture.css"), "utf8"),
        });
      if (path.startsWith("/api/")) {
        if (path.endsWith("/official-media")) {
          const catalogue = JSON.parse(
            await readFile(
              resolve(catalogueEvidence, path.split("/")[4] + "-public-catalogue.json"),
              "utf8",
            ),
          );
          if (catalogueMode === "empty-optionals") {
            catalogue.items = catalogue.items.filter(
              (item) =>
                item.mediaKind === "video" &&
                !item.shortForm &&
                item.videoCategory !== "instructional",
            );
            assert.ok(
              catalogue.items.length > 0,
              "Empty optional shelves must retain real feature-film records.",
            );
            catalogue.counts = {
              videos: catalogue.items.length,
              playableVideos: catalogue.items.filter((item) => item.playbackStatus === "ready")
                .length,
              pendingVideos: catalogue.items.filter((item) => item.playbackStatus !== "ready")
                .length,
              images: 0,
            };
          }
          return route.fulfill({ json: catalogue });
        }
        if (path.endsWith("/social-links")) return route.fulfill({ json: { links: [] } });
        return route.abort();
      }
      if (approvedFonts.includes(path)) {
        fontRequests.add(path);
        return route.fulfill({
          body: await readFile(resolve(root, "public", "." + path)),
          contentType: "font/ttf",
        });
      }
      if (/\.(png|webp|jpg|svg)$/.test(path)) {
        const file = resolve(root, "public", "." + path);
        if (!file.startsWith(resolve(root, "public") + "/")) return route.abort();
        try {
          return route.fulfill({
            body: await readFile(file),
            contentType: path.endsWith(".svg")
              ? "image/svg+xml"
              : path.endsWith(".png")
                ? "image/png"
                : path.endsWith(".webp")
                  ? "image/webp"
                  : "image/jpeg",
          });
        } catch {
          return route.abort();
        }
      }
      if (path.startsWith("/brands/") || path === "/brand-channel-guide")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    for (const slug of ["hardy-rifles", "pof-usa", "archon-firearms", "grayboe-rifle-stocks"]) {
      catalogueMode = "snapshot";
      const catalogue = JSON.parse(
        await readFile(resolve(catalogueEvidence, slug + "-public-catalogue.json"), "utf8"),
      );
      await page.goto("http://127.0.0.1:5198/brands/" + slug);
      await page.locator(".officialChannelPage").waitFor();
      const profile = await page.evaluate(() => globalThis.__foundingBrandFixture);
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(async () => {
          const faces = await Promise.all([
            document.fonts.load("400 16px Inter"),
            document.fonts.load('600 32px "Barlow Condensed"'),
          ]);
          return (
            faces.every(
              (group) => group.length > 0 && group.every((face) => face.status === "loaded"),
            ) &&
            document.fonts.check("400 16px Inter") &&
            document.fonts.check('600 32px "Barlow Condensed"')
          );
        }),
      );
      for (const font of approvedFonts)
        assert.ok(
          fontRequests.has(font),
          "The approved local font must actually be requested: " + font,
        );
      assert.equal(await page.locator(".hardyHero,.hardyJourney").count(), 0);
      assert.equal(await page.locator(".brandChannelSelect option").count(), 5);
      assert.equal(
        await page.getByRole("combobox", { name: "Brand", exact: true }).inputValue(),
        "/brands/" + slug,
      );
      assert.equal(await page.locator("h1").count(), 1);
      const missing = await page
        .locator('.officialChannelSections a,.brandChannelActions a[href^="#"]')
        .evaluateAll((links) =>
          links.filter((a) => !document.getElementById(a.hash.slice(1))).map((a) => a.hash),
        );
      assert.deepEqual(missing, []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.locator(".officialLibraryArchiveLink").waitFor();
      assert.equal(
        await page
          .locator(
            ".brandChannelFounder,.brandChannelVerified,.brandChannelDescription,.brandContactRoute",
          )
          .count(),
        0,
      );
      assert.equal(await page.locator(".brandChannelActions a").count(), 4);
      assert.equal(
        await page.getByRole("link", { name: "Shop Now" }).getAttribute("target"),
        "_blank",
      );
      assert.equal(await page.locator(".brandVerifiedBullet").count(), 1);
      const socials = page.getByRole("navigation", { name: /social profiles/ });
      assert.ok(await socials.isVisible());
      assert.ok(
        await socials
          .locator("a")
          .evaluateAll((links) =>
            links.every(
              (a) =>
                a.getBoundingClientRect().width >= 40 &&
                getComputedStyle(a).color !== "rgb(0, 0, 238)",
            ),
          ),
      );
      assert.ok(
        await page.getByRole("heading", { name: "Feature Videos", exact: true }).isVisible(),
      );
      assert.ok((await page.locator(".officialFilmSection .officialMediaVisual").count()) > 0);
      assert.equal(
        await page
          .locator(".officialChannelPage")
          .getByText(/18\+|Channel information|Videos & photographs/)
          .count(),
        0,
      );
      assert.equal(
        await page
          .locator(".brandChannelArtwork img")
          .evaluate((el) => getComputedStyle(el).objectFit),
        "cover",
      );
      await page.waitForFunction(() =>
        [...document.querySelectorAll(".brandChannelMasthead img")].every(
          (img) => img.complete && img.naturalWidth > 0,
        ),
      );
      const overlap = await page.evaluate(() => {
        const a = document.querySelector(".brandChannelArtwork").getBoundingClientRect(),
          b = document.querySelector(".brandChannelIdentity").getBoundingClientRect();
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      });
      assert.equal(overlap, false);
      assert.match(
        await page.locator(".brandChannelTitle").evaluate((el) => getComputedStyle(el).fontFamily),
        /Barlow Condensed/,
      );
      const frame = await page.locator(".brandChannelArtwork").boundingBox();
      assert.ok(
        Math.abs(
          frame.width / frame.height - (width > 900 ? 24 / 7 : width > 600 ? 16 / 7 : 4 / 3),
        ) < 0.01,
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.equal(
        await page.getByRole("heading", { name: "Instructional Videos", exact: true }).count(),
        0,
      );
      if (slug === "hardy-rifles")
        assert.ok(await page.getByText(/Material relationship:/).isVisible());
      const channelPhotographs = photographs(catalogue, profile.bannerPaths),
        libraryPhotographs = photographs(catalogue);
      await assertPhotographs(page, channelPhotographs, profile.name);
      await assertOptionalProfileSections(page, profile);
      assert.equal(
        await page.locator(".brandChannelSwitcher").evaluate((el) => getComputedStyle(el).position),
        "relative",
      );
      if (width <= 900) {
        await page.getByRole("button", { name: "Menu", exact: true }).click();
        await page
          .getByRole("navigation", { name: "Primary navigation", exact: true })
          .getByRole("link", { name: "Watch", exact: true })
          .focus();
        await page.keyboard.press("Escape");
        assert.equal(
          await page
            .getByRole("button", { name: "Menu", exact: true })
            .getAttribute("aria-expanded"),
          "false",
        );
      }
      await page.evaluate(() => window.scrollTo(0, 240));
      assert.ok(
        await page
          .locator(".brandChannelSwitcher")
          .evaluate((el) => el.getBoundingClientRect().bottom <= 0),
      );
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForFunction(() => scrollY === 0);
      assert.ok(
        await page
          .locator(".officialStillGrid img")
          .evaluateAll((imgs) =>
            imgs.every((img) => Math.abs(img.clientWidth / img.clientHeight - 4 / 3) < 0.03),
          ),
      );
      await page.locator(".brandContactDetails summary").click();
      assert.ok(await page.getByRole("textbox", { name: "Your name", exact: true }).isVisible());
      await page.locator(".brandContactDetails summary").click();
      await page.evaluate(() => window.scrollTo(0, 0));
      if (width === 390 || width === 1440)
        await page
          .locator(".brandChannelMasthead")
          .screenshot({ path: resolve(evidence, `${slug}-${width}-masthead.png`) });
      if (width === 390 || width === 1440)
        await page.screenshot({ path: resolve(evidence, `${slug}-${width}.png`), fullPage: true });
      const archive = page.getByRole("link", { name: "Full media library", exact: true });
      assert.equal(await archive.getAttribute("href"), "/brands/" + slug + "/library");
      await archive.click();
      await page.waitForURL("http://127.0.0.1:5198/brands/" + slug + "/library");
      await page.locator(".officialLibraryHead").waitFor();
      await assertPhotographs(page, libraryPhotographs, profile.name);
      assert.ok(libraryPhotographs.length >= channelPhotographs.length);
      catalogueMode = "empty-optionals";
      await page.goto("http://127.0.0.1:5198/brands/" + slug + "?fixture=empty-optionals");
      await page.getByRole("link", { name: "Full media library", exact: true }).waitFor();
      assert.ok(
        await page.getByRole("heading", { name: "Feature Videos", exact: true }).isVisible(),
      );
      for (const heading of ["Photographs", "Instructional Videos", "Short-form videos"])
        assert.equal(await page.getByRole("heading", { name: heading, exact: true }).count(), 0);
      assert.equal(
        await page
          .locator(".officialStillSection,.officialStillVisual,.shortFormSection,.shortFormRail")
          .count(),
        0,
      );
      await assertOptionalProfileSections(page, profile);
      results.push({
        width,
        slug,
        standardTemplate: true,
        anchors: true,
        noOverflow: true,
        fontLoaded: true,
        uniformPhotoPreviews: true,
        originalImageLinks: true,
        channelPhotographs: channelPhotographs.length,
        libraryPhotographs: libraryPhotographs.length,
        libraryRetainsOriginals: true,
        emptyPhotographInstructionalAndShortForm: true,
        emptyApprovedProfileSections: true,
        selectorScrollsAway: true,
        menuEscape: true,
      });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(
    resolve(evidence, "browser.json"),
    JSON.stringify(
      {
        scope:
          "Actual shared channel/library pages, selector and bundled CSS with approved local fonts. Brand configuration from repository; official media from read-only public API snapshots collected 2026-10-02. Each brand/width row also checks a filtered empty-optional-shelf response without changing source records or library originals. Browser requests intercepted locally; no messages sent or media played or published.",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(JSON.stringify({ checks: results.length, passed: true }));
