import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { startCheckerWorker } from "../../../scripts/figma-worker.mjs";
import { enterFilmState } from "./journey.mjs";
const out = process.argv[2];
if (!out) throw Error("Supply an output directory for the screenshots and measurements");
await mkdir(out, { recursive: true });
const mapping = {
  route: "/watch/films/[itemId]",
  identity: { id: "figma_social", email: "social@tngo.test" },
  fixture: "docs/figma/fixtures/zinzan-film.sql",
};
const worker = await startCheckerWorker(process.cwd(), [mapping]);
const browser = await chromium.launch({
  executablePath: process.env.TNGO_CHROMIUM_PATH || "/usr/bin/chromium",
});
const results = [];
function placement(page) {
  return page.locator("video").evaluate((v) => {
    const rect = v.getBoundingClientRect();
    const dots = Array.from(v.parentElement.querySelectorAll(".zinzanDots button")).map((b) => {
      const r = b.getBoundingClientRect();
      return [
        (r.x + r.width / 2 - rect.x) / rect.width,
        (r.y + r.height / 2 - rect.y) / rect.height,
      ];
    });
    return { width: rect.width, height: rect.height, time: v.currentTime, dots };
  });
}
try {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
    [1920, 1080],
  ]) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    try {
      await worker.configure(ctx, mapping);
      const page = await ctx.newPage();
      await page.goto(worker.origin + "/watch/films/zinzan-isolated-fixture", {
        waitUntil: "domcontentloaded",
        timeout: 90000,
      });
      const gate = page.getByRole("button", { name: /^I am 18 or older/ });
      if (await gate.isVisible()) await gate.click();
      await enterFilmState(page, "dots");
      // At TV width the approved slot extends below the initial viewport. Scroll the
      // complete slot into view before inspecting its painted edges.
      await page
        .locator("video")
        .evaluate((v) => v.scrollIntoView({ block: "center", behavior: "instant" }));
      const before = await placement(page);
      const image = PNG.sync.read(
        await page.locator("video").screenshot({ path: path.join(out, "film-" + width + ".png") }),
      );
      const at = (x, y) =>
        Array.from(
          image.data.subarray(
            4 * (Math.floor(y) * image.width + Math.floor(x)),
            4 * (Math.floor(y) * image.width + Math.floor(x)) + 3,
          ),
        );
      const edges = {
        top: at(image.width / 2, 2),
        bottom: at(image.width / 2, image.height - 2),
        left: at(2, image.height / 2),
        right: at(image.width - 2, image.height / 2),
      };
      assert.ok(
        edges.top[0] > edges.top[2] + 20 &&
          edges.bottom[1] > edges.bottom[0] + 10 &&
          edges.left[2] > edges.left[0] + 20 &&
          edges.right[0] > edges.right[2] + 20 &&
          edges.right[1] > edges.right[2] + 20,
        JSON.stringify(edges),
      );
      const dot = page.getByRole("button", { name: "Fishing float", exact: true });
      await dot.click();
      const dialog = page.getByRole("dialog", { name: "Fishing float" });
      await dialog.waitFor();
      const opened = await placement(page);
      await page.screenshot({ path: path.join(out, "panel-" + width + ".png"), fullPage: true });
      await dialog.getByRole("button", { name: "Back to video" }).click();
      await dialog.waitFor({ state: "detached" });
      const closed = await placement(page);
      for (const measure of [before, opened, closed]) {
        assert.ok(Math.abs(measure.width / measure.height - 16 / 9) < 0.001);
        assert.equal(measure.time, 3);
        assert.equal(measure.dots.length, 2);
        for (const [i, position] of [
          [0, [0.31, 0.36]],
          [1, [0.47, 0.59]],
        ]) {
          assert.ok(Math.abs(position[0] - measure.dots[i][0]) * measure.width < 1);
          assert.ok(Math.abs(position[1] - measure.dots[i][1]) * measure.height < 1);
        }
      }
      await page.getByRole("button", { name: "Play", exact: true }).first().click();
      await page.waitForFunction(() => document.querySelector("video").currentTime > 3.1);
      results.push({ width, height, edges, before, opened, closed, resumed: true });
      console.log(width, "four edges, both tracked dots, modal and playback controls PASS");
    } finally {
      await ctx.close();
    }
  }
  await writeFile(path.join(out, "measurements.json"), JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  await worker.close();
}
