import { viteFixtureLogger } from "../../tests/support/fixture-logger.mjs";
// Full local Vinext HTTP/RSC routing; test-server-only faults and catalogue.
import { writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import vinext from "vinext";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runtime = resolve(root, ".sites-runtime/brand-framework-recovery");
await mkdir(runtime, { recursive: true });
const marker = "H06_ISOLATED_SERVER_FAILURE";
const faults = {
  name: "h06-isolated-services",
  enforce: "pre",
  resolveId(id) {
    if (id === "cloudflare:workers") return "\0h06-cloudflare";
  },
  load(id) {
    if (id === "\0h06-cloudflare") return "export const env = {};";
  },
  transform(source, id) {
    if (id === resolve(root, "lib/server/founding-brand-channels.ts"))
      return `import {launchManufacturerChannels} from '../domain/manufacturer-channels';export async function getVerifiedFoundingBrandChannels(){return launchManufacturerChannels.map(c=>({...c,id:c.slug,verificationStatus:'verified',publishingStatus:'active'}));}`;
    if (id === resolve(root, "app/manufacturers/[slug]/page.tsx")) {
      let occurrence = 0;
      return (
        `import {headers as h06Headers} from 'next/headers';\n` +
        source.replaceAll("const { slug } = await params;", () => {
          const phase = occurrence++ === 0 ? "metadata" : "page";
          return `const { slug } = await params; if((await h06Headers()).get('x-tngo-h06-fault')==='${phase}')throw Error('${marker}_${phase}');`;
        })
      );
    }
  },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url?.startsWith("/api/")) {
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({
            channel: { name: "Fixture", disclosure: "Fixture" },
            counts: { videos: 0, playableVideos: 0, pendingVideos: 0, images: 0 },
            items: [],
            profiles: [],
          }),
        );
        return;
      }
      next();
    });
  },
};
const server = await createServer({
  configFile: false,
  root,
  envDir: runtime,
  cacheDir: resolve(root, "node_modules/.vite-h06"),
  plugins: [viteFixtureLogger, faults, vinext()],
  server: { host: "127.0.0.1", port: 5194, strictPort: true },
});
let browser;
const results = [],
  errors = [];
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  for (const width of [1440, 390])
    for (const phase of ["page", "metadata"]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        extraHTTPHeaders: { "x-tngo-h06-fault": phase },
      });
      await context.route("**/*", (route) =>
        new URL(route.request().url()).hostname === "127.0.0.1" &&
        ["GET", "HEAD"].includes(route.request().method())
          ? route.continue()
          : route.abort(),
      );
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push({ width, phase, message: error.message }));
      const url = "http://127.0.0.1:5194/manufacturers/archon-firearms?source=h06#official-films";
      const response = await page.goto(url);
      await page.waitForTimeout(1500);
      const retry = page.getByRole("button", { name: "Retry page", exact: true });
      const count = await retry.count();
      results.push({
        width,
        phase,
        check: "Full framework renders owned error boundary",
        passed: count === 1,
        status: response.status(),
        title: await page.title(),
      });
      if (count) {
        const gate = page.getByRole("button", { name: "I am 18 or older", exact: true });
        if (await gate.isVisible()) await gate.click();
        results.push({
          width,
          phase,
          check: "Error is distinct and hides diagnostics",
          passed:
            (await page.locator(".officialChannelPage").count()) === 0 &&
            !(await page.locator("body").innerText()).includes(marker) &&
            (await page
              .getByRole("link", { name: "Browse brands", exact: true })
              .getAttribute("href")) === "/manufacturers" &&
            (await page
              .getByRole("link", { name: "Return to Watch", exact: true })
              .getAttribute("href")) === "/watch",
        });
        await retry.focus();
        await Promise.all([
          page.waitForNavigation({ waitUntil: "networkidle" }),
          page.keyboard.press("Enter"),
        ]);
        results.push({
          width,
          phase,
          check: "Persistent fault retains usable retry on same URL",
          passed: page.url() === url && (await retry.count()) === 1,
        });
        await context.setExtraHTTPHeaders({});
        await retry.focus();
        const [recovered] = await Promise.all([
          page.waitForNavigation({ waitUntil: "networkidle" }),
          page.keyboard.press("Enter"),
        ]);
        results.push({
          width,
          phase,
          check: "Keyboard retry recovers via a fresh document preserving URL",
          passed:
            recovered.status() === 200 &&
            page.url() === url &&
            (await page.locator(".officialChannelPage").count()) === 1 &&
            (await retry.count()) === 0 &&
            (await page.title()) === "Archon Firearms Official Channel | TNGO TV",
          status: recovered.status(),
        });
      }
      await page.screenshot({ path: resolve(runtime, `${width}-${phase}.png`), fullPage: true });
      await context.close();
    }
} catch (error) {
  results.push({ check: "Runner", passed: false, error: error.message });
} finally {
  await browser?.close();
  await server.close();
  const report = {
    observedAt: new Date().toISOString(),
    provenance:
      "Actual app routes/layouts/error boundary through local Vinext HTTP/RSC dev server; page/metadata faults injected by test-only Vite transform; fixture catalogue and empty Cloudflare env; API requests stubbed; external browser requests blocked; not deployed Worker/provider/physical-device acceptance",
    results,
    errors,
  };
  await writeFile(
    process.argv[2] || "/tmp/CP6-P-framework.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
  if (results.some((r) => !r.passed) || errors.length) process.exitCode = 1;
}
