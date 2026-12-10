import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { startCheckerWorker } from "../scripts/local-page-worker.mjs";
import { expectBroadcastPlayback } from "./browser/t7-broadcast-playback.mjs";
import { launchBrowser } from "./support/browser.mjs";

test("Broadcast Studio plays a live feed and its stopped-event recording in TngoPlayer", async (t) => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    return t.skip("ffmpeg is not installed");
  }
  const owner = { route: "/studio/broadcasts" };
  const worker = await startCheckerWorker(process.cwd(), [owner]);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const context = await browser.newContext();
  await worker.configure(context, owner);
  const page = await context.newPage();

  const hls = await mkdtemp(path.join(tmpdir(), "tngo-broadcast-hls-"));
  t.after(() => rm(hls, { recursive: true, force: true }));
  // Package the repo's media fixture at deterministic two-second boundaries for both players.
  execFileSync("ffmpeg", [
    "-nostdin",
    "-loglevel",
    "error",
    "-i",
    "tests/fixtures/watch-playback.mp4",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-threads",
    "1",
    "-force_key_frames",
    "expr:gte(t,n_forced*2)",
    "-c:a",
    "copy",
    "-f",
    "hls",
    "-hls_time",
    "2",
    "-hls_playlist_type",
    "vod",
    path.join(hls, "fixture.m3u8"),
  ]);
  const playlist = await readFile(path.join(hls, "fixture.m3u8"), "utf8");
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
    if (!/^fixture\d+\.ts$/.test(name)) return route.fulfill({ status: 404 });
    return route.fulfill({
      headers,
      contentType: "video/mp2t",
      body: await readFile(path.join(hls, name)),
    });
  });
  await page.goto(worker.origin + "/studio/broadcasts");
  await expectBroadcastPlayback(page, event.id, "live");
  event.status = "stopped";
  await page.reload();
  await expectBroadcastPlayback(page, event.id, "recording");
  assert.deepEqual(playbackMethods, ["POST", "POST"]);
});
