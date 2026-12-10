import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { startCheckerWorker } from "../scripts/local-page-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { playSignedOutFilm, expectChannelViewCounts } from "./browser/t4-free-film-view.mjs";

test("signed-out film playback appears once in Channel Studio's free audience line", async (t) => {
  const film = {
    route: "/watch/films/zinzan-isolated-fixture",
    fixture: "tests/fixtures/pages/zinzan-film.sql",
  };
  const owner = { route: "/studio", fixture: "tests/fixtures/pages/free-film-channel.sql" };
  // Miniflare's offline US edge metadata makes the fixture independent of runner geography.
  const previousFetch = process.env.CLOUDFLARE_CF_FETCH_ENABLED;
  process.env.CLOUDFLARE_CF_FETCH_ENABLED = "false";
  t.after(() => {
    if (previousFetch === undefined) delete process.env.CLOUDFLARE_CF_FETCH_ENABLED;
    else process.env.CLOUDFLARE_CF_FETCH_ENABLED = previousFetch;
  });
  const worker = await startCheckerWorker(process.cwd(), [film, owner]);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const guest = await browser.newPage();
  const ownerPage = await browser.newPage();
  await worker.configure(ownerPage.context(), owner);
  const published = await ownerPage.request.post(
    worker.origin + "/api/studio/brand-public-profiles/pof-usa",
    { headers: { origin: worker.origin }, data: { action: "publish", expectedVersion: 1 } },
  );
  assert.equal(published.status(), 200, (await published.json()).error);
  const studioUrl = worker.origin + "/channel-studio?channel=pof-usa";
  await expectChannelViewCounts(ownerPage, studioUrl, { free: 0, member: 0 });

  // Only Mux media delivery is local. TNGO authorizes the actual playback request and writes D1.
  const segment = execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    "tests/fixtures/watch-playback.mp4",
    "-c",
    "copy",
    "-f",
    "mpegts",
    "pipe:1",
  ]);
  const headers = { "access-control-allow-origin": "*" };
  await guest.route("https://stream.mux.com/CheckerFilm01.m3u8?*", (route) =>
    route.fulfill({
      contentType: "application/vnd.apple.mpegurl",
      headers,
      body: "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nchecker.ts\n#EXT-X-ENDLIST\n",
    }),
  );
  await guest.route("https://stream.mux.com/checker.ts*", (route) =>
    route.fulfill({ contentType: "video/mp2t", headers, body: segment }),
  );
  for (let play = 0; play < 2; play++) {
    await playSignedOutFilm(guest, worker.origin + film.route, { confirmAge: play === 0 });
    await expectChannelViewCounts(ownerPage, studioUrl, { free: 1, member: 0 });
  }
});
