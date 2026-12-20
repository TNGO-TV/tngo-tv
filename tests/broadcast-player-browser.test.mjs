import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { expectBroadcastPlayback } from "./browser/t7-broadcast-playback.mjs";
import { launchMediaBrowser } from "./support/browser.mjs";

test("Broadcast Studio plays a live feed and its stopped-event recording in TngoPlayer", async (t) => {
  const owner = { route: "/studio/broadcasts" };
  const worker = await startCheckerWorker(process.cwd(), [owner]);
  t.after(() => worker.close());
  const browser = await launchMediaBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  const context = await browser.newContext();
  await worker.configure(context, owner);
  const page = await context.newPage();
  assert.ok(
    await page.evaluate(() => MediaSource.isTypeSupported('video/mp4; codecs="avc1.64000c"')),
    "The HLS fixture requires a browser with H.264 playback support",
  );

  // Eight seconds of solid color in four two-second segments, served locally for both modes.
  const fixture = new URL("./fixtures/broadcast-playback/", import.meta.url);
  const playlist = await readFile(new URL("fixture.m3u8", fixture), "utf8");
  const event = {
    id: "broadcast_event_fixture",
    title: "Neutral broadcast",
    sourceType: "live_encoder",
    status: "forwarding",
    destinationIds: [],
    version: 1,
  };
  const playbackMethods = [];
  await page.route("**/api/studio/broadcasts", (route) =>
    route.fulfill({
      json: { events: [event], destinations: [] },
    }),
  );
  await page.route(`**/api/studio/broadcasts/${event.id}/playback`, (route) => {
    playbackMethods.push(route.request().method());
    return route.fulfill({
      json: {
        manifestUrl: "https://stream.mux.com/FixtureBroadcast.m3u8?token=fixture.signed.token",
      },
    });
  });
  await page.route("https://stream.mux.com/**", async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    const headers = { "access-control-allow-origin": "*" };
    if (name === "FixtureBroadcast.m3u8")
      return route.fulfill({
        headers,
        contentType: "application/vnd.apple.mpegurl",
        body:
          event.status === "forwarding"
            ? playlist.replace("#EXT-X-PLAYLIST-TYPE:VOD\n", "").replace("#EXT-X-ENDLIST\n", "")
            : playlist,
      });
    if (!/^segment-\d+\.mpegts$/.test(name)) return route.fulfill({ status: 404 });
    return route.fulfill({
      headers,
      contentType: "video/mp2t",
      body: await readFile(new URL(name, fixture)),
    });
  });
  await page.goto(worker.origin + "/studio/broadcasts");
  await expectBroadcastPlayback(page, event.id, "live");
  event.status = "stopped";
  await page.reload();
  await expectBroadcastPlayback(page, event.id, "recording");
  assert.deepEqual(playbackMethods, ["POST", "POST"]);
});
