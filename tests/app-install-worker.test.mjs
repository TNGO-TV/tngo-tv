import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
const source = await readFile(
  new URL("../public/sw.js", import.meta.url),
  "utf8",
);
function worker(fetch, cached = new Response("generic offline")) {
  const listeners = {};
  vm.runInNewContext(source, {
    self: {
      location: { origin: "https://tngotv.com" },
      addEventListener: (name, fn) => {
        listeners[name] = fn;
      },
    },
    URL,
    Request,
    Response,
    Set,
    fetch,
    caches: {
      open: async () => ({
        match: async () => cached,
      }),
    },
  });
  return listeners;
}
function intercept(listeners, path, options = {}) {
  let response;
  listeners.fetch({
    request: {
      url: new URL(path, "https://tngotv.com").href,
      method: options.method ?? "GET",
      mode: options.mode ?? "navigate",
      headers: new Headers(options.headers),
    },
    respondWith: (r) => {
      response = r;
    },
  });
  return response;
}
test("private/auth/course/media/query/foreign traffic and all writes bypass worker", () => {
  const listeners = worker(() => {
    throw Error("must not fetch");
  });
  for (const path of [
    "/api/account/access",
    "/account",
    "/academy/library",
    "/sign-in",
    "/sign-up",
    "/studio",
    "/oauth/callback",
    "/watch?token=secret",
    "/hardy/carbon-hunter.mp4",
    "https://other.test/",
    "/api/mobile/v1/library",
  ])
    assert.equal(intercept(listeners, path), undefined, path);
  for (const method of ["POST", "PUT", "PATCH", "DELETE"])
    assert.equal(intercept(listeners, "/", { method }), undefined);
  assert.equal(
    intercept(listeners, "/", { headers: { Authorization: "Bearer secret" } }),
    undefined,
  );
  assert.equal(
    intercept(listeners, "/", { headers: { Range: "bytes=0-" } }),
    undefined,
  );
});
test("offline public navigation falls back without caching response", async () => {
  const listeners = worker(async () => {
    throw Error("offline");
  });
  assert.equal(
    await (await intercept(listeners, "/watch")).text(),
    "generic offline",
  );
});
test("HTTP denial and server errors stay real errors", async () => {
  for (const status of [401, 403, 404, 500, 503]) {
    const listeners = worker(
      async () => new Response("server response", { status }),
    );
    const response = await intercept(listeners, "/watch");
    assert.equal(response.status, status);
    assert.equal(await response.text(), "server response");
  }
});
test("RSC fetch is not navigation and is never cached", () => {
  assert.equal(
    intercept(
      worker(() => {}),
      "/watch",
      { mode: "cors" },
    ),
    undefined,
  );
});
test("activation removes only old TNGO install caches without forcing live clients", async () => {
  const deleted = [];
  let promise;
  const listeners = {};
  vm.runInNewContext(source, {
    self: {
      addEventListener: (name, fn) => {
        listeners[name] = fn;
      },
    },
    Set,
    caches: {
      keys: async () => [
        "other-app-cache",
        "tngo-install-v0",
        "tngo-install-v1",
        "tngo-install-v2-branding-20261008",
      ],
      delete: async (name) => {
        deleted.push(name);
      },
    },
  });
  listeners.activate({
    waitUntil: (p) => {
      promise = p;
    },
  });
  await promise;
  assert.deepEqual(deleted, ["tngo-install-v0", "tngo-install-v1"]);
  assert.equal(listeners.message, undefined);
});

test("evicted static cache falls back to network; missing offline cache returns network error", async () => {
 const online=worker(async()=>new Response("network icon"),null);
 assert.equal(await (await intercept(online,"/icons/install-192.png")).text(),"network icon");
 const offline=worker(async()=>{throw Error("offline");},null);
 assert.equal((await intercept(offline,"/watch")).type,"error");
});
