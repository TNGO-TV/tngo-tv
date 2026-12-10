// Run during the private transmission, then again after the recording becomes ready:
// node tests/browser/t7-broadcast-playback.mjs <broadcast_event_id> <live|recording>
// TNGO_OWNER_STORAGE_STATE points to a local Playwright session for the invited owner.
// This check only reads the selected event. The operator controls the encoder and destination.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { launchMediaBrowser } from "../support/browser.mjs";

export async function expectBroadcastPlayback(page, eventId, phase) {
  const event = page.locator(`article[data-event-id="${eventId}"]`);
  const player = event.locator(`[data-mode="${phase === "live" ? "live" : "private_preview"}"]`);
  await player.getByRole("button", { name: "Play", exact: true }).click();
  const video = player.locator("video");
  await video.waitFor();
  const playing = await video.evaluate(
    (media) =>
      new Promise((resolve) => {
        const start = media.currentTime;
        const timer = setTimeout(() => resolve(false), 30_000);
        function onTime() {
          if (
            media.readyState >= 2 &&
            media.videoWidth > 0 &&
            !media.paused &&
            media.currentTime > start + 1
          ) {
            media.removeEventListener("timeupdate", onTime);
            clearTimeout(timer);
            resolve(true);
          }
        }
        media.addEventListener("timeupdate", onTime);
      }),
  );
  assert.ok(playing, `The selected ${phase} video must advance in TngoPlayer`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [eventId, phase] = process.argv.slice(2);
  assert.match(eventId ?? "", /^broadcast_event_[\da-f-]{36}$/i);
  assert.ok(["live", "recording"].includes(phase), "Choose live or recording");
  const storageState = process.env.TNGO_OWNER_STORAGE_STATE;
  assert.ok(storageState, "Provide an owner session using TNGO_OWNER_STORAGE_STATE");
  const browser = await launchMediaBrowser(chromium);
  try {
    const page = await browser.newPage({ storageState });
    await page.goto("https://tngo.tv/studio/broadcasts");
    await expectBroadcastPlayback(page, eventId, phase);
    console.log(`T7: ${phase} played on tngo.tv`);
  } finally {
    await browser.close();
  }
}
