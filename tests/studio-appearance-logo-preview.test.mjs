import test from "node:test";
import { PNG } from "pngjs";
import { chromium, expect } from "playwright/test";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

test("Appearance shows whole logos with a separate status and a square optional mark", async (t) => {
  const owner = { route: "/studio" };
  const worker = await startCheckerWorker(process.cwd(), [owner]);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  // Going to #appearance glides down the page. Without the glide, a picture can't catch it halfway.
  const context = await browser.newContext({ reducedMotion: "reduce" });
  t.after(() => context.close());
  await worker.configure(context, owner);
  const page = await context.newPage();
  const artworkRoute = "**/channels/pof-usa/artwork";
  await page.route(artworkRoute, (route) =>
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
    await page.goto(worker.origin + "/channel-studio?channel=pof-usa#appearance");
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

  // Match each preview's aspect ratio so opaque artwork reaches the clipping boundary.
  const slots = [
    { slot: "compact_mark", width: 64, height: 64, color: 0x20b070ff },
    { slot: "logo_on_light", width: 128, height: 72, color: 0x903040ff },
    { slot: "logo_on_dark", width: 128, height: 72, color: 0x3070c0ff },
  ];
  const artwork = [];
  for (const { slot, width, height, color } of slots) {
    const png = new PNG({ width, height });
    for (let i = 0; i < png.data.length; i += 4) png.data.writeUInt32BE(color, i);
    const previewUrl = "/branding/" + slot + ".png";
    await page.route("**" + previewUrl, (route) =>
      route.fulfill({ contentType: "image/png", body: PNG.sync.write(png) }),
    );
    artwork.push({ slot, status: "approved", altText: slot, previewUrl });
  }
  await page.unroute(artworkRoute);
  await page.route(artworkRoute, (route) => route.fulfill({ json: { artwork } }));
  for (const width of [390, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    // A fresh document, so the new artwork response is fetched (the same URL with a hash would
    // only scroll the current page).
    await page.goto("about:blank");
    await page.goto(worker.origin + "/channel-studio?channel=pof-usa#appearance");
    for (const fixture of slots) {
      await t.test(fixture.slot + " at " + width + " px", async () => {
        const group = page.locator('[data-logo-preview="' + fixture.slot + '"]');
        const image = group.getByRole("img", { name: fixture.slot });
        await expect(image).toHaveCSS("object-fit", "contain");
        await image.evaluate((el) => el.decode());
        // Sections above can still be loading and push the image away, so picture and position
        // must belong together: whole image on screen, in the same place before and after. A decoded
        // image can still be missing from the next frame, so its middle must show before the edges
        // are judged.
        let box, shot;
        await expect(async () => {
          await image.scrollIntoViewIfNeeded();
          box = await image.boundingBox();
          shot = PNG.sync.read(await page.screenshot({ scale: "css" }));
          expect(await image.boundingBox()).toEqual(box);
          expect(box.y).toBeGreaterThanOrEqual(0);
          expect(box.y + box.height).toBeLessThanOrEqual(shot.height);
          const middle =
            Math.round(box.y + box.height / 2) * shot.width + Math.round(box.x + box.width / 2);
          expect(shot.data.readUInt32BE(4 * middle)).toBe(fixture.color);
        }).toPass({ timeout: 15000 });
        const status = await group.getByText("Supplied", { exact: true }).boundingBox();
        expect(status.y).toBeGreaterThanOrEqual(box.y + box.height);
        expect(Math.abs(box.height - (box.width * fixture.height) / fixture.width)).toBeLessThan(1);
        // Sample every fully covered device pixel along the four edges, including each corner.
        const left = Math.ceil(box.x);
        const top = Math.ceil(box.y);
        const right = Math.floor(box.x + box.width) - 1;
        const bottom = Math.floor(box.y + box.height) - 1;
        const pixel = (x, y) => shot.data.readUInt32BE(4 * (y * shot.width + x));
        const perimeter = [];
        for (let x = left; x <= right; x++) perimeter.push(pixel(x, top), pixel(x, bottom));
        for (let y = top; y <= bottom; y++) perimeter.push(pixel(left, y), pixel(right, y));
        expect(new Set(perimeter)).toEqual(new Set([fixture.color]));
      });
    }
  }
});
