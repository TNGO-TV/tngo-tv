import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { load as loadTs } from "./helpers/studios-fixture.mjs";
import { domainDeps } from "./support/domain-deps.mjs";
async function load(file, deps = {}) {
  const source = await readFile(new URL("../" + file, import.meta.url), "utf8"),
    ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true),
    body = ast.statements
      .filter((n) => !ts.isImportDeclaration(n))
      .map((n) => n.getFullText(ast))
      .join("\n"),
    key = "__news_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...(await domainDeps(source)), ...deps };
  const js = transpileFixture(
    `const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}
const images = await loadTs("lib/domain/news-image.ts"),
  news = await loadTs("lib/domain/news.ts", images),
  home = await loadTs("lib/domain/home-news.ts");
const RowHeading = ({ title, href, children }) =>
  React.createElement(
    "header",
    null,
    React.createElement("h2", null, title),
    children,
    React.createElement("a", { href }, "More"),
  );
const FilmPlayer = () => React.createElement("div", { "data-review-player": true });
const placecard = await load("app/home-sections/placecard.tsx", {
  FilmPlayer,
  ...(await loadTs("lib/domain/media-placeholders.ts")),
});
const ui = await load("app/news/news-ui.tsx", {
  PublicAnchor: ({ children, ...props }) => React.createElement("a", props, children),
  ...placecard,
  ...news,
  ...images,
  RowHeading,
  FilmPlayer,
  Link: ({ children, ...props }) => React.createElement("a", props, children),
});
const { HomeNewsSection } = await load("app/home-sections/home-news-section.tsx", {
  ...placecard,
  ...home,
  RowHeading,
});
const article = {
  slug: "monday-muse-2026-10-12",
  series: "monday-muse",
  headline: "Published headline",
  editionDate: "2026-10-12",
  heroImageKey: "monday-muse-2026-10-12/abc.jpg",
  heroWidth: 1920,
  heroHeight: 1080,
  imageAlt: "Photo",
  imageCredit: "TNGO",
  publishedAt: "2026-10-12T12:00:00Z",
  updatedAt: "2026-10-12T12:00:00Z",
};
const story = (id) => ({
  slug: id,
  series: "sport",
  headline: id,
  date: "2026-10-12",
  href: "/news/" + id,
  image: "/photo.jpg",
  alt: "Photo",
});
test("empty News is never hidden: every slot shows a placeholder with no wireframe text", () => {
  const html = render(React.createElement(HomeNewsSection, { feed: home.emptyHomeNewsFeed() }));
  for (const id of [
    'id="news"',
    'id="feature"',
    'id="sport"',
    'id="brand-spotlight"',
    'id="industry-watch"',
  ])
    assert.ok(html.includes(id), id);
  assert.ok((html.match(/data-placeholder-kind="image"/g) || []).length >= 8);
  assert.equal((html.match(/edNewsEmptyCard/g) || []).length, 14);
  assert.equal((html.match(/data-placeholder="text"><\//g) || []).length, 28);
  assert.doesNotMatch(html, />(?:Title|Label)</);
  assert.match(html, /data-placeholder-kind="image"/);
  assert.doesNotMatch(html, /layout test|sample|demo/i);
  assert.match(
    render(React.createElement(ui.NewsTile, { article: null, sizes: "100vw" })),
    /data-placeholder-kind="image"/,
  );
});
test("News feature has four distinct latest stories; rows follow Sport, Spotlight, Industry order and More destinations", () => {
  const lead = story("Lead"),
    all = Array.from({ length: 5 }, (_, i) => story("Published-" + i));
  const feed = home.groupHomeNews(all, lead, all);
  feed.categories["brand-spotlight"] = [story("Review")];
  feed.categories["industry-watch"] = [story("Industry")];
  const html = render(React.createElement(HomeNewsSection, { feed }));
  assert.equal((html.match(/is-side/g) || []).length, 4);
  const positions = ['id="sport"', 'id="brand-spotlight"', 'id="industry-watch"'].map((x) =>
    html.indexOf(x),
  );
  assert.ok(positions.every((x, i) => x >= 0 && (i === 0 || x > positions[i - 1])));
  for (const id of ["feature", "sport", "brand-spotlight", "industry-watch"])
    assert.ok(html.includes('href="/news#' + id + '"'));
  assert.match(html, /ShotBonus/);
  assert.doesNotMatch(html, /isEmpty/);
  const publishedCards =
    html.match(/<article class="edCard edNewsCard is-(?:lead|side|row)">[\s\S]*?<\/article>/g) ??
    [];
  assert.equal(publishedCards.length, 10);
  for (const card of publishedCards) assert.doesNotMatch(card, /Placeholder|data-placecard/);
  assert.equal((html.match(/edNewsEmptyCard/g) || []).length, 4);
});
test("Article renders date, body formatting and only real related cards", () => {
  const html = render(
    React.createElement(ui.NewsArticleView, {
      article,
      blocks: [
        {
          type: "p",
          spans: [
            { t: "Published text ", i: 1 },
            { t: "source", href: "https://example.org" },
          ],
        },
      ],
      related: [{ ...article, slug: "related" }],
    }),
  );
  assert.match(html, /<h1>Published headline/);
  assert.match(html, /12 October 2026/);
  assert.match(html, /<em>Published text/);
  assert.match(html, /href="https:\/\/example.org"/);
  assert.match(html, /Related stories/);
  assert.match(html, /edPlacecard/);
  assert.doesNotMatch(html, /nwCardEmpty/);
});
test("Spotlight starts with approved review player and links to its shooting day and brand channel", () => {
  const spotlight = {
    review: { id: "review", title: "Review" },
    stories: [{ id: "story", title: "Story", artworkPath: "/brand-hero.jpg" }],
    flares: [
      {
        id: "flare",
        imagePath: "/flare.webp",
        alt: "Flare",
        width: 1080,
        height: 1350,
        body: "",
      },
    ],
    brandHref: "/brands/pof-usa",
  };
  const html = render(
    React.createElement(ui.NewsArticleView, {
      article,
      blocks: [],
      related: [],
      spotlight,
    }),
  );
  assert.ok(html.indexOf("data-review-player") < html.indexOf("<h1>"));
  assert.doesNotMatch(html, /brand-hero\.jpg/);
  for (const target of [
    "#spotlight-stories",
    "#spotlight-flares",
    "/brands/pof-usa",
    "/watch/films/review",
  ])
    assert.ok(html.includes('href="' + target + '"'));
});
test("Photo standard rejects every ratio that would require cropping or letterboxing", () => {
  for (const [width, height] of [
    [2400, 1800],
    [2400, 1600],
    [1080, 1920],
  ])
    assert.ok(images.heroProblem({ type: "image/jpeg", width, height }, 10000));
  assert.equal(images.heroProblem({ type: "image/jpeg", width: 1920, height: 1080 }, 10000), null);
});
test("nonconforming published photos stay out of tiles and structured data", () => {
  const original = { ...article, heroWidth: 6000, heroHeight: 4000 };
  assert.equal(news.hasNewsPhoto(original), false);
  const tile = render(
    React.createElement(ui.NewsTile, { article: original, sizes: "100vw", className: "newsLead" }),
  );
  assert.match(tile, /data-placeholder-kind="image"/);
  assert.match(tile, /aria-label="Image"/);
  assert.match(tile, /aspect-ratio:16 \/ 9/);
  assert.match(tile, /newsLead/);
  assert.doesNotMatch(tile, /<img|src=/);
  assert.equal(ui.newsArticleJsonLd(original).image, undefined);
  assert.equal(news.hasNewsPhoto(article), true);
  assert.equal(ui.newsArticleJsonLd(article).image.length, 1);
});
test("native phone gutters and full tile swipe use Foundations typography and two-line titles", async () => {
  const css = (
    await readFile(new URL("../app/editorial/editorial.css", import.meta.url), "utf8")
  ).replace(/:\s+/g, ":");
  assert.match(css, /padding:40px 20px/);
  assert.match(css, /flex:0 0 100%/);
  assert.match(css, /-webkit-line-clamp:2/);
  assert.doesNotMatch(css, /object-fit:cover/);
});

const { NewsIndexSection } = await load("app/news/news-index.tsx", {
  ...placecard,
  ...home,
  RowHeading,
});
const calendarDomain = await loadTs(
  "lib/domain/calendar.ts",
  await loadTs("lib/domain/home-editorial.ts"),
);
const { CalendarSection } = await load("app/calendar/calendar-ui.tsx", {
  ...placecard,
  ...calendarDomain,
  RowHeading,
  CalendarMonthFocus: () => null,
  Link: ({ children, ...props }) => React.createElement("a", props, children),
});
test("/news empty feed keeps Figma placecard structure and ShotBonus on Sport", () => {
  const html = render(React.createElement(NewsIndexSection, { feed: home.emptyHomeNewsFeed() }));
  assert.match(html, /id="feature"/);
  assert.match(html, /id="sport"/);
  assert.match(html, /id="brand-spotlight"/);
  assert.match(html, /id="industry-watch"/);
  assert.match(html, /ShotBonus/);
  assert.match(html, /edPlacecard/);
  assert.equal((html.match(/edPlacecard/g) || []).length >= 8, true);
  assert.match(html, /data-placeholder-kind="image"/);
  assert.doesNotMatch(html, /layout test|sample|demo/i);
});
test("/calendar empty with placecards keeps feature slot and eight event rows", () => {
  const html = render(
    React.createElement(CalendarSection, {
      events: [],
      full: true,
      month: "2026-10",
      placecards: true,
    }),
  );
  assert.match(html, /Sporting calendar/);
  assert.match(html, /edCalendarFeature/);
  assert.match(html, /edPlacecard/);
  assert.equal((html.match(/edEventRowPlacecard/g) || []).length, 8);
});
test("homepage CalendarSection is never hidden: empty keeps its placeholders without wireframe text", () => {
  const html = render(React.createElement(CalendarSection, { events: [] }));
  assert.match(html, /id="sporting-calendar"/);
  assert.match(html, /data-placeholder-kind="image"/);
  assert.doesNotMatch(html, />(?:Title|Label|DD|MON)</);
});

test("empty homepage calendar links advance consecutive months across month ends and years", async () => {
  for (const [now, expected] of [
    ["2026-01-31T23:30:00Z", ["2026-01", "2026-02", "2026-03"]],
    ["2028-01-31T12:00:00Z", ["2028-01", "2028-02", "2028-03"]],
    ["2026-12-31T23:30:00Z", ["2026-12", "2027-01", "2027-02"]],
  ]) {
    class CalendarDate extends Date {
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
    }
    const { CalendarSection: MonthEndCalendar } = await load("app/calendar/calendar-ui.tsx", {
      ...placecard,
      ...calendarDomain,
      RowHeading,
      Date: CalendarDate,
      CalendarMonthFocus: () => null,
      Link: ({ children, ...props }) => React.createElement("a", props, children),
    });
    const html = render(React.createElement(MonthEndCalendar, { events: [] }));
    const destinations = [...html.matchAll(/href="\/calendar\?month=(\d{4}-\d{2})"/g)].map(
      (match) => match[1],
    );
    assert.deepEqual(destinations, expected, now);
  }
});
