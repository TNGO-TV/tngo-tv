import assert from "node:assert/strict";
import test from "node:test";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import { readFileSync } from "node:fs";
const origin = "https://tngo.tv";
const catalog = "/api/v1/catalog/home";
const publicPolicy = "public, s-maxage=30, stale-while-revalidate=120";
function verify(response, policy) {
  assert.equal(response.headers.get("cache-control"), policy);
  for (const header of ["cookie", "authorization"])
    assert.ok(response.headers.get("vary")?.toLowerCase().split(/, */).includes(header));
}
async function fixture(t) {
  const rendered = [];
  const entries = new Map(),
    calls = [],
    pending = [];
  const cache = {
    match: async (key) => {
      calls.push("read");
      return entries.get(key.url)?.clone();
    },
    put: async (key, response) => {
      assert.deepEqual([...key.headers], []);
      calls.push("write");
      entries.set(key.url, response);
    },
  };
  const old = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: cache } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, "caches", old);
    else delete globalThis.caches;
  });
  let renders = 0,
    status = 200,
    extra = {};
  const { default: worker } = await loadD1Module("worker/index.ts", {
    applySecurityHeaders: () => {},
    issueCsrfToken: undefined,
    ownerBackup: async () => null,
    handleCustomerAuthentication: (_r, _e, next) => next(),
    withPageRecovery: (_r, next) => next(),
    handler: {
      fetch: async (r) => {
        renders++;
        rendered.push(r.url);
        const api = new URL(r.url).pathname === catalog;
        return new Response(
          r.method === "HEAD" ? null : r.headers.get("cookie") || String(renders),
          { status, headers: { "content-type": api ? "application/json" : "text/html", ...extra } },
        );
      },
    },
  });
  return {
    entries,
    rendered,
    calls,
    change: (s, h) => {
      status = s;
      extra = h;
    },
    async get(path, headers = {}, method = "GET") {
      const response = await worker.fetch(
        new Request(origin + path, {
          headers: {
            accept: path.startsWith(catalog) ? "application/json" : "text/html",
            ...headers,
          },
          method,
        }),
        { DB: { prepare: () => ({ first: async () => ({ version: 1 }) }) } },
        { waitUntil: (p) => pending.push(p) },
      );
      await Promise.all(pending.splice(0));
      return response;
    },
  };
}
for (const path of ["/", "/brands", "/brands/test", catalog + "?limit=5"]) {
  test("Worker isolates two members after anonymous fill " + path, async (t) => {
    const f = await fixture(t);
    const first = await f.get(path);
    verify(first, publicPolicy);
    const body = await first.text();
    assert.equal(f.entries.size, 1);
    const before = f.calls.length;
    for (const cookie of [
      "session=one",
      "session=two",
      "preview=yes",
      "ambiguous",
      "_ga=ok, session=one",
    ]) {
      const res = await f.get(path, { cookie });
      verify(res, "private, no-store");
      assert.equal(await res.text(), cookie);
    }
    for (const headers of [
      { authorization: "" },
      { "x-tervory-user": "one" },
      { "cf-access-jwt-assertion": "one" },
      { "oai-authenticated-user-id": "two" },
      { rsc: "1" },
      { "accept-language": "fr" },
      { origin: "https://other.example" },
      { range: "bytes=0-5" },
    ]) {
      verify(await f.get(path, headers), "private, no-store");
    }
    verify(await f.get(path + (path.includes("?") ? "&" : "?") + "unknown=1"), "private, no-store");
    assert.equal(f.calls.length, before);
    const hit = await f.get(path + (path.includes("?") ? "&" : "?") + "utm_source=test");
    assert.equal(await hit.text(), body);
    assert.equal(f.calls.at(-1), "read");
    assert.equal((await f.get(path, {}, "HEAD")).body, null);
    assert.equal(f.entries.size, 1);
  });
}
test("public keys isolate phone and desktop and strip tracking before rendering", async (t) => {
  const f = await fixture(t);
  const desktop = await f.get("/?utm_source=secret-canary");
  const phone = await f.get("/", { "sec-ch-ua-mobile": "?1" });
  assert.notEqual(await desktop.text(), await phone.text());
  assert.deepEqual(f.rendered, [origin + "/", origin + "/"]);
  assert.equal(f.entries.size, 2);
  for (const key of f.entries.keys()) assert.doesNotMatch(key, /canary|utm_source/);
});
test("Worker rejects unsafe responses and HEAD never poisons GET", async (t) => {
  const f = await fixture(t);
  await f.get("/brands", {}, "HEAD");
  for (const [status, h] of [
    [200, { "set-cookie": "test=1" }],
    [200, { "cache-control": "private" }],
    [200, { "cache-control": "no-store" }],
    [200, { vary: "*" }],
    [404, {}],
    [503, {}],
  ]) {
    f.change(status, h);
    verify(await f.get("/brands"), "private, no-store");
  }
  assert.equal(f.calls.includes("write"), false);
});
test("offline gate checks actual journal, bindings and mobile policy and rejects drift", async () => {
  const { offline, inputs } = await import("../scripts/security/launch-cutover-check.mjs");
  offline(inputs());
  for (const change of [
    (x) => x.entries.splice(3, 1),
    (x) => x.files.splice(5, 1),
    (x) => delete x.config.images,
    (x) => (x.config.workers_dev = true),
    (x) => x.config.durable_objects.bindings.pop(),
    (x) => (x.config.services = [{ binding: "UNDECLARED" }]),
    (x) => (x.config.vars.LEGACY_AUTH = true),
    (x) => (x.settings = x.settings.replace("| `ASSETS`", "| `OTHER`")),
    (x) => (x.app.android.package = "example.invalid"),
    (x) => (x.eas.build.production.android.buildType = "apk"),
    (x) => x.app.android.blockedPermissions.pop(),
    (x) => x.app.ios.privacyManifests.NSPrivacyAccessedAPITypes.pop(),
  ]) {
    const x = inputs();
    change(x);
    assert.throws(() => offline(x));
  }
  assert.match(readFileSync("docs/handoff/MOBILE-STORE-COMPLIANCE-M16.md", "utf8"), /TestFlight/);
});

test("catalogue handler paginates public metadata without progress, credentials or private cursors", async (t) => {
  const { studiosFixture } = await import("./helpers/studios-fixture.mjs");
  const f = await studiosFixture();
  t.after(() => f.close());
  const { GET } = await loadD1Module("app/api/v1/catalog/home/route.ts", {
    getD1: () => f.db,
    getCustomerContext: () => null,
  });
  for (const [query, headers] of [
    ["?cursor=viewer_scope", {}],
    ["?limit=4&limit=2", {}],
    ["", { cookie: "preview=1" }],
    ["", { authorization: "bad" }],
    ["", { "x-tervory-user": "one" }],
  ]) {
    const res = await GET(new Request(origin + catalog + query, { headers }));
    assert.equal(res.status, 401);
    verify(res, "private, no-store");
  }
  const res = await GET(new Request(origin + catalog + "?limit=2"));
  verify(res, publicPolicy);
  assert.equal(res.status, 200);
  assert.doesNotMatch(await res.text(), /continue-watching|accountUserId/);
});
test("live checker rejects redirects, foreign origins and internal errors without sending credentials", async () => {
  const { live } = await import("../scripts/security/launch-cutover-check.mjs");
  let calls = 0;
  const respond = async (url, options) => {
    calls++;
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers, undefined);
    return new Response("D1_ERROR", {
      headers: {
        "content-security-policy": "default-src 'self'",
        "x-content-type-options": "nosniff",
        "strict-transport-security": "max-age=123",
        "cache-control": url.endsWith(catalog) ? publicPolicy : "private, no-store",
        "x-tngo-edge": "hit",
        vary: "Cookie, Authorization",
      },
    });
  };
  await assert.rejects(live("https://other.example", respond));
  assert.equal(calls, 0);
  await assert.rejects(live(origin, respond));
  assert.equal(calls, 3);
});
