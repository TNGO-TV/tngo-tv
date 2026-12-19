import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { NOT_FOUND_PAGE, isDocumentRequest } from "./support/page-recovery-module.mjs";

const viewport = await load("app/viewport.ts");
const access = await loadD1Module("lib/domain/access.ts");
const pages = await load("worker/public-page-cache.ts", viewport);
const watch = await load("worker/watch-cache.ts", viewport);

test("the Worker separates visitor and signed-in HTML, Flight and filtered Watch across builds and paywall settings", async () => {
  const entries = new Map();
  let reads = 0,
    writes = 0;
  const cache = {
    match: async (key) => {
      reads++;
      return entries.get(key.url)?.clone();
    },
    put: async (key, value) => {
      writes++;
      entries.set(key.url, value);
    },
  };
  const db = { prepare: () => ({ first: async () => ({ version: 1 }) }) };
  async function reader(build, enforced) {
    const { default: worker } = await load("worker/index.ts", {
      ...(await load("lib/server/edge-signals.ts")),
      ...pages,
      ...watch,
      ...access,
      PAYWALL_ENFORCED: enforced,
      __TNGO_BRANDS_BUILD__: build,
      caches: { default: cache },
      triggersNewsSync: () => false,
      enforceRouteAccess: async () => null,
      ownerBackup: async () => null,
      applySecurityHeaders: () => {},
      isIndexableNewsPath: () => false,
      NOT_FOUND_PAGE,
      isDocumentRequest,
      withPageRecovery: (_, render) => render(),
      handleCustomerAuthentication: (_, _env, render) => render(),
      handler: {
        fetch: async (request) =>
          new Response(
            request.headers.has("cookie") || request.headers.has("authorization")
              ? "member"
              : build,
            {
              headers: {
                "content-type": request.headers.has("rsc") ? "text/x-component" : "text/html",
              },
            },
          ),
      },
    });
    return async (path, credentials = {}) => {
      const pending = [];
      const headers = { accept: "text/html", ...credentials };
      if (path.includes(".rsc")) headers.rsc = "1";
      const response = await worker.fetch(
        new Request("https://tngo.tv" + path, { headers }),
        { DB: db },
        { waitUntil: (p) => pending.push(p) },
      );
      await Promise.all(pending);
      return { body: await response.text(), policy: response.headers.get("cache-control") };
    };
  }
  const before = await reader("before", false),
    after = await reader("after", false);
  const enforced = await reader("before", true);
  for (const path of ["/brands", "/watch", "/watch?tab=films", "/shop.rsc?_rsc=abc"]) {
    for (const credentials of [
      { cookie: "__session_abc=value" },
      { authorization: "Bearer value" },
    ]) {
      const mark = [reads, writes];
      assert.deepEqual(await before(path, credentials), {
        body: "member",
        policy: "private, no-store",
      });
      assert.deepEqual([reads, writes], mark);
      assert.equal((await before(path)).body, "before");
      const warm = [reads, writes];
      assert.deepEqual(await before(path, credentials), {
        body: "member",
        policy: "private, no-store",
      });
      assert.deepEqual([reads, writes], warm);
    }
    assert.equal((await after(path)).body, "after");
    const warm = [reads, writes];
    const response = await enforced(path);
    if (path === "/brands") {
      assert.ok(reads > warm[0]);
      assert.equal(writes, warm[1]);
    } else if (path.startsWith("/watch") || path.startsWith("/shop")) {
      // Free tier & public storefront: Watch and Shop are public pages for visitors too,
      // with the same cache policy they have while the paywall is off.
      assert.equal(response.body, "before");
      assert.equal(response.policy, (await before(path)).policy);
    } else {
      assert.equal(response.policy, "private, no-store");
      assert.deepEqual([reads, writes], warm);
    }
  }
  // The exact public Social landing never shares a cache entry; member responses stay private.
  for (const path of ["/social", "/social.rsc?_rsc=public"]) {
    const mark = [reads, writes];
    assert.equal((await enforced(path)).body, "before");
    assert.deepEqual([reads, writes], mark);
    for (const credentials of [
      { cookie: "__session_abc=value" },
      { authorization: "Bearer value" },
    ]) {
      assert.deepEqual(await enforced(path, credentials), {
        body: "member",
        policy: "private, no-store",
      });
      assert.deepEqual([reads, writes], mark);
    }
  }
  for (const path of ["/social/messages", "/account/community", "/academy/library.rsc?_rsc=a"]) {
    const mark = [reads, writes];
    assert.equal((await enforced(path)).policy, "private, no-store");
    assert.deepEqual([reads, writes], mark);
  }
});
