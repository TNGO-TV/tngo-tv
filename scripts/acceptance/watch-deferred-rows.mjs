import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
// Isolated browser regression: no hosted content, provider access or screenshots.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const root = fileURLToPath(new URL("../../", import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), "tngo-watch-deferred-"));
const outfile = join(scratch, "browser.js");
await build({
  stdin: {
    contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {DeferredFlares} from './app/watch/deferred-flares';import {Rail,Section} from './app/watch/watch-ui';
const item={id:'film',title:'Approved film',channelName:'Approved channel',href:'/watch/films/film',image:'/poster',kind:'film'};
const root=createRoot(document.getElementById('root'));window.unmountWatch=()=>root.unmount();
root.render(<div className="wx"><main className="wxMain"><Section heading="Films"><Rail items={[item]}/></Section><Section heading="Stories"><Rail items={[{...item,id:'story',kind:'story'}]}/></Section><DeferredFlares channel="approved-channel" page={2}/></main></div>);`,
    resolveDir: root,
    sourcefile: "deferred-browser.tsx",
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  outfile,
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
const js = await readFile(outfile, "utf8");
const css = await readFile(root + "/app/watch/watch.css", "utf8");
const browser = await chromium.launch({
  executablePath: process.env.TNGO_CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];
try {
  for (const [width, scenario] of [
    [390, "populated"],
    [1440, "populated"],
    [1920, "populated"],
    [390, "empty"],
    [390, "retry"],
    [390, "no-observer"],
    [390, "abort"],
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 600 } });
    if (scenario === "no-observer")
      await context.addInitScript(() => {
        window.IntersectionObserver = undefined;
      });
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let requests = 0,
      posters = 0,
      release;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/browser.js")
        return route.fulfill({ contentType: "text/javascript", body: js });
      if (url.pathname === "/style.css")
        return route.fulfill({ contentType: "text/css", body: css });
      if (url.pathname === "/poster") return route.fulfill({ status: 204 });
      if (url.pathname === "/flare-poster") {
        posters++;
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === "/api/v1/watch/flares") {
        requests++;
        assert.equal(url.searchParams.get("channel"), "approved-channel");
        assert.equal(url.searchParams.get("page"), "2");
        if (scenario === "abort") await held;
        if (scenario === "retry" && requests === 1)
          return route.fulfill({ status: 503, json: { error: "UNAVAILABLE" } });
        return route
          .fulfill({
            json: {
              items:
                scenario === "empty"
                  ? []
                  : [
                      {
                        id: "flare",
                        title: "Approved Flare",
                        channelName: "Approved channel",
                        kind: "flare",
                        image: "/flare-poster",
                        href: "/brands/approved-channel#flare",
                      },
                    ],
              more: null,
            },
          })
          .catch(() => {});
      }
      // Tall first rows put the actual observer anchor outside its near-view margin.
      return route.fulfill({
        contentType: "text/html",
        body: '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><style>.wxMain>.wxSection{min-height:800px}</style><div id="root"></div><script type="module" src="/browser.js"></script>',
      });
    });
    await page.goto("http://watch.test/watch", { waitUntil: "networkidle" });
    assert.equal(requests, 0);
    assert.equal(posters, 0);
    assert.equal(await page.locator(".wxMedia-flare").count(), 0);
    assert.equal(await page.locator(".wxSection").count(), 2);
    const nearViewRequest = page.waitForRequest("**/api/v1/watch/flares?**");
    await page.locator(".wxDeferredRow").scrollIntoViewIfNeeded();
    await nearViewRequest;
    if (scenario === "abort") {
      const aborted = page.waitForEvent("requestfailed", {
        predicate: (request) => request.url().includes("/api/v1/watch/flares?"),
      });
      await page.evaluate(() => window.unmountWatch());
      await aborted;
      release();
      assert.equal(await page.locator(".wxSection").count(), 0);
    } else {
      if (scenario === "retry")
        await page.getByRole("button", { name: "Retry", exact: true }).click();
      if (scenario === "empty") {
        await page.waitForFunction(() => !document.querySelector(".wxDeferredRow"));
        assert.equal(await page.locator(".wxSection").count(), 2);
      } else {
        await page.locator(".wxMedia-flare").waitFor();
        assert.equal(await page.locator(".wxSection").count(), 3);
        assert.equal(await page.locator(".wxMedia-flare").count(), 1);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      if (scenario !== "empty") await page.locator("#watch-flares").scrollIntoViewIfNeeded();
      assert.equal(requests, scenario === "retry" ? 2 : 1);
    }
    assert.deepEqual(errors, []);
    results.push({ width, scenario, deferredBeforeViewport: true, requests, passed: true });
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(
  process.env.TNGO_WATCH_DEFERRED_RESULT || join(scratch, "results.json"),
  JSON.stringify(results, null, 2),
);
console.log(JSON.stringify(results));
