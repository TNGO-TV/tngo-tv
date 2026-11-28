import { viteFixtureLogger } from "../../../tests/support/fixture-logger.mjs";
// Full local Vinext routing with test-only catalogue/media fixtures and no hosted bindings.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import vinext from "vinext";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export async function runPublicFramework(name, exercise, { transform } = {}) {
  const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
  const runtime = resolve(root, ".sites-runtime/public-framework");
  await mkdir(runtime, { recursive: true });
  // Browser scratch uses disk-backed project storage; shared /tmp can fill during parallel tasks.
  process.env.TMPDIR = runtime;
  const results = [],
    errors = [];
  let browser;
  const fixturePlugin = {
    name: "public-framework-fixtures",
    enforce: "pre",
    resolveId(id) {
      if (id === "cloudflare:workers") return "\0public-fixture-env";
    },
    load(id) {
      if (id === "\0public-fixture-env") return "export const env = {};";
    },
    transform(source, id) {
      const override = transform?.(source, id, root);
      if (override !== undefined) return override;
      if (id === resolve(root, "lib/server/founding-brand-channels.ts"))
        return `import {headers} from 'next/headers';import {launchManufacturerChannels} from '../domain/manufacturer-channels';export async function getVerifiedFoundingBrandChannels(){const mode=(await headers()).get('x-tngo-catalog');if(mode==='failure')throw Error('ISOLATED_CATALOGUE_FAILURE');if(mode==='empty')return [];return launchManufacturerChannels.map(c=>({...c,id:c.slug,verificationStatus:'verified',publishingStatus:'active'}));}`;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();
        res.setHeader("Content-Type", "application/json");
        const mode = req.headers["x-tngo-media"];
        if (req.url.includes("/official-media") && mode === "failure") {
          res.statusCode = 503;
          res.end('{"error":"Isolated media failure"}');
          return;
        }
        const items =
          mode === "films"
            ? ["Meet the line up", "How it’s made", "Class Hardy"].map((section, i) => ({
                id: `fixture-${i}`,
                title: `Film ${i}`,
                description: "Isolated acceptance fixture",
                mediaKind: "video",
                orientation: "landscape",
                collection: section,
                channelSection: section,
                localPreviewPath: null,
                cardArtworkPath: null,
                artworkDisclosure: null,
                playbackStatus: "preparing",
                playbackKind: null,
                playbackEndpoint: null,
                previewPlaybackPath: null,
              }))
            : [];
        res.end(
          JSON.stringify({
            channel: { name: "Fixture", disclosure: "Fixture" },
            counts: {
              videos: items.length,
              playableVideos: 0,
              pendingVideos: items.length,
              images: 0,
            },
            items,
            profiles: [],
          }),
        );
      });
    },
  };
  const server = await createServer({
    configFile: false,
    root,
    envDir: runtime,
    cacheDir: resolve(root, "node_modules/.vite-public-framework"),
    plugins: [viteFixtureLogger, fixturePlugin, vinext()],
    server: { host: "127.0.0.1", port: 5193, strictPort: true },
  });
  const check = (label, passed, details = {}) => {
    results.push({ check: label, passed, ...details });
    if (!passed) throw Error(label);
  };
  try {
    await server.listen();
    browser = await chromium.launch({
      headless: true,
      chromiumSandbox: true,
      ...(process.env.TNGO_CHROMIUM_EXECUTABLE
        ? { executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE }
        : {}),
      args: ["--disable-dev-shm-usage"],
    });
    const contextFor = async (width) => {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      await context.route("**/*", (route) =>
        new URL(route.request().url()).hostname === "127.0.0.1" &&
        ["GET", "HEAD"].includes(route.request().method())
          ? route.continue()
          : route.abort(),
      );
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push({ width, message: error.message }));
      const visit = async (path) => {
        const response = await page.goto("http://127.0.0.1:5193" + path);
        await page.waitForLoadState("networkidle");
        const gate = page.getByRole("button", { name: /^I am 18 or older/ });
        if (await gate.isVisible()) await gate.click();
        return response;
      };
      return { context, page, visit };
    };
    await exercise({ contextFor, check, origin: "http://127.0.0.1:5193" });
  } catch (error) {
    results.push({ check: "Runner", passed: false, error: error.message });
  } finally {
    await browser?.close();
    await server.close();
    // Reporting must survive restricted Git subprocesses and exported source trees.
    // The caller may provide a base commit; current file hashes belong in its export manifest.
    const sourceCommit = /^[a-f0-9]{40}$/i.test(process.env.TNGO_SOURCE_COMMIT || "")
      ? process.env.TNGO_SOURCE_COMMIT
      : null;
    const report = {
      name,
      observedAt: new Date().toISOString(),
      sourceCommit,
      provenance:
        "Full local Vinext HTTP/RSC dev routing with actual app pages/layouts/client components; test-only catalogue and media fixtures; empty Cloudflare env; API responses stubbed; external browser requests blocked. Not hosted Worker, provider or physical-device acceptance.",
      results,
      errors,
    };
    await writeFile(process.argv[2] || `/tmp/${name}.json`, JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify(report, null, 2));
    if (errors.length || results.some((r) => !r.passed)) process.exitCode = 1;
  }
}
