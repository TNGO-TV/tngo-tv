import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { academyOdooElearningCheck } from "../lib/domain/academy-odoo-elearning.ts";

async function load(file, deps) {
  const source = await readFile(file, "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter((node) => !ts.isImportDeclaration(node)).map((node) => node.getFullText(ast)).join("\n");
  const key = "__step7_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
  const js = ts.transpileModule(`const {${Object.keys(globalThis[key]).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`, {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React },
  }).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}

const film = (id, title, shortForm = false) => ({
  id,
  title,
  description: "Reviewed synopsis",
  seriesTitle: "",
  shortForm,
  artworkPath: "/api/v1/creator-artwork/reviewed/channel_hero",
  watchPagePath: `/watch/films/${id}`,
});

test("creator films keep empty rows as unlabeled placeholder tiles and do not invent a player", async () => {
  const view = await load("app/creators/[slug]/creator-films.tsx", {
    Link: ({ children, ...props }) => React.createElement("a", props, children),
    ...await load("app/creators/creator-rows.tsx", {}),
  });
  const empty = renderToStaticMarkup(React.createElement(view.CreatorFilms, { films: [] }));
  assert.match(empty, /id="creator-films"/);
  assert.match(empty, /id="creator-stories"/);
  assert.match(empty, /class="creatorTiles creatorTiles--film" data-placeholder="true" aria-hidden="true"/);
  assert.match(empty, /class="creatorTiles creatorTiles--story" data-placeholder="true" aria-hidden="true"/);
  assert.doesNotMatch(empty, /No films have been published|16:9|9:16|creatorFilmCard|<img/);
  assert.doesNotMatch(empty, /Up next|<video|creator\.tngo\.tv/i);
});

test("published creator films use a 16:9 feature and icon play, without Up next", async () => {
  const view = await load("app/creators/[slug]/creator-films.tsx", {
    Link: ({ children, ...props }) => React.createElement("a", props, children),
    ...await load("app/creators/creator-rows.tsx", {}),
  });
  const html = renderToStaticMarkup(React.createElement(view.CreatorFilms, {
    films: [film("one", "First film"), film("two", "Second film"), film("flare", "Short film", true)],
  }));
  assert.match(html, /First film/);
  assert.doesNotMatch(html, /Up next/);
  assert.match(html, /Second film/);
  assert.match(html, /href="\/watch\/films\/one"/);
  assert.match(html, /id="creator-stories"/);
  assert.doesNotMatch(html, /9:16|16:9|creatorRatio|data-placeholder/);
  assert.match(html, />Films</);
  assert.match(html, />Stories</);
  assert.match(html, /creatorFilmCard--story/);
  assert.match(html, /Short film/);
  assert.doesNotMatch(html, /creatorFilmCard--flare|>Flares</);
  assert.doesNotMatch(html, /<video|<audio|subscribers|followers|mailto:/i);
});

test("academy course page matches the published-course design and leaves Odoo read-only", async () => {
  const [page, paywall, enrollment] = await Promise.all([
    readFile("app/academy/courses/[slug]/page.tsx", "utf8"),
    readFile("app/academy/course-paywall.tsx", "utf8"),
    readFile("app/academy/enrollment-action.tsx", "utf8"),
  ]);
  assert.match(page, /data-academy="course"/);
  assert.match(page, /getPublishedAcademyCourse\(slug\)/);
  assert.match(page, /if \(!course\) notFound\(\)/);
  assert.match(page, /"Open"/);
  assert.match(page, /"Unlock"/);
  assert.doesNotMatch(page, /The lesson outline is not published yet\./);
  assert.match(page, /<AcademyCoursePaywall/);
  assert.doesNotMatch(page, /<video|<audio|youtube|vimeo|academy\.tngo\.tv|rating/i);
  assert.match(paywall, /id="course-access"/);
  assert.match(enrollment, /"Checkout"/);
  assert.doesNotMatch(enrollment, /TEST MODE/);
  assert.doesNotMatch(enrollment, /no real charge/i);

  const fields = new Map(academyOdooElearningCheck.map((row) => [row.field, row.decision]));
  assert.equal(fields.get("title"), "match");
  assert.equal(fields.get("sections"), "match");
  assert.equal(fields.get("lessons"), "match");
  assert.equal(fields.get("publication"), "match");
  assert.equal(fields.get("enrollment"), "tngo-authoritative");
  assert.equal(fields.get("progress"), "tngo-authoritative");
  assert.equal(fields.get("document-slides"), "not-on-public-page");
  assert.equal(fields.get("ratings"), "not-on-public-page");
  assert.equal(fields.get("addresses"), "owner-confirmation");
  assert.match(academyOdooElearningCheck.find((row) => row.field === "addresses").tngo, /creator\.tngo\.tv/);
  assert.match(academyOdooElearningCheck.find((row) => row.field === "addresses").tngo, /academy\.tngo\.tv/);
});
