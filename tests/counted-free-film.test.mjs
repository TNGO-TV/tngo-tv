import { turnstileProviderFixture } from "./helpers/turnstile-provider-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { launchMediaBrowser } from "./support/browser.mjs";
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
  const challenge = turnstileProviderFixture();
  const worker = await startCheckerWorker(
    process.cwd(),
    [film, owner],
    {},
    { bindings: challenge.bindings, outbound: challenge.outbound },
  );
  t.after(() => worker.close());
  const browser = await launchMediaBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  const guest = await browser.newPage();
  await challenge.configure(guest.context(), [
    [/^\/api\/v1\/official-channel-media\/[^/]+\/playback$/, "free_play"],
  ]);
  const failedRequests = [];
  guest.on("response", (response) => {
    if (response.status() >= 400)
      failedRequests.push({ path: new URL(response.url()).pathname, status: response.status() });
  });
  const ownerPage = await browser.newPage();
  await worker.configure(ownerPage.context(), owner);
  const published = await worker
    .request(ownerPage.context())
    .post(worker.origin + "/api/studio/brand-public-profiles/pof-usa", {
      headers: { origin: worker.origin },
      data: { action: "publish", expectedVersion: 1 },
    });
  assert.equal(published.status(), 200, (await published.json()).error);
  const studioUrl = worker.origin + "/channel-studio?channel=pof-usa";
  await expectChannelViewCounts(ownerPage, studioUrl, { free: 0, member: 0 });

  // Only Mux media delivery is local. TNGO authorizes the actual playback request and writes D1.
  const fixtureDir = "tests/fixtures/broadcast-playback";
  const headers = { "access-control-allow-origin": "*" };
  await guest.route("https://stream.mux.com/CheckerFilm01.m3u8?*", (route) =>
    route.fulfill({
      contentType: "application/vnd.apple.mpegurl",
      headers,
      path: `${fixtureDir}/fixture.m3u8`,
    }),
  );
  await guest.route(/^https:\/\/stream\.mux\.com\/segment-[0-3]\.mpegts(?:\?|$)/, (route) =>
    route.fulfill({
      contentType: "video/mp2t",
      headers,
      path: fixtureDir + new URL(route.request().url()).pathname,
    }),
  );
  for (let play = 0; play < 2; play++) {
    try {
      await playSignedOutFilm(guest, worker.origin + film.route, { confirmAge: play === 0 });
    } catch (error) {
      console.error("Counted-film failed response paths:", JSON.stringify(failedRequests));
      throw error;
    }
    await expectChannelViewCounts(ownerPage, studioUrl, { free: 1, member: 0 });
    assert.ok(
      challenge.verified > 0,
      "Production verifier must call the isolated challenge provider",
    );
  }
});
