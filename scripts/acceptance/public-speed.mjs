import { existsSync } from "node:fs";
import { chromium, devices } from "playwright";
import { pathToFileURL } from "node:url";

export const speedRoutes = [
  "/", "/brands", "/brands/archon-firearms", "/news",
  "/news/monday-muse-2026-10-12", "/watch/films/official_media_b7051ff07af1b6cf4afeb860",
];

/** New mobile browser for each route, a second ordinary navigation in the same
 * context. Keep the first-visit age gate in place. Never time an error document. */
export async function measurePublicSpeed(origin, routes = speedRoutes) {
  if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname) && origin !== "https://tngo.tv") throw Error("Unexpected measurement origin");
  const executablePath = process.env.TNGO_CHROMIUM_PATH || ["/usr/bin/chromium", "/opt/google/chrome/chrome", "/usr/bin/google-chrome"].find(existsSync);
  const results = [];
  for (const path of routes) {
    const browser = await chromium.launch({ executablePath, args: ["--disable-dev-shm-usage"] });
    try {
      const context = await browser.newContext(devices["Pixel 7"]);
      const page = await context.newPage();
      await page.addInitScript(() => {
        new PerformanceObserver(entries => { window.tngoLcp = entries.getEntries().at(-1).startTime; })
          .observe({ type: "largest-contentful-paint", buffered: true });
      });
      for (const visit of [1, 2]) {
        const response = await page.goto(origin + path, { waitUntil: "commit", timeout: 90000 });
        const status = response?.status();
        let metrics = null;
        if (status === 200 && new URL(page.url()).pathname === path) {
          await page.waitForLoadState("load", { timeout: 90000 });
          await page.waitForTimeout(4000);
          metrics = await page.evaluate(() => ({
            ttfb: Math.round(performance.getEntriesByType("navigation")[0].responseStart),
            lcp: Math.round(window.tngoLcp) || null,
          }));
        }
        const headers = response?.headers() ?? {};
        const row = { origin, path, visit, status, edge: headers["x-tngo-edge"] ?? null,
          colo: headers["cf-ray"]?.split("-").at(-1) ?? null, metrics };
        results.push(row);
        console.log("Public speed", JSON.stringify(row));
      }
    } finally { await browser.close(); }
  }
  return results;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await measurePublicSpeed(process.argv[2] ?? "https://tngo.tv");
}
