// TNGO News pages (Figma "TNGO TV", 05 News): the index shows "News", a 16:9 lead and the four series
// rows in owner order with the ShotBonus.com sponsor on Sport; empty series are bare 16:9 tiles; the
// article keeps edition line, headline, hero, credit, body column and "More from TNGO News". No other copy.
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as loadTs } from "./helpers/studios-fixture.mjs";

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getFullText(ast)).join("\n");
  const key = "__news_page_" + crypto.randomUUID().replaceAll("-", ""); globalThis[key] = { React, ...deps };
  const js = ts.transpileModule(`const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`, { fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`); } finally { delete globalThis[key]; }
}

const images = await loadTs("lib/domain/news-image.ts");
const news = await loadTs("lib/domain/news.ts", images);
const ui = await load("app/news/news-ui.tsx", { ...news, ...images });

const article = (slug, series, extra = {}) => ({
  slug, series, headline: `Headline for ${slug}`, blurb: "Blurb from Notion", leadStory: "", editionDate: "2026-10-12",
  heroImageUrl: null, heroImageKey: `${slug}/abc.jpg`, heroWidth: 1920, heroHeight: 1080, imageAlt: "Alt", imageCredit: "Photo: TNGO",
  publishedAt: "2026-10-12T04:00:00Z", updatedAt: "2026-10-12T04:00:00Z", bodyJson: "[]", ...extra,
});
const emptyRows = news.NEWS_SERIES.map(series => ({ series, articles: [] }));
const visibleText = html => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<span class="frameVisuallyHidden">[^<]*<\/span>/g, "")
  .replace(/<[^>]+>/g, "\n").split("\n").map(s => s.trim()).filter(Boolean);

test("index, empty: News, an empty 16:9 lead and four series rows of empty tiles; the only words are headings and 'sponsored by'", () => {
  const html = renderToStaticMarkup(React.createElement(ui.NewsIndexView, { lead: null, rows: emptyRows }));
  assert.deepEqual(visibleText(html), ["News", "TNGO Sport News", "sponsored by", "Monday MUSE", "Industry Watch", "Brand Spotlight"]);
  assert.deepEqual([...html.matchAll(/data-series="([^"]+)"/g)].map(m => m[1]), ["sport", "monday-muse", "industry-watch", "brand-spotlight"]);
  assert.equal((html.match(/class="nwCard nwCardEmpty" aria-hidden="true"/g) ?? []).length, 16, "four empty cards per series");
  assert.match(html, /<span class="nwTile nwLead" aria-hidden="true"><\/span>/, "empty lead is a bare tile");
  assert.match(html, /<a class="nwSponsorLogo" href="https:\/\/shotbonus.com" rel="sponsored noopener" target="_blank"><img src="\/branding\/sponsors\/shotbonus-lockup.png" width="832" height="132" alt="ShotBonus.com"\/><\/a>/);
});

test("index, with stories: the lead links to its article and cards show photo, date and the full headline", () => {
  const lead = article("monday-muse-2026-10-12", "monday-muse");
  const sport = article("sport-2026-10-21", "sport", { editionDate: "2026-10-21", heroImageKey: null });
  const rows = emptyRows.map(row => row.series.id === "sport" ? { ...row, articles: [sport] } : row);
  const html = renderToStaticMarkup(React.createElement(ui.NewsIndexView, { lead, rows }));
  assert.match(html, /<a class="nwLead" href="\/news\/monday-muse-2026-10-12"><span class="nwTile"><img src="\/news\/images\/monday-muse-2026-10-12\/abc.jpg\?w=1280"/);
  assert.match(html, /<a class="nwCard" href="\/news\/sport-2026-10-21"><span class="nwTile" aria-hidden="true"><\/span><time class="nwCardDate" dateTime="2026-10-21">21 October 2026<\/time><h3 class="nwCardTitle">Headline for sport-2026-10-21<\/h3><\/a>/, "a story without a photo keeps an empty 16:9 tile");
  assert.equal((html.match(/nwCardEmpty/g) ?? []).length, 15, "the rest of the Sport row and the other rows stay as empty tiles");
});

test("article: edition line, headline, blurb, hero with credit, body column and three More cards", () => {
  const story = article("monday-muse-2026-10-12", "monday-muse");
  const blocks = [
    { type: "p", spans: [{ t: "12 October 2026 · Covering the week", i: 1 }] },
    { type: "h2", spans: [{ t: "News Headlines" }] },
    { type: "h3", spans: [{ t: "Europe’s funding" }] },
    { type: "p", spans: [{ t: "Standfirst", i: 1 }] },
    { type: "p", spans: [{ t: "Brussels · 8 October", i: 1 }] },
    { type: "p", spans: [{ t: "Body text " }, { t: "[1]", href: "https://ec.europa.eu/x" }] },
  ];
  const related = [article("industry-watch-2026-10-14", "industry-watch")];
  const html = renderToStaticMarkup(React.createElement(ui.NewsArticleView, { article: story, series: news.findSeries("monday-muse"), blocks, related }));
  assert.deepEqual(visibleText(html), ["TNGO Monday MUSE", "Headline for monday-muse-2026-10-12", "Blurb from Notion", "Photo: TNGO",
    "12 October 2026 · Covering the week", "News Headlines", "Europe’s funding", "Standfirst", "Brussels · 8 October", "Body text", "[1]",
    "More from TNGO News", "12 October 2026", "Headline for industry-watch-2026-10-14"]);
  assert.match(html, /<p class="nwDateLine"><span><em>12 October 2026/);
  assert.match(html, /<p class="nwStandfirst">/); assert.match(html, /<p class="nwDateline">/);
  assert.match(html, /<span class="nwTile nwHeroTile"><img src="\/news\/images\/monday-muse-2026-10-12\/abc.jpg\?w=1280"[^>]*sizes="100vw"/);
  assert.equal((html.match(/nwCardEmpty/g) ?? []).length, 2, "More from TNGO News always shows three 16:9 cards");
});

test("article: a missing hero is an empty 16:9 tile with no credit; Sport shows the sponsor; date line added when the body has none", () => {
  const story = article("sport-2026-10-21", "sport", { heroImageKey: null, editionDate: "2026-10-21" });
  const html = renderToStaticMarkup(React.createElement(ui.NewsArticleView, { article: story, series: news.findSeries("sport"), blocks: [{ type: "p", spans: [{ t: "Body" }] }], related: [] }));
  assert.match(html, /<figure class="nwHero"><span class="nwTile nwHeroTile" aria-hidden="true"><\/span><\/figure>/);
  assert.match(html, /<p class="nwEdition"><span>TNGO Sport News<\/span><span class="nwSponsor nwSponsorSmall"><span class="nwSponsorLabel">sponsored by<\/span>/);
  assert.match(html, /<p class="nwDateLine"><time dateTime="2026-10-21">21 October 2026<\/time><\/p>/);
  assert.equal((html.match(/nwCardEmpty/g) ?? []).length, 3);
});

test("article structured data stays a NewsArticle; photo standard accepts 4:3, 3:2 and 16:9", () => {
  const ld = ui.newsArticleJsonLd(article("sport-2026-10-21", "sport"));
  assert.equal(ld["@type"], "NewsArticle"); assert.equal(ld.articleSection, "TNGO Sport News sponsored by ShotBonus.com");
  assert.equal(ld.mainEntityOfPage, "https://tngo.tv/news/sport-2026-10-21");
  for (const [w, h] of [[2400, 1800], [2400, 1600], [1920, 1080]]) assert.equal(images.heroProblem({ type: "image/jpeg", width: w, height: h }, 900000), null);
});

test("pages: no stale description, no old frame markup, shared header and footer untouched", async () => {
  const index = await readFile(new URL("../app/news/page.tsx", import.meta.url), "utf8");
  const story = await readFile(new URL("../app/news/[slug]/page.tsx", import.meta.url), "utf8");
  for (const source of [index, story]) {
    assert.doesNotMatch(source, /DESCRIPTION|frameSlot|frameIntro|frameKicker|could not load|Earlier editions|RSS feed/);
    assert.match(source, /<div className="nwFoot"><FrameFooter \/><\/div>/);
  }
  assert.match(index, /listNewsBySeries\(NEWS_ROW_CARDS/);
  assert.match(story, /application\/ld\+json/);
});

test("card headlines: two lines reserved, never clamped or cut off, cards wide enough for a ~70-character headline", async () => {
  const css = await readFile(new URL("../app/news/news.css", import.meta.url), "utf8");
  const title = css.match(/\.nwCardTitle \{[^}]*\}/)[0];
  assert.match(title, /min-height: 2\.6em/);
  assert.doesNotMatch(css, /line-clamp|text-overflow|ellipsis/, "no truncation anywhere in News");
  assert.match(css, /\.nwCards > \.nwCard \{ flex-basis: min\(82vw, 360px\); \}/, "phone cards about 82% of the screen");
  assert.match(css, /\.nwCards > \.nwCard \{ flex: 0 0 320px;/, "tablet and small-laptop cards 320px, scrolling");
  assert.match(css, /aspect-ratio: 16 \/ 9/);
  const page = await readFile(new URL("../app/news/page.tsx", import.meta.url), "utf8");
  assert.match(page, /listNewsBySeries\(NEWS_ROW_CARDS\)/, "the lead also appears in its own series row");
});

test("margins follow the shared header gutter; headline and body measure scale with the screen", async () => {
  const css = await readFile(new URL("../app/news/news.css", import.meta.url), "utf8");
  assert.match(css, /--nw-gutter: var\(--page-gutter\);/, "News edge lines up with the header logo at every width");
  assert.equal((css.match(/--nw-gutter:/g) ?? []).length, 1, "no per-breakpoint gutter that could drift from the header");
  assert.match(css, /\.nwArticleHead h1 \{[^}]*font-size: max\(16px, min\(var\(--nw-headline\), calc\(min\(var\(--nw-head-max\), 100vw - 2 \* var\(--nw-gutter\)\) \/ 18\.5\)\)\);/, "headline sized to stay on two lines");
  assert.match(css, /\.nwColumn \{[^}]*max-width: min\(var\(--nw-column\), calc\(var\(--nw-p\) \* 37\)\);/, "about 75 characters a line");
  assert.match(css, /@media \(max-width: 1399px\) \{\n  \.nwCards, \.nwCardsMore \{ display: flex; overflow-x: auto;/, "rows scroll inside themselves below four-across width");
});
