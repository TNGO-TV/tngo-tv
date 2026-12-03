import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { launchBrowser } from "../../support/browser.mjs";
import { startCheckerWorker } from "../../../scripts/figma-worker.mjs";
import { serveSignedFilm } from "./journey.mjs";

const output = process.argv[2];
if (!output) throw Error("Supply an output JSON file");
const mapping = {
  route: "/watch/films/[itemId]",
  identity: { id: "figma_social", email: "social@tngo.test" },
  fixture: "docs/figma/fixtures/zinzan-film.sql",
};
const worker = await startCheckerWorker(process.cwd(), [mapping]);
const browser = await launchBrowser(chromium);
const runs = [];
try {
  for (const engine of ["baseline", "videojs", "videojs", "baseline", "baseline", "videojs"]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await worker.configure(ctx, mapping);
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      const scripts = new Set();
      let jsBytes = 0;
      cdp.on("Network.responseReceived", ({ requestId, type, response }) => {
        if (type === "Script" || /javascript/.test(response.mimeType)) scripts.add(requestId);
      });
      cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
        if (scripts.delete(requestId)) jsBytes += encodedDataLength;
      });
      await page.goto(
        worker.origin +
          "/watch/films/zinzan-isolated-fixture" +
          (engine === "videojs" ? "?player=videojs" : ""),
      );
      const gate = page.getByRole("button", { name: /^I am 18 or older/ });
      if (await gate.isVisible()) await gate.click();
      const signed = await serveSignedFilm(page);
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => {
        const metrics = (window.filmMetrics = { firstFrameMs: null, stalls: 0, stalledMs: 0 });
        let start, waiting;
        const seen = new WeakSet();
        function attach() {
          const v = document.querySelector(".filmPlayer video");
          if (!v || seen.has(v)) return;
          seen.add(v);
          v.requestVideoFrameCallback((now) => {
            metrics.firstFrameMs ??= now - start;
          });
          v.addEventListener("waiting", () => {
            if (metrics.firstFrameMs !== null && waiting == null && !v.paused && !v.seeking) {
              waiting = performance.now();
              metrics.stalls++;
            }
          });
          function settle() {
            if (waiting != null) metrics.stalledMs += performance.now() - waiting;
            waiting = null;
          }
          v.addEventListener("playing", settle);
          v.addEventListener("ended", settle);
        }
        document.addEventListener(
          "click",
          () => {
            start = performance.now();
          },
          { once: true, capture: true },
        );
        attach();
        new MutationObserver(attach).observe(document.querySelector(".filmPlayer"), {
          childList: true,
          subtree: true,
        });
      });
      assert.equal(signed(), false);
      const beforePlayBytes = jsBytes;
      await page.getByRole("button", { name: "Play", exact: true }).first().click();
      await page.waitForFunction(
        () => document.querySelector(".filmPlayer video")?.ended,
        {},
        { timeout: 45000 },
      );
      assert.equal(signed(), true);
      assert.equal(
        await page.locator(".filmPlayer").first().getAttribute("data-engine"),
        engine === "videojs" ? "videojs" : "native",
      );
      const metrics = await page.evaluate(() => window.filmMetrics);
      assert.ok(metrics.firstFrameMs > 0);
      runs.push({ engine, ...metrics, beforePlayBytes, afterPlayBytes: jsBytes - beforePlayBytes });
      await writeFile(output, JSON.stringify({ browser: browser.version(), runs }, null, 2));
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await worker.close();
}
