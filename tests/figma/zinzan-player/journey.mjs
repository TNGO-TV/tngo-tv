import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function enterFilmState(page, state) {
  const film = fileURLToPath(new URL("../../fixtures/watch-playback.mp4", import.meta.url));
  const dir = await mkdtemp(path.join(tmpdir(), "tngo-checker-film-"));
  let manifest, segment;
  try {
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-i",
      film,
      "-c",
      "copy",
      "-an",
      "-hls_time",
      "20",
      "-hls_playlist_type",
      "vod",
      "-hls_segment_filename",
      path.join(dir, "clip%d.ts"),
      path.join(dir, "clip.m3u8"),
    ]);
    manifest = await readFile(path.join(dir, "clip.m3u8"), "utf8");
    segment = await readFile(path.join(dir, "clip0.ts"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const headers = { "access-control-allow-origin": new URL(page.url()).origin };
  let signed = false;
  await page.route("https://stream.mux.com/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/CheckerFilm01.m3u8") {
      const token = url.searchParams.get("token")?.split(".");
      assert.equal(token?.length, 3);
      const claims = JSON.parse(Buffer.from(token[1], "base64url"));
      assert.equal(claims.sub, "CheckerFilm01");
      assert.equal(claims.aud, "v");
      signed = true;
      return route.fulfill({
        headers,
        contentType: "application/vnd.apple.mpegurl",
        body: manifest,
      });
    }
    if (url.pathname === "/clip0.ts")
      return route.fulfill({ headers, contentType: "video/mp2t", body: segment });
    return route.abort();
  });
  await page.route("**/__checker/cart", async (route) => {
    const { sku } = route.request().postDataJSON();
    assert.ok(["checker-float", "checker-fragrance"].includes(sku));
    return state === "cart-error"
      ? route.fulfill({ status: 503, body: "" })
      : route.fulfill({ json: { lines: [{ product_id: sku, quantity: 1 }] } });
  });
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  const video = page.locator("video").first();
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v?.videoWidth && v.currentTime > 0;
  });
  await video.evaluate(async (media) => {
    media.pause();
    const seeked = new Promise((resolve) =>
      media.addEventListener("seeked", resolve, { once: true }),
    );
    media.currentTime = 3;
    await seeked;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (Math.abs(media.currentTime - 3) > 0.001) throw Error("Checker film seek did not settle");
  });
  assert.ok(signed, "The player must request its signed manifest");
  const name = page.viewportSize().width === 1440 ? "Fragrance" : "Fishing float";
  const dot = page.getByRole("button", { name, exact: true });
  await dot.waitFor();
  if (state === "dots") return;
  const checkoutHeadings = {
    "dealer-nearest": "Nearest Dealer",
    "dealer-chosen": "Nearest Dealer",
    "dealer-sent": "Your dealer",
    age: "Confirm your age",
    "state-unavailable": "Not available in your state",
  };
  if (Object.hasOwn(checkoutHeadings, state)) {
    // Start in checkout context without treating a dot or cart insertion as a checkout transition.
    await page.evaluate(
      (view) => window.dispatchEvent(new CustomEvent("checker:checkout-preview", { detail: view })),
      state,
    );
    await page
      .locator("#zinzan-checkout-preview")
      .getByText(checkoutHeadings[state], { exact: true })
      .locator("xpath=ancestor::*[@data-figma-node][1]")
      .waitFor();
    return;
  }
  assert.ok(["detail", "added", "cart-error"].includes(state), "Unknown film state");
  await dot.click();
  const panel = page.getByRole("dialog", { name });
  await panel.waitFor();
  if (state === "detail") return;
  await panel.getByRole("button", { name: "Add to cart" }).click();
  await panel
    .getByText(
      state === "cart-error" ? "The store’s cart could not be updated." : "Added to cart.",
      { exact: true },
    )
    .waitFor();
}
