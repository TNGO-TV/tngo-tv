import { viteFixtureLogger } from "../../tests/support/fixture-logger.mjs";
// Actual Hardy page/library; isolated Chromium and catalogue responses. No provider calls.
import { mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const harness = resolve(root, ".sites-runtime/hardy-navigation");
const baseline = process.env.TNGO_NAVIGATION_BASELINE;
if (baseline && !/^[a-f0-9]{7,40}$/.test(baseline))
  throw Error("Baseline must be a local commit SHA");
await mkdir(harness, { recursive: true });
await writeFile(
  resolve(harness, "index.html"),
  '<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/main.tsx"></script>',
);
await writeFile(
  resolve(harness, "link.tsx"),
  `import React from 'react';export default function Link(props){return <a {...props}/>}`,
);
await writeFile(
  resolve(harness, "main.tsx"),
  `import React from 'react';import {createRoot} from 'react-dom/client';import HardyChannel from '../../app/manufacturers/hardy-rifles/page';import '../../app/globals.css';import '../../app/manufacturers/official-media-library.css';createRoot(document.getElementById('root')!).render(<HardyChannel/>);`,
);
const server = await createServer({
  configFile: false,
  root: harness,
  publicDir: resolve(root, "public"),
  resolve: { alias: { "next/link": resolve(harness, "link.tsx") } },
  plugins: [
    viteFixtureLogger,
    {
      name: "isolated-contact-social",
      enforce: "pre",
      transform(source, id) {
        if (
          baseline &&
          [
            "app/manufacturers/hardy-rifles/page.tsx",
            "app/manufacturers/official-media-library.tsx",
          ].some((file) => id === resolve(root, file))
        )
          source = execFileSync("git", ["show", `${baseline}:${id.slice(root.length + 1)}`], {
            cwd: root,
            encoding: "utf8",
          });
        if (id.endsWith("/hardy-rifles/page.tsx"))
          return source
            .replace(/import \{ BrandContactForm \}[^;]+;/, "const BrandContactForm = () => null;")
            .replace(/import \{ BrandSocialLinks \}[^;]+;/, "const BrandSocialLinks = () => null;");
        return source;
      },
    },
    react(),
  ],
  server: { host: "127.0.0.1", port: 5196, strictPort: true, fs: { allow: [root] } },
});
let browser;
const results = [],
  errors = [];
const add = (check, passed) => results.push({ check, passed });
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.on("pageerror", (e) => errors.push(e.message));
    let mode = "loading",
      pending;
    const titles = ["Meet the line up", "How it’s made", "Class Hardy"];
    const items = titles.map((title, i) => ({
      id: `fixture-${i}`,
      title: `Film ${i}`,
      description: "Isolated navigation fixture",
      mediaKind: "video",
      orientation: "landscape",
      collection: title,
      channelSection: title,
      localPreviewPath: null,
      cardArtworkPath: null,
      artworkDisclosure: null,
      playbackStatus: "preparing",
      playbackKind: null,
      playbackEndpoint: null,
      previewPlaybackPath: null,
    }));
    const reply = (route) =>
      route.fulfill(
        mode === "failure"
          ? { status: 503, body: "Unavailable" }
          : {
              json: {
                channel: { name: "Hardy Rifles", disclosure: "Fixture" },
                counts: {
                  videos: ["empty", "images"].includes(mode) ? 0 : 3,
                  playableVideos: 0,
                  pendingVideos: ["empty", "images"].includes(mode) ? 0 : 3,
                  images: mode === "images" ? 1 : 0,
                },
                items:
                  mode === "empty"
                    ? []
                    : mode === "images"
                      ? [
                          {
                            ...items[0],
                            id: "fixture-photo",
                            title: "Official photograph",
                            mediaKind: "image",
                            description: "Official photograph fixture",
                          },
                        ]
                      : items,
              },
            },
      );
    await page.route("**/api/v1/channels/hardy-rifles/official-media", (route) => {
      if (mode === "loading") {
        pending = route;
        return;
      }
      return reply(route);
    });
    await page.route("**/*", (route) =>
      new URL(route.request().url()).hostname === "127.0.0.1" ? route.fallback() : route.abort(),
    );
    const anchors = async (label) => {
      const missing = await page
        .locator(".hardyHeroActions a,.hardyJourney a")
        .evaluateAll((links) =>
          links
            .filter((a) => a.hash && !document.getElementById(decodeURIComponent(a.hash.slice(1))))
            .map((a) => a.hash),
        );
      add(`${width}px ${label}: every hero/journey anchor exists`, missing.length === 0);
    };
    await page.goto("http://127.0.0.1:5196");
    await page.getByText("Loading the official channel…", { exact: true }).waitFor();
    await anchors("loading");
    mode = "failure";
    await reply(pending);
    await page.getByRole("button", { name: "Retry library" }).waitFor();
    await anchors("failure");
    mode = "loading";
    pending = null;
    await page.getByRole("button", { name: "Retry library" }).click();
    await page.getByText("Loading the official channel…", { exact: true }).waitFor();
    await anchors("retry loading");
    while (!pending) await new Promise((resolve) => setTimeout(resolve, 10));
    mode = "empty";
    await reply(pending);
    await page
      .getByText("Loading the official channel…", { exact: true })
      .waitFor({ state: "hidden" });
    await anchors("empty");
    const emptyState = async (label) => {
      add(
        `${width}px ${label}: honest no-published-films state`,
        (await page.getByText("No published films are available yet.", { exact: true }).count()) ===
          1,
      );
      add(
        `${width}px ${label}: no unusable filters`,
        (await page.getByRole("searchbox").count()) === 0 &&
          (await page.getByRole("combobox").count()) === 0 &&
          (await page.getByRole("button", { name: "Clear filters" }).count()) === 0,
      );
    };
    await emptyState("empty");
    mode = "images";
    await page.reload();
    await page.getByText("Official photograph fixture", { exact: true }).waitFor();
    await emptyState("images only");
    await anchors("images only");
    add(
      `${width}px images only: photography retained`,
      (await page.getByRole("heading", { name: "FROM THE CHANNEL." }).count()) === 1,
    );

    mode = "populated";
    await page.reload();
    await page.locator("#class-hardy").waitFor();
    await anchors("populated");
    add(
      `${width}px populated: all three collection links retained`,
      (await page
        .locator(
          '.hardyJourney a[href="#meet-the-line-up"],.hardyJourney a[href="#how-it-s-made"],.hardyJourney a[href="#class-hardy"]',
        )
        .count()) === 3,
    );
    const link = page.locator('.hardyJourney a[href="#class-hardy"]');
    await link.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => location.hash === "#class-hardy");
    await page.waitForFunction(() => {
      const top = document.getElementById("class-hardy").getBoundingClientRect().top;
      return top >= 0 && top < innerHeight - 50;
    });
    add(`${width}px keyboard collection jump`, true);
    await page.getByRole("searchbox").fill("nothing-matches");
    await page.getByText("No matching films.", { exact: true }).waitFor();
    await anchors("search no matches");
    add(
      `${width}px search no matches: distinct from unpublished catalogue`,
      (await page.getByText("No published films are available yet.", { exact: true }).count()) ===
        0,
    );
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.getByRole("combobox").selectOption("Class Hardy");
    await anchors("section filter");
    add(
      `${width}px section filter: only matching collection and contact links`,
      (await page.locator(".hardyJourney a").count()) === 2,
    );
    await page.getByRole("combobox").selectOption("");
    await anchors("filters cleared");
    add(
      `${width}px no horizontal overflow`,
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    );
    await page.close();
  }
} catch (e) {
  results.push({ check: "Runner", passed: false, error: e.message });
} finally {
  await browser?.close();
  await server.close();
  const report = {
    baseline: baseline || null,
    observedAt: new Date().toISOString(),
    provenance:
      "Isolated actual Hardy page/library and CSS in Chromium at 1440/390px; intercepted catalogue fixtures; Next Link and contact/social shell substituted; no media playback, provider, enquiry or hosted acceptance",
    results,
    errors,
  };
  await writeFile(
    process.argv[2] || "/tmp/tngo-hardy-navigation.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
  if (results.some((r) => !r.passed) || errors.length) process.exitCode = 1;
}
