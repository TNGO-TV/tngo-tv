import { brandChannelFixture } from "./helpers/brand-channel-fixture.mjs";
import { transpileFixture } from "./support/fixture-logger.mjs";
import { embedRequest } from "../lib/server/embed-client.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Actual page/component source; isolated service and shared-shell substitutions.
async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "__public_page_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = {
    React,
    pageFrameForPath: () => undefined,
    FigmaPageFrame: ({ children }) => children,
    ...deps,
  };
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
const hooks = {
  useOpenJoin: () => null,
  useEffect: React.useEffect,
  useState: React.useState,
  useRef: React.useRef,
  useCallback: React.useCallback,
  useMemo: React.useMemo,
};
test("public shell omits disabled account runtime and keeps configured children inside its provider", async () => {
  const Enabled = React.createContext(false);
  let enabled = false,
    calls = 0;
  const Probe = ({ label }) =>
    React.createElement("span", null, `${label}:${React.useContext(Enabled)}`);
  const { default: Root } = await load("app/layout.tsx", {
    env: {},
    embedRequest,
    clerkConfiguration: () => ({ enabled, publishableKey: "pk_test_fixture" }),
    CustomerSession: ({ publishableKey, children }) => {
      calls++;
      assert.equal(publishableKey, "pk_test_fixture");
      return React.createElement(Enabled.Provider, { value: true }, children);
    },
    PolicyFooter: () => React.createElement(Probe, { label: "footer" }),
    AppLifecycle: () => null,
    SiteAnalytics: () => null,
    headers: async () =>
      new Headers({
        "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148",
      }),
    deviceFromRequest: () => "phone",
    DeviceHintProvider: ({ device, children }) => {
      assert.equal(device, "phone");
      return children;
    },
  });
  const render = async () =>
    renderToStaticMarkup(await Root({ children: React.createElement(Probe, { label: "page" }) }));
  assert.match(await render(), /page:false.*footer:false/);
  assert.equal(calls, 0);
  enabled = true;
  assert.match(await render(), /page:true.*footer:true/);
  assert.equal(calls, 1);
  const framed = await embedRequest.run({}, render);
  assert.match(framed, /page:false/);
  assert.doesNotMatch(framed, /footer:/);
  assert.equal(calls, 1);
});
const { HomeMediaPlayer } = await load("app/home-media-player.tsx", hooks);
const { groupBrandFilms } = await load("lib/domain/brand-film-groups.ts");
const videoLibrary = await load("lib/domain/brand-video-library.ts");
const { selectPublicGalleryImages } = await load("lib/domain/public-image-gallery.ts");
const { ShortFormRail } = await load("app/manufacturers/short-form-rail.tsx");
const brandPresentation = await load("lib/domain/brand-presentation.ts");
const figma = await import("./support/figma-layout-fixture.mjs");
const brandsFrame = {
  FigmaLayoutView: figma.FigmaLayoutView,
  layouts: await figma.layout("brands"),
  ...(await figma.brandsBindings()),
};
const { ChannelPage } = await load("app/channels/channel-page.tsx", {
  ChannelRow: () => null,
  ChannelFlares: () => null,
  ChannelPlay: () => null,
  BrandFollow: () => React.createElement("button", null, "Follow"),
});
const { BrandPage } = await load("app/manufacturers/brand-page.tsx", {
  ...brandPresentation,
  ChannelPage,
  ...(await (await import("./support/figma-layout-fixture.mjs")).brandPageDeps()),
  getBrandPresentation: async () => ({ films: [], stories: [], flares: [] }),
});
const { OfficialMediaLibrary } = await load("app/manufacturers/official-media-library.tsx", {
  ...hooks,
  ShortFormRail,
  BrandFlares: () => null,
  groupBrandFilms,
  selectPublicGalleryImages,
  ...videoLibrary,
});
const domain = await load("lib/domain/homepage.ts");
const homeMedia = await load("lib/domain/home-media.ts");
const homeNews = await load("lib/domain/home-news.ts");
const NextLink = ({ children, ...props }) => React.createElement("a", props, children);
const { MediaRow } = await load("app/home-sections/media-rows.tsx", { ...homeMedia });
const homeEditorial = await load("lib/domain/home-editorial.ts");
const RowHeading = ({ title, href, children }) =>
  React.createElement(
    "header",
    null,
    React.createElement("h2", null, title),
    children,
    React.createElement("a", { href }, "More"),
  );
const placecard = await load("app/home-sections/placecard.tsx", {
  FilmPlayer: () => null,
  ...(await load("lib/domain/media-placeholders.ts")),
});
const { HomeNewsSection } = await load("app/home-sections/home-news-section.tsx", {
  ...homeNews,
  ...placecard,
  Link: NextLink,
  RowHeading,
});
const calendarDomain = await load("lib/domain/calendar.ts");
const { CalendarSection } = await load("app/calendar/calendar-ui.tsx", {
  ...placecard,
  ...calendarDomain,
  Link: NextLink,
  RowHeading,
  CalendarMonthFocus: () => null,
});
const { useHomeCatalog } = await load("app/home-sections/use-home-catalog.ts", {
  ...hooks,
  ...homeMedia,
});
const academyLayout = await load("lib/domain/academy-layout.ts");
const homeDesktopFrame = JSON.parse(
  await readFile(new URL("../app/homepage/frames/desktop.json", import.meta.url), "utf8"),
);
const loadHomeView = (viewport) =>
  load("app/homepage-view.tsx", {
    ...hooks,
    useViewport: () => viewport,
    Link: NextLink,
    ...homeMedia,
    ...homeEditorial,
    ...placecard,
    ...academyLayout,
    RowHeading,
    EditorialTvNavigation: () => null,
    HomeBottomNav: () => null,
    EditorialHeader: () => null,
    EditorialFooter: () => React.createElement("footer", null, "© TNGO"),
    CalendarSection,
    FilmPlayer: ({ endpoint }) =>
      React.createElement("button", { "data-playback-endpoint": endpoint }, "Play"),
    emptyHomeNewsFeed: homeNews.emptyHomeNewsFeed,
    MediaRow,
    HomeNewsSection,
    useHomeCatalog,
    HomepagePartnerSlot: () => null,
    SiteHeader: () => null,
    TngoAgeGate: () => null,
    useTngoAgeGate: () => ({ accepted: true, accept() {} }),
  });
const { HomepageView: HomepageFrameView } = await loadHomeView({ device: "desktop", width: 1440 });
const HomepageView = (props) =>
  React.createElement(HomepageFrameView, { frames: { desktop: homeDesktopFrame }, ...props });
const homeServer = {
  ...homeNews,
  articleImage: () => ({ src: "", alt: "" }),
  articlePath: (a) => `/news/${a.slug}`,
  listNewsArticles: async () => [],
  getLatestHeadlineArticle: async () => null,
};
const channel = {
  slug: "hardy-rifles",
  name: "Hardy Rifles",
  channelPath: "/brands/hardy-rifles",
  officialChannelDisclosure: "Official fixture channel",
  hero: { image: "/hardy/carbon-hunter-hero.webp", position: "center" },
};
const watchRows = await load("app/watch/watch-ui.tsx", {
  Link: ({ children, ...props }) => React.createElement("a", props, children),
});
const { FilmPlayer } = await load("app/watch/film-player.tsx", hooks);
const watchCalls = [];
const listedFilm = {
  id: "official_film_1",
  title: "Approved landscape film",
  channelSlug: "hardy-rifles",
  channelName: "Hardy Rifles",
  artworkPath: "/brands/hardy/media/hardy-hunter-forest.webp",
  thumbnailPath: "/api/v1/watch/official_film_1/thumbnail?v=1",
  shortForm: false,
  description: "",
  disclosure: "Official fixture channel",
};
const watchLayouts = await figma.layout("watch");
const watchFrame = {
  ...(await load("app/watch/watch-frame.tsx", {
    FigmaLayoutView: figma.FigmaLayoutView,
    layouts: watchLayouts,
  })),
  layouts: watchLayouts,
  ...(await figma.watchBindings()),
};
let flareCalls = 0;
async function watch(
  channels,
  query,
  failed = false,
  { films = [], stories = [], filmsFailed = false, flares = [], deferFlares = false } = {},
) {
  const { default: Page } = await load("app/watch/page.tsx", {
    AgeGateBoundary: () => null,
    ...watchRows,
    ...watchFrame,
    watchFlares: async () => {
      flareCalls++;
      return flares;
    },
    watchCatalogue: async (slug) => {
      watchCalls.push({ channelSlug: slug });
      return {
        films: films.filter((f) => !slug || f.channelSlug === slug),
        stories: stories.filter((f) => !slug || f.channelSlug === slug),
        flares: deferFlares ? [] : flares,
        deferFlares,
        channelSlug: slug,
        failed: failed || filmsFailed,
      };
    },
  });
  return renderToStaticMarkup(
    await Page({ searchParams: Promise.resolve(query ? { channel: query } : {}) }),
  );
}
const visible = (html) => html.replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ");
const pof = { slug: "pof-usa", name: "POF USA" };
const pofFilm = {
  ...listedFilm,
  id: "pof_film",
  title: "POF approved film",
  channelSlug: "pof-usa",
  channelName: "POF USA",
};
const stories = [
  { ...listedFilm, id: "hardy_story", title: "Hardy story", shortForm: true },
  { ...pofFilm, id: "pof_story", title: "POF story", shortForm: true },
];
// Watch is the approved frame 82:13101 (desktop): 3 Films, 5 Stories and 4 Flares tiles.
const tileCount = 12;
test("Watch empty catalogue keeps Figma Films|Stories|Flares placecards (not hide-empty stubs)", async () => {
  const html = await watch([]);
  assert.match(html, /<h1[^>]*>(?:<span[^>]*>)?Watch</);
  for (const tab of ["films", "stories", "flares"])
    assert.match(html, new RegExp(`href="/watch\\?tab=${tab}#watch-${tab}"`));
  assert.equal(
    (html.match(/data-placecard="true"/g) || []).length,
    tileCount,
    "every empty slot keeps its frame placeholder",
  );
  assert.doesNotMatch(html, /wxBars|Carbon Hunter|<video|>Retry</);
});
test("Watch combines reviewed brands and creators into separate format rows", async () => {
  const html = await watch([channel, pof], undefined, false, {
    films: [pofFilm, listedFilm],
    stories,
  });
  assert.match(html, /POF approved film/);
  assert.match(html, /Approved landscape film/);
  assert.match(html, /Hardy story/);
  assert.match(html, /href="\/watch\/films\/pof_film"/);
  assert.match(html, /href="\/watch\/films\/hardy_story"/);
  assert.equal((html.match(/data-placecard="true"/g) || []).length, tileCount - 4);
  assert.doesNotMatch(html, /wxBars|wxMark|Carbon Hunter/);
});
test("Watch failed catalogue keeps Figma placecards with channel More links and no lime Retry", async () => {
  const html = await watch([], "hardy-rifles", true);
  assert.doesNotMatch(html, />Retry</);
  assert.doesNotMatch(html, /Carbon Hunter/);
  assert.equal((html.match(/data-placecard="true"/g) || []).length, tileCount);
  assert.match(html, /href="\/watch\?channel=hardy-rifles&amp;tab=films#watch-films"/);
});
test("Watch fills the Flares row from the flares source when the catalogue defers it", async () => {
  flareCalls = 0;
  const flare = {
    id: "flare_1",
    title: "Approved flare",
    channelName: "POF USA",
    href: "/social/flares/flare_1",
    image: "/flare.webp",
    kind: "flare",
  };
  const html = await watch([channel], undefined, false, {
    films: [listedFilm],
    stories,
    deferFlares: true,
    flares: [flare],
  });
  assert.equal(flareCalls, 1);
  assert.match(html, /Approved flare/);
  assert.match(html, /href="\/social\/flares\/flare_1"/);
});
test("Watch filter and tiles use real approved titles and permanent links", async () => {
  const html = await watch([channel, pof], "pof-usa", false, {
    films: [pofFilm, listedFilm],
    stories,
  });
  assert.doesNotMatch(html, /href="\/watch\/films\/(?:hardy_story|official_film_1)"/);
  assert.match(html, /pof_story/);
  assert.match(html, /href="\/watch\/films\/pof_film"/);
  assert.match(html, />POF approved film</);
  assert.match(html, /▶ VIDEO/);
});
test("Watch film and story frames request the approved thumbnail at their drawn widths", async () => {
  const markup = await watch([channel], "", false, { films: [listedFilm], stories: [stories[0]] });
  const preload = markup
    .match(/<link[^>]+as="image"[^>]*>/gi)
    ?.find((link) => link.includes(listedFilm.thumbnailPath));
  assert.match(preload ?? "", /imageSrcSet=/i);
  assert.match(preload, /imageSizes=/i);
  for (const item of [listedFilm, stories[0]]) {
    const tag = markup
      .match(/<img[^>]*>/g)
      .find((image) => image.includes(`src="${item.thumbnailPath}"`));
    assert.ok(tag);
    for (const width of [400, 640, 800, 1280]) {
      assert.ok(tag.includes(`${item.thumbnailPath}&amp;width=${width} ${width}w`));
    }
    assert.match(tag, /sizes="[^"]+"/);
  }
});
test("the Watch frame prioritizes one poster and leaves lower rows lazy", async () => {
  const { watchBindings } = await figma.watchBindings();
  const frames = await figma.layout("watch");
  const tile = { href: "/watch", title: "Film", channelName: "Channel" };
  const film = { ...tile, image: listedFilm.thumbnailPath };
  const story = { ...tile, image: stories[0].thumbnailPath + "&story=1" };
  const flare = { ...tile, image: "/flare.webp" };
  for (const [filmRows, storyRows, expected] of [
    [[film], [story], film.image],
    [[film], [], film.image],
    [[], [story], story.image],
    [[], [], flare.image],
  ]) {
    const bindings = watchBindings(
      frames,
      { films: filmRows, stories: storyRows, flares: [flare] },
      "",
      {},
    );
    for (const device of ["phone", "desktop", "tv"]) {
      const high = Object.values(bindings[device]).filter((entry) => entry.image?.priority);
      assert.deepEqual(
        high.map((entry) => entry.image.src),
        [expected],
      );
    }
  }
});

test("Watch Flare tiles keep the frame IMAGE chip; film and story tiles keep VIDEO", async () => {
  const flare = {
    id: "flare1",
    title: "Approved flare",
    channelName: "POF USA",
    href: "/brands/pof-usa#flare-flare1",
    image: "/api/v1/channels/pof-usa/flares/flare1/image?v=1",
    kind: "flare",
    responsive: true,
  };
  const html = await watch([pof], "pof-usa", false, {
    films: [pofFilm],
    stories: [stories[1]],
    flares: [flare],
  });
  assert.match(html, /▶ VIDEO/);
  assert.match(html, />IMAGE</);
  assert.match(html, /src="\/api\/v1\/channels\/pof-usa\/flares\/flare1\/image\?v=1"/);
});
test("Homepage empty database renders every redesigned broadcast section cleanly with zero legacy wireframe labels", () => {
  const html = renderToStaticMarkup(
    React.createElement(HomepageView, { content: domain.defaultHomepage }),
  );
  assert.match(html, /edHomeHero/);
  for (const id of [
    "about",
    "news",
    "sporting-calendar",
    "channels",
    "how-it-works",
    "flares-app",
    "opportunities",
    "academy",
  ]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.equal((html.match(/edHomeFormat-/g) ?? []).length, 3);
  assert.equal((html.match(/edOpportunity/g) ?? []).length, 3);
  assert.equal(
    (html.match(/id="academy"[\s\S]*?edJoin/)[0].match(/class="edCard/g) ?? []).length,
    5,
  );
  assert.match(html, /Join TNGO/);
  assert.match(html, /Built for Independence\./);
  assert.match(html, /TNGO SOCIAL PLATFORM/);
  assert.match(html, /PLATFORM INTEGRITY/);
  assert.doesNotMatch(
    html,
    /isEmpty|homeWheel|TNGO Test|MEDIA SPEC|1920×1080|Verified 18\+|Kids and Teens|13 years or older/i,
  );
});
for (const [device, width] of [
  ["phone", 390],
  ["desktop", 1440],
  ["tv", 1920],
]) {
  test(`the redesigned homepage introduction renders the broadcast headline at ${width}px`, async () => {
    const { HomepageView } = await loadHomeView({ device, width });
    const html = renderToStaticMarkup(
      React.createElement(HomepageView, {
        content: domain.defaultHomepage,
      }),
    );
    const section = html.match(/id="about"[\s\S]*?id="news"/)?.[0];
    assert.ok(section, "spotlights section exists before news");
    assert.match(section, /The range, the workshop, the field\. On screen\./);
  });
}
test("Homepage renders only explicitly published, correctly shaped D1 slot media inside always-on sections", () => {
  const item = {
    slot: "channel-brands",
    image: "/approved.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "",
    alt: "Brand",
    href: "",
    published: 1,
  };
  const render = (media) =>
    renderToStaticMarkup(
      React.createElement(HomepageView, { content: domain.defaultHomepage, media }),
    );
  assert.match(render([item]), /id="channels"/);
  assert.match(render([item]), /approved.webp/);
  assert.match(render([{ ...item, published: 0 }]), /id="channels"/);
  assert.doesNotMatch(render([{ ...item, published: 0 }]), /approved.webp/);
  assert.doesNotMatch(render([{ ...item, width: 1000 }]), /approved.webp/);
});
test("homepage film markup exposes the local playback endpoint only for a signed slot", () => {
  const endpoint = "/api/v1/homepage/slots/hero/playback";
  const slot = {
    slot: "hero",
    width: 1920,
    height: 1080,
    published: 1,
    image: null,
    title: "Film",
    alt: "",
    href: "",
    muxPlaybackId: null,
  };
  const render = (item) =>
    renderToStaticMarkup(
      React.createElement(HomepageView, { content: domain.defaultHomepage, media: [item] }),
    );
  const signed = render({ ...slot, playbackEndpoint: endpoint });
  assert.ok(signed.includes('data-playback-endpoint="' + endpoint + '"'));
  assert.doesNotMatch(signed, /stream\.mux\.com/);
  const legacy = render({ ...slot, muxPlaybackId: "legacyUnsignedPlaybackId" });
  assert.doesNotMatch(legacy, /data-playback-endpoint|legacyUnsignedPlaybackId|stream\.mux\.com/);
});
test("Homepage download slots retain their identity when optional icon or store links are absent", async () => {
  const media = (slot, extra = {}) => ({
    slot,
    image: "/unit-only-media.png",
    muxPlaybackId: null,
    width: slot === "app-screen" ? 390 : slot === "app-icon" ? 100 : 300,
    height: slot === "app-screen" ? 844 : 100,
    title: "",
    alt: "",
    href: "/download",
    published: 1,
    ...extra,
  });
  const cases = [
    ["missing icon", [media("app-store"), media("google-play")], ["app-store", "google-play"]],
    [
      "icon without href",
      [media("app-icon", { href: "" }), media("app-store"), media("google-play")],
      ["app-store", "google-play"],
    ],
    ["unpublished icon", [media("app-icon", { published: 0 }), media("app-store")], ["app-store"]],
    ["only App Store", [media("app-store")], ["app-store"]],
    ["only Google Play", [media("google-play")], ["google-play"]],
    [
      "all slots",
      [media("app-icon"), media("app-store"), media("google-play")],
      ["app-icon", "app-store", "google-play"],
    ],
    ["only icon", [media("app-icon")], ["app-icon"]],
  ];
  for (const [name, badges, expected] of cases) {
    const html = renderToStaticMarkup(
      React.createElement(HomepageView, {
        content: domain.defaultHomepage,
        media: [media("app-screen"), ...badges],
      }),
    );
    assert.deepEqual(
      [...html.matchAll(/<a\b[^>]*data-slot="([^"]+)"/g)].map((match) => match[1]),
      expected,
      name,
    );
  }
  const css = await readFile(
    new URL("../app/home-sections/home-approved.css", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    css,
    /\.edAppBadges[^{}]*:first-child/,
    "optional media must never inherit geometry from DOM position",
  );
  assert.match(css, /\.edAppBadges\s*>\s*a\[data-slot="app-icon"\]\s*\{\s*width:\s*64px/);
  assert.match(
    css,
    /\.edAppBadges\s*>\s*a\[data-slot="app-icon"\]\s+\.edMedia\s*\{\s*aspect-ratio:\s*1\s*;/,
  );
});

test("HomepageView honors /studio/homepage CMS edits, keeps News visible, and omits demo handles", () => {
  const edited = structuredClone(domain.defaultHomepage);
  const byId = new Map(edited.sections.map((section) => [section.id, section]));
  byId.get("hero").label = "TNGO BROADCAST DESK";
  byId.get("hero").title = "Built for Competition.\nBuilt for Shooters.";
  byId.get("hero").text = "Owner-edited homepage introduction.";
  byId.get("hero").image = {
    ...domain.emptyImage,
    src: "/api/v1/homepage/assets/asset_partner_0123456789abcdef0123456789abcdef",
    alt: "Hero artwork",
  };
  byId.get("brands").title = "Verified Manufacturer Channels";
  byId.get("academy").title = "Structured Marksmanship Faculty";
  byId.get("news").enabled = false;
  const html = renderToStaticMarkup(React.createElement(HomepageView, { content: edited }));
  assert.match(html, /TNGO BROADCAST DESK/);
  assert.match(html, /Built for Competition\./);
  assert.match(html, /Owner-edited homepage introduction\./);
  assert.match(html, /asset_partner_0123456789abcdef0123456789abcdef/);
  assert.match(html, /Verified Manufacturer Channels/);
  assert.match(html, /Structured Marksmanship Faculty/);
  assert.match(html, /id="news"/);
  assert.match(html, /Brand Spotlight/);
  assert.doesNotMatch(html, /@range_captain|MEDIA SPEC|DD MON|brands\.tngo\.tv|academy\.tngo\.tv/);
});

const Link = ({ children, ...props }) => React.createElement("a", props, children);
function findElement(tree, predicate) {
  if (!React.isValidElement(tree)) return undefined;
  if (predicate(tree)) return tree;
  for (const child of React.Children.toArray(tree.props.children)) {
    const found = findElement(child, predicate);
    if (found) return found;
  }
}
// Mount the actual player with refs attached before effects, like hydration.
// Native media state may already exist without a new loadedmetadata event.
async function playerFixture(initial = {}) {
  const state = [],
    effects = [],
    pending = [],
    listeners = new Map();
  let cursor = 0,
    tree;
  let props = {
    eyebrow: "Film",
    title: "Carbon Hunter",
    source: "/hardy/carbon-hunter.mp4",
    captions: "/captions.vtt",
  };
  const video = {
    readyState: 4,
    duration: 24.541995,
    currentTime: 12.870521,
    src: "https://fixture.test/hardy/carbon-hunter.mp4",
    currentSrc: "https://fixture.test/hardy/carbon-hunter.mp4",
    ...initial,
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
    },
    removeEventListener(name, callback) {
      listeners.get(name)?.delete(callback);
    },
  };
  const { HomeMediaPlayer: Player } = await load("app/home-media-player.tsx", {
    useState(initialValue) {
      const index = cursor++;
      if (!(index in state)) state[index] = initialValue;
      return [
        state[index],
        (value) => {
          state[index] = typeof value === "function" ? value(state[index]) : value;
        },
      ];
    },
    useRef(initialValue) {
      const index = cursor++;
      if (!(index in state)) state[index] = { current: initialValue };
      return state[index];
    },
    useEffect(effect, deps) {
      const index = cursor++,
        previous = effects[index];
      if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i])))
        pending.push(() => {
          previous?.cleanup?.();
          effects[index] = { deps, cleanup: effect() };
        });
    },
    document: { addEventListener() {}, removeEventListener() {}, fullscreenElement: null },
  });
  function render(next = {}) {
    props = { ...props, ...next };
    cursor = 0;
    tree = Player(props);
    const node = findElement(tree, (node) => node.type === "video");
    if (node) node.props.ref.current = video;
    pending.splice(0).forEach((run) => run());
    return tree;
  }
  const range = () =>
    findElement(tree, (node) => node.type === "input" && node.props.type === "range");
  return {
    video,
    listeners,
    render,
    range,
    time: () => renderToStaticMarkup(findElement(tree, (node) => node.type === "time")),
    event(name) {
      findElement(tree, (node) => node.type === "video").props[name]?.({ currentTarget: video });
      for (const callback of listeners.get(name.slice(2).toLowerCase()) ?? []) callback();
      render();
    },
    close() {
      effects.forEach((effect) => effect.cleanup?.());
    },
  };
}
test("player initializes already-loaded metadata without replaying its metadata event and can seek", async () => {
  const fixture = await playerFixture();
  try {
    fixture.render();
    fixture.event("onPlay");
    assert.equal(fixture.time(), "<time>0:12 / 0:24</time>");
    assert.equal(fixture.range().props.max, 24.541995);
    assert.equal(fixture.range().props.value, 12.870521);
    assert.equal(fixture.range().props.disabled, false);
    fixture.range().props.onChange({ target: { value: "4.5" } });
    fixture.render();
    assert.equal(fixture.video.currentTime, 4.5);
    assert.equal(fixture.range().props.value, 4.5);
    fixture.event("onPause");
    assert.equal(fixture.time(), "<time>0:04 / 0:24</time>");
  } finally {
    fixture.close();
  }
});
test("player recovers later metadata and duration changes while disabling an unknown timeline", async () => {
  const fixture = await playerFixture({
    readyState: 0,
    duration: NaN,
    currentTime: 0,
    currentSrc: "",
  });
  try {
    fixture.render();
    fixture.event("onPlay");
    assert.equal(fixture.range().props.max, 0);
    assert.equal(fixture.range().props.disabled, true);
    Object.assign(fixture.video, {
      readyState: 1,
      duration: 24.541995,
      currentSrc: fixture.video.src,
    });
    fixture.event("onLoadedMetadata");
    assert.equal(fixture.time(), "<time>0:00 / 0:24</time>");
    assert.equal(fixture.range().props.disabled, false);
    fixture.video.duration = 60.5;
    fixture.event("onDurationChange");
    assert.equal(fixture.time(), "<time>0:00 / 1:00</time>");
    assert.equal(fixture.range().props.max, 60.5);
    for (const duration of [NaN, Infinity, -1]) {
      fixture.video.duration = duration;
      fixture.event("onDurationChange");
      assert.equal(fixture.range().props.max, 0);
      assert.equal(fixture.range().props.disabled, true);
    }
    fixture.video.duration = 30;
    fixture.event("onDurationChange");
    assert.equal(fixture.range().props.max, 30);
    Object.assign(fixture.video, { readyState: 0, duration: NaN, currentTime: 0, currentSrc: "" });
    fixture.event("onEmptied");
    assert.equal(fixture.time(), "<time>0:00 / 0:00</time>");
    assert.equal(fixture.range().props.disabled, true);
  } finally {
    fixture.close();
  }
});
test("player discards previous-source metadata and cleans up its media listeners", async () => {
  const fixture = await playerFixture();
  try {
    fixture.render();
    fixture.event("onPlay");
    assert.equal(fixture.range().props.max, 24.541995);
    fixture.video.src = "https://fixture.test/next.mp4";
    fixture.render({ source: "/next.mp4" });
    fixture.render();
    assert.equal(fixture.range().props.max, 0);
    assert.equal(fixture.range().props.value, 0);
    for (const name of ["loadedmetadata", "durationchange", "emptied"])
      assert.equal(fixture.listeners.get(name)?.size, 1);
    Object.assign(fixture.video, { currentSrc: fixture.video.src, duration: 45, currentTime: 0 });
    fixture.event("onLoadedMetadata");
    assert.equal(fixture.range().props.max, 45);
    assert.equal(fixture.range().props.disabled, false);
  } finally {
    fixture.close();
  }
  for (const callbacks of fixture.listeners.values()) assert.equal(callbacks.size, 0);
});
function bubbleKey(tree, predicate, key) {
  function pathTo(node) {
    if (!React.isValidElement(node)) return undefined;
    if (predicate(node)) return [node];
    for (const child of React.Children.toArray(node.props.children)) {
      const path = pathTo(child);
      if (path) return [node, ...path];
    }
  }
  const path = pathTo(tree);
  assert.ok(path, "Keyboard target must exist in the rendered header");
  let stopped = false;
  const event = {
    key,
    stopPropagation() {
      stopped = true;
    },
  };
  for (const node of path.reverse()) {
    node.props.onKeyDown?.(event);
    if (stopped) break;
  }
}
async function headerFixture(AccountNavigation = () => null) {
  let open = false,
    refIndex = 0,
    focused = "";
  const refs = [
    {
      current: {
        focus() {
          focused = "menu";
        },
      },
    },
    {
      current: {
        open: false,
        querySelector() {
          return {
            focus() {
              focused = "explore";
            },
          };
        },
      },
    },
  ];
  const { SiteHeader } = await load("app/site-header.tsx", {
    Link,
    AccountNavigation,
    usePathname: () => "/brands",
    useState: () => [
      open,
      (value) => {
        open = value;
      },
    ],
    useRef: () => refs[refIndex++],
  });
  return {
    render() {
      refIndex = 0;
      return SiteHeader({});
    },
    get open() {
      return open;
    },
    get focused() {
      return focused;
    },
    discover: refs[1].current,
  };
}
test("same-page header search closes the mobile menu and expanded Explore before following its search destination", async () => {
  const fixture = await headerFixture();
  findElement(
    fixture.render(),
    (node) => node.props.className === "mobileNavToggle",
  ).props.onClick();
  assert.equal(fixture.open, true);
  fixture.discover.open = true;
  const search = findElement(fixture.render(), (node) => node.props.className === "siteSearch");
  assert.equal(search.props.href, "/search");
  search.props.onClick();
  assert.equal(fixture.open, false);
  assert.equal(fixture.discover.open, false);
  assert.equal(
    findElement(fixture.render(), (node) => node.props.className === "mobileNavToggle").props[
      "aria-expanded"
    ],
    false,
  );
});
test("mobile menu delegates signed-out and signed-in account actions to the same session component as the header", async () => {
  for (const signedIn of [false, true]) {
    const AccountNavigation = () =>
      signedIn
        ? React.createElement("a", { href: "/account" }, "Fixture member")
        : React.createElement(
            React.Fragment,
            null,
            React.createElement("a", { href: "/sign-in" }, "Sign in"),
            React.createElement("a", { href: "/sign-up", className: "join" }, "Join TNGO"),
          );
    const fixture = await headerFixture(AccountNavigation);
    findElement(
      fixture.render(),
      (node) => node.props.className === "mobileNavToggle",
    ).props.onClick();
    const tree = fixture.render();
    const mobile = findElement(tree, (node) => node.props.className === "mobileAccountActions");
    const desktop = findElement(tree, (node) => node.props.className === "headActions");
    assert.equal(mobile.props.children.type, AccountNavigation);
    assert.equal(desktop.props.children.type, AccountNavigation);
    const html = renderToStaticMarkup(mobile);
    assert.equal(html.includes('href="/sign-up"'), !signedIn);
    assert.equal(html.includes("Fixture member"), signedIn);
    fixture.discover.open = true;
    findElement(tree, (node) => node.type === "nav").props.onClick({
      target: { closest: () => ({ tagName: "A" }) },
    });
    assert.equal(fixture.open, false);
    assert.equal(fixture.discover.open, false);
  }
});
test("Escape from the focused mobile toggle closes the menu and restores toggle focus", async () => {
  const fixture = await headerFixture();
  const isToggle = (node) => node.props.className === "mobileNavToggle";
  findElement(fixture.render(), isToggle).props.onClick();
  assert.equal(fixture.open, true);
  assert.equal(fixture.discover.open, false);
  const toggle = findElement(fixture.render(), isToggle);
  toggle.props.ref.current.focus();
  assert.equal(toggle.props["aria-label"], "Close menu");
  bubbleKey(fixture.render(), isToggle, "Enter");
  assert.equal(fixture.open, true);
  bubbleKey(fixture.render(), isToggle, "Escape");
  assert.equal(fixture.open, false);
  assert.equal(fixture.focused, "menu");
  assert.equal(findElement(fixture.render(), isToggle).props["aria-expanded"], false);
  assert.equal(findElement(fixture.render(), isToggle).props["aria-label"], "Menu");
});
test("Escape closes Explore first and then the mobile menu, restoring the corresponding control focus", async () => {
  const fixture = await headerFixture();
  findElement(
    fixture.render(),
    (node) => node.props.className === "mobileNavToggle",
  ).props.onClick();
  fixture.discover.open = true;
  bubbleKey(fixture.render(), (node) => node.type === "summary", "Escape");
  assert.equal(fixture.discover.open, false);
  assert.equal(fixture.open, true);
  assert.equal(fixture.focused, "explore");
  bubbleKey(fixture.render(), (node) => node.type === "summary", "Escape");
  assert.equal(fixture.open, false);
  assert.equal(fixture.focused, "menu");
});
const { DiscoveryFilter } = await load("app/discovery-filter.tsx", hooks);
const launchManufacturerChannels = ["archon-firearms", "example-channel"].map(brandChannelFixture);
const launchManufacturerById = (id) => launchManufacturerChannels.find((c) => c.id === id);
async function directory(channels, failed = false) {
  const { default: Page } = await load("app/brands/page.tsx", {
    ...brandPresentation,
    ...brandsFrame,
    getBrandMedia: async () => ({ tiles: [], stills: [] }),
    getVerifiedFoundingBrandChannels: async () => {
      if (failed) throw Error("Isolated outage");
      return channels;
    },
  });
  return renderToStaticMarkup(await Page());
}
test("Brand directory outage propagates to recovery instead of claiming no brands exist", async () => {
  await assert.rejects(directory([], true), /Isolated outage/);
});
test("Brand directory empty catalogue keeps the approved frame placeholders and no invented copy", async () => {
  const html = await directory([]);
  assert.match(html, /<h1[^>]*>(?:<span[^>]*>)?Brands</);
  // Owner rule: nothing is hidden when empty; the frame's LOGO and IMAGE slots stay as placecards.
  assert.match(html, /data-placecard="true"/);
  assert.doesNotMatch(html, /type="search"|No published|No matches|Retry directory/);
});
test("Brand directory includes every signed brand destination and its real logo", async () => {
  const html = await directory(launchManufacturerChannels);
  for (const brand of launchManufacturerChannels)
    assert.ok(html.includes('href="' + brand.channelPath + '"'));
  // Each signed brand owns one carousel slide hero and one list row in the approved frame.
  for (const brand of launchManufacturerChannels)
    assert.ok(
      (html.match(new RegExp('href="' + brand.channelPath + '"', "g")) || []).length >= 2,
      brand.channelPath,
    );
  assert.doesNotMatch(html, /No matches|Retry directory|No published brand channels/);
});
test("Brand channel page and metadata resolve eligible channels through the shared template", async () => {
  const brand = launchManufacturerChannels.find((c) => c.slug === "archon-firearms");
  const { default: Page, generateMetadata } = await load("app/brands/[slug]/page.tsx", {
    BrandPage,
    getVerifiedFoundingBrandChannels: async () => [brand],
    notFound: () => {
      throw Error("NOT_FOUND");
    },
  });
  const args = { params: Promise.resolve({ slug: brand.slug }) };
  const element = await Page(args);
  assert.equal(element.type, BrandPage);
  const html = renderToStaticMarkup(await BrandPage(element.props));
  assert.ok(!html.includes(brand.description), "the page carries no legacy description");
  assert.doesNotMatch(html, /Loading the official channel|Full media library|<form/);
  // ChannelPage frame 55:14: Films, Stories and Flares rows keep their placeholder tiles.
  for (const row of ["Films", "Stories", "Flares"]) assert.match(html, new RegExp(`>${row}<`));
  assert.match(html, /data-placecard="true"/);
  assert.ok(html.includes(brand.name));
  assert.equal((await generateMetadata(args)).alternates.canonical, brand.channelPath);
  await assert.rejects(Page({ params: Promise.resolve({ slug: "unknown" }) }), /NOT_FOUND/);
  assert.deepEqual(await generateMetadata({ params: Promise.resolve({ slug: "unknown" }) }), {});
});
test("Brand lookup outage propagates to the error boundary instead of becoming a false not-found", async () => {
  const failure = Error("Isolated catalogue outage");
  const { default: Page, generateMetadata } = await load("app/brands/[slug]/page.tsx", {
    launchManufacturerById,
    getVerifiedFoundingBrandChannels: async () => {
      throw failure;
    },
    notFound: () => {
      throw Error("NOT_FOUND");
    },
  });
  const args = { params: Promise.resolve({ slug: "archon-firearms" }) };
  await assert.rejects(Page(args), (e) => e === failure);
  await assert.rejects(generateMetadata(args), (e) => e === failure);
});
test("brand pages show the Figma layout; slots without approved brand media keep their placeholders", async () => {
  for (const brand of launchManufacturerChannels) {
    const html = renderToStaticMarkup(await BrandPage({ channel: brand }));
    assert.doesNotMatch(html, /<video|<iframe/, "no media without approved brand media");
    // All 14 row tiles (desktop frame 55:14) stay placecards; the banner is the brand's own hero
    // artwork with the name, mark and Follow still showing over it.
    assert.equal(
      (html.match(/data-placecard="true"/g) || []).length,
      (brand.hero.image ? 14 : 15) + (brand.logo.hero ? 0 : 1),
    );
    if (brand.hero.image) {
      // The computer banner lists its smaller copies and asks for the width it is drawn at.
      const banner = html.match(new RegExp(`<img[^>]*src="${brand.hero.image}"[^>]*>`))?.[0] ?? "";
      assert.match(banner, /srcSet="[^"]*-1440\.webp 1440w, [^"]*\.webp 1920w"/);
      assert.match(banner, /sizes="min\(100vw, 1919px\)"/);
    } else {
      assert.doesNotMatch(html, /<img[^>]+src="(?:\/hardy\/|\/brands\/(?:archon|grayboe|hardy)\/)/);
    }
    const heading = html.indexOf("<h1");
    assert.ok(heading > 0);
    for (const id of ["I69:3959;68:107", "I69:3959;68:108", "I69:3959;68:111"]) {
      const at = html.indexOf(`data-figma-node="${id}"`);
      assert.ok(at > 0, id);
      assert.doesNotMatch(
        html.slice(html.lastIndexOf("<", at), at),
        /visibility:hidden/,
        `${id}: the channel name shows over the banner`,
      );
    }
    assert.match(html, />Follow</);
  }
});
test("the desktop brand Contact button opens its links without an enclosing navigation link", async () => {
  const channel = launchManufacturerChannels.find((item) => item.slug === "archon-firearms");
  const html = renderToStaticMarkup(await BrandPage({ channel }));
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage();
    await page.setContent(html);
    const button = page.getByRole("button", { name: "Contact", exact: true });
    assert.equal(await button.evaluate((element) => element.closest("a") === null), true);
    await button.click();
    const panel = page.locator(".brandContactPanel:popover-open");
    assert.equal(await panel.count(), 1);
    assert.equal(
      await panel.locator("a").first().getAttribute("href"),
      channel.contact.officialUrl,
    );
  } finally {
    await browser.close();
  }
});

test("brand pages fill banner, Play and the Films row from approved brand films", async () => {
  const tile = (id, title) => ({
    id,
    title,
    image: `/api/v1/brand-still/archon-firearms?item=${id}&v=1&width=1280`,
    width: 1920,
    height: 1080,
    href: `/watch/films/${id}`,
    playbackEndpoint: `/api/v1/official-channel-media/${id}/playback`,
  });
  const films = [tile("f1", "Archon"), tile("f2", "Control"), tile("f3", "Versatility")];
  const { BrandPage: Filled } = await load("app/manufacturers/brand-page.tsx", {
    ...brandPresentation,
    ...(await (await import("./support/figma-layout-fixture.mjs")).brandPageDeps()),
    ChannelPlay: ({ item }) => React.createElement("a", { href: item.href }, "Play"),
    getBrandPresentation: async () => ({ films, stories: [], flares: [], banner: films[0] }),
  });
  const brand = launchManufacturerChannels.find((c) => c.slug === "archon-firearms");
  const html = renderToStaticMarkup(await Filled({ channel: brand }));
  for (const film of films) {
    assert.ok(html.includes(`href="/watch/films/${film.id}"`), film.id);
    assert.ok(html.includes(`>${film.title}<`), film.title);
  }
  assert.ok(html.includes("brand-still/archon-firearms?item=f1"));
  assert.match(html, />Play</);
  // "Archon Firearms" is longer than the frame's sample name: it runs left-anchored to the banner's inner edge (desktop 1440 − 64 − 152).
  assert.match(
    html,
    /<h1[^>]*width:1224px[^>]*><span class="figmaExactText" style="[^"]*max-width:1224px[^"]*left:0/,
  );
});
test("Brand switcher marks only the current destination and retains directory recovery with no channels", async () => {
  for (const pathname of [
    "/brands",
    "/brands",
    ...launchManufacturerChannels.map((c) => c.channelPath),
  ]) {
    const { BrandChannelSwitcher } = await load("app/manufacturers/brand-channel-switcher.tsx", {
      Link,
      usePathname: () => pathname,
    });
    const html = renderToStaticMarkup(
      React.createElement(BrandChannelSwitcher, { channels: launchManufacturerChannels }),
    );
    if (pathname === "/brands" || pathname === "/brands")
      assert.ok(html.includes('href="/brands" aria-current="page"'));
    else assert.ok(html.includes(`value="${pathname}" selected=""`));
    assert.equal((html.match(/<select/g) || []).length, 1);
    const empty = renderToStaticMarkup(React.createElement(BrandChannelSwitcher, { channels: [] }));
    assert.match(empty, /href="\/brands"/);
  }
});

async function creators(rows, failed = false) {
  const { default: Page } = await load("app/creators/page.tsx", {
    Link,
    CreatorBottomNav: () => null,
    SiteHeader: () => null,
    AgeGateBoundary: () => null,
    FrameFooter: () => null,
    CREATOR_SIGN_UP_PATH: "/creators/sign-up",
    ...(await load("app/creators/creator-rows.tsx")),
    FigmaLayoutView: figma.FigmaLayoutView,
    layouts: await figma.layout("creators"),
    ...(await figma.creatorsBindings()),
    getCreatorHomeRows: async () => {
      if (failed) throw Error("Isolated catalogue outage");
      return rows;
    },
  });
  return renderToStaticMarkup(await Page());
}
const emptyCreatorRows = { channels: [], films: [], stories: [], flares: [] };
async function checkLocalDestinations(html) {
  const { access } = await import("node:fs/promises");
  for (const [, href] of html.matchAll(/<a\b[^>]*href="([^"]+)"/g)) {
    if (href.startsWith("#")) {
      assert.ok(html.includes(`id="${href.slice(1)}"`), `Missing anchor ${href}`);
      continue;
    }
    if (!href.startsWith("/") || href.startsWith("//")) continue;
    const pathname = href.split(/[?#]/)[0];
    try {
      await access(new URL(`../app${pathname === "/" ? "" : pathname}/page.tsx`, import.meta.url));
    } catch (error) {
      if (launchManufacturerChannels.some((c) => c.channelPath === pathname)) {
        await access(new URL("../app/brands/[slug]/page.tsx", import.meta.url));
      } else if (pathname === "/academy/upcoming/get-prs-ready") {
        await access(new URL("../app/academy/upcoming/[slug]/page.tsx", import.meta.url));
      } else throw error;
    }
  }
}
test("Creators home uses a labelled placeholder hero, not brand media, and Watch keeps its featured clip", async () => {
  const html = await creators(emptyCreatorRows);
  // Creator home frame 191:159: the Hero is the frame's labelled media placeholder.
  assert.match(html, /data-placecard="true"/);
  assert.doesNotMatch(html, /tngo-icon/);
  assert.doesNotMatch(html, /hardy|carbon-hunter|creatorFilmArtwork/i);
  const destination = await watch([]);
  assert.doesNotMatch(destination, /Carbon Hunter|<video/);
});
test("Creators home renders published rows and falls back to placeholder tiles per row, including an outage", async () => {
  const published = {
    channels: [
      {
        slug: "reviewed",
        name: "Reviewed Creator",
        href: "/creators/reviewed",
        image: "/api/v1/creator-artwork/reviewed/logo_on_light",
        alt: "",
      },
    ],
    films: [
      {
        id: "f1",
        title: "A reviewed film with a long title that wraps",
        href: "/watch/films/f1",
        image: "/api/v1/creator-artwork/reviewed/channel_hero",
        alt: "",
      },
    ],
    stories: [],
    flares: [],
  };
  const html = await creators(published);
  await checkLocalDestinations(
    html.replace(/href="\/(?:creators\/reviewed|watch\/films\/f1)"/g, ""),
  );
  assert.match(html, /A reviewed film with a long title that wraps/);
  assert.doesNotMatch(html, /Reviewed Creator|creator-channels/);
  assert.equal((html.match(/data-placeholder="true"/g) ?? []).length, 0);
  for (const failed of [false, true]) {
    const empty = await creators(emptyCreatorRows, failed);
    await checkLocalDestinations(empty);
    assert.equal((empty.match(/data-placeholder="true"/g) ?? []).length, 0);
    assert.match(empty, /href="\/creators\/sign-up"/);
    assert.doesNotMatch(empty, /Drafts stay private|Live payments|enquire/);
  }
});
test("Shooting Sports is the approved frame with valid local destinations and no media", async () => {
  const figma = await import("./support/figma-layout-fixture.mjs");
  const layouts = JSON.parse(
    await readFile(
      new URL("../app/figma-layouts/data/shooting-sports.json", import.meta.url),
      "utf8",
    ),
  );
  const { default: Page } = await load("app/shooting-sports/page.tsx", {
    AgeGateBoundary: () => null,
    FigmaLayoutView: figma.FigmaLayoutView,
    layouts,
  });
  const html = renderToStaticMarkup(Page());
  await checkLocalDestinations(html);
  assert.match(html, /data-figma-route="\/shooting-sports"/);
  assert.match(html, /Beyond the score/);
  assert.doesNotMatch(html, /<video|<iframe/);
});

for (const [file, path, title] of [
  ["app/page.tsx", "/", "TNGO TV — Independent Firearms Media"],
  ["app/watch/page.tsx", "/watch", "Watch | TNGO TV"],
  ["app/creators/page.tsx", "/creators", "Creators | TNGO TV"],
  ["app/shooting-sports/page.tsx", "/shooting-sports", "Shooting Sports | TNGO TV"],
])
  test(`Public metadata serializes the canonical destination and review restrictions: ${path}`, async () => {
    const { MetadataHead, mergeMetadata, resolveModuleMetadata } =
      await import("../node_modules/vinext/dist/shims/metadata.js");
    const root = await load("app/layout.tsx");
    const page = await load(file);
    // Query values must not turn filter/tracking variants into separate canonical pages.
    const metadata = mergeMetadata(
      [
        root.metadata,
        await resolveModuleMetadata(page, {}, { channel: "hardy-rifles", utm_source: "fixture" }),
      ].filter(Boolean),
    );
    const html = renderToStaticMarkup(React.createElement(MetadataHead, { metadata }));
    assert.ok(html.includes(`href="https://tngo.tv${path}"`), html);
    assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
    assert.ok(html.includes(`<title>${title.replaceAll("&", "&amp;")}</title>`), html);
    assert.match(html, /<meta name="description" content="[^"]+"/);
    assert.match(html, /<meta name="robots" content="noindex, nofollow, nocache"/);
    assert.match(html, /<meta name="googlebot" content="noindex, nofollow, noimageindex"/);
    assert.doesNotMatch(html, /utm_source|\?channel=/);
  });

test("Brand routes register their own error and not-found recovery boundaries", async () => {
  const { appRouter, invalidateAppRouteCache } =
    await import("../node_modules/vinext/dist/routing/app-router.js");
  const { fileURLToPath } = await import("node:url");
  invalidateAppRouteCache();
  const routes = await appRouter(fileURLToPath(new URL("../app", import.meta.url)));
  for (const pattern of ["/brands", "/brands/:slug"]) {
    const route = routes.find((r) => r.pattern === pattern);
    assert.ok(route, pattern);
    assert.ok(
      route.errorPaths.some((path) => path.endsWith("/brands/error.tsx")),
      `${pattern}: missing error recovery`,
    );
    assert.ok(
      route.notFoundPaths.some((path) => path?.endsWith("/brands/not-found.tsx")),
      `${pattern}: missing not-found recovery`,
    );
  }
  // Local boundaries must not change other owners' route recovery.
  const academy = routes.find((r) => r.pattern === "/academy");
  assert.ok(!academy.errorPaths.some((path) => path.includes("/manufacturers/")));
});

test("Brand recovery distinguishes a temporary failure from an unavailable channel with safe destinations", async () => {
  for (const [file, title, retry] of [
    ["error", "Brand page could not load.", true],
    ["not-found", "Channel not found.", false],
  ]) {
    const { default: Page } = await load(`app/manufacturers/${file}.tsx`);
    const html = renderToStaticMarkup(
      React.createElement(Page, { error: Error("private fixture detail"), reset: () => {} }),
    );
    assert.ok(html.includes(title));
    assert.equal(html.includes("Retry page"), retry);
    assert.match(html, /href="\/brands">Browse brands/);
    assert.match(html, /href="\/watch">Return to Watch/);
    assert.doesNotMatch(html, /private fixture detail|stack|digest/);
    await checkLocalDestinations(html);
  }
});

test("brand switcher retains the selected brand on its nested public library route", async () => {
  const { BrandChannelSwitcher } = await load("app/manufacturers/brand-channel-switcher.tsx", {
    React,
    Link: ({ children, ...props }) => React.createElement("a", props, children),
    usePathname: () => "/brands/example/library",
  });
  const html = renderToStaticMarkup(
    React.createElement(BrandChannelSwitcher, {
      channels: [{ slug: "example", name: "Example", channelPath: "/brands/example" }],
    }),
  );
  assert.match(html, /<option value="\/brands\/example" selected="">Example<\/option>/);
});

test("Homepage uses the redesigned master section order without the superseded wheel", async () => {
  const html = renderToStaticMarkup(
    React.createElement(HomepageView, { content: domain.defaultHomepage }),
  );
  const order = [
    "edHomeHero",
    'id="about"',
    'id="news"',
    'id="sporting-calendar"',
    'id="channels"',
    'id="how-it-works"',
    'id="flares-app"',
    'id="opportunities"',
    'id="academy"',
    "edJoin",
    "<footer",
  ].map((marker) => html.indexOf(marker));
  assert.ok(
    order.every((at, i) => at >= 0 && (!i || at > order[i - 1])),
    order.join(),
  );
  const source = await readFile(new URL("../app/homepage-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /<CardWheel|<HomeFeatures|<FeaturedEvents/);
});
