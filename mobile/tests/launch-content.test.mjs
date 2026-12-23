import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { allowedPath, createTransport, searchPath } from "../src/transport.ts";
import { loadBrandPages, parseFilm, parseSquad } from "../src/catalogue.ts";
import { calendarMonths, parseHome } from "../src/public-content.ts";
import { newsDate, parseArticle, parseChannels, parseSearch } from "../src/site-data.ts";

const film = (id, row = "films") => ({
  id,
  title: `Published ${id}`,
  row,
  playbackPath: `/api/mobile/v1/films/${id}/playback`,
  artworkPath: `/api/v1/watch/${id}/thumbnail?v=1&f=q&width=800`,
});
const brand = (slug) => ({
  slug,
  name: slug,
  films: [film(`film_${slug}`)],
  stories: [],
  flares: [],
});
const site = (respond) => createTransport("https://tngo.tv", async () => null, respond);
const signal = () => new AbortController().signal;

test("one failed channel leaves the other channels in the feed and is named", async () => {
  const api = site(async (url) => {
    if (url.pathname === "/api/mobile/v1/catalogue")
      return Response.json({
        brands: ["one", "two", "three"].map((slug) => ({ slug, name: slug })),
      });
    const slug = url.pathname.split("/").at(-1);
    return slug === "two"
      ? Response.json({ error: "DOWN" }, { status: 503 })
      : Response.json(brand(slug));
  });
  const { pages, missing } = await loadBrandPages(api, signal());
  assert.deepEqual(
    pages.map((page) => page.slug),
    ["one", "three"],
  );
  assert.deepEqual(missing, ["two"]);
});

test("a feed where every channel failed is an error, not an empty success", async () => {
  const api = site(async (url) =>
    url.pathname === "/api/mobile/v1/catalogue"
      ? Response.json({ brands: [{ slug: "one", name: "One" }] })
      : Response.json({}, { status: 503 }),
  );
  await assert.rejects(loadBrandPages(api, signal()), { code: "UNAVAILABLE" });
});

test("a request that runs out of time can be retried; one the person left stays cancelled", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const api = site(
    (_url, { signal: stop }) =>
      new Promise((_resolve, reject) =>
        stop.addEventListener("abort", () => reject(new Error("aborted"))),
      ),
  );
  const slow = assert.rejects(
    api.request("/api/v1/homepage", (value) => value, { auth: "optional" }),
    { code: "UNAVAILABLE" },
  );
  await new Promise(setImmediate);
  t.mock.timers.tick(15_000);
  await slow;
  const controller = new AbortController();
  const left = assert.rejects(
    api.request("/api/v1/homepage", (value) => value, {
      auth: "optional",
      signal: controller.signal,
    }),
    { code: "CANCELLED" },
  );
  controller.abort();
  await left;
});

test("Home carries the trailer's film file and poster, from the site only", () => {
  const trailer = (video) => ({
    slot: "live-broadcast-trailer",
    image: "/homepage/live-broadcast-trailer-poster.webp",
    video,
    width: 1920,
    height: 1080,
    title: "TNGO live broadcasts",
    alt: "",
  });
  const read = (video) => parseHome({ media: [trailer(video)], events: [] }).media[0];
  assert.equal(
    read("/broadcast-media/trailer.mp4").video,
    "https://tngo.tv/broadcast-media/trailer.mp4",
  );
  assert.match(read("/broadcast-media/trailer.mp4").image, /poster\.webp$/);
  for (const video of ["https://elsewhere.invalid/a.mp4", "/broadcast-media/page.html", null])
    assert.equal(read(video).video, null);
});

test("Squad keeps the channels it can read when one record is broken", () => {
  const member = {
    slug: "range-notes",
    name: "Range Notes",
    description: "Match films",
    logo: null,
    image: "/creators/range-notes.webp",
    films: [film("film_a")],
    stories: [film("story_a", "stories")],
  };
  const members = parseSquad({ members: [member, { slug: "broken", name: "Broken", films: "x" }] });
  assert.deepEqual(
    members.map(({ slug, films, stories }) => [slug, films.length, stories.length]),
    [["range-notes", 1, 1]],
  );
  assert.deepEqual(parseSquad({ members: [] }), []);
  assert.throws(() => parseSquad({}), { code: "INVALID_RESPONSE" });
});

test("Up next carries each film's own picture", () => {
  const page = parseFilm({
    brandSlug: "one",
    brandName: "One",
    film: film("film_a"),
    upNext: [{ id: "film_b", title: "Next film", row: "films", artworkPath: "/art/b.webp" }],
  });
  assert.equal(page.upNext[0].artworkPath, "/art/b.webp");
});

test("a News article keeps its blocks and marks, and drops what a phone can't draw", () => {
  const article = parseArticle(
    {
      article: {
        slug: "season-opener",
        headline: "Season opener",
        blurb: "Dates",
        section: "Sport",
        body: [
          { type: "p", spans: [{ t: "Read " }, { t: "this", b: 1, href: "/calendar" }] },
          { type: "ul", items: [[{ t: "One" }], []] },
          { type: "image", src: "https://elsewhere.invalid/a.jpg" },
          { type: "script", spans: [{ t: "no" }] },
          { type: "film", id: "film_a" },
        ],
      },
    },
    "season-opener",
  );
  assert.deepEqual(
    article.body.map((block) => block.type),
    ["p", "ul", "film"],
  );
  assert.equal(article.body[0].spans[0].text, "Read ");
  assert.equal(article.body[0].spans[1].href, "/calendar");
  assert.throws(() =>
    parseArticle({ article: { slug: "other", headline: "Other", body: [] } }, "season-opener"),
  );
});

test("search reads one phrase from the site and keeps only links inside it", () => {
  assert.equal(searchPath(`/api/search?q=${encodeURIComponent("Berger 6mm é")}`), true);
  assert.equal(allowedPath("/api/search?q=berger"), true);
  for (const path of [
    "/api/search",
    "/api/search?q=",
    "/api/search?q=a&tab=people",
    "/api/search?q=a b",
  ])
    assert.equal(allowedPath(path), false, path);
  assert.equal(allowedPath("/api/search?q=berger", true), false);
  const hits = parseSearch({
    items: [
      { id: "brand:1", kind: "brands", title: "Berger Bullets", href: "/brands/berger-bullets" },
      { id: "x", kind: "brands", title: "Elsewhere", href: "//elsewhere.invalid" },
      { id: "y", kind: "unknown", title: "Unknown", href: "/y" },
    ],
  });
  assert.deepEqual(
    hits.map((hit) => hit.id),
    ["brand:1"],
  );
});

test("a channel without a phone banner keeps its wide one", () => {
  const [channel] = parseChannels({
    channels: [
      { slug: "mdt", name: "MDT", hero: { image: "/api/v1/brand-artwork/mdt/channel_hero" } },
    ],
  });
  assert.equal(channel.mobileBanner, null);
  assert.equal(channel.banner, "https://tngo.tv/api/v1/brand-artwork/mdt/channel_hero");
});

test("the app uses Barlow and the approved colors only", async () => {
  const folder = new URL("../src/", import.meta.url);
  const files = (await readdir(folder, { recursive: true })).filter((name) => /\.tsx?$/.test(name));
  const approved = new Set([
    "FFFFFF",
    "F6F7F8",
    "333333",
    "111315",
    "0E1012",
    "4A4F55",
    "626870",
    "C6D92C",
  ]);
  for (const name of files) {
    const source = await readFile(new URL(name, folder), "utf8");
    for (const [, color] of source.matchAll(/["'`]#([0-9a-fA-F]{6})\b/g))
      assert.ok(approved.has(color.toUpperCase()), `${name} uses #${color}`);
    for (const [, font] of source.matchAll(/fontFamily: "([^"]+)"/g))
      assert.match(font, /^Barlow(?:Medium|Semi|Bold)?$/, `${name} uses ${font}`);
  }
});

test("Events reaches next year's matches, and always holds the month on screen", () => {
  const december = new Date("2026-12-22T12:00:00Z");
  const months = calendarMonths("2026-12", december);
  assert.equal(months.length, 12);
  assert.deepEqual(months.slice(0, 4), ["2026-10", "2026-11", "2026-12", "2027-01"]);
  assert.equal(months.at(-1), "2027-09");
  assert.deepEqual(calendarMonths("2027-03", december), months);
  assert.equal(calendarMonths("2028-02", december)[0], "2028-02");
  assert.equal(calendarMonths("2028-02", december).at(-1), "2029-01");
});

test("News dates read like the site's", () => {
  assert.equal(newsDate("2026-12-20"), "Dec 20, 2026");
  assert.equal(newsDate(""), "");
});

test("the header on every screen never needs the sign-in provider", async () => {
  // A build without sign-in settings has no provider, and useTriggerAuth throws there.
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const header = app.slice(app.indexOf("function HeaderMessages("));
  assert.ok(!header.slice(0, header.indexOf("\nfunction ")).includes("useTriggerAuth"));
  assert.equal(app.match(/useTriggerAuth\(\)/g).length, 1);
});

test("people never read internal wording about builds, sessions or local cleanup", async () => {
  const folder = new URL("../src/", import.meta.url);
  for (const file of await readdir(folder)) {
    if (!/\.tsx?$/.test(file)) continue;
    const source = await readFile(new URL(file, folder), "utf8");
    assert.doesNotMatch(
      source,
      /in this build[."]|for this session\.|Local data was cleared|Retry local cleanup/,
      file,
    );
  }
});

test("a free film that needs the site's human check is not reported as an outage", async () => {
  const api = site(async () => Response.json({ error: "FREE_CHECK_REQUIRED" }, { status: 428 }));
  await assert.rejects(
    api.request("/api/mobile/v1/films/film_a/playback", (value) => value, { auth: "optional" }),
    { code: "CHECK_REQUIRED" },
  );
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  assert.match(app, /error\.code === "CHECK_REQUIRED"\) return null;/);
  assert.match(app, /label="Watch free"[\s\S]{0,80}openInApp\(data\.page\.film\.watchPath/);
});
