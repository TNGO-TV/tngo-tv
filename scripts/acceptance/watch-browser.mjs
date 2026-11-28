import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
// Isolated cloud browser acceptance. No hosted data, provider calls or screenshots of test content.
import { build } from "esbuild";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const root = fileURLToPath(new URL("../../", import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), "tngo-watch-browser-"));
const bundle = join(scratch, "fixture.js");
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import{FilmPlayer}from'./app/watch/film-player';import{FilmActions}from'./app/watch/film-actions';import{Rail}from'./app/watch/watch-ui';import{TvFocus}from'./app/watch/tv-focus';import{StoryViewer}from'./app/watch/story-viewer';const items=Array.from({length:4},(_,i)=>({id:String(i),title:'Approved film',channelName:'Approved channel',image:'/hardy/carbon-hunter-hero.webp',href:'/watch/films/'+i,kind:'film'}));const story=location.search.includes('story')||location.pathname.includes('/story');const storyId=location.pathname.endsWith('story2')?'story2':'story1';createRoot(document.getElementById('root')).render(story?<div className="wx"><StoryViewer film={{id:storyId,title:'Approved Story',channelSlug:'hardy-rifles',channelName:'Hardy Rifles',description:'',disclosure:'',artworkPath:null,shortForm:true,playbackEndpoint:'/playback'}}/></div>:<div className="wx" id="watch-root"><main className="wxMain"><FilmPlayer title="Approved film" endpoint="/playback" captionsEndpoint="/captions" controlsBelow/><FilmActions title="Approved film" path="/watch/films/approved" filmId="approved"/><Rail items={items}/><TvFocus rootId="watch-root"/></main></div>);`,
    resolveDir: root,
    sourcefile: "watch-browser-fixture.tsx",
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  write: true,
  outfile: bundle,
  jsx: "automatic",
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "link",
      setup(b) {
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "shim" }));
        b.onLoad({ filter: /.*/, namespace: "shim" }, () => ({
          contents:
            'import React from "react";export default function Link({prefetch,children,...props}){return React.createElement("a",props,children)}',
          loader: "js",
          resolveDir: root,
        }));
      },
    },
  ],
});
const js = await readFile(bundle, "utf8"),
  css =
    (await readFile(root + "/app/globals.css", "utf8")).split("\n").slice(0, 6).join("\n") +
    (await readFile(root + "/app/watch/watch.css", "utf8"));
const browser = await chromium.launch({
  executablePath: process.env.TNGO_CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];
try {
  for (const width of [390, 1440, 1920]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } }),
      page = await context.newPage();
    let state = { reaction: null, bunker: false, flipped: false },
      playbackCalls = 0,
      unavailable = false;
    await context.route("**/*", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/fixture.js")
        return route.fulfill({ contentType: "text/javascript", body: js });
      if (u.pathname === "/style.css") return route.fulfill({ contentType: "text/css", body: css });
      if (u.pathname === "/api/v1/short-form-videos")
        return route.fulfill({ json: { items: [{ id: "story1" }, { id: "story2" }] } });
      if (u.pathname === "/playback") {
        playbackCalls++;
        if (unavailable) return route.fulfill({ status: 503, json: { error: "UNAVAILABLE" } });
        return route.fulfill({ json: { manifestUrl: "/hardy/carbon-hunter.mp4" } });
      }
      if (u.pathname === "/api/v1/watch/approved/actions") {
        if (route.request().method() === "PUT") {
          const p = route.request().postDataJSON();
          if (["hit", "miss"].includes(p.kind)) state.reaction = p.active ? p.kind : null;
          else state[p.kind === "flip" ? "flipped" : "bunker"] = p.active;
        }
        return route.fulfill({ json: state });
      }
      if (u.pathname === "/captions")
        return route.fulfill({
          contentType: "text/vtt",
          body: await readFile(root + "/public/hardy/carbon-hunter.vtt"),
        });
      if (u.pathname.startsWith("/hardy/") || u.pathname.startsWith("/fonts/"))
        return route.fulfill({
          body: await readFile(root + "/public" + u.pathname),
          contentType: u.pathname.endsWith(".mp4") ? "video/mp4" : undefined,
        });
      return route.fulfill({
        contentType: "text/html",
        body: '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
      });
    });
    await page.goto("http://watch.test/watch", { waitUntil: "networkidle" });
    assert.equal(playbackCalls, 0);
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.evaluate(() => document.activeElement !== document.body), true);
    await page.getByRole("button", { name: "Hit", exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelector(".wxActions button:nth-child(2)").getAttribute("aria-pressed") ===
        "true",
    );
    await page.getByRole("button", { name: "Miss", exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelector(".wxActions button:nth-child(3)").getAttribute("aria-pressed") ===
        "true",
    );
    assert.equal(state.reaction, "miss");
    await page.getByRole("button", { name: "Bunker", exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelector(".wxActions button:nth-child(4)").getAttribute("aria-pressed") ===
        "true",
    );
    assert.equal(state.bunker, true);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("video").currentTime > 0, {
      timeout: 15000,
    });
    assert.equal(playbackCalls, 1);
    await page.locator(".wxExternalControls").getByRole("button", { name: "Captions" }).click();
    assert.equal(
      await page
        .locator(".wxExternalControls")
        .getByRole("button", { name: "Captions" })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.locator(".wxExternalControls").getByRole("button", { name: "Full screen" }).click();
    await page.waitForFunction(() => !!document.fullscreenElement);
    await page.locator(".filmPlayer").focus();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.fullscreenElement);
    const tiles = page.locator(".wxTile");
    await tiles.first().focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await tiles.nth(1).evaluate((el) => el === document.activeElement), true);
    const box = await tiles.first().boundingBox();
    if (width === 390) assert.equal(Math.round(box.width), 350);
    unavailable = true;
    await page.goto("http://watch.test/watch?error=1", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Retry", exact: true }).waitFor();
    unavailable = false;
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("video").currentTime > 0);
    await page.goto("http://watch.test/watch?story=1", { waitUntil: "networkidle" });
    const storyBox = await page.locator(".wxStory .filmPlayer").boundingBox();
    assert.ok(Math.abs(storyBox.width / storyBox.height - 9 / 16) < 0.001);
    await page.getByRole("button", { name: "Next Story", exact: true }).click();
    await page.waitForURL("**/watch/films/story2");
    await page.getByRole("button", { name: "Previous Story", exact: true }).waitFor();
    await page.locator(".wxStory").evaluate((el) => {
      el.dispatchEvent(
        Object.assign(new Event("touchstart", { bubbles: true }), {
          touches: [{ clientX: 150, clientY: 200 }],
        }),
      );
      el.dispatchEvent(
        Object.assign(new Event("touchend", { bubbles: true }), {
          changedTouches: [{ clientX: 150, clientY: 450 }],
        }),
      );
    });
    await page.waitForURL("**/watch/films/story1");
    results.push({
      width,
      errorRetry: true,
      storyNextTap: true,
      storyPreviousSwipe: true,
      playAfterTap: true,
      captions: true,
      fullscreen: true,
      back: true,
      hitMissExclusive: true,
      bunkerPersisted: true,
      dpad: true,
      phoneTile: width === 390 ? box.width : undefined,
    });
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify(results));
await writeFile(
  process.env.TNGO_WATCH_BROWSER_RESULT || join(scratch, "results.json"),
  JSON.stringify(results, null, 2),
);
