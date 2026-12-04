import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const viewport = await load("app/viewport.ts");
const { cachedPublicPage, publicPageCacheEligible, publicPageKey } = await load(
  "worker/public-page-cache.ts",
  viewport,
);
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const IPAD =
  "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const request = (path = "/", headers = {}) =>
  new Request("https://tngo.tv" + path, {
    headers: { accept: "text/html", "user-agent": DESKTOP, ...headers },
  });

test("phones get the phone frame first; tablets and computers the desktop frame", () => {
  const guess = (agent) => viewport.deviceFromRequest(new Headers({ "user-agent": agent }));
  assert.equal(guess(IPHONE), "phone");
  assert.equal(guess(ANDROID), "phone");
  assert.equal(guess(IPAD), "desktop");
  assert.equal(guess(DESKTOP), "desktop");
  assert.equal(viewport.deviceFromRequest(new Headers({ "sec-ch-ua-mobile": "?1" })), "phone");
  assert.equal(viewport.deviceForWidth(390), "phone");
  assert.equal(viewport.deviceForWidth(1440), "desktop");
  assert.equal(viewport.deviceForWidth(1920), "tv");
});

test("only same-for-everyone public pages use the edge copy", () => {
  for (const path of [
    "/",
    "/news",
    "/calendar",
    "/creators",
    "/legal",
    "/brands",
    "/brands/archon-firearms",
    "/academy",
    "/shop",
  ])
    assert.equal(publicPageCacheEligible(request(path)), true, path);
  assert.equal(publicPageCacheEligible(request("/", { cookie: "ph_posthog=1" })), true);
  for (const path of [
    "/account",
    "/academy/library",
    "/brands/archon-firearms/library",
    "/shop/cart",
    "/?x=1",
    "/news/some-article",
    "/brands/Archon",
  ])
    assert.equal(publicPageCacheEligible(request(path)), false, path);
  // In-site navigation payloads: the _rsc hash covers the headers they vary by.
  const rsc = (path, headers = {}) =>
    new Request("https://tngo.tv" + path, {
      headers: { accept: "text/x-component", rsc: "1", "user-agent": DESKTOP, ...headers },
    });
  for (const path of [
    "/.rsc?_rsc=abc",
    "/news.rsc?_rsc=abc",
    "/brands/hardy-rifles.rsc?_rsc=abc",
    "/academy.rsc?_rsc",
  ])
    assert.equal(publicPageCacheEligible(rsc(path)), true, path);
  for (const path of ["/account.rsc?_rsc=abc", "/news.rsc?_rsc=abc&x=1", "/news.rsc"])
    assert.equal(publicPageCacheEligible(rsc(path)), false, path);
  assert.equal(
    publicPageCacheEligible(rsc("/news.rsc?_rsc=abc", { authorization: "Bearer a" })),
    false,
  );
  assert.equal(publicPageCacheEligible(rsc("/news.rsc?_rsc=abc", { "next-action": "x" })), false);
  assert.notEqual(
    publicPageKey(rsc("/news.rsc?_rsc=a"), "b1").url,
    publicPageKey(rsc("/news.rsc?_rsc=b"), "b1").url,
  );
  assert.notEqual(
    publicPageKey(rsc("/news.rsc?_rsc=a"), "b1").url,
    publicPageKey(request("/news"), "b1").url,
  );
  for (const headers of [
    { authorization: "Bearer a" },
    { rsc: "1" },
    { "next-router-prefetch": "1" },
    { "oai-authenticated-user-email": "a@tngo.test" },
    { accept: "text/x-component" },
  ])
    assert.equal(publicPageCacheEligible(request("/", headers)), false, JSON.stringify(headers));
  assert.equal(
    publicPageCacheEligible(
      new Request("https://tngo.tv/", { method: "POST", headers: { accept: "text/html" } }),
    ),
    false,
  );
  assert.notEqual(
    publicPageKey(request("/", { "user-agent": IPHONE }), "b1").url,
    publicPageKey(request("/"), "b1").url,
  );
  assert.notEqual(publicPageKey(request("/"), "b1").url, publicPageKey(request("/"), "b2").url);
});

test("a fresh copy is served at once; an old copy is served and refreshed in the background", async () => {
  const entries = new Map(),
    pending = [];
  const cache = {
    match: async (key) => entries.get(key.url)?.clone(),
    put: async (key, response) => {
      entries.set(key.url, response);
    },
  };
  let renders = 0;
  const render = async () =>
    new Response(`<main>${++renders}</main>`, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  const wait = (promise) => pending.push(promise);
  const first = await cachedPublicPage(request(), cache, "b1", render, wait);
  assert.equal(await first.text(), "<main>1</main>");
  assert.equal(first.headers.get("x-tngo-edge"), "miss");
  await Promise.all(pending.splice(0));
  const hit = await cachedPublicPage(request(), cache, "b1", render, wait);
  assert.equal(await hit.text(), "<main>1</main>");
  assert.equal(hit.headers.get("x-tngo-edge"), "hit");
  assert.equal(renders, 1);
  assert.equal(hit.headers.get("x-tngo-stored-at"), null);
  assert.equal(hit.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  const stale = await cachedPublicPage(request(), cache, "b1", render, wait, Date.now() + 61_000);
  assert.equal(await stale.text(), "<main>1</main>");
  assert.equal(stale.headers.get("x-tngo-edge"), "stale");
  await Promise.all(pending.splice(0));
  assert.equal(renders, 2);
  assert.equal(
    await (await cachedPublicPage(request(), cache, "b1", render, wait)).text(),
    "<main>2</main>",
  );
  const expired = await cachedPublicPage(
    request(),
    cache,
    "b1",
    render,
    wait,
    Date.now() + 86_500_000,
  );
  assert.equal(await expired.text(), "<main>3</main>");
});

test("errors, cookies being set and other content are never stored", async () => {
  const entries = new Map(),
    pending = [];
  const cache = {
    match: async (key) => entries.get(key.url)?.clone(),
    put: async (key, response) => {
      entries.set(key.url, response);
    },
  };
  for (const response of [
    new Response("x", { status: 500, headers: { "content-type": "text/html" } }),
    new Response("x", { headers: { "content-type": "text/html", "set-cookie": "a=1" } }),
    new Response("{}", { headers: { "content-type": "application/json" } }),
  ]) {
    await cachedPublicPage(
      request(),
      cache,
      "b1",
      async () => response,
      (promise) => pending.push(promise),
    );
    await Promise.all(pending.splice(0));
    assert.equal(entries.size, 0);
  }
  // A navigation payload is stored only as a navigation payload, never an HTML page in its place.
  const rsc = new Request("https://tngo.tv/news.rsc?_rsc=abc", {
    headers: { accept: "text/x-component", rsc: "1" },
  });
  await cachedPublicPage(
    rsc,
    cache,
    "b1",
    async () => new Response("<html>", { headers: { "content-type": "text/html" } }),
    (promise) => pending.push(promise),
  );
  await Promise.all(pending.splice(0));
  assert.equal(entries.size, 0);
  await cachedPublicPage(
    rsc,
    cache,
    "b1",
    async () =>
      new Response("0:[]", { headers: { "content-type": "text/x-component; charset=utf-8" } }),
    (promise) => pending.push(promise),
  );
  await Promise.all(pending.splice(0));
  assert.equal(entries.size, 1);
});
