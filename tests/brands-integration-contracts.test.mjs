import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { NOT_FOUND_PAGE, isDocumentRequest } from "./support/page-recovery-module.mjs";

test("Worker preserves both publication caches and the authentication/recovery renderer", async () => {
  const watch = await load("worker/watch-cache.ts");
  const publicPages = await load("worker/public-page-cache.ts", await load("app/viewport.ts"));
  const entries = new Map(),
    pending = [],
    rendered = [],
    authenticated = [],
    recovered = [];
  let revision = 1,
    reads = 0,
    writes = 0;
  const cache = {
    match: async (key) => {
      reads++;
      return entries.get(key.url)?.clone();
    },
    put: async (key, response) => {
      writes++;
      entries.set(key.url, response);
    },
  };
  const db = {
    prepare: (sql) => ({ sql, first: async () => ({ version: revision }) }),
    batch: async () => [{ success: true, results: [{ revision }] }],
  };
  const priorCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: cache } });
  try {
    const { default: worker } = await load("worker/index.ts", {
      ...(await load("lib/server/edge-signals.ts")),
      ...(await loadD1Module("lib/domain/access.ts")),
      ...watch,
      ...publicPages,
      applySecurityHeaders: (headers) => headers.set("x-fixture-security", "applied"),
      legacyWebsiteRedirect: () => null,
      ownerBackup: async () => null,
      triggersNewsSync: () => false,
      isIndexableNewsPath: () => false,
      NOT_FOUND_PAGE,
      isDocumentRequest,
      withPageRecovery: (request, render) => {
        recovered.push(request.url);
        return render();
      },
      handleCustomerAuthentication: (request, _env, render) => {
        authenticated.push(request.url);
        return render();
      },
      enforceRouteAccess: async () => null,
      handler: {
        fetch: async (request) => {
          rendered.push(request.url);
          return new Response(`render ${rendered.length}`, {
            headers: { "content-type": "text/html" },
          });
        },
      },
    });
    const run = async (path, headers = {}) => {
      const response = await worker.fetch(
        new Request(`https://fixture.test${path}`, {
          headers: { accept: "text/html", ...headers },
        }),
        { DB: db },
        { waitUntil: (p) => pending.push(p) },
      );
      await Promise.all(pending.splice(0));
      assert.equal(response.headers.get("x-fixture-security"), "applied");
      return response.text();
    };
    for (const path of ["/watch", "/brands", "/brands/pof-usa"]) {
      const before = rendered.length;
      const first = await run(path);
      assert.equal(await run(path), first);
      assert.equal(rendered.length, before + 1, `${path} uses its own cache`);
      revision++;
      assert.notEqual(await run(path), first, `${path} invalidates on publication revision`);
      for (const headers of [
        { cookie: "fixture" },
        { authorization: "Bearer fixture" },
        { rsc: "1" },
      ]) {
        const count = rendered.length;
        const prior = [reads, writes];
        const one = await run(path, headers);
        const two = await run(path, headers);
        assert.notEqual(one, two, `${path} never replays private markup`);
        assert.equal(
          rendered.length,
          count + 2,
          `${path} bypasses ambiguous cookies, credentials and RSC`,
        );
        assert.deepEqual([reads, writes], prior, `${path} must not access the public cache`);
      }
    }
    const home = rendered.length;
    assert.equal(await run("/"), await run("/"));
    assert.equal(rendered.length, home + 1, "/ is served from the public edge copy");
    await run("/", { rsc: "1" });
    assert.equal(rendered.length, home + 2, "RSC requests render");
    assert.deepEqual(authenticated, rendered);
    assert.deepEqual(recovered, rendered);
    assert.ok([...entries.keys()].some((url) => url.includes("__watch_revision")));
    assert.ok([...entries.keys()].some((url) => url.includes("__brand_revision")));
    delete globalThis.caches;
    const before = rendered.length;
    await run("/watch");
    await run("/brands");
    assert.equal(rendered.length, before + 2, "missing edge cache keeps the ordinary renderer");
  } finally {
    if (priorCaches) Object.defineProperty(globalThis, "caches", priorCaches);
    else delete globalThis.caches;
  }
});

test("shared Flare endpoint retains Brands w and Watch width derivatives and publication checks", async () => {
  const transforms = [],
    outputs = [];
  let published = true,
    reads = 0;
  const env = {
    IMAGES: {
      input: () => ({
        transform: (options) => {
          transforms.push(options);
          return {
            output: async (options) => {
              outputs.push(options);
              return { response: () => new Response("fixture bytes") };
            },
          };
        },
      }),
    },
  };
  const domain = await load("lib/domain/brand-presentation.ts");
  const images = await load("lib/server/watch-image.ts", { env });
  const { GET } = await load("app/api/v1/channels/[slug]/flares/[flareId]/image/route.ts", {
    ...domain,
    ...images,
    env,
    flareImage: async () => (published ? { imageKey: "fixture" } : null),
    getMediaBucket: () => ({
      get: async () => {
        reads++;
        return { body: new ReadableStream(), httpMetadata: { contentType: "image/jpeg" } };
      },
    }),
  });
  const context = {
    params: Promise.resolve({ slug: "pof-usa", flareId: "flare_" + "a".repeat(32) }),
  };
  const run = (query) =>
    GET(
      new Request("https://fixture.test/image" + query, {
        headers: { accept: "image/avif,image/webp" },
      }),
      context,
    );
  const brand = await run("?w=640");
  assert.equal(brand.headers.get("content-type"), "image/webp");
  assert.deepEqual(transforms.pop(), { width: 640, fit: "scale-down" });
  assert.deepEqual(outputs.pop(), { format: "image/webp", quality: 82 });
  const watch = await run("?width=800");
  assert.equal(watch.headers.get("content-type"), "image/avif");
  assert.deepEqual(transforms.pop(), { width: 800 });
  assert.deepEqual(outputs.pop(), { format: "image/avif", quality: 85 });
  const beforeInvalid = reads;
  assert.equal((await run("?w=123")).status, 400);
  assert.equal(reads, beforeInvalid);
  published = false;
  for (const query of ["?w=640", "?width=800"]) assert.equal((await run(query)).status, 404);
  assert.equal(reads, beforeInvalid, "withdrawn media never reaches storage for either caller");
});
test("withdrawn Flare photos and other static keys never reach private storage", async () => {
  let key = "static:/brands/pof/flares/pof-welcome.webp",
    reads = 0;
  const { GET } = await load("app/api/v1/channels/[slug]/flares/[flareId]/image/route.ts", {
    ...(await load("lib/domain/brand-presentation.ts")),
    ...(await load("lib/server/watch-image.ts", { env: {} })),
    env: {},
    flareImage: async () => ({ imageKey: key }),
    getMediaBucket: () => ({
      get: async () => {
        reads++;
        return null;
      },
    }),
  });
  const context = {
    params: Promise.resolve({ slug: "pof-usa", flareId: "flare_" + "b".repeat(32) }),
  };
  for (const query of ["", "?w=640"]) {
    const response = await GET(new Request("https://fixture.test/image" + query), context);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("location"), null);
  }
  for (key of [
    "static:/brands/archon/flares/archon-welcome.webp",
    "static:/brands/pof/media/x.webp",
    "static:/../secrets.webp",
    "static:/brands/other/flares/x.webp",
  ]) {
    const response = await GET(new Request("https://fixture.test/image"), context);
    assert.equal(response.status, 404, key);
    assert.equal(response.headers.get("location"), null);
  }
  assert.equal(reads, 0, "static keys never reach the private bucket");
  const { statSync } = await import("node:fs");
  assert.throws(() => statSync("public/brands/pof/flares/pof-welcome.webp"), { code: "ENOENT" });
  for (const brand of ["archon", "hardy", "grayboe"]) {
    assert.throws(() => statSync(`public/brands/${brand}/flares/${brand}-welcome.webp`), {
      code: "ENOENT",
    });
  }
});
