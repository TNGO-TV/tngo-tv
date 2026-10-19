import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const read = (relative) => readFile(new URL(`../${relative}`, import.meta.url), "utf8");

async function load(file, deps = {}) {
  const source = await read(file);
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter((node) => !ts.isImportDeclaration(node)).map((node) => node.getFullText(ast)).join("\n");
  const key = "__brand_page_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
  const js = ts.transpileModule(`const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`, {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React },
  }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`); }
  finally { delete globalThis[key]; }
}

const { BrandPage, BRAND_PAGE_ROWS } = await load("app/manufacturers/brand-page.tsx");
const html = renderToStaticMarkup(React.createElement(BrandPage, { slug: "hardy-rifles", name: "Hardy Rifles", shopUrl: "https://example.com" }));
const text = html.replace(/<[^>]+>/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);

test("the brand page is hero, then Films, Stories and Flares rows", () => {
  const order = ["brand-channel-title", "hardy-rifles-films", "hardy-rifles-stories", "hardy-rifles-flares"].map((id) => html.indexOf(`id="${id}"`));
  assert.ok(order.every((index, i) => index >= 0 && (i === 0 || index > order[i - 1])), "hero → Films → Stories → Flares");
  assert.match(html, /<h1 class="brandChannelTitle" id="brand-channel-title">Hardy Rifles<\/h1>/);
  for (const title of ["Films", "Stories", "Flares"]) assert.match(html, new RegExp(`<h2 id="hardy-rifles-${title.toLowerCase()}-heading">${title}</h2>`));
});

test("the only text is the brand name, row headings and 1–2 word buttons", () => {
  assert.deepEqual(text, ["Hardy Rifles", "Watch Videos", "Shop Now", "↗", "Films", "Stories", "Flares"]);
  assert.match(html, /<a href="#hardy-rifles-films">Watch Videos<\/a>/);
  assert.match(html, /<a href="https:\/\/example.com" target="_blank" rel="noopener noreferrer">Shop Now/);
});

test("no photos or videos: the hero, logo and every tile is an empty sized surface", () => {
  assert.doesNotMatch(html, /<img|<picture|<video|<source|<iframe|<button|<form|<p\b|<h3/);
  assert.match(html, /<div class="brandChannelArtwork" data-empty="true" aria-hidden="true"><\/div>/);
  assert.match(html, /<div class="brandChannelLogo brandChannelLogo--empty" aria-hidden="true"><\/div>/);
  for (const row of BRAND_PAGE_ROWS) {
    const start = html.indexOf(`id="hardy-rifles-${row.kind}"`);
    const section = html.slice(start, html.indexOf("</section>", start));
    assert.equal((section.match(/<div class="brandRowTile brandRowTile--placeholder" aria-hidden="true"><div class="brandRowMedia"><\/div><\/div>/g) ?? []).length, row.tiles);
  }
});

test("tiles keep the media standard sizes and the empty hero has a surface", async () => {
  const rows = await read("app/manufacturers/official-media-library.css");
  assert.match(rows, /\.brandRow--films \{[^}]*--brand-row-ratio: 16 \/ 9;/);
  assert.match(rows, /\.brandRow--stories \{[^}]*--brand-row-ratio: 9 \/ 16;/);
  assert.match(rows, /\.brandRow--flares \{[^}]*--brand-row-ratio: 4 \/ 5;/);
  const masthead = await read("app/manufacturers/brand-channel-masthead.css");
  assert.match(masthead, /\.brandChannelArtwork\[data-empty="true"\] \{ background: var\(--raised\); \}/);
  assert.match(masthead, /\.brandChannelLogo--empty \{/);
  const page = await read("app/manufacturers/[slug]/page.tsx");
  assert.doesNotMatch(page, /OfficialMediaLibrary|BrandContactForm|BrandSocialLinks|description|Disclosure|hero\.image/);
});
