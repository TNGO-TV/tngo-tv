import assert from "node:assert/strict";
import { rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { startCheckerWorker } from "../../../scripts/figma-worker.mjs";

// Alter only the verified measurement, on a new migrated Worker for each case.
const root = process.cwd();
const base = {
  route: "/watch/films/[itemId]",
  identity: { id: "figma_social", email: "social@tngo.test" },
  fixture: "docs/figma/fixtures/zinzan-film.sql",
};
const browser = await chromium.launch({
  executablePath: process.env.TNGO_CHROMIUM_PATH || "/usr/bin/chromium",
});
try {
  for (const [width, height] of [
    [1920, 1080],
    [1080, 1920],
    [1280, 720],
  ]) {
    const override = "docs/figma/fixtures/size-" + randomUUID() + ".sql";
    await writeFile(
      override,
      "UPDATE media_asset_video_metadata SET width=" +
        width +
        ",height=" +
        height +
        " WHERE asset_id='checker-film-asset';",
    );
    const worker = await startCheckerWorker(root, [
      base,
      { route: "/size-probe", fixture: override },
    ]).finally(() => rm(override, { force: true }));
    const ctx = await browser.newContext();
    try {
      await worker.configure(ctx, base);
      const page = await ctx.newPage();
      const film = await page.goto(worker.origin + "/watch/films/zinzan-isolated-fixture");
      assert.equal(film.status(), 200);
      const gate = page.getByRole("button", { name: /^I am 18 or older/ });
      if (await gate.isVisible()) await gate.click();
      const response = await ctx.request.get(
        worker.origin + "/api/v1/official-channel-media/zinzan-isolated-fixture/playback",
      );
      const eligible = width === 1920 && height === 1080;
      assert.equal(response.status(), eligible ? 200 : 404);
      assert.equal(await page.locator("video").count(), eligible ? 1 : 0);
      if (!eligible) assert.ok(await page.locator('[data-placecard="true"]').count());
      console.log(
        width + "x" + height,
        "film",
        film.status(),
        "playback",
        response.status(),
        "video",
        eligible,
      );
    } finally {
      await ctx.close();
      await worker.close();
    }
  }
} finally {
  await browser.close();
}
