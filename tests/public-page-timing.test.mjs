import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { NOT_FOUND_PAGE, isDocumentRequest } from "./support/page-recovery-module.mjs";

test("Worker public timing reports foreground revision, edge lookup and render separately on a miss and a hit", async () => {
  let clock = 0;
  const entries = new Map(),
    background = [];
  const db = {
    prepare: () => ({
      first: async () => {
        clock += 17;
        return { version: 1 };
      },
    }),
  };
  const cache = {
    match: async (key) => {
      clock += 3;
      return entries.get(key.url)?.clone();
    },
    put: async (key, res) => entries.set(key.url, res),
  };
  const { default: worker } = await load("worker/index.ts", {
    ...(await load("lib/server/edge-signals.ts")),
    ...(await loadD1Module("lib/domain/access.ts")),
    ...(await load("worker/public-page-cache.ts", await load("app/viewport.ts"))),
    performance: { now: () => clock },
    caches: { default: cache },
    triggersNewsSync: () => false,
    ownerBackup: async () => null,
    isIndexableNewsPath: () => false,
    applySecurityHeaders: () => {},
    NOT_FOUND_PAGE,
    isDocumentRequest,
    withPageRecovery: (_request, next) => next(),
    handleCustomerAuthentication: (_request, _env, next) => next(),
    enforceRouteAccess: async () => null,
    handler: {
      fetch: async () => {
        clock += 9;
        return new Response("page", { headers: { "content-type": "text/html" } });
      },
    },
  });
  async function read(path) {
    const response = await worker.fetch(
      new Request("https://tngo.tv" + path, { headers: { accept: "text/html" } }),
      { DB: db },
      { waitUntil: (p) => background.push(p) },
    );
    await response.text();
    await Promise.all(background.splice(0));
    return response.headers;
  }
  const miss = await read("/brands");
  assert.equal(miss.get("x-tngo-edge"), "miss");
  assert.equal(miss.get("server-timing"), "revision;dur=17.0, edge;dur=3.0, render;dur=9.0");
  const hit = await read("/brands");
  assert.equal(hit.get("x-tngo-edge"), "hit");
  assert.equal(hit.get("server-timing"), "revision;dur=17.0, edge;dur=3.0, render;dur=0.0");
  assert.equal((await read("/api/account/access")).get("server-timing"), null);
});
