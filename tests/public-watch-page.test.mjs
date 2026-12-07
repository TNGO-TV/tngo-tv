import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__watch_page_" + crypto.randomUUID().replaceAll("-", "");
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
const film = {
  id: "official_film",
  title: "Approved film & story",
  description: "Approved synopsis <script>unsafe()</script>",
  channelSlug: "verified-brand",
  channelName: "Verified brand",
  disclosure: "Official channel disclosure",
  artworkPath: "/brands/hardy/media/hardy-hunter-forest.webp",
  durationMs: 120000,
  thumbnailPath: "/api/v1/watch/official_film/thumbnail?v=1",
};
const props = { params: Promise.resolve({ itemId: film.id }) };
let moreCalls = [];
const figma = await import("./support/figma-layout-fixture.mjs");
const filmLayouts = JSON.parse(
  await readFile(
    new URL("../app/figma-layouts/data/watch--films--_itemId.json", import.meta.url),
    "utf8",
  ),
);
const footer = await load("app/figma-layouts/footer.ts", { linkLine: figma.bind.linkLine });
const playerStub = ({ endpoint, title, src, captionsEndpoint, poster, className, details }) => {
  assert.equal(src, undefined);
  return React.createElement(
    React.Fragment,
    null,
    React.createElement("video", {
      "data-endpoint": endpoint,
      "data-captions": captionsEndpoint,
      "aria-label": title,
      poster,
      className,
    }),
    details,
  );
};
const { usePublishedShopping } = await load("app/watch/films/[itemId]/published-shopping.ts", {
  useEffect: React.useEffect,
  useState: React.useState,
});
const { FilmFrame } = await load("app/watch/films/[itemId]/film-frame.tsx", {
  FigmaLayoutView: figma.FigmaLayoutView,
  bindDevices: figma.bind.bindDevices,
  bindFooter: footer.bindFooter,
  FilmPlayer: playerStub,
  usePublishedShopping,
  useState: React.useState,
  layouts: filmLayouts,
  useFilmActions: () => ({
    state: { reaction: null, bunker: false, flipped: false },
    busy: false,
    retry: null,
    save: async () => {},
    flip: async () => {},
  }),
});
const seo = await load("lib/domain/video-structured-data.ts");
async function page(record = film, { more = [] } = {}) {
  const rows = await load("app/watch/watch-ui.tsx", {
    Link: ({ children, ...attributes }) => React.createElement("a", attributes, children),
  });
  return load("app/watch/films/[itemId]/page.tsx", {
    ...seo,
    FilmFrame,
    filmTile: rows.filmTile,
    getPublicWatchFilm: async (id) => {
      assert.equal(id, film.id);
      return record;
    },
    notFound: () => {
      throw Error("NOT_FOUND");
    },
    Link: ({ children, ...attributes }) => React.createElement("a", attributes, children),
    WatchShell: ({ children }) => React.createElement("div", null, children),
    AgeGateBoundary: () => null,
    FilmActions: ({ title }) =>
      React.createElement(
        "div",
        { "data-actions": title },
        ["Flip", "Hit", "Miss", "Bunker"].map((label) =>
          React.createElement("button", { key: label, type: "button" }, label),
        ),
      ),
    Rail: rows.Rail,
    Section: rows.Section,
    StoryViewer: ({ film }) =>
      React.createElement("video", { className: "wxPlayer-story", "aria-label": film.title }),
    listPublicCreatorWatchFilms: async () => [],
    listPublicWatchFilms: async (options) => {
      moreCalls.push(options);
      return more;
    },
    FilmPlayer: ({ endpoint, title, src, captionsEndpoint, poster, className, details }) => {
      assert.equal(src, undefined);
      return React.createElement(
        React.Fragment,
        null,
        React.createElement("video", {
          "data-endpoint": endpoint,
          "data-captions": captionsEndpoint,
          "aria-label": title,
          poster,
          className,
        }),
        details,
      );
    },
  });
}
test("permanent watch page renders one approved film in the Player frame and uses only the existing playback endpoint", async () => {
  const { default: Page } = await page(film, {
    more: [
      film,
      { ...film, id: "other_film", title: "Other approved film" },
      { ...film, id: "other_brand_film", channelSlug: "other-brand", title: "Other brand film" },
    ],
  });
  const html = renderToStaticMarkup(await Page(props));
  assert.equal((html.match(/<video/g) || []).length, 1);
  assert.match(html, /<h1[^>]*>(?:<span[^>]*>)?Approved film &amp; story/);
  assert.match(html, /data-endpoint="\/api\/v1\/official-channel-media\/official_film\/playback"/);
  assert.match(html, /href="\/brands\/verified-brand"/);
  assert.match(html, /href="\/watch\/films\/other_film"/);
  assert.doesNotMatch(
    html,
    /href="\/watch\/films\/official_film"/,
    "current film is not repeated under More films",
  );
  assert.doesNotMatch(html, /Other brand film/, "More films never mixes brands");
  assert.deepEqual(moreCalls.at(-1), { channelSlug: "verified-brand" });
  for (const label of ["Flip", "Hit", "Miss", "Bunker"])
    assert.match(html, new RegExp(`<button[^>]*aria-label="${label}"`));
  assert.doesNotMatch(
    html,
    /Official channel disclosure|Published film|Captions are published|OFFICIAL FILM|Browse films/,
  );
  assert.match(html, /data-figma-route="\/watch\/films\/\[itemId\]"/);
  assert.match(html, /Verified brand/);
  assert.doesNotMatch(html, /<script>unsafe/);
  assert.doesNotMatch(html, /application\/ld\+json|uploadDate|manifestUrl|provider_asset_id/);
});
test("watch metadata is unique, stable and contains no invented video dates or token URLs", async () => {
  const { generateMetadata } = await page();
  const metadata = await generateMetadata(props);
  assert.equal(metadata.alternates.canonical, "https://tngo.tv/watch/films/official_film");
  assert.equal(metadata.openGraph.url, metadata.alternates.canonical);
  assert.equal(metadata.title, "Approved film & story | Verified brand | TNGO TV");
  assert.equal(metadata.description, film.description);
  assert.deepEqual(metadata.openGraph.images, ["https://tngo.tv" + film.artworkPath]);
  assert.doesNotMatch(
    JSON.stringify(metadata),
    /uploadDate|duration|manifestUrl|playback|token|robots/,
  );
  const withoutImage = await page({ ...film, artworkPath: null, description: "" });
  const absent = await withoutImage.generateMetadata(props);
  assert.deepEqual(absent.openGraph.images, []);
  assert.equal(absent.twitter.card, "summary");
  assert.equal(absent.description, undefined);
  assert.doesNotMatch(JSON.stringify(absent), /Official channel disclosure/);
});
test("empty same-brand Films row keeps the frame placecards (not hide-empty stub)", async () => {
  const { default: Page } = await page(film, { more: [] });
  const html = renderToStaticMarkup(await Page(props));
  assert.ok(
    (html.match(/data-placecard="true"/g) || []).length >= 3,
    "desktop frame keeps its three film tiles",
  );
  assert.doesNotMatch(html, /wxEmptyMark/);
});
test("private, unknown and ineligible films have no metadata or player", async () => {
  const missing = await page(null);
  assert.deepEqual(await missing.generateMetadata(props), {});
  await assert.rejects(() => missing.default(props), /NOT_FOUND/);
});

test("catalogue only emits permanent page links for signed-ready approved editorial with active disclosure", async () => {
  let row;
  let queries = 0;
  const route = await load("app/api/v1/channels/[slug]/official-media/route.ts", {
    getD1: () => ({
      prepare: () => {
        queries++;
        return { bind: () => ({ all: async () => ({ results: [row] }) }) };
      },
    }),
    isExcludedMarketingVideo: () => false,
    isAllowedFoundingBrandArtwork: () => false,
    getVerifiedBrandChannel: async () => ({
      slug: "verified-brand",
      name: "Verified brand",
      officialChannelDisclosure: "Official channel",
    }),
    muxPlaybackConfigured: () => true,
    shortFormEligibleSql: () => "(1)",
    getBrandCapabilities: async () => ({ plan: "standard", featuredLimit: 3, productLimit: 3 }),
  });
  const ready = {
    id: "film",
    sourceFilename: "film.mp4",
    archiveFilename: "film.mp4",
    mediaKind: "video",
    mimeType: "video/mp4",
    publicTitle: "Approved title",
    approvedTitle: "Approved title",
    editorialVersion: 1,
    officialDisclosure: "Official authorship",
    playbackStatus: "stream_ready",
    playbackSourceKind: "mux",
    streamAssetReady: 1,
  };
  for (const [changes, expected] of [
    [{}, "/watch/films/film"],
    [{ editorialVersion: null }, null],
    [{ officialDisclosure: null }, null],
    [{ officialDisclosure: "\n " }, null],
    [{ approvedTitle: "" }, null],
    [{ streamAssetReady: 0 }, null],
    [
      {
        playbackStatus: "public_preview_ready",
        playbackSourceKind: "public_site_asset",
        previewPlaybackPath: "/film.mp4",
      },
      null,
    ],
  ]) {
    row = { ...ready, ...changes };
    const before = queries;
    const result = await route.GET(new Request("https://tngo.tv"), {
      params: Promise.resolve({ slug: "verified-brand" }),
    });
    const item = (await result.json()).items[0];
    if (row.playbackSourceKind === "public_site_asset") {
      assert.equal(item.playbackStatus, "preparing");
      assert.equal(item.playbackEndpoint, null);
      assert.equal(item.playbackKind, null);
      assert.equal(item.previewPlaybackPath, undefined);
    }
    assert.equal(item.watchPagePath, expected);
    assert.equal(queries - before, 1, "no per-film lookup query");
  }
});

test("official library exposes an accessible permalink only when the server supplies eligibility", async () => {
  const { groupBrandFilms } = await load("lib/domain/brand-film-groups.ts");
  const videoLibrary = await load("lib/domain/brand-video-library.ts");
  const { selectPublicGalleryImages } = await load("lib/domain/public-image-gallery.ts");
  for (const eligible of [true, false]) {
    let stateIndex = 0;
    const item = {
      id: "film",
      title: "Approved film",
      description: "Approved synopsis",
      mediaKind: "video",
      orientation: "landscape",
      collection: "Films",
      channelSection: "Films",
      playbackStatus: "ready",
      playbackKind: "stream_hls",
      playbackEndpoint: "/api/v1/official-channel-media/film/playback",
      previewPlaybackPath: null,
      cardArtworkPath: null,
      watchPagePath: eligible ? "/watch/films/film" : null,
    };
    const library = {
      channel: { name: "Verified brand", disclosure: "Official disclosure" },
      counts: { videos: 1, playableVideos: 1, pendingVideos: 0, images: 0 },
      items: [item],
    };
    const { OfficialMediaLibrary } = await load("app/manufacturers/official-media-library.tsx", {
      ShortFormRail: () => null,
      BrandFlares: () => null,
      groupBrandFilms,
      selectPublicGalleryImages,
      ...videoLibrary,
      useState: (initial) => [stateIndex++ === 4 ? library : initial, () => {}],
      useEffect: () => {},
      useMemo: (fn) => fn(),
      useCallback: (fn) => fn,
      useRef: (initial) => ({ current: initial }),
    });
    const html = renderToStaticMarkup(
      React.createElement(OfficialMediaLibrary, {
        view: "library",
        slug: "verified-brand",
        brandName: "Verified brand",
        disclosure: "Official disclosure",
      }),
    );
    assert.equal(html.includes('href="/watch/films/film"'), eligible);
    if (eligible) assert.match(html, /aria-label="Open the film page for Approved film"/);
  }
});

async function renderGallery(items, options = {}) {
  const { groupBrandFilms } = await load("lib/domain/brand-film-groups.ts");
  const videoLibrary = await load("lib/domain/brand-video-library.ts");
  const { selectPublicGalleryImages } = await load("lib/domain/public-image-gallery.ts");
  const library = {
    channel: { name: "Verified brand", disclosure: "Official disclosure" },
    counts: {
      videos: 0,
      playableVideos: 0,
      pendingVideos: 0,
      images: items.filter((item) => item.mediaKind === "image").length,
    },
    items,
  };
  let stateIndex = 0;
  const { OfficialMediaLibrary } = await load("app/manufacturers/official-media-library.tsx", {
    ShortFormRail: () => null,
    BrandFlares: () => null,
    groupBrandFilms,
    selectPublicGalleryImages,
    ...videoLibrary,
    useState: (initial) => [stateIndex++ === 4 ? library : initial, () => {}],
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useRef: (initial) => ({ current: initial }),
  });
  return renderToStaticMarkup(
    React.createElement(OfficialMediaLibrary, {
      view: "channel",
      slug: "verified-brand",
      brandName: "Verified brand",
      disclosure: "Official disclosure",
      ...options,
    }),
  );
}
const photograph = (id, path, extra = {}) => ({
  id,
  title: id,
  description: "",
  mediaKind: "image",
  orientation: "landscape",
  localPreviewPath: path,
  ...extra,
});

test("channel gallery omits banners and duplicate images while full-photo links preserve the source and accessible label", async () => {
  const portrait = photograph("portrait", "/fixture/portrait.webp", {
    orientation: "portrait",
    description: "Product detail",
  });
  const items = Object.freeze([
    Object.freeze(photograph("hero", "/fixture/hero.webp")),
    Object.freeze(photograph("mobile", "/fixture/mobile.webp")),
    Object.freeze(portrait),
    Object.freeze(photograph("same-image", "/fixture/portrait.webp")),
    Object.freeze(photograph("missing", null)),
  ]);
  const before = structuredClone(items);
  const html = await renderGallery(items, {
    excludeImagePaths: ["/fixture/hero.webp", "/fixture/mobile.webp"],
  });
  assert.match(html, /<h2>Photographs<\/h2>/);
  assert.equal((html.match(/class="officialStillVisual"/g) || []).length, 1);
  assert.match(
    html,
    /<a class="officialStillVisual" href="\/fixture\/portrait.webp" target="_blank" rel="noopener noreferrer" aria-label="Open full photograph: Product detail \(new tab\)"/,
  );
  assert.match(
    html,
    /<img src="\/fixture\/portrait.webp" alt="Verified brand: Product detail" loading="lazy"/,
  );
  assert.doesNotMatch(html, /\/fixture\/(?:hero|mobile)\.webp/);
  assert.deepEqual(items, before);
  assert.equal(portrait.orientation, "portrait");
});

test("full library retains banner originals with accessible photograph links", async () => {
  const items = [
    photograph("hero", "/fixture/hero.webp"),
    photograph("portrait", "/fixture/portrait.webp", { orientation: "portrait" }),
  ];
  const html = await renderGallery(items, {
    view: "library",
    excludeImagePaths: ["/fixture/hero.webp"],
  });
  assert.equal((html.match(/class="officialStillVisual"/g) || []).length, 2);
  for (const item of items) assert.ok(html.includes(`href="${item.localPreviewPath}"`));
  assert.match(html, /aria-label="Open full photograph: hero \(new tab\)"/);
});

test("an empty channel gallery disappears when every available photograph is its banner", async () => {
  const html = await renderGallery([photograph("hero", "/fixture/hero.webp")], {
    excludeImagePaths: ["/fixture/hero.webp"],
  });
  assert.doesNotMatch(
    html,
    /class="officialStillSection"|class="officialStillVisual"|<h2>Photographs<\/h2>/,
  );
  assert.match(html, /href="\/brands\/verified-brand\/library">Full media library/);
});

test("brand channel shows Films and Stories and placecards for empty rows", async () => {
  const item = (id, extra) => ({
    id,
    title: id,
    description: "",
    mediaKind: "video",
    orientation: "landscape",
    collection: "Films",
    channelSection: "Films",
    playbackStatus: "ready",
    playbackKind: "stream_hls",
    playbackEndpoint: "/api/v1/official-channel-media/" + id + "/playback",
    cardArtworkPath: null,
    showOnChannel: true,
    selectionVersion: 1,
    videoCategory: "general",
    ...extra,
  });
  const html = await renderGallery([
    item("wide-film"),
    item("phone-story", { orientation: "portrait", shortForm: true }),
    item("not-ready", {
      playbackStatus: "preparing",
      playbackKind: null,
      previewPlaybackPath: null,
    }),
  ]);
  assert.match(html, /id="verified-brand-films"/);
  assert.match(html, /<h2 id="verified-brand-films-heading">Films<\/h2>/);
  assert.match(html, /id="verified-brand-stories"/);
  assert.match(html, /<h2 id="verified-brand-stories-heading">Stories<\/h2>/);
  // Populated rows do not add placecard tiles.
  assert.doesNotMatch(html, /brandRowTile--placeholder|data-row-placeholders/);
  assert.match(html, /wide film/);
  assert.match(html, /phone story/);
  assert.doesNotMatch(
    html,
    /not ready|Feature Videos|Product Videos|Instructional Videos|User Experiences/,
  );
  const filmsOnly = await renderGallery([item("wide-film")]);
  assert.match(filmsOnly, /<h2 id="verified-brand-films-heading">Films<\/h2>/);
  assert.match(filmsOnly, /id="verified-brand-stories"/);
  assert.match(filmsOnly, /data-row-placeholders="true"/);
  assert.match(filmsOnly, /brandRowTile--placeholder/);
});

test("Creator watch page uses its own public channel, scoped playback and reviewed caption endpoints", async () => {
  const creator = {
    ...film,
    channelSlug: "creator",
    channelName: "Reviewed Creator",
    channelPath: "/creators/creator",
    playbackEndpoint: "/api/v1/creator-films/official_film/playback",
    captionsEndpoint: "/api/v1/creator-films/official_film/captions",
  };
  const { default: Page } = await page(creator);
  const html = renderToStaticMarkup(await Page(props));
  assert.match(html, /href="\/creators\/creator"/);
  assert.match(html, /data-endpoint="\/api\/v1\/creator-films\/official_film\/playback"/);
  assert.match(html, /data-captions="\/api\/v1\/creator-films\/official_film\/captions"/);
  assert.doesNotMatch(html, /\/brands\/creator|\/official-channel-media\//);
});
test("a Story (9:16) uses the same Watch player at 9:16 with no extra copy", async () => {
  const { default: Page } = await page({ ...film, shortForm: true });
  const html = renderToStaticMarkup(await Page(props));
  assert.match(html, /<video[^>]*class="wxPlayer-story"/);
  assert.doesNotMatch(html, /data-short-form/);
  const words = html
    .replace(/<h1 class="srOnly">[^<]*<\/h1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  assert.deepEqual(words, []);
});
