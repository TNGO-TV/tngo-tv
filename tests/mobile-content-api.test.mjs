import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { mobileBrandRows } from "../lib/domain/mobile-catalogue.ts";
import { load } from "./helpers/studios-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

const { publicHomeMedia } = await loadD1Module("lib/domain/public-home-api.ts");
const { mobileArticle } = await loadD1Module("lib/domain/mobile-article.ts");
const apiError = (error, message, status) => Response.json({ error, message }, { status });

const slot = (image) => ({
  slot: "live-broadcast-trailer",
  muxPlaybackId: null,
  image,
  width: 1920,
  height: 1080,
  title: "Trailer",
  alt: "",
  href: "/shooting-sports",
  published: 1,
});

test("phones get the trailer's picture apart from its video", () => {
  const file = "/broadcast-media/tngo-prs-teaser-berger-v5-16x9-1080p.mp4";
  const [trailer] = publicHomeMedia([slot(file)]);
  assert.equal(trailer.video, file);
  assert.equal(trailer.image, "/homepage/live-broadcast-trailer-poster.webp");
  assert.ok(existsSync(new URL("../public" + trailer.image, import.meta.url)));
  const [replacement] = publicHomeMedia([slot("/broadcast-media/another.mp4")]);
  assert.equal(replacement.video, "/broadcast-media/another.mp4");
  assert.equal(replacement.image, null, "a new trailer never shows the old trailer's picture");
  const [picture] = publicHomeMedia([slot("/homepage/hero.webp")]);
  assert.equal(picture.image, "/homepage/hero.webp");
  assert.ok(!("video" in picture));
});

const item = (id, extra = {}) => ({
  id,
  title: "Film " + id,
  description: "",
  mediaKind: "video",
  orientation: "landscape",
  shortForm: false,
  playbackStatus: "ready",
  playbackKind: "stream_hls",
  cardArtworkPath: "/channel.webp",
  watchPagePath: `/watch/films/${id}`,
  ...extra,
});

test("a film shows its own picture and falls back to the channel's artwork", () => {
  const { films } = mobileBrandRows(
    [item("one"), item("two")],
    new Map([["one", "/api/v1/watch/one/thumbnail?v=a&f=q&width=800"]]),
  );
  assert.deepEqual(
    films.map((film) => film.artworkPath),
    ["/api/v1/watch/one/thumbnail?v=a&f=q&width=800", "/channel.webp"],
  );
});

const creatorFilm = (id, shortForm = false) => ({
  id,
  title: "Creator " + id,
  description: "",
  shortForm,
  channelSlug: "range-crew",
  channelName: "Range Crew",
  artworkPath: "/hero.webp",
  thumbnailPath: `/api/v1/watch/${id}/thumbnail?v=k&f=q`,
});
const creatorFilms = [creatorFilm("c1"), creatorFilm("c2"), creatorFilm("s1", true)];

async function catalogue(overrides = {}) {
  const reads = [];
  const service = await load("lib/server/mobile-catalogue.ts", {
    ...(await loadD1Module("lib/domain/mobile-catalogue.ts")),
    listFoundingBrands: async () =>
      Response.json({
        channels: [
          { slug: "alpha", name: "Alpha" },
          { slug: "bravo", name: "Bravo" },
        ],
      }),
    listOfficialMedia: async (_request, { params }) => {
      const { slug } = await params;
      reads.push(slug);
      return Response.json({ channel: {}, items: [item(slug + "-1"), item(slug + "-2")] });
    },
    listPublicFlares: async () => [],
    listD1PublishedCourses: async () => [],
    listPublicWatchFilms: async ({ channelSlug }) => [
      { id: channelSlug + "-1", thumbnailPath: `/api/v1/watch/${channelSlug}-1/thumbnail?v=k&f=q` },
    ],
    getPublicShortFormPage: async () => ({ items: [], next: null }),
    getPublishedCreatorProfiles: async () => [
      {
        slug: "range-crew",
        name: "Range Crew",
        description: "Competition shooters.",
        disclosure: "",
        logo: { image: "/logo.webp" },
        hero: { image: "/hero.webp", mobileImage: null },
        channelPath: "/creators/range-crew",
      },
    ],
    creatorDirectoryFilms: async () => creatorFilms,
    getPublicCreatorFilm: async (id) => creatorFilms.find((film) => film.id === id) ?? null,
    getPublicCreatorFilms: async () => creatorFilms,

    getD1: () => ({
      prepare: () => ({
        bind: (id) => ({
          first: async () => (/^(alpha|bravo)-/.test(id) ? { slug: id.split("-")[0] } : null),
        }),
      }),
    }),
    ...overrides,
  });
  return { ...service, reads };
}

test("one film reads only its own channel, and the films after it have pictures", async () => {
  const { loadMobileFilm, reads } = await catalogue();
  const page = await loadMobileFilm("bravo-2");
  assert.deepEqual(reads, ["bravo"]);
  assert.equal(page.brandSlug, "bravo");
  assert.deepEqual(page.upNext, [
    {
      id: "bravo-1",
      title: "Film bravo-1",
      row: "films",
      artworkPath: "/api/v1/watch/bravo-1/thumbnail?v=k&f=q&width=800",
    },
  ]);
  assert.equal(await loadMobileFilm("missing"), null);
});

test("a failed picture read keeps the channel and its artwork", async () => {
  const { loadMobileBrand } = await catalogue({
    listPublicWatchFilms: async () => {
      throw Error("database unavailable");
    },
  });
  const brand = await loadMobileBrand("alpha");
  assert.deepEqual(
    brand.films.map((film) => film.artworkPath),
    ["/channel.webp", "/channel.webp"],
  );
});

test("a film with no picture yet shows its channel banner, and the catalogue stays small", async () => {
  const { loadMobileBrand, loadMobileCatalogue } = await catalogue({
    listFoundingBrands: async () =>
      Response.json({
        channels: [
          { slug: "alpha", name: "Alpha", hero: { image: "/hero.webp" } },
          { slug: "bravo", name: "Bravo", hero: { image: "https://elsewhere.invalid/a.webp" } },
        ],
      }),
    listOfficialMedia: async () =>
      Response.json({ channel: {}, items: [{ ...item("bare"), cardArtworkPath: null }] }),
    listPublicWatchFilms: async () => [],
  });
  assert.equal((await loadMobileBrand("alpha")).films[0].artworkPath, "/hero.webp");
  assert.equal((await loadMobileBrand("bravo")).films[0].artworkPath, null);
  assert.deepEqual((await loadMobileCatalogue()).brands, [
    { slug: "alpha", name: "Alpha" },
    { slug: "bravo", name: "Bravo" },
  ]);
});

test("the Store switch is on unless it is set to off", async () => {
  for (const [value, store] of [
    [undefined, true],
    ["on", true],
    ["off", false],
    [" OFF ", false],
  ]) {
    const { GET } = await load("app/api/mobile/v1/settings/route.ts", {
      env: { TNGO_APP_STORE: value },
      alertPlatforms: () => ({ android: false, ios: true }),
    });
    const response = GET();
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), {
      store,
      alerts: { android: false, ios: true },
    });
  }
});

test("Squad lists published Pro Squad channels with their films and Stories", async () => {
  const { loadMobileSquad, loadMobileFilm, isCreatorFilm } = await catalogue();
  const { members } = await loadMobileSquad();
  assert.equal(members.length, 1);
  assert.equal(members[0].name, "Range Crew");
  assert.deepEqual(
    [members[0].films, members[0].stories].map((row) => row.map((film) => film.id)),
    [["c1", "c2"], ["s1"]],
  );
  const page = await loadMobileFilm("c1");
  assert.equal(page.brandName, "Range Crew");
  assert.deepEqual(
    page.upNext.map((film) => film.id),
    ["c2"],
  );
  assert.equal(await isCreatorFilm("c1"), true);
  assert.equal(await isCreatorFilm("alpha-1"), false);
  assert.equal(await isCreatorFilm("missing"), false);
});

test("a creator's film plays through the creator route and a brand's through the official one", async () => {
  const { GET } = await load("app/api/mobile/v1/films/[filmId]/playback/route.ts", {
    apiError,
    isCreatorFilm: async (id) => id === "c1",
    creatorPlayback: async (_request, { params }) => Response.json(["creator", await params]),
    officialPlayback: async (_request, { params }) => Response.json(["official", await params]),
  });
  const play = async (filmId) =>
    (await GET(new Request("https://tngo.tv/"), { params: Promise.resolve({ filmId }) })).json();
  assert.deepEqual(await play("c1"), ["creator", { itemId: "c1" }]);
  assert.deepEqual(await play("alpha-1"), ["official", { itemId: "alpha-1" }]);
  assert.equal((await play("bad/id")).error, "MOBILE_FILM_NOT_FOUND");
});

const article = {
  slug: "a-story",
  series: "monday-muse",
  headline: "A story",
  blurb: "",
  leadStory: "",
  editionDate: "2026-12-20",
  heroImageUrl: null,
  heroImageKey: null,
  imageAlt: "",
  imageCredit: "",
  publishedAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
  bodyJson: JSON.stringify([
    { type: "h2", spans: [{ t: "Heading" }] },
    { type: "p", spans: [{ t: "Read " }, { t: "this", b: 1, href: "https://example.org/a" }] },
    { type: "p", spans: [{ t: "bad", href: "javascript:alert(1)" }] },
    { type: "ul", items: [[{ t: "One" }], []] },
    { type: "image", src: "/news/body-images/a-story/x.webp", alt: "Range", credit: "TNGO" },
    { type: "image", src: "https://elsewhere.org/x.webp", alt: "" },
    { type: "film", id: "media_1" },
    { type: "script", spans: [{ t: "no" }] },
    { type: "hr" },
  ]),
};

test("the app gets the article body with only blocks and links it can show safely", () => {
  const { body, headline } = mobileArticle(article);
  assert.equal(headline, "A story");
  assert.deepEqual(body, [
    { type: "h2", spans: [{ t: "Heading" }] },
    { type: "p", spans: [{ t: "Read " }, { t: "this", b: 1, href: "https://example.org/a" }] },
    { type: "p", spans: [{ t: "bad" }] },
    { type: "ul", items: [[{ t: "One" }]] },
    { type: "image", src: "/news/body-images/a-story/x.webp", alt: "Range", credit: "TNGO" },
    { type: "film", id: "media_1" },
    { type: "hr" },
  ]);
});

test("article and Squad routes answer missing content and outages without internal details", async () => {
  const deps = { apiError, mobileArticle, publicNewsArticle: () => true };
  const read = async (getNewsArticle, slug = "a-story") => {
    const { GET } = await load("app/api/mobile/v1/news/[slug]/route.ts", {
      ...deps,
      getNewsArticle,
    });
    return GET(new Request("https://tngo.tv/"), { params: Promise.resolve({ slug }) });
  };
  assert.equal((await read(async () => article)).status, 200);
  assert.equal((await read(async () => null)).status, 404);
  assert.equal((await read(async () => article, "Bad Slug")).status, 404);
  const fail = async () => {
    throw Error("private detail");
  };
  const outage = await read(fail);
  assert.equal(outage.status, 503);
  assert.doesNotMatch(await outage.text(), /private detail/);
  const squad = await load("app/api/mobile/v1/squad/route.ts", { ...deps, loadMobileSquad: fail });
  assert.equal((await squad.GET()).status, 503);
});
