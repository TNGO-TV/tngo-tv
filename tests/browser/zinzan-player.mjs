// Isolated component exercise with TNGO's media fixture. No external services.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "../support/browser.mjs";

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: "tsx",
    contents: `
    import { createRoot } from "react-dom/client";
    import { TvFocus } from "./app/watch/tv-focus";
    import { FilmPlayer } from "./app/watch/film-player";
    const name = new URL(location.href).searchParams.get("product");
    const sku = name === "Test fishing float" ? "fixture-float" : "fixture-perfume";
    const product = { name, sku, image_url: null, price: { amount: "1.00", currency: "USD" }};
    const track = [1000, 6000].map(t_ms => ({t_ms, x: .2, y: .2, w: .1, h: .1, visible: true}));
    const moments = [{id: "fixture", start_ms: 1000, end_ms: 6000, track, product}];
    const addProduct = async product_id => {
      const response = await fetch("/fixture/cart/add", {method:"POST", body:JSON.stringify({product_id, quantity:1})});
      if (!response.ok) throw Error("cart");
      return response.json();
    };
    createRoot(document.querySelector("main")).render(<div id="test-watch">{innerWidth === 1920 && <TvFocus rootId="test-watch" />}<FilmPlayer title="Test film"
      endpoint="/fixture/playback" zinzan={name ? { moments, addProduct } : undefined} /></div>);
  `,
  },
  outfile: "fixture.js",
  write: false,
  bundle: true,
  jsx: "automatic",
  define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
});
const script = bundle.outputFiles.find((file) => file.path.endsWith(".js")).text;
const css = bundle.outputFiles.find((file) => file.path.endsWith(".css")).text;
const media = await readFile(new URL("../fixtures/watch-playback.mp4", import.meta.url));
const browser = await launchBrowser(chromium);
try {
  for (const width of [390, 1440, 1920]) {
    const page = await browser.newPage({
      viewport: { width, height: 960 },
      hasTouch: width === 390,
      userAgent: "Mozilla/5.0 Version/17.0 Safari/605.1.15",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let attempts = 0;
    await page.route("https://fixture.test/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/fixture.js")
        return route.fulfill({ contentType: "text/javascript", body: script });
      if (path === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
      if (path === "/fixture/playback")
        return route.fulfill({ json: { manifestUrl: "https://fixture.test/video.m3u8" } });
      if (path === "/fixture/cart/add") {
        const { product_id, quantity } = route.request().postDataJSON();
        assert.equal(product_id, width === 1440 ? "fixture-perfume" : "fixture-float");
        attempts++;
        return attempts === 1
          ? route.fulfill({ status: 503 })
          : route.fulfill({ json: { lines: [{ product_id, quantity }] } });
      }
      if (path === "/branding/tngo-icon.png")
        return route.fulfill({
          contentType: "image/png",
          body: await readFile("public/branding/tngo-icon.png"),
        });
      return route.fulfill({
        contentType: "text/html",
        body: '<link rel="stylesheet" href="/fixture.css"><main></main><script src="/fixture.js"></script>',
      });
    });
    await page.addInitScript((encoded) => {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      const mediaUrl = URL.createObjectURL(new Blob([bytes], { type: "video/mp4" }));
      // Exercise signed source resolution; only media delivery uses a local MP4.
      const descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
      Object.defineProperty(HTMLMediaElement.prototype, "src", {
        ...descriptor,
        set(url) {
          descriptor.set.call(this, url === "https://fixture.test/video.m3u8" ? mediaUrl : url);
        },
      });
      HTMLMediaElement.prototype.canPlayType = () => "probably";
    }, media.toString("base64"));
    const name = width === 1440 ? "Test perfume" : "Test fishing float";
    await page.goto("https://fixture.test/?product=" + encodeURIComponent(name));
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForSelector('[data-playing="true"]');
    const video = page.locator("video");
    await video.evaluate((v) => {
      v.pause();
      v.currentTime = 2;
    });
    const dot = page.getByRole("button", { name, exact: true });
    await dot.waitFor();
    await video.evaluate((v) => {
      v.currentTime = 7;
    });
    await dot.waitFor({ state: "hidden" });
    await video.evaluate((v) => {
      v.currentTime = 2;
    });
    await dot.focus();
    if (width === 390) await dot.tap();
    else await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await dialog.getByText("Image 4:5 · 1080×1350", { exact: true }).waitFor();
    assert.equal(await dialog.getByText("IMAGE", { exact: true }).count(), 1);
    assert.ok(await dialog.evaluate((d) => d.contains(document.activeElement)));
    if (width === 1920) {
      await page.keyboard.press("ArrowDown");
      assert.equal(await page.evaluate(() => document.activeElement.textContent), "Add to cart");
      await page.keyboard.press("Enter");
    } else await dialog.getByRole("button", { name: "Add to cart" }).click();
    await dialog.getByRole("button", { name: "Try again" }).click();
    await dialog.getByText("Added to cart.").waitFor();
    assert.equal(attempts, 2);
    await page.keyboard.press(width === 1920 ? "Backspace" : "Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.ok(await dot.evaluate((d) => d === document.activeElement));
    assert.equal(await video.evaluate((v) => v.currentTime), 2);
    await dot.click();
    await dialog.getByRole("button", { name: "Back to video" }).click();
    assert.ok(await video.evaluate((v) => v.paused));
    await video.evaluate((v) => v.play());
    await dot.click();
    assert.ok(await video.evaluate((v) => v.paused));
    await dialog.getByRole("button", { name: "Back to video" }).click();
    await page.waitForFunction(() => !document.querySelector("video").paused);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await page.goto("https://fixture.test/");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForSelector('[data-playing="true"]');
    assert.equal(await page.locator(".zinzanDots").count(), 0);
    assert.deepEqual(errors, []);
    console.log(width, name, "passed");
    await page.close();
  }
} finally {
  await browser.close();
}
