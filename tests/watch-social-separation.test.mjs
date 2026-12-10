import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const read = (file) => readFile(new URL("../" + file, import.meta.url), "utf8");

// Owner rule (9 Dec 2026): Watch is films and video only; Social is Flares, Stories and posts.

test("Watch lists only long-form films: no Flares, no short-form Stories", async () => {
  const film = { id: "film", thumbnailPath: "/poster?v=1", shortForm: false };
  const clip = { id: "clip", thumbnailPath: "/clip?v=1", shortForm: true };
  const { watchCatalogue } = await load("lib/server/watch-catalogue.ts", {
    listPublicWatchFilms: async () => [film, clip],
    listPublicCreatorWatchFilms: async () => [{ ...film, id: "creator-film" }],
    getCustomerContext: () => null,
    getWatchFeaturedMediaId: async () => null,
    listFollowedChannelSlugs: async () => [],
    listAcademyFreeVideos: async () => [],
  });
  const result = await watchCatalogue(null);
  assert.deepEqual(
    result.films.map((item) => item.id),
    ["film", "creator-film"],
  );
  assert.deepEqual(Object.keys(result).sort(), [
    "academyFreeVideos",
    "channelSlug",
    "failed",
    "featuredMediaId",
    "films",
    "followedSlugs",
  ]);
  const page = await read("app/watch/page.tsx");
  assert.doesNotMatch(page, /Flare|Stories|tab=/);
  assert.doesNotMatch(await read("app/watch/watch-ui.tsx"), /flare|kind: "story"/);
});

test("brand Flares join the Social feed at TNGO's exact 4:5 size, newest first", async () => {
  let sql = "",
    bound = [];
  const { listBrandFeedFlares, mergeFeed } = await load("lib/server/brand-social.ts", {
    flareImagePath: (slug, id) => `/api/v1/channels/${slug}/flares/${id}/image`,
    getPublicFlaresPage: async () => ({ items: [] }),
    getD1: () => ({
      prepare: (text) => {
        sql = text;
        return {
          bind: (...values) => {
            bound = values;
            return {
              all: async () => ({
                results: [
                  {
                    id: "flare_b",
                    body: "Brand words",
                    alt: "A rifle",
                    slug: "pof-usa",
                    name: "POF USA",
                    kind: "manufacturer",
                    createdAt: "2026-12-08T20:12:46.596Z",
                  },
                ],
              }),
            };
          },
        };
      },
    }),
  });
  const [brand] = await listBrandFeedFlares({ before: "2026-12-09", beforeId: "x" });
  assert.match(sql, /f\.image_width \* 5 = f\.image_height \* 4/);
  assert.match(sql, /c\.verification_status='verified'/);
  assert.match(sql, /f\.status='live'/);
  assert.deepEqual(bound, ["2026-12-09", "2026-12-09", "2026-12-09", "x"]);
  assert.equal(brand.source, "brand");
  assert.equal(brand.channel.href, "/brands/pof-usa");
  assert.equal(brand.href, "/brands/pof-usa#flare-flare_b");
  assert.match(brand.image.src, /^\/api\/v1\/channels\/pof-usa\/flares\/flare_b\/image\?v=/);
  const member = { id: "member", created_at: "2026-12-09T01:00:00.000Z" };
  const older = { id: "old", created_at: "2026-12-01T00:00:00.000Z" };
  assert.deepEqual(
    mergeFeed([member, older], [brand]).map((item) => item.id),
    ["member", "flare_b", "old"],
  );
  assert.equal(mergeFeed(Array(30).fill(member), [brand]).length, 24);
});

test("official short-form clips become channel Stories in Social", async () => {
  const { listBrandStories } = await load("lib/server/brand-social.ts", {
    flareImagePath: () => "",
    getD1: () => null,
    getPublicFlaresPage: async () => ({
      items: [
        {
          id: "clip",
          title: "Ready from the pack",
          channelName: "KelTec",
          thumbnailPath: "/api/v1/watch/clip/thumbnail?v=1",
          shortForm: true,
        },
        { id: "no-poster", title: "", channelName: "KelTec", shortForm: true },
      ],
    }),
  });
  assert.deepEqual(await listBrandStories(), [
    {
      id: "clip",
      name: "KelTec",
      caption: "Ready from the pack",
      poster: "/api/v1/watch/clip/thumbnail?v=1",
      href: "/watch/films/clip",
    },
  ]);
});

test("Social profiles show Flares and Stories only: films stay in Watch", async () => {
  const { socialProfileMedia } = await load("lib/server/social-profiles.ts", {
    getD1: () => null,
    socialProfile: async (_viewer, target) => ({ id: target, type: "brand", channel_slug: "pof" }),
    visibleProfile: "",
    textValue: (v) => v,
    opaqueId: (v) => v,
    SocialError: class extends Error {},
    listSocialStories: async () => [{ id: "story" }],
  });
  assert.deepEqual(await socialProfileMedia("me", "them", "stories"), {
    items: [],
    stories: [{ id: "story" }],
  });
  await assert.rejects(() => socialProfileMedia("me", "them", "films"));
  const pages = await read("app/social/social-pages.tsx");
  assert.doesNotMatch(pages, /\["films", "Films"\]|No films yet/);
});

test("Social and Watch links point each format at its own home", async () => {
  const home = await read("app/homepage-view.tsx");
  assert.match(home, /title: "Flares",[^}]*href: "\/social",/);
  assert.match(home, /title: "Stories",[^}]*href: "\/social\/stories",/);
  assert.doesNotMatch(home, /watch\?tab=|watch\/short-form/);
  const creators = await read("app/creators/page.tsx");
  assert.doesNotMatch(creators, /watch\?tab=|watch\/short-form/);
  assert.doesNotMatch(await read("app/watch/story-viewer.tsx"), /watch\?tab=/);
});
