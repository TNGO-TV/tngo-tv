import { fixtureLoggerPlugin } from "./support/fixture-logger.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const rows = [];
let grants = 0;
async function route(path) {
  const result = await build({
    entryPoints: [path],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    plugins: [
      fixtureLoggerPlugin,
      {
        name: "isolated-media",
        setup(b) {
          b.onResolve({ filter: /\/db$/ }, () => ({ path: "db", namespace: "fixture" }));
          b.onResolve({ filter: /founding-brand-channels$/ }, () => ({
            path: "brand",
            namespace: "fixture",
          }));
          b.onResolve({ filter: /brand-capabilities$/ }, () => ({
            path: "capabilities",
            namespace: "fixture",
          }));
          b.onResolve({ filter: /mux-playback$/ }, () => ({ path: "mux", namespace: "fixture" }));
          b.onResolve({ filter: /server\/free-viewing$/ }, () => ({
            path: "free",
            namespace: "fixture",
          }));
          b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
            contents:
              a.path === "free"
                ? `export const authorizeFilmPlayback=async()=>({grant:{tier:"member",verified:true,limits:{},headers:new Headers()}});export const playbackResponse=(body,grant)=>Response.json({...body,tier:grant.tier},{headers:{"cache-control":"no-store","content-security-policy":"default-src 'none'","referrer-policy":"no-referrer"}});`
                : a.path === "mux"
                  ? `export const muxPlaybackConfigured=()=>true;export const issueMuxPlayback=async()=>{globalThis.__originalGrant();return 'https://stream.mux.com/test.m3u8?token=a.b.c';};`
                  : a.path === "capabilities"
                    ? `export const getBrandCapabilities=async()=>({plan:'standard',featuredLimit:3,productLimit:3});`
                    : a.path === "brand"
                      ? `export const getVerifiedBrandChannel=async slug=>globalThis.__originalBrand(slug);`
                      : a.path === "db"
                        ? `export const getD1=()=>globalThis.__originalDb;`
                        : ``,
            loader: "js",
          }));
        },
      },
    ],
  });
  return import(
    "data:text/javascript;base64," + Buffer.from(result.outputFiles[0].text).toString("base64")
  );
}
globalThis.__originalBrand = async (slug) => ({
  slug,
  name: "Hardy Rifles",
  officialChannelDisclosure: "Official channel",
});
globalThis.__originalDb = {
  prepare: () => ({
    bind() {
      return this;
    },
    all: async () => ({ results: rows }),
    first: async () => rows[0],
  }),
};
globalThis.__originalGrant = () => grants++;
const catalogue = await route("app/api/v1/channels/[slug]/official-media/route.ts");
const playback = await route("app/api/v1/official-channel-media/[itemId]/playback/route.ts");
const original = {
  id: "official_original",
  sourceFilename: "Factory Tour.mp4",
  sourcePath: "Hardy Rifles/Factory Tour.mp4",
  archiveFilename: "Factory-Tour.mp4",
  archiveSha256: "a".repeat(64),
  mediaKind: "video",
  mimeType: "video/mp4",
  publicTitle: "Factory Tour",
  providerAssetId: "fixture",
  channelSlug: "hardy-rifles",
  playbackStatus: "stream_ready",
  playbackSourceKind: "mux",
  streamAssetReady: 1,
};
test("catalogue excludes renamed marketing copies while retaining original videos and images", async () => {
  rows.splice(
    0,
    rows.length,
    original,
    { ...original, id: "marketing", sourcePath: "Grayboe/THE-TACTICAL-NATION.mp4" },
    {
      ...original,
      id: "renamed",
      archiveSha256: "de4d159171f6543eeb0a3800f0fd70a4c51cd5faac996bd63433c089ff11e0fc",
    },
    {
      ...original,
      id: "image",
      mediaKind: "image",
      mimeType: "image/png",
      sourceFilename: "art.png",
      archiveFilename: "art.png",
    },
  );
  const response = await catalogue.GET(new Request("https://tngo.tv"), {
    params: Promise.resolve({ slug: "hardy-rifles" }),
  });
  const data = await response.json();
  assert.deepEqual(
    data.items.map((r) => r.id),
    ["official_original", "image"],
  );
  assert.equal(data.counts.playableVideos, 1);
});
test("direct playback refuses excluded identity, filename and fingerprint without minting tokens", async () => {
  for (const variant of [
    { id: "official_media_a975388b8c99f66125cc784c" },
    { sourceFilename: "Custom Nation.MOV" },
    { archiveSha256: "0eb5e29ab933df1fa9bd9f3fd12f2ed00756397bff25c9dc7793d6b8e68c59f7" },
  ]) {
    rows.splice(0, rows.length, { ...original, ...variant });
    const response = await playback.GET(new Request("https://tngo.tv"), {
      params: Promise.resolve({ itemId: rows[0].id }),
    });
    assert.equal(response.status, 404);
  }
  assert.equal(grants, 0);
  rows.splice(0, rows.length, original);
  assert.equal(
    (
      await playback.GET(new Request("https://tngo.tv"), {
        params: Promise.resolve({ itemId: original.id }),
      })
    ).status,
    200,
  );
  assert.equal(grants, 1);
});

test("withdrawn brand projection denies listing and playback before signing despite ready media", async () => {
  rows.splice(0, rows.length, original);
  const previous = globalThis.__originalBrand;
  const before = grants;
  globalThis.__originalBrand = async () => null;
  try {
    assert.equal(
      (
        await catalogue.GET(new Request("https://tngo.tv"), {
          params: Promise.resolve({ slug: "hardy-rifles" }),
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await playback.GET(new Request("https://tngo.tv"), {
          params: Promise.resolve({ itemId: original.id }),
        })
      ).status,
      404,
    );
    assert.equal(grants, before);
  } finally {
    globalThis.__originalBrand = previous;
  }
});
