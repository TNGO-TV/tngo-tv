import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const read = (relative) => readFile(new URL(`../${relative}`, import.meta.url), "utf8");

// Loads the real component source with its imports replaced by the given stand-ins.
async function load(file, deps = {}) {
  const source = await read(file);
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__brand_rows_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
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
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}

const domain = {
  ...(await load("lib/domain/brand-film-groups.ts")),
  ...(await load("lib/domain/brand-video-library.ts")),
  ...(await load("lib/domain/public-image-gallery.ts")),
};

const flaresStandIn = (props) =>
  React.createElement("section", {
    "data-flares-stand-in": "",
    "data-placeholders": String(props.showPlaceholders),
    "data-tiles": String(props.placeholderTiles),
  });

async function renderChannel(items) {
  const library = {
    channel: { name: "Hardy Rifles", disclosure: "Official disclosure" },
    counts: { videos: items.length, playableVideos: items.length, pendingVideos: 0, images: 0 },
    items,
  };
  let stateIndex = 0;
  const rows = await load("app/manufacturers/official-media-library.tsx", {
    ShortFormRail: () => null,
    BrandFlares: flaresStandIn,
    ...domain,
    captureProductEvent: () => {},
    useState: (initial) => [stateIndex++ === 4 ? library : initial, () => {}],
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useRef: (initial) => ({ current: initial }),
  });
  const html = renderToStaticMarkup(
    React.createElement(rows.OfficialMediaLibrary, {
      view: "channel",
      slug: "hardy-rifles",
      brandName: "Hardy Rifles",
      disclosure: "Official disclosure",
    }),
  );
  return { html, rows };
}

const video = (id, orientation, extra = {}) => ({
  id,
  title: id,
  description: "",
  mediaKind: "video",
  orientation,
  collection: "Films",
  channelSection: null,
  localPreviewPath: null,
  cardArtworkPath: `/fixture/${id}.webp`,
  artworkDisclosure: null,
  playbackStatus: "ready",
  playbackKind: "stream_hls",
  playbackEndpoint: `/api/v1/official-channel-media/${id}/playback`,
  ...extra,
});

test("brand pages draw Films, then Stories, then Flares", async () => {
  const { html } = await renderChannel([
    video("Story one", "portrait"),
    video("Film one", "landscape"),
  ]);
  const films = html.indexOf('id="hardy-rifles-films"');
  const stories = html.indexOf('id="hardy-rifles-stories"');
  const flares = html.indexOf("data-flares-stand-in");
  assert.ok(
    films >= 0 && stories > films && flares > stories,
    "rows are in the order Films → Stories → Flares",
  );
  assert.match(html, /<h2 id="hardy-rifles-films-heading">Films<\/h2>/);
  assert.match(html, /<h2 id="hardy-rifles-stories-heading">Stories<\/h2>/);
  assert.match(html, /class="brandRowTitle">Film one<\/h3>/);
  assert.match(html, /class="brandRowTitle">Story one<\/h3>/);
});

test("empty rows show Figma placecards when SHOW_ROW_PLACEHOLDERS is on", async () => {
  const { html, rows } = await renderChannel([video("Story one", "portrait")]);
  assert.equal(rows.SHOW_ROW_PLACEHOLDERS, true);
  assert.match(html, /id="hardy-rifles-films"/);
  assert.match(html, /id="hardy-rifles-films-heading">Films/);
  assert.match(html, /data-row-placeholders="true"/);
  assert.equal(
    (html.match(/brandRowTile--placeholder/g) ?? []).length,
    rows.BRAND_ROW_PLACEHOLDER_TILES.films,
  );
  assert.match(html, /id="hardy-rifles-stories"/);
  assert.match(html, /data-placeholders="true"/);
  assert.doesNotMatch(html, /No published films are available yet/);
});

test("the placeholder switch stays on so empty OfficialMediaLibrary rows show placecards", async () => {
  const source = await read("app/manufacturers/official-media-library.tsx");
  assert.match(source, /^export const SHOW_ROW_PLACEHOLDERS = true;$/m);
  assert.match(source, /channelFilms\.length > 0 \|\| \(library && SHOW_ROW_PLACEHOLDERS\)/);
  assert.match(source, /channelStories\.length > 0 \|\| \(library && SHOW_ROW_PLACEHOLDERS\)/);
  assert.match(source, /items\.length === 0 && showPlaceholders/);
  assert.doesNotMatch(source, /^import Hls from "hls\.js";$/m);
  assert.match(source, /await import\("hls\.js"\)/);
});

test("Flares row is never hidden: no Flares shows its 4:5 labeled placeholders", async () => {
  const states = (items) => {
    let index = 0;
    return (initial) => [index++ === 0 ? items : initial, () => {}];
  };
  const render = async (items, props) => {
    const { BrandFlares } = await load("app/manufacturers/brand-flares.tsx", {
      captureProductEvent: () => {},
      isFourByFive: () => true,
      flaresRollout: () => null,
      useEffect: () => {},
      useState: states(items),
    });
    return renderToStaticMarkup(
      React.createElement(BrandFlares, {
        slug: "hardy-rifles",
        brandName: "Hardy Rifles",
        ...props,
      }),
    );
  };
  for (const [items, props] of [
    [[], { showPlaceholders: true, placeholderTiles: 5 }],
    [[], {}],
    [null, { placeholderTiles: 5 }],
    [[], { placeholderTiles: 5, embedded: true }],
  ]) {
    const empty = await render(items, props);
    assert.match(empty, /<h2 id="hardy-rifles-flares-heading">Flares<\/h2>/);
    assert.equal((empty.match(/brandRowTile--placeholder/g) ?? []).length, 5);
    assert.equal((empty.match(/data-placeholder-kind="flare"/g) ?? []).length, 5);
    assert.doesNotMatch(empty, /<img|<p|<button|Posts from/);
  }
  const flare = {
    id: "f1",
    body: "Real post",
    alt: "Rifle",
    imagePath: "/fixture/f1.webp",
    width: 1080,
    height: 1350,
    counts: { hit: 0, miss: 0, bunker: 0, flip: 0 },
  };
  const real = await render([flare], { showPlaceholders: true, placeholderTiles: 5 });
  assert.match(real, /class="flareCard brandRowTile"/);
  assert.match(real, /<div class="brandRowMedia"><img src="\/fixture\/f1.webp"/);
  assert.doesNotMatch(real, /brandRowTile--placeholder/);
  // A packaged Flare photo lists its copies with the drawn width; others stay one file.
  const packaged = { ...flare, imagePath: "/p.webp", srcSet: "/p-384.webp 384w, /p.webp 1440w" };
  const row = await render([packaged], {});
  assert.match(row, /srcSet="\/p-384\.webp 384w, \/p\.webp 1440w" sizes="\(min-width: 1680px\) 336px, 318px"/);
  const dialog = await render([packaged], { embedded: true });
  assert.match(dialog, /sizes="min\(calc\(100vw - 40px\), 500px\)"/);
  assert.match(real, /srcSet="\/fixture\/f1\.webp 1x"/);
  assert.doesNotMatch(real, /sizes=/);
});

test("row tiles use the media standard: 16:9 films, 9:16 Stories, 4:5 Flares, cover images, two-line titles", async () => {
  const css = await read("app/manufacturers/official-media-library.css");
  const rows = css.slice(css.indexOf("/* Brand page rows"));
  assert.match(rows, /\.brandRow--films \{[^}]*--brand-row-ratio: 16 \/ 9;/);
  assert.match(rows, /\.brandRow--stories \{[^}]*--brand-row-ratio: 9 \/ 16;/);
  assert.match(rows, /\.brandRow--flares \{[^}]*--brand-row-ratio: 4 \/ 5;/);
  assert.match(rows, /aspect-ratio: var\(--brand-row-ratio\);/);
  assert.match(rows, /\.brandRowMedia > img \{[^}]*object-fit: cover;/);
  assert.match(rows, /-webkit-line-clamp: 2;/);
  assert.match(rows, /scroll-snap-type: x mandatory;/);
  assert.match(rows, /--brand-row-film: 410px;[\s\S]*--brand-row-story: 225px;/);
  assert.match(
    rows,
    /--brand-row-film: 300px;[\s\S]*--brand-row-story: 150px;[\s\S]*--brand-row-flare: 318px;/,
  );
  assert.match(rows, /--brand-row-film: 420px;/);
  assert.match(rows, /border-radius: 12px;/);
  assert.match(
    rows,
    /\.brandRowTile--placeholder \.brandRowMedia \{ background: var\(--raised\); \}/,
  );
  assert.doesNotMatch(rows, /object-fit: contain/);
});

test("tiles only show a source that already has the tile's shape, so nothing is cropped", async () => {
  const { rows } = await renderChannel([]);
  assert.equal(
    rows.fitsRowRatio(676, 1280, 9 / 16),
    true,
    "the vertical film frame fits a Story tile",
  );
  assert.equal(
    rows.fitsRowRatio(1440, 1800, 9 / 16),
    false,
    "4:5 key art is not cropped into a Story tile",
  );
  assert.equal(
    rows.fitsRowRatio(1800, 1200, 9 / 16),
    false,
    "landscape art is not cropped into a Story tile",
  );
  assert.equal(rows.fitsRowRatio(1920, 1080, 16 / 9), true);
  assert.equal(
    rows.fitsRowRatio(1280, 542, 16 / 9),
    false,
    "2.39:1 is not cropped into a film tile",
  );
  assert.equal(rows.fitsRowRatio(0, 0, 16 / 9), false);
  const source = await read("app/manufacturers/official-media-library.tsx");
  const artwork = source.slice(
    source.indexOf("function RowArtwork"),
    source.indexOf("/** A neutral tile"),
  );
  assert.match(artwork, /\[item\.posterPath, item\.cardArtworkPath\]/);
  assert.match(artwork, /fitsRowRatio\(image\.naturalWidth, image\.naturalHeight, ratio\)/);
  const css = await read("app/manufacturers/official-media-library.css");
  assert.match(css, /\.brandRowMedia > img\[data-fits="false"\] \{ visibility: hidden; \}/);
  const flares = await read("app/manufacturers/brand-flares.tsx");
  assert.match(flares, /items\?\.filter\(\(item\) => isFourByFive\(/, "only 4:5 Flares are drawn");
});
