import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { launchBrowser } from "../../support/browser.mjs";
import { startCheckerWorker } from "../../../scripts/figma-worker.mjs";
import { serveSignedFilm } from "./journey.mjs";

const mapping = {
  route: "/watch/films/[itemId]",
  identity: { id: "figma_social", email: "social@tngo.test" },
  fixture: "docs/figma/fixtures/zinzan-film.sql",
};
const output = process.argv[2];
if (!output) throw Error("Supply a JSON output file");
const worker = await startCheckerWorker(process.cwd(), [mapping]);
const browser = await launchBrowser(chromium);
const records = [];
const route = "/watch/films/zinzan-isolated-fixture";
async function geometry(page) {
  return page
    .locator(".filmPlayer video")
    .first()
    .evaluate((v) => {
      const r = v.getBoundingClientRect(),
        style = getComputedStyle(v);
      const scale = Math.min(r.width / 1920, r.height / 1080),
        w = 1920 * scale,
        h = 1080 * scale;
      const x = r.width / 2 - w / 2,
        y = r.height / 2 - h / 2;
      const dots = [...v.closest(".filmPlayer").querySelectorAll(".zinzanDots button")].map(
        (dot) => {
          const b = dot.getBoundingClientRect();
          return [(b.x + b.width / 2 - r.x - x) / scale, (b.y + b.height / 2 - r.y - y) / scale];
        },
      );
      return {
        width: r.width,
        height: r.height,
        left: r.left,
        top: r.top,
        fit: style.objectFit,
        picture: [x, y, w, h],
        dots,
        time: v.currentTime,
      };
    });
}
function assertDots(g) {
  assert.equal(g.fit, "contain");
  assert.equal(g.dots.length, 2);
  for (const [i, expected] of [
    [0, [597, 399]],
    [1, [904.5, 648]],
  ]) {
    for (let k = 0; k < 2; k++)
      assert.ok(
        (Math.abs(g.dots[i][k] - expected[k]) * g.picture[2]) / 1920 < 0.05,
        JSON.stringify(g),
      );
  }
}
try {
  for (const engine of ["baseline", "videojs"])
    for (const width of [390, 1440, 1920]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 1080 },
        isMobile: width === 390,
      });
      try {
        await worker.configure(ctx, mapping);
        const page = await ctx.newPage();
        const url = worker.origin + route + (engine === "videojs" ? "?player=videojs" : "");
        const js = "**/*.js";
        await page.route(js, (r) => r.abort());
        await page.goto(url, { waitUntil: "load" });
        const beforeHydration = await geometry(page);
        assert.equal(beforeHydration.fit, "contain");
        assert.ok(beforeHydration.left >= 0 && beforeHydration.left + beforeHydration.width <= width + 0.1, JSON.stringify(beforeHydration));
        await page.unroute(js);
        await page.reload();
        const gate = page.getByRole("button", { name: /^I am 18 or older/ });
        if (await gate.isVisible()) await gate.click();
        const signed = await serveSignedFilm(page);
        const afterHydration = await geometry(page);
        const signedEndpoint = "**/api/v1/official-channel-media/zinzan-isolated-fixture/playback";
        await page.route(signedEndpoint, (r) => r.fulfill({ status: 503, body: "" }), { times: 1 });
        await page.getByRole("button", { name: "Play", exact: true }).first().click();
        await page.getByRole("button", { name: "Retry", exact: true }).click();
        await page.waitForFunction(() => document.querySelector("video").currentTime > 0);
        assert.ok(signed());
        await page.locator("video").evaluate(async (v) => {
          v.pause();
          v.currentTime = 3;
          await new Promise((resolve) => v.addEventListener("seeked", resolve, { once: true }));
        });
        await page.locator(".zinzanDots button").first().waitFor();
        const initial = await geometry(page);
        assertDots(initial);
        const newWidth = width === 1920 ? 1936 : width + 16;
        await page.setViewportSize({ width: newWidth, height: 900 });
        await page.waitForTimeout(200);
        const resized = await geometry(page);
        assertDots(resized);
        const root = page.locator(".filmPlayer").first();
        await root.press("f");
        await page.waitForFunction(() => document.fullscreenElement?.matches(".filmPlayer"));
        await page.waitForTimeout(200);
        const fullscreen = await geometry(page);
        assertDots(fullscreen);
        await root.press("f");
        await page.waitForFunction(() => !document.fullscreenElement);
        await root.press("m");
        assert.ok(await page.locator("video").evaluate((v) => v.muted));
        await root.press("m");
        await page.getByRole("button", { name: "Captions", exact: true }).last().click();
        const captions = await page.locator("video").evaluate((v) => v.textTracks[0]?.mode);
        assert.equal(captions, "showing");
        const saved = page.waitForResponse(
          (r) => r.url().includes("/watch/progress?") && r.request().method() === "PUT" && r.ok(),
        );
        await root.press("Space");
        await page.waitForFunction(() => document.querySelector("video").currentTime > 3.4);
        await root.press("Space");
        await saved;
        const savedTime = await page.locator("video").evaluate((v) => v.currentTime);
        await page.reload();
        await page.getByRole("button", { name: "Play", exact: true }).first().click();
        await page.waitForFunction(
          (t) => document.querySelector("video").currentTime >= t - 0.2,
          savedTime,
        );
        const resumedTime = await page.locator("video").evaluate((v) => v.currentTime);
        assert.ok(resumedTime < savedTime + 0.8);
        records.push({
          engine,
          width,
          beforeHydration,
          afterHydration,
          initial,
          resized,
          fullscreen,
          captions,
          savedTime,
          resumedTime,
          retry: true,
        });
        await writeFile(output, JSON.stringify(records, null, 2));
      } finally {
        await ctx.close();
      }
    }
} finally {
  await browser.close();
  await worker.close();
}
