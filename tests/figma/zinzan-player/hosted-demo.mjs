// Test-only substitution on a successful member playback response. Both the
// manifest and segments still come through the browser's shipping CSP.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { launchBrowser } from "../../support/browser.mjs";
import { startCheckerWorker } from "../../../scripts/figma-worker.mjs";

const mapping = {
  route: "/watch/films/[itemId]",
  identity: { id: "figma_social", email: "social@tngo.test" },
  fixture: "docs/figma/fixtures/zinzan-film.sql",
};
const worker = await startCheckerWorker(process.cwd(), [mapping]);
const browser = await launchBrowser(chromium);
try {
  for (const [width, height] of [
    [390, 844],
    [1440, 1080],
    [1920, 1080],
  ]) {
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      await worker.configure(context, mapping);
      const page = await context.newPage();
      page.on("requestfailed", (req) => {
        const url = new URL(req.url());
        if (url.protocol === "https:")
          console.error("Network failure", url.hostname, req.failure()?.errorText);
      });
      let authorized = 0,
        manifest = 0,
        segments = 0;
      page.on("response", (response) => {
        const url = new URL(response.url());
        if (
          response.ok() &&
          url.protocol === "https:" &&
          (url.hostname.endsWith(".mux.com") || url.hostname.endsWith(".muxed.dev"))
        ) {
          if (url.pathname.endsWith(".m3u8")) manifest++;
          else if (/\.(ts|m4s|mp4)$/.test(url.pathname)) segments++;
        }
      });
      await page.route("**/playback", async (route) => {
        const result = await route.fetch();
        const body = await result.json();
        assert.equal(result.status(), 200);
        assert.ok(new URL(body.manifestUrl).searchParams.has("token"));
        authorized++;
        body.manifestUrl =
          "https://stream.mux.com/g11xsFT2MA9E92016CuQTSh8kv01aaUhJK.m3u8?min_resolution=1080p";
        await route.fulfill({ response: result, json: body });
      });
      await page.goto(worker.origin + "/watch/films/zinzan-isolated-fixture");
      const gate = page.getByRole("button", { name: /^I am 18 or older/ });
      if (await gate.isVisible()) await gate.click();
      await page.getByRole("button", { name: "Play", exact: true }).first().click();
      await page.waitForFunction(
        () => {
          const v = document.querySelector("video");
          return (
            v?.videoWidth === 1920 &&
            v.videoHeight === 1080 &&
            v.currentTime > 0.5 &&
            v.getVideoPlaybackQuality().totalVideoFrames > 1
          );
        },
        null,
        { timeout: 90000 },
      );
      const t = await page.locator("video").evaluate((v) => v.currentTime);
      await page.waitForFunction((t) => document.querySelector("video").currentTime > t + 0.3, t);
      const metrics = await page.locator("video").evaluate((v) => ({
        size: [v.videoWidth, v.videoHeight],
        time: v.currentTime,
        frames: v.getVideoPlaybackQuality().totalVideoFrames,
      }));
      assert.ok(
        authorized === 1 && manifest > 0 && segments > 0,
        JSON.stringify({ authorized, manifest, segments }),
      );
      console.log(JSON.stringify({ width, height, authorized, manifest, segments, ...metrics }));
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await worker.close();
}
