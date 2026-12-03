import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { launchBrowser } from "../../support/browser.mjs";
import { startCheckerWorker } from "../../../scripts/figma-worker.mjs";
import { enterFilmState } from "./journey.mjs";

const out = process.argv[2];
if (!out) throw Error("Supply a directory for the two-arm screenshots and results");
await mkdir(out, { recursive: true });
const reference = "docs/figma/evidence/zinzan-player-group-b";
const frames = JSON.parse(await readFile(path.join(reference, "marker-results.json")));
const mapping = {
  route: "/watch/films/[itemId]",
  identity: { id: "figma_social", email: "social@tngo.test" },
  fixture: "docs/figma/fixtures/zinzan-film.sql",
};
const worker = await startCheckerWorker(process.cwd(), [mapping]);
const browser = await launchBrowser(chromium);
const results = [];
try {
  for (const { state, width, layers } of frames) {
    const prior = PNG.sync.read(await readFile(path.join(reference, state + "-" + width + ".png")));
    assert.equal(prior.width, width * 3);
    const captures = [];
    for (const engine of ["baseline", "videojs"]) {
      const ctx = await browser.newContext({ viewport: { width, height: prior.height } });
      try {
        await worker.configure(ctx, mapping);
        const page = await ctx.newPage();
        await page.goto(
          worker.origin +
            "/watch/films/zinzan-isolated-fixture" +
            (engine === "videojs" ? "?player=videojs" : ""),
        );
        const gate = page.getByRole("button", { name: /^I am 18 or older/ });
        if (await gate.isVisible()) await gate.click();
        await enterFilmState(page, state);
        await page.evaluate(() => document.fonts.ready);
        await page.mouse.move(0, 0);
        await page.waitForFunction(
          () =>
            Number(getComputedStyle(document.querySelector(".filmPlayerControls")).opacity) === 0,
        );
        assert.equal(
          await page.locator(".filmPlayer").first().getAttribute("data-engine"),
          engine === "videojs" ? "videojs" : "native",
        );
        const boxes = await page.locator(".zinzanDots [data-figma-node]").evaluateAll((nodes) =>
          nodes.map((node) => {
            const r = node.getBoundingClientRect();
            return [r.x + scrollX, r.y + scrollY, r.width, r.height];
          }),
        );
        assert.deepEqual(
          boxes,
          layers.map((layer) => layer.approvedGrid),
        );
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        const data = await page.screenshot({ animations: "disabled", caret: "hide" });
        captures.push(PNG.sync.read(data));
      } finally {
        await ctx.close();
      }
    }
    const sheet = new PNG({ width: width * 2, height: prior.height });
    const [a, b] = captures;
    PNG.bitblt(a, sheet, 0, 0, width, prior.height, 0, 0);
    PNG.bitblt(b, sheet, 0, 0, width, prior.height, width, 0);
    let betweenArms = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if (a.data.readUInt32BE(i) !== b.data.readUInt32BE(i)) betweenArms++;
    }
    const filename = state + "-" + width + ".png";
    await writeFile(path.join(out, filename), PNG.sync.write(sheet));
    results.push({
      state,
      width,
      height: prior.height,
      matchingMarkerBoxes: layers.length,
      betweenArms,
    });
    await writeFile(path.join(out, "states.json"), JSON.stringify(results, null, 2));
  }
} finally {
  await browser.close();
  await worker.close();
}
