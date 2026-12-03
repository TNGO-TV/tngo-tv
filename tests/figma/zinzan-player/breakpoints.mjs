import assert from "node:assert/strict";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { launchBrowser } from "../../support/browser.mjs";
import { startCheckerWorker } from "../../../scripts/figma-worker.mjs";
import { enterFilmState } from "./journey.mjs";

const mapping = {
  route: "/watch/films/[itemId]",
  identity: { id: "figma_social", email: "social@tngo.test" },
  fixture: "docs/figma/fixtures/zinzan-film.sql",
};
const worker = await startCheckerWorker(process.cwd(), [mapping]);
const browser = await launchBrowser(chromium);
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 1280 } });
  await worker.configure(context, mapping);
  const page = await context.newPage();
  let signingRequests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/playback")) signingRequests++;
  });
  await page.goto(worker.origin + "/watch/films/zinzan-isolated-fixture");
  const gate = page.getByRole("button", { name: /^I am 18 or older/ });
  if (await gate.isVisible()) await gate.click();
  await enterFilmState(page, "dots");
  const video = await page.locator(".publishedFilm video").elementHandle();
  const source = await video.evaluate((v) => v.currentSrc);
  const opener = await page
    .getByRole("button", { name: "Fishing float", exact: true })
    .elementHandle();
  const dialog = page.getByRole("dialog", { name: "Fishing float" });
  async function checkPicture() {
    // A fullscreen transition applies its layout before ResizeObserver positions the dots.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const rect = await video.evaluate((media) => {
      const r = media.getBoundingClientRect();
      const scale = Math.min(r.width / media.videoWidth, r.height / media.videoHeight);
      const w = media.videoWidth * scale,
        h = media.videoHeight * scale;
      const x = r.x + (r.width - w) / 2,
        y = r.y + (r.height - h) / 2;
      const points = Array.from(
        media.closest(".filmPlayer").querySelectorAll(".zinzanDots button:not([hidden])"),
        (el) => {
          const b = el.getBoundingClientRect();
          return [b.x + b.width / 2 - x, b.y + b.height / 2 - y];
        },
      );
      return { x, y, w, h, scale, points };
    });
    assert.equal(rect.points.length, 2);
    [
      [597, 399],
      [904.5, 648],
    ].forEach((source, i) =>
      source.forEach((value, axis) => {
        assert.ok(
          Math.abs(value * rect.scale - rect.points[i][axis]) < 0.05,
          "Marker must follow source",
        );
      }),
    );
    const shot = PNG.sync.read(await page.screenshot());
    function color(x, y) {
      const i = 4 * (Math.floor(y) * shot.width + Math.floor(x));
      return shot.data.subarray(i, i + 3);
    }
    const { x, y, w, h } = rect;
    const along = [0.25, 0.5, 0.75];
    assert.ok(
      along.some((f) => {
        const [r, g, b] = color(x + f * w, y + 1);
        return r > g + 20 && r > b + 20;
      }),
      "top red",
    );
    assert.ok(
      along.some((f) => {
        const [r, g] = color(x + f * w, y + h - 2);
        return g > r + 12;
      }),
      "bottom green",
    );
    assert.ok(
      along.some((f) => {
        const [r, , b] = color(x + 1, y + f * h);
        return b > r + 20;
      }),
      "left blue",
    );
    assert.ok(
      along.some((f) => {
        const [r, g, b] = color(x + w - 2, y + f * h);
        return r > b + 20 && g > b + 20;
      }),
      "right yellow",
    );
  }
  for (const mode of ["paused", "playing", "panel-paused", "panel-playing"]) {
    await video.evaluate(async (v) => {
      v.pause();
      v.currentTime = 3;
      await new Promise((resolve) => v.addEventListener("seeked", resolve, { once: true }));
    });
    const playing = mode.endsWith("playing");
    if (playing) await video.evaluate((v) => v.play());
    const panel = mode.startsWith("panel");
    if (panel) {
      await opener.click();
      await dialog.waitFor();
    }
    let previous = await video.evaluate((v) => v.currentTime);
    let measuredAt = performance.now();
    for (const [width, device] of [
      [390, "phone"],
      [1440, "desktop"],
      [1920, "tv"],
      [390, "phone"],
    ]) {
      const started = measuredAt;
      await page.setViewportSize({ width, height: 1280 });
      await page.locator('main[data-figma-device="' + device + '"]').waitFor();
      assert.ok(
        await video.evaluate((v) => v === document.querySelector(".publishedFilm video")),
        "Resize replaced the live media element at " + width,
      );
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.mouse.move(0, 0);
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      if (playing && !panel)
        await page.waitForFunction(
          (t) => document.querySelector("video").currentTime > t,
          previous,
        );
      const time = await video.evaluate((v) => v.currentTime);
      measuredAt = performance.now();
      assert.equal(await video.evaluate((v) => v.currentSrc), source);
      assert.ok(
        time - previous <= (performance.now() - started) / 1000 + 0.5,
        "Playback jumped ahead",
      );
      assert.equal(await video.evaluate((v) => v.paused), !playing || panel);
      if (!playing || panel) assert.equal(time, previous);
      if (panel)
        assert.ok(
          await dialog.evaluate(
            (el) => el.matches(":modal") && el.contains(document.activeElement),
          ),
        );
      await checkPicture();
      previous = time;
      console.log(mode, width, time);
    }
    if (panel) {
      await dialog.getByRole("button", { name: "Back to video" }).click();
      await dialog.waitFor({ state: "detached" });
      assert.ok(await opener.evaluate((el) => el === document.activeElement));
      await page.waitForFunction(
        (expected) => document.querySelector("video").paused === expected,
        !playing,
        { timeout: 3000 },
      );
      assert.equal(await video.evaluate((v) => v.paused), !playing);
      if (playing) {
        await page.waitForFunction(
          (t) => document.querySelector("video").currentTime > t,
          previous,
        );
        assert.ok((await video.evaluate((v) => v.currentTime)) < previous + 0.5);
      } else assert.equal(await video.evaluate((v) => v.currentTime), previous);
    }
  }
  await video.evaluate((v) => v.pause());
  const frameControl = page.getByRole("button", { name: "Full screen", exact: true }).last();
  for (const enter of [
    () => frameControl.click(),
    () => page.locator(".publishedFilm").press("f"),
  ]) {
    await enter();
    await page.waitForFunction(() => document.fullscreenElement?.matches(".publishedFilm"));
    await page.mouse.move(0, 0);
    await checkPicture();
    await page.locator(".publishedFilm").press("f");
    await page.waitForFunction(() => !document.fullscreenElement);
  }
  assert.equal(signingRequests, 1);
  await context.close();
  for (const width of [390, 1440, 1920]) {
    for (const state of ["added", "cart-error"]) {
      const ctx = await browser.newContext({ viewport: { width, height: 1280 } });
      try {
        await worker.configure(ctx, mapping);
        const page = await ctx.newPage();
        await page.goto(worker.origin + "/watch/films/zinzan-isolated-fixture");
        const age = page.getByRole("button", { name: /^I am 18 or older/ });
        if (await age.isVisible()) await age.click();
        await enterFilmState(page, state);
        const dialog = page.getByRole("dialog");
        const back = dialog.getByRole("button", { name: "Back to video" });
        assert.equal(await back.innerText(), "×");
        assert.ok(
          await back.evaluate((b) => b === document.activeElement),
          state + " keeps remote focus",
        );
        if (state === "cart-error") {
          await page.keyboard.press("ArrowDown");
          assert.ok(
            await dialog
              .getByRole("button", { name: "Try again" })
              .evaluate((b) => b === document.activeElement),
          );
          await page.keyboard.press("ArrowUp");
          assert.ok(await back.evaluate((b) => b === document.activeElement));
        }
        if (width === 390) await back.click();
        else {
          await page.keyboard.press(width === 1440 ? "Space" : "Enter");
        }
        await dialog.waitFor({ state: "detached" });
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
          width === 1440 ? "Fragrance" : "Fishing float",
        );
        assert.ok(await page.locator("video").evaluate((v) => v.paused && v.currentTime === 3));
        console.log(state, width, "Back to video returned focus at 00:03");
      } finally {
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
  await worker.close();
}
