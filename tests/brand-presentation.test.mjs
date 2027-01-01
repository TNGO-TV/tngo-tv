import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";
const domain = await load("lib/domain/brand-presentation.ts");
test("only exact media shapes reach public presentation", () => {
  for (const [w, h, shape] of [
    [1920, 1080, "film"],
    [1080, 1920, "story"],
    [1080, 1350, "flare"],
    [3840, 2160, "film"],
    [2160, 3840, "story"],
    [2160, 2700, "flare"],
    [1440, 1800, "flare"],
  ])
    assert.equal(domain.exactMediaShape(w, h, shape), true);
  for (const [w, h, shape] of [
    [1350, 1688, "flare"],
    [960, 540, "film"],
    [1921, 1080, "film"],
  ])
    assert.equal(domain.exactMediaShape(w, h, shape), false);
  for (const [w, h, shape] of [
    [676, 1280, "story"],
    [1080, 1080, "flare"],
    [0, 0, "film"],
    [NaN, 1080, "film"],
  ])
    assert.equal(domain.exactMediaShape(w, h, shape), false);
});
test("video cards show their running time so a Story never reads as a photo", () => {
  assert.equal(domain.videoDuration(17600), "0:18");
  assert.equal(domain.videoDuration(125000), "2:05");
  assert.equal(domain.videoDuration(3729000), "1:02:09");
  assert.equal(domain.videoDuration(400), "0:01");
  for (const v of [0, undefined, null, NaN, -5]) assert.equal(domain.videoDuration(v), null);
});
test("presentation intersects publication authority with owned, ready metadata", async () => {
  const item = (id) => ({
    id,
    title: "Carbon Hunter",
    showOnChannel: true,
    shortForm: false,
    playbackStatus: "ready",
    watchPagePath: "/watch/" + id,
    playbackEndpoint: "/play/" + id,
  });
  const metadata = [
    {
      id: "approved",
      playbackId: "valid",
      width: 1920,
      height: 1080,
      durationMs: 180000,
      version: "1",
    },
    { id: "wrong-shape", playbackId: "bad", width: 1080, height: 1080 },
    { id: "hidden", width: 1920, height: 1080 },
    { id: "accuracy", width: 1920, height: 1080 },
  ];
  const deps = {
    ...domain,
    officialMedia: async () =>
      Response.json({
        items: [
          item("approved"),
          item("wrong-shape"),
          { ...item("hidden"), showOnChannel: false },
          { ...item("accuracy"), title: "Accuracy test: Type B" },
          item("missing"),
        ],
      }),
    getD1: () => ({
      prepare: (sql) => {
        assert.match(sql, /mux_asset_id=a.provider_asset_id/);
        assert.match(sql, /dims.provider_asset_id=a.provider_asset_id/);
        return { bind: () => ({ all: async () => ({ results: metadata }) }) };
      },
    }),
  };
  const { getBrandMedia } = await load("lib/server/brand-presentation.ts", deps);
  const result = await getBrandMedia("hardy-rifles");
  assert.deepEqual(
    result.tiles.map((x) => x.id),
    ["approved", "accuracy"],
  );
  assert.equal(result.tiles[1].title, "Accuracy test: Type B");
  assert.equal(result.stills[0].time, 45);
  assert.match(result.tiles[0].srcSet, /2560w/);
  assert.equal(result.tiles[0].durationMs, 180000);
  // A film's reviewed card artwork, when chosen, is its tile image instead of the opening still.
  const withArt = {
    ...deps,
    officialMedia: async () =>
      Response.json({
        items: [{ ...item("approved"), cardArtworkPath: "/brands/hardy/media/card.webp" }],
      }),
  };
  const art = await (
    await load("lib/server/brand-presentation.ts", withArt)
  ).getBrandMedia("hardy-rifles");
  assert.equal(art.tiles[0].image, "/brands/hardy/media/card.webp");
  assert.equal(art.tiles[0].srcSet, undefined);
});
test("thumbnail route rejects withdrawn/stale assets and missing signing configuration", async () => {
  let still = null;
  const { GET } = await load("app/api/v1/brand-still/[slug]/route.ts", {
    ...domain,
    resolveBrandStill: async () => still,
    muxSigningKey: () => null,
  });
  const get = (query) =>
    GET(new Request("https://tngo.local/api/v1/brand-still/hardy-rifles" + query), {
      params: Promise.resolve({ slug: "hardy-rifles" }),
    });
  assert.equal((await get("?width=123")).status, 400);
  assert.equal((await get("")).status, 404);
  still = { version: "current" };
  assert.equal((await get("?v=old")).status, 404);
  const unavailable = await get("?v=current");
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("cache-control"), "no-store");
});
test("follow preferences require authentication, same origin, and isolate accounts", async () => {
  const f = await studiosFixture();
  let user = null;
  try {
    const { GET, PUT, DELETE } = await f.route("app/api/account/brands/[slug]/follow/route.ts", {
      getCustomerContext: () => (user ? { user } : null),
    });
    const context = { params: Promise.resolve({ slug: "pof-usa" }) };
    const request = (method) =>
      new Request("https://tngo.local/api/account/brands/pof-usa/follow", {
        method,
        headers: { origin: "https://tngo.local" },
      });
    assert.equal((await GET(request("GET"), context)).status, 401);
    user = { accountUserId: "trigger:user_a" };
    assert.equal(
      (
        await PUT(
          new Request(request("PUT"), { headers: { origin: "https://evil.invalid" } }),
          context,
        )
      ).status,
      403,
    );
    assert.deepEqual(await (await PUT(request("PUT"), context)).json(), { following: true });
    assert.deepEqual(await (await PUT(request("PUT"), context)).json(), { following: true });
    user = { accountUserId: "trigger:user_b" };
    assert.deepEqual(await (await GET(request("GET"), context)).json(), { following: false });
    await DELETE(request("DELETE"), context);
    user = { accountUserId: "trigger:user_a" };
    assert.deepEqual(await (await GET(request("GET"), context)).json(), { following: true });
    assert.deepEqual(await (await DELETE(request("DELETE"), context)).json(), { following: false });
  } finally {
    f.close();
  }
});

test("Flare derivatives keep the whole source and recheck takedowns before reading bytes", async () => {
  let live = true,
    reads = 0,
    transform,
    output;
  const { GET } = await load("app/api/v1/channels/[slug]/flares/[flareId]/image/route.ts", {
    ...domain,
    flareImage: async () => (live ? { imageKey: "approved" } : null),
    getMediaBucket: () => ({
      get: async () => {
        reads++;
        return { body: new ReadableStream(), httpMetadata: { contentType: "image/jpeg" } };
      },
    }),
    env: {
      IMAGES: {
        input: () => ({
          transform: (options) => {
            transform = options;
            return {
              output: async (options) => {
                output = options;
                return { response: () => new Response("image") };
              },
            };
          },
        }),
      },
    },
  });
  const request = new Request("https://tngo.local/image?w=640"),
    context = { params: Promise.resolve({ slug: "pof-usa", flareId: "flare_" + "a".repeat(32) }) };
  const image = await GET(request, context);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/webp");
  assert.deepEqual(transform, { width: 640, fit: "scale-down" });
  assert.equal(output.format, "image/webp");
  live = false;
  assert.equal((await GET(request, context)).status, 404);
  assert.equal(reads, 1);
});

test("published replacement and new-brand logos use responsive versioned artwork, with no brand allowlist", () => {
  for (const slug of ["pof-usa", "new-signed-brand"])
    for (const slot of ["logo_on_dark", "logo_on_light", "compact_mark"]) {
      const path = `/api/v1/brand-artwork/${slug}/${slot}?v=approved%3A7`;
      const image = domain.optimizedBrandLogo(path);
      assert.equal(image.src, path + "&w=240");
      assert.deepEqual(
        image.srcSet.split(", "),
        [96, 160, 240, 480, 720].map((w) => `${path}&w=${w} ${w}w`),
      );
      assert.notEqual(domain.optimizedBrandLogo(path.replace("%3A7", "%3A8")).src, image.src);
    }
  assert.equal(domain.optimizedBrandLogo("https://outside.invalid/logo.png").srcSet, undefined);
});
test("logo derivatives recheck approval, version and retained bytes before using the existing image binding", async () => {
  const bytes = Buffer.from("test-image-bytes");
  let asset = {
    channelId: "owned",
    storageKey: "private/logo",
    mimeType: "image/png",
    byteSize: bytes.length,
    sha256: "a".repeat(64),
    version: "approved:7",
  };
  let reads = 0,
    transforms = 0,
    integrity = true;
  const binding = {
    input: (stream) => ({
      transform: (options) => {
        transforms++;
        assert.deepEqual(options, { width: 240, fit: "scale-down" });
        return {
          output: async (options) => {
            assert.deepEqual(options, { format: "image/webp", quality: 90 });
            assert.deepEqual(Buffer.from(await new Response(stream).arrayBuffer()), bytes);
            return {
              response: () => new Response(bytes, { headers: { "content-type": "image/webp" } }),
            };
          },
        };
      },
    }),
  };
  const env = { IMAGES: binding };
  const { GET } = await load("app/api/v1/brand-artwork/[slug]/[slot]/route.ts", {
    ...domain,
    env,
    getPublishedBrandArtwork: async () => asset,
    getMediaBucket: () => ({}),
    readRetainedImage: async (_bucket, identity) => {
      reads++;
      assert.equal(identity.metadata.channel, "owned");
      assert.equal(identity.sha256, asset.sha256);
      if (!integrity) throw Error("integrity");
      return { bytes, size: bytes.length, httpEtag: '"original"' };
    },
  });
  const get = (query = "?v=approved%3A7&w=240", slot = "logo_on_dark") =>
    GET(new Request("https://tngo.local/artwork" + query), {
      params: Promise.resolve({ slug: "new-signed-brand", slot }),
    });
  const response = await get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/webp");
  assert.equal(response.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  assert.match(response.headers.get("etag"), /-webp-240-90/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  for (const query of ["?w=0", "?w=123", "?w=NaN", "?w=", "?v=old&w=240"])
    assert.ok([400, 404].includes((await get(query)).status));
  assert.equal((await get("?w=240", "channel_hero")).status, 400);
  assert.equal(reads, 1);
  integrity = false;
  assert.equal((await get()).status, 503);
  assert.equal(transforms, 1);
  integrity = true;
  env.IMAGES = undefined;
  const original = await get();
  assert.equal(original.status, 200);
  assert.equal(original.headers.get("content-type"), "image/png");
  assert.equal(original.headers.get("cache-control"), "no-store");
  env.IMAGES = {
    input: () => {
      throw Error("provider unavailable");
    },
  };
  assert.equal((await get()).status, 503);
  env.IMAGES = binding;
  asset = { ...asset, version: "approved:8", sha256: "b".repeat(64) };
  assert.equal((await get()).status, 404);
  const replacement = await get("?v=approved%3A8&w=240");
  assert.equal(replacement.status, 200);
  assert.notEqual(replacement.headers.get("etag"), response.headers.get("etag"));
  const before = reads;
  asset = null;
  assert.equal((await get("?w=240")).status, 404);
  assert.equal(reads, before);
});
