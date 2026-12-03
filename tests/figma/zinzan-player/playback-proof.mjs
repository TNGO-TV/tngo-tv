import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { launchBrowser } from "../../support/browser.mjs";
import { PNG } from "pngjs";
import { startCheckerWorker } from "../../../scripts/figma-worker.mjs";
import { enterFilmState } from "./journey.mjs";
const out = process.argv[2];
const candidate = process.argv[3] === "videojs";
if (!out) throw Error("Supply an output directory for the screenshots and measurements");
await mkdir(out, { recursive: true });
const mapping = {
  route: "/watch/films/[itemId]",
  identity: { id: "figma_social", email: "social@tngo.test" },
  fixture: "docs/figma/fixtures/zinzan-film.sql",
};
const worker = await startCheckerWorker(process.cwd(), [mapping]);
const browser = await launchBrowser(chromium);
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
      await page.goto(
        worker.origin +
          "/watch/films/zinzan-isolated-fixture" +
          (candidate ? "?player=videojs" : ""),
        {
          waitUntil: "domcontentloaded",
          timeout: 90000,
        },
      );
      const gate = page.getByRole("button", { name: /^I am 18 or older/ });
      if (await gate.isVisible()) await gate.click();
      await enterFilmState(page, "dots");
      assert.equal(
        await page.locator(".filmPlayer").first().getAttribute("data-engine"),
        candidate ? "videojs" : "native",
      );
      // At TV width the approved slot extends below the initial viewport. Scroll the
      // complete slot into view before inspecting its painted edges.
      const box = await page.locator("video").evaluate((v) => {
        let r = v.getBoundingClientRect();
        window.scrollTo({
          top: scrollY + r.top - Math.max(0, (innerHeight - r.height) / 2),
          behavior: "instant",
        });
        r = v.getBoundingClientRect();
        return {
          x: Math.round(r.x),
          y: Math.round(r.y),
          width: Math.round(r.width),
          height: Math.round(r.height),
        };
      });
      const before = await placement(page);
      const screenshot = PNG.sync.read(await page.screenshot());
      assert.ok(
        box.y >= 0 && box.y + box.height <= screenshot.height,
        "Complete film must fit in the visible browser",
      );
      const image = new PNG({ width: box.width, height: box.height });
      PNG.bitblt(screenshot, image, box.x, box.y, box.width, box.height, 0, 0);
      await writeFile(path.join(out, "film-" + width + ".png"), PNG.sync.write(image));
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
      // Keep the interaction viewport fixed while recording the open native dialog.
      await page.screenshot({ path: path.join(out, "panel-" + width + ".png") });
      const dismiss = dialog.getByRole("button", { name: "Back to video", exact: true });
      assert.equal(await dismiss.innerText(), "×");
      const dismissal = await dismiss.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return {
          node: el.dataset.figmaNode,
          box: [b.x + scrollX, b.y + scrollY, b.width, b.height],
        };
      });
      const approvedDismissals = {
        390: { node: "627:188", box: [298, 455.875, 56, 46] },
        1440: { node: "627:191", box: [1264, 171, 56, 46] },
        1920: { node: "627:194", box: [1736, 179, 56, 46] },
      };
      assert.deepEqual(dismissal, approvedDismissals[width]);
      const activations = [];
      for (const input of ["pointer", "keyboard", "remote"]) {
        if (input !== "pointer") {
          await dot.press("Enter");
          await dialog.waitFor();
        }
        if (input === "pointer") {
          await dismiss.click();
        } else if (input === "keyboard") {
          assert.ok(await dismiss.evaluate((el) => el === document.activeElement));
          await page.keyboard.press("Space");
        } else {
          await page.keyboard.press("ArrowDown");
          assert.ok(
            await dialog
              .getByRole("button", { name: "Add to cart" })
              .evaluate((el) => el === document.activeElement),
          );
          await page.keyboard.press("ArrowUp");
          assert.ok(await dismiss.evaluate((el) => el === document.activeElement));
          await page.keyboard.press("Enter");
        }
        await dialog.waitFor({ state: "detached" });
        assert.ok(await dot.evaluate((el) => el === document.activeElement));
        assert.ok(await page.locator("video").evaluate((v) => v.paused && v.currentTime === 3));
        activations.push(input);
      }
      await dialog.waitFor({ state: "detached" });
      const closed = await placement(page);
      for (const measure of [before, opened, closed]) {
        assert.ok(Math.abs(measure.width / measure.height - 16 / 9) < 0.001);
        assert.equal(measure.time, 3);
        assert.equal(measure.dots.length, 2);
        for (const [i, position] of [
          [0, [398 / 1280, 266 / 720]],
          [1, [603 / 1280, 432 / 720]],
        ]) {
          assert.ok(Math.abs(position[0] - measure.dots[i][0]) * measure.width <= 1 / 64);
          assert.ok(Math.abs(position[1] - measure.dots[i][1]) * measure.height <= 1 / 64);
        }
      }
      await page.locator(".filmPlayer").hover({ position: { x: 40, y: 30 } });
      await page.getByRole("button", { name: "Play", exact: true }).first().click();
      await page.waitForFunction(() => document.querySelector("video").currentTime > 3.1);
      await dot.click();
      await dialog.waitFor();
      assert.ok(await page.locator("video").evaluate((v) => v.paused));
      await dismiss.press("Enter");
      await dialog.waitFor({ state: "detached" });
      await page.waitForFunction(() => !document.querySelector("video").paused);
      results.push({
        width,
        height,
        edges,
        before,
        opened,
        closed,
        dismissal,
        activations,
        resumed: true,
      });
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
