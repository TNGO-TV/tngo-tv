import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const { cachedPublicData, publicDataRequest } = await load("worker/public-data-cache.ts");
const { routeAccess } = await import("../lib/domain/access.ts").catch(() =>
  load("lib/domain/access.ts", { PAYWALL_ENFORCED: true }),
);
const ask = (path, headers = {}, method = "GET") =>
  new Request("https://tngo.tv" + path, { headers, method });
function edge() {
  const entries = new Map();
  return {
    entries,
    match: async (key) => entries.get(key.url)?.clone(),
    put: async (key, response) => void entries.set(key.url, response),
  };
}
const json = (value, init = {}) =>
  Response.json(value, { headers: { "cache-control": "no-store" }, ...init });

test("only answers that are the same for everyone may share a copy", () => {
  for (const path of [
    "/api/v1/homepage",
    "/api/v1/news?limit=12",
    "/api/v1/calendar?month=2026-12&limit=100",
    "/api/v1/calendar/a-match",
    "/api/v1/channels/founding-brands",
    "/api/mobile/v1/catalogue",
    "/api/mobile/v1/squad",
    "/api/mobile/v1/settings",
    "/api/mobile/v1/brands/mdt",
    "/api/mobile/v1/news/an-article",
  ]) {
    assert.equal(publicDataRequest(ask(path)), true, path);
    assert.equal(publicDataRequest(ask(path, { authorization: "Bearer a" })), true, path);
    assert.equal(publicDataRequest(ask(path, { cookie: "a=b" })), false, path);
    assert.equal(publicDataRequest(ask(path, { origin: "https://example.test" })), false, path);
    assert.equal(publicDataRequest(ask(path, {}, "POST")), false, path);
  }
  for (const path of [
    "/api/mobile/v1/session",
    "/api/mobile/v1/films/a",
    "/api/mobile/v1/films/a/playback",
    "/api/social/me",
    "/api/social/feed?mode=for-you",
    "/api/search?q=a",
    "/api/v1/calendar/invite/x",
    "/api/v1/homepage/slots/a/playback",
    "/api/v1/homepage?anything=1",
    "/api/v1/news?cursor=a",
    "/api/v1/news?limit=1&limit=2",
    "/account",
  ])
    assert.equal(publicDataRequest(ask(path)), false, path);
});

test("one read answers everyone for ten seconds, then one refresh runs behind the answer", async () => {
  const cache = edge(),
    waiting = [];
  let reads = 0;
  const get = (now, headers) =>
    cachedPublicData(
      ask("/api/v1/homepage", headers),
      cache,
      "build",
      async () => json({ read: ++reads }),
      (promise) => waiting.push(promise),
      now,
    );
  const start = Date.now();
  const first = await get(start);
  assert.deepEqual(await first.json(), { read: 1 });
  await Promise.all(waiting);
  const member = await get(start + 5000, { authorization: "Bearer a" });
  assert.deepEqual(await member.json(), { read: 1 });
  assert.equal(member.headers.get("x-tngo-edge"), "hit");
  assert.equal(member.headers.get("cache-control"), "no-store");
  assert.equal(member.headers.has("x-tngo-stored-at"), false);
  assert.equal(member.headers.has("x-tngo-client-cache"), false);
  const old = await Promise.all([get(start + 15000), get(start + 15000), get(start + 15000)]);
  for (const response of old) assert.deepEqual(await response.json(), { read: 1 });
  await Promise.all(waiting);
  assert.equal(reads, 2);
});

test("a withdrawal reaches everyone within thirty seconds", async () => {
  const cache = edge(),
    waiting = [];
  let answer = { shown: true };
  const get = (now) =>
    cachedPublicData(
      ask("/api/mobile/v1/brands/mdt"),
      cache,
      "build",
      async () => json(answer),
      (p) => waiting.push(p),
      now,
    );
  const start = Date.now();
  await get(start);
  await Promise.all(waiting);
  answer = { shown: false };
  assert.deepEqual(await (await get(start + 31000)).json(), { shown: false });
});

test("failures and missing records are never kept, and a broken cache does not break the answer", async () => {
  const cache = edge(),
    waiting = [];
  const get = (response, store = cache) =>
    cachedPublicData(
      ask("/api/v1/homepage"),
      store,
      "build",
      async () => response,
      (p) => waiting.push(p),
    );
  assert.equal((await get(json({}, { status: 503 }))).status, 503);
  assert.equal((await get(json({}, { status: 404 }))).status, 404);
  await get(json({}, { headers: { "set-cookie": "a=b" } }));
  await Promise.all(waiting);
  assert.equal(cache.entries.size, 0);
  const broken = {
    match: async () => {
      throw new Error("edge");
    },
    put: async () => {
      throw new Error("edge");
    },
  };
  assert.deepEqual(await (await get(json({ ok: 1 }), broken)).json(), { ok: 1 });
  await Promise.all(waiting);
  assert.deepEqual(
    await (
      await cachedPublicData(
        ask("/api/v1/homepage"),
        undefined,
        "b",
        async () => json({ ok: 2 }),
        () => {},
      )
    ).json(),
    { ok: 2 },
  );
});

test("the paywall lets every visitor read what is shared, and the Worker asks it first", async () => {
  for (const path of [
    "/api/v1/homepage",
    "/api/v1/news",
    "/api/v1/calendar",
    "/api/v1/calendar/a-match",
    "/api/v1/channels/founding-brands",
    "/api/mobile/v1/catalogue",
    "/api/mobile/v1/squad",
    "/api/mobile/v1/settings",
    "/api/mobile/v1/brands/mdt",
    "/api/mobile/v1/news/an-article",
  ])
    assert.equal(routeAccess(path, "GET"), "visitor", path);
  const cache = edge();
  const answer = async (level) => {
    let gated = 0;
    const { default: worker } = await load("worker/index.ts", {
      ...(await load("lib/server/edge-signals.ts")),
      PAYWALL_ENFORCED: true,
      routeAccess: () => level,
      isPublicPageRequest: () => false,
      anonymousPageRequest: () => true,
      caches: { default: cache },
      applySecurityHeaders: () => {},
      withPageRecovery: (_request, next) => next(),
      NOT_FOUND_PAGE: "/not-found",
      isDocumentRequest: () => false,
      handleCustomerAuthentication: (_request, _env, next) => next(),
      enforceRouteAccess: () => (gated++, level === "visitor" ? null : json({}, { status: 401 })),
      ownerBackup: () => null,
      handler: { fetch: async () => json({ ok: 1 }) },
    });
    const waiting = [];
    const context = { waitUntil: (promise) => waiting.push(promise) };
    const statuses = [];
    for (let i = 0; i < 2; i++) {
      statuses.push((await worker.fetch(ask("/api/v1/homepage"), {}, context)).status);
      await Promise.all(waiting);
    }
    return { gated, statuses };
  };
  assert.deepEqual(await answer("visitor"), { gated: 1, statuses: [200, 200] });
  assert.equal(cache.entries.size, 1);
  // If the route ever stops being public, the kept copy is not used.
  assert.deepEqual(await answer("member"), { gated: 2, statuses: [401, 401] });
});
