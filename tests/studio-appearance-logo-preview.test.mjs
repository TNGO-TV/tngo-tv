import test from "node:test";
import { chromium, expect } from "playwright/test";
import { startCheckerWorker } from "../scripts/figma-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

test("Appearance shows whole logos with a separate status and a square optional mark", async (t) => {
  const owner = { route: "/studio" };
  const worker = await startCheckerWorker(process.cwd(), [owner]);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const context = await browser.newContext();
  t.after(() => context.close());
  await worker.configure(context, owner);
  const page = await context.newPage();
  await page.route("**/channels/pof-usa/artwork", (route) =>
    route.fulfill({
      json: {
        artwork: [
          {
            slot: "logo_on_light",
            status: "approved",
            altText: "Channel artwork",
            previewUrl: "/branding/tngo-white.png",
          },
        ],
      },
    }),
  );
  for (const width of [390, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(worker.origin + "/brand-studio?channel=pof-usa#appearance");
    const full = page.locator('[data-logo-preview="logo_on_light"]');
    const image = full.getByRole("img", { name: "Channel artwork" });
    await expect(image).toHaveCSS("object-fit", "contain");
    await image.evaluate((el) => el.decode());
    const surface = await image.boundingBox();
    const status = await full.getByText("Supplied", { exact: true }).boundingBox();
    expect(status.y).toBeGreaterThanOrEqual(surface.y + surface.height);
    const compact = page.locator('[data-logo-preview="compact_mark"]');
    const box = await compact.locator(".bsArtworkPreview").boundingBox();
    expect(box.width).toBeCloseTo(box.height, 0);
    await expect(compact.getByText("Optional")).toBeVisible();
    await expect(compact.getByRole("img")).toHaveCount(0);
  }
});
