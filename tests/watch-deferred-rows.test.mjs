import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const film = { id: "film", thumbnailPath: "/poster?v=1" };
const story = { id: "story", shortForm: true, thumbnailPath: "/story-poster?v=1" };
async function catalogue({
  films = [film],
  stories = [story],
  creatorFilms = [],
  failStories = false,
  imageKey = "flares/approved-channel/flare.jpg",
} = {}) {
  let flareQueries = 0;
  const { packagedImageSet, staticFlarePath } = await load("lib/domain/brand-presentation.ts");
  const { publicFlareImage } = await load("lib/server/brand-flares.ts", {
    getD1: () => null,
    sha256Hex: async () => "",
    isVettedBusiness: () => false,
    packagedImageSet,
    staticFlarePath,
  });
  const catalogueModule = await load("lib/server/watch-catalogue.ts", {
    publicFlareImage,
    listPublicWatchFilms: async () => films,
    listPublicCreatorWatchFilms: async () => creatorFilms,
    getPublicFlaresPage: async () => {
      if (failStories) throw Error("Unavailable");
      return { items: stories };
    },
    getD1: () => ({
      prepare: () => ({
        bind: () => ({
          all: async () => {
            flareQueries++;
            return {
              results: [
                {
                  id: "flare",
                  body: "Published Flare",
                  alt: "",
                  slug: "approved-channel",
                  name: "Approved channel",
                  kind: "manufacturer",
                  createdAt: "2026-10-23",
                  imageKey,
                },
              ],
            };
          },
        }),
      }),
    }),
  });
  return { module: catalogueModule, queries: () => flareQueries };
}
test("the third populated row is not queried or returned during the initial catalogue request", async () => {
  const f = await catalogue();
  const result = await f.module.watchCatalogue("approved-channel");
  assert.equal(f.queries(), 0);
  assert.equal(result.deferFlares, true);
  assert.deepEqual(result.flares, []);
  assert.equal(result.films.length, 1);
  assert.equal(result.stories.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /Published Flare/);
});
test("empty, unrenderable, failed and out-of-range earlier rows allow Flares into the first two SSR rows", async () => {
  for (const [options, selection] of [
    [{ films: [] }, {}],
    [{ stories: [] }, {}],
    [{ films: [{ id: "no-poster" }] }, {}],
    [{ failStories: true }, {}],
    [{}, { tab: "films", page: 2 }],
  ]) {
    const f = await catalogue(options);
    const result = await f.module.watchCatalogue(null, selection);
    assert.equal(f.queries(), 1);
    assert.equal(result.deferFlares, false);
    assert.equal(result.flares.length, 1);
    assert.equal(result.failed, Boolean(options.failStories));
  }
});
test("creator films and selected nonempty later video pages count toward the two SSR rows", async () => {
  const f = await catalogue({
    films: [],
    creatorFilms: Array.from({ length: 13 }, (_, i) => ({ ...film, id: String(i) })),
  });
  const result = await f.module.watchCatalogue(null, { tab: "films", page: 2 });
  assert.equal(result.deferFlares, true);
  assert.equal(f.queries(), 0);
});
test("deferred endpoint preserves channel, caps rows at twelve, and checks current data on every request", async () => {
  const calls = [];
  let items = Array.from({ length: 24 }, (_, i) => ({ id: String(i), kind: "flare" }));
  const { GET } = await load("app/api/v1/watch/flares/route.ts", {
    watchFlares: async (channel) => {
      calls.push(channel);
      return items;
    },
  });
  const first = await GET(
    new Request("https://tngo.tv/api/v1/watch/flares?channel=approved-channel&page=1"),
  );
  assert.equal(first.headers.get("cache-control"), "no-store");
  const data = await first.json();
  assert.equal(data.items.length, 12);
  assert.equal(data.more, "/watch?channel=approved-channel&tab=flares&page=2#watch-flares");
  const second = await (
    await GET(new Request("https://tngo.tv/api/v1/watch/flares?channel=approved-channel&page=2"))
  ).json();
  assert.equal(second.items[0].id, "12");
  assert.equal(second.items.length, 12);
  assert.equal(second.more, null);
  items = [];
  assert.deepEqual(
    (
      await (
        await GET(new Request("https://tngo.tv/api/v1/watch/flares?channel=approved-channel"))
      ).json()
    ).items,
    [],
  );
  assert.deepEqual(calls, ["approved-channel", "approved-channel", "approved-channel"]);
});
test("invalid deferred queries do not read data and outages produce a retryable response", async () => {
  let calls = 0;
  const { GET } = await load("app/api/v1/watch/flares/route.ts", {
    watchFlares: async () => {
      calls++;
      throw Error("Unavailable");
    },
  });
  for (const query of [
    "channel=invalid/channel",
    "channel=a&channel=b",
    "channel=",
    "page=0",
    "page=1.5",
    "page=5",
    "page=1&page=2",
    "unknown=1",
    `channel=${"a".repeat(101)}`,
  ]) {
    assert.equal(
      (await GET(new Request("https://tngo.tv/api/v1/watch/flares?" + query))).status,
      400,
    );
  }
  assert.equal(calls, 0);
  const response = await GET(new Request("https://tngo.tv/api/v1/watch/flares?page=1"));
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(calls, 1);
});

test("a packaged welcome Flare is drawn from its own file with smaller copies; others from the image route", async () => {
  const packaged = await catalogue({ imageKey: "static:/brands/pof/flares/pof-welcome.webp" });
  const [welcome] = await packaged.module.watchFlares(null);
  assert.equal(welcome.image, "/brands/pof/flares/pof-welcome.webp");
  assert.equal(
    welcome.srcSet,
    "/brands/pof/flares/pof-welcome-384.webp 384w, /brands/pof/flares/pof-welcome-640.webp 640w, /brands/pof/flares/pof-welcome-1080.webp 1080w, /brands/pof/flares/pof-welcome.webp 1440w",
  );
  assert.equal(welcome.responsive, undefined);
  const [uploaded] = await (await catalogue()).module.watchFlares(null);
  assert.equal(uploaded.image, "/api/v1/channels/approved-channel/flares/flare/image?v=2026-10-23");
  assert.equal(uploaded.srcSet, undefined);
  assert.equal(uploaded.responsive, true);
});
