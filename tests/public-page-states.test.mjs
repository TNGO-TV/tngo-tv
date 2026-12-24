import { load as loadDomain } from "./helpers/studios-fixture.mjs";
const indexing = await loadDomain(
  "lib/domain/public-indexing.ts",
  await loadDomain("lib/domain/public-browsing.ts"),
);
import { fixtureOutboundLink } from "./helpers/outbound-link.mjs";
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
import { photoPage } from "./support/photo-page.mjs";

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
    publicRobots: indexing.publicRobots,
    env: {},
    SkipLink: () => null,
    SiteFrame: ({ children }) => children,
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
    AgeConfirmationProvider: ({ children }) => children,
    ageConfirmedFromCookie: () => false,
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
const brandPresentation = await load("lib/domain/brand-presentation.ts");
// The brand page renders through the real ChannelView; its client rows draw plain tiles here.
async function brandPageDeps() {
  const anchor = ({ children, ...props }) => React.createElement("a", props, children);
  const linkIcons = await load("app/channels/channel-link-icons.tsx", {
    OutboundLink: await fixtureOutboundLink(),
  });
  const row = ({ title, items }) =>
    items.length
      ? React.createElement(
          "section",
          { "aria-label": title },
          React.createElement("h2", null, title),
          items.map((item) =>
            React.createElement(
              "a",
              { key: item.id, href: item.href },
              React.createElement("h3", null, item.title),
            ),
          ),
        )
      : null;
  const { ChannelView } = await load("app/channels/channel-view.tsx", {
    OutboundLink: await fixtureOutboundLink(),
    ChannelLinkIcons: linkIcons.ChannelLinkIcons,
    ChannelRow: row,
    ChannelFlares: ({ items }) => row({ title: "Flares", items }),
    shopMoney: (minor) => `$${(minor / 100).toFixed(2)}`,
    SHOP_ORIGIN: "https://shop.tngo.tv",
  });
  return {
    ChannelView,
    ...(await load("app/brands/brand-contact-action.tsx", {
      PublicAnchor: anchor,
      ChannelLinkIcons: linkIcons.ChannelLinkIcons,
    })),
    ...(await load("app/brands/brand-header-links.tsx", {
      PublicAnchor: anchor,
      ChannelLinkIcon: linkIcons.ChannelLinkIcon,
    })),
    BrandFollow: () => React.createElement("button", { type: "button" }, "Follow"),
    listNewsArticles: async () => [],
    homeNewsStory: () => ({}),
    listFeaturedBrandProducts: async () => ({ products: [], totalCount: 0 }),
    SHOP_ORIGIN: "https://shop.tngo.tv",
    safeJsonLd: (await load("lib/domain/safe-json-ld.ts")).safeJsonLd,
  };
}
const { BrandPage } = await load("app/manufacturers/brand-page.tsx", {
  ...brandPresentation,
  ...(await brandPageDeps()),
  getBrandPresentation: async () => ({ films: [], stories: [], flares: [] }),
});
const domain = await load("lib/domain/homepage.ts");
const homeNews = await load("lib/domain/home-news.ts");
const NextLink = ({ children, ...props }) => React.createElement("a", props, children);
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
const academyLayout = await load("lib/domain/academy-layout.ts");
const carousel = await load("app/ui/use-card-carousel.ts");
const glyph = await load("app/ui/glyph.tsx");
const loadHomeView = (viewport) =>
  load("app/homepage-view.tsx", {
    ...carousel,
    ...glyph,
    ...hooks,
    useViewport: () => viewport,
    Link: NextLink,
    ...homeEditorial,
    ...placecard,
    ...academyLayout,
    RowHeading,
    EditorialTvNavigation: () => null,
    HomeBottomNav: () => null,
    AgeGateBoundary: () => null,
    FilmPlayer: ({ endpoint }) =>
      React.createElement("button", { "data-playback-endpoint": endpoint }, "Play"),
    emptyHomeNewsFeed: homeNews.emptyHomeNewsFeed,
    HomepagePartnerSlot: () => null,
    SiteHeader: () => null,
    TngoAgeGate: () => null,
    TngoActionIcon: ({ kind }) => React.createElement("svg", { "data-icon": kind }),
    CalendarShowcase: () => React.createElement("div", { "data-calendar-showcase": "home" }),
    LiveBroadcastTrailer: () =>
      React.createElement("section", { "data-live-broadcast-trailer": "home" }),
    isDirectVideoUrl: (u) => typeof u === "string" && /\.(mp4|webm)(\?|$)/i.test(u),
    useTngoAgeGate: () => ({ accepted: true, accept() {} }),
    hasCustomerSession: () => false,
    subscribeCustomerSession: () => () => {},
  });
const { HomepageView } = await loadHomeView({ device: "desktop", width: 1440 });
const channel = {
  slug: "hardy-rifles",
  name: "Hardy Rifles",
  channelPath: "/brands/hardy-rifles",
  officialChannelDisclosure: "Official fixture channel",
  hero: { image: "/hardy/carbon-hunter-hero.webp", position: "center" },
};
const watchTime = await load("lib/domain/running-time.ts");
const watchRows = await load("app/watch/watch-ui.tsx", {
  ...watchTime,
  Link: ({ children, ...props }) => React.createElement("a", props, children),
});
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
const watchKit = {
  ...(await load("app/ui/page-head.tsx", {
    Link: ({ children, ...props }) => React.createElement("a", props, children),
  })),
  WatchShell: ({ children }) => React.createElement("div", { className: "wx" }, children),
  Link: ({ children, prefetch: _prefetch, ...props }) => React.createElement("a", props, children),
};
async function watch(channels, query, failed = false, { films = [], filmsFailed = false } = {}) {
  const { default: Page } = await load("app/watch/page.tsx", {
    AgeGateBoundary: () => null,
    ...watchTime,
    ...watchRows,
    ...watchKit,
    watchCatalogue: async (slug) => {
      watchCalls.push({ channelSlug: slug });
      return {
        films: films.filter((f) => !f.shortForm && (!slug || f.channelSlug === slug)),
        channelSlug: slug,
        failed: failed || filmsFailed,
      };
    },
  });
  return renderToStaticMarkup(
    await Page({ searchParams: Promise.resolve(query ? { channel: query } : {}) }),
  );
}
const pof = { slug: "pof-usa", name: "POF USA" };
const pofFilm = {
  ...listedFilm,
  id: "pof_film",
  title: "POF approved film",
  channelSlug: "pof-usa",
  channelName: "POF USA",
  channelPath: "/brands/pof-usa",
};
test("Watch with an empty catalogue shows a films heading and says no films are published", async () => {
  const html = await watch([]);
  assert.match(html, /<h1[^>]*>Films</);
  assert.match(html, /No films are published yet\./);
  assert.doesNotMatch(html, /Stories|Flares|tab=/);
  assert.doesNotMatch(html, /figma|placecard|IMAGE|VIDEO|<video|>Retry</i);
});
test("Watch features the newest film and lists only 16:9 films, one row per channel", async () => {
  const html = await watch([channel, pof], undefined, false, {
    films: [
      pofFilm,
      { ...pofFilm, id: "pof_film_2", title: "Second POF film" },
      listedFilm,
      { ...listedFilm, id: "hardy_story", title: "Hardy story", shortForm: true },
    ],
  });
  assert.match(html, /class="wxHero"/);
  assert.match(html, /<h1[^>]*>POF approved film</);
  assert.match(html, /href="\/watch\/films\/pof_film"[^>]*>.*Play/);
  assert.match(html, /Newest Additions/);
  assert.match(html, /From POF USA/);
  assert.match(html, /aria-label="All films from POF USA"/);
  // A channel with a single film has no row of its own.
  assert.doesNotMatch(html, /From Hardy Rifles/);
  assert.match(html, /href="\/watch\?channel=pof-usa"/);
  assert.doesNotMatch(html, /Hardy story|Stories|Flares|aspect|wxRail-story|wxRail-flare/);
});
test("Watch says so when the catalogue fails and keeps no format links", async () => {
  const html = await watch([], "hardy-rifles", true);
  assert.doesNotMatch(html, />Retry</);
  assert.doesNotMatch(html, /tab=/);
  assert.match(html, /No films are published on this channel yet\./);
  assert.match(html, /href="\/watch"/);
});
test("Watch filter and tiles use real approved titles and permanent links", async () => {
  const html = await watch([channel, pof], "pof-usa", false, { films: [pofFilm, listedFilm] });
  assert.doesNotMatch(html, /href="\/watch\/films\/official_film_1"/);
  assert.match(html, /href="\/watch\/films\/pof_film"/);
  assert.match(html, />POF approved film</);
  assert.match(html, /Films from POF USA/);
});
test("Watch film tiles request the thumbnail at their drawn widths", async () => {
  const markup = await watch([channel], "", false, { films: [listedFilm] });
  const tag = markup
    .match(/<img[^>]*>/g)
    .find((image) => image.includes(`src="${listedFilm.thumbnailPath}"`) && image.includes("400w"));
  assert.ok(tag);
  for (const width of [400, 640, 800, 1280])
    assert.ok(tag.includes(`${listedFilm.thumbnailPath}&amp;width=${width} ${width}w`));
  assert.match(tag, /sizes="[^"]+"/);
});
test("Watch loads only the featured still first and leaves every tile lazy", async () => {
  const html = await watch([pof], "", false, { films: [pofFilm, listedFilm] });
  const images = html.match(/<img[^>]*>/g) ?? [];
  assert.match(images[0], /class="wxHeroArt"/);
  assert.match(images[0], /fetchPriority="high"/i);
  const tiles = images.slice(1);
  assert.ok(tiles.length >= 2);
  assert.ok(tiles.every((tag) => tag.includes('loading="lazy"')));
});
test("Homepage empty database renders every redesigned broadcast section cleanly with zero legacy wireframe labels", () => {
  const html = renderToStaticMarkup(
    React.createElement(HomepageView, { content: domain.defaultHomepage }),
  );
  assert.match(html, /edHomeHero/);
  assert.match(html, /data-live-broadcast-trailer="home"/);
  for (const id of ["channels", "flares-app", "news", "sporting-calendar", "academy"]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  for (const retired of ["about", "how-it-works", "opportunities"]) {
    assert.doesNotMatch(html, new RegExp(`id="${retired}"`));
  }
  assert.match(html, />Flares<\/button>/);
  assert.match(html, />Stories<\/button>/);
  assert.match(html, />Chat<\/button>/);
  assert.doesNotMatch(html, /Posts \(Flares\)|Stories \(Video\)/);
  assert.match(html, /\/homepage\/pof-flare\.webp/);
  assert.doesNotMatch(html, /homeFlaresEditorial|homeFlaresRail|Stories \(Still preview\)/);
  assert.doesNotMatch(html, /For a Like|For a dud|Save for later/);
  assert.match(html, /Open TNGO Social/);
  assert.doesNotMatch(html, /TNGO NEWSROOM/);
  assert.match(html, /Sign up from 1 February 2027/);
  assert.ok(html.includes('href="/watch"'));
  assert.match(html, /Approved Brand Channels will appear here when published/);
  assert.doesNotMatch(
    html,
    /href="\/brands\/proof-research"|MANUFACTURER CHANNEL|BARREL ENGINEERING|PRECISION BALLISTICS/,
  );
  assert.doesNotMatch(html, /href="\/shop"/);
  assert.match(html, /href="\/news\/proof-research-pxt-barrels"/);
  const approved = renderToStaticMarkup(
    React.createElement(HomepageView, {
      content: domain.defaultHomepage,
      brands: [
        { slug: "pof-usa", name: "POF USA", channelPath: "/brands/pof-usa" },
        { slug: "proof-research", name: "PROOF Research", channelPath: "/brands/proof-research" },
      ],
    }),
  );
  assert.match(approved, /href="\/brands\/pof-usa"/);
  assert.match(approved, /BRAND CHANNEL/);
  assert.doesNotMatch(approved, /href="\/brands\/proof-research"/);

  assert.equal(
    (html.match(/id="academy"[\s\S]*$/)[0].match(/class="homeAcademyCard/g) ?? []).length,
    5,
  );
  assert.match(html, /Join TNGO/);
  assert.match(html, /Built for Independence\./);
  assert.match(html, /Built for Freedom\./);
  assert.match(html, /homeHeroAccent[^>]*>Built for Shooters\.</);
  assert.match(html, /\/homepage\/hero\.webp/);
  assert.doesNotMatch(html, /Live Shopping &amp; TNGO Store/);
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
  test(`the redesigned homepage leads with the broadcast hero and live stage at ${width}px`, async () => {
    const { HomepageView } = await loadHomeView({ device, width });
    const html = renderToStaticMarkup(
      React.createElement(HomepageView, {
        content: domain.defaultHomepage,
      }),
    );
    const heroIdx = html.indexOf("edHomeHero");
    const trailerIdx = html.indexOf('data-live-broadcast-trailer="home"');
    const channelsIdx = html.indexOf('id="channels"');
    assert.ok(heroIdx > 0 && trailerIdx > heroIdx && channelsIdx > trailerIdx);
    assert.match(html, /Brand Channels Begin Loading/);
  });
}
test("published channels prioritize POF USA, KelTec, Archon and MDT in a single rail", () => {
  const brands = [
    "berger-bullets",
    "archon-firearms",
    "grayboe-rifle-stocks",
    "keltec",
    "mdt",
    "pof-usa",
    "zin-zan",
  ].map((slug) => ({ slug, name: slug, channelPath: "/brands/" + slug }));
  const html = renderToStaticMarkup(
    React.createElement(HomepageView, { content: domain.defaultHomepage, brands }),
  );
  assert.deepEqual(
    [...html.matchAll(/class="homeStreamName">([^<]+)/g)].map((m) => m[1]),
    [
      "pof-usa",
      "keltec",
      "archon-firearms",
      "mdt",
      "berger-bullets",
      "grayboe-rifle-stocks",
      "zin-zan",
    ],
  );
});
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
      React.createElement(HomepageView, {
        content: domain.defaultHomepage,
        media,
        brands: [{ slug: "pof-usa", name: "POF USA", channelPath: "/brands/pof-usa" }],
      }),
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
  byId.get("brands").title = "Verified Brand Channels";
  byId.get("academy").title = "Structured Marksmanship Faculty";
  byId.get("news").enabled = false;
  const html = renderToStaticMarkup(React.createElement(HomepageView, { content: edited }));
  assert.match(html, /TNGO BROADCAST DESK/);
  assert.match(html, /Built for Competition\./);
  assert.match(html, /Owner-edited homepage introduction\./);
  assert.match(html, /asset_partner_0123456789abcdef0123456789abcdef/);
  assert.match(html, /Verified Brand Channels/);
  assert.match(html, /Structured Marksmanship Faculty/);
  assert.match(html, /\/news\/launch\/austin-buschman-2026-prs-champion\.webp/);
  assert.match(html, /\/news\/launch\/proof-research-pxt-barrels\.webp/);
  assert.doesNotMatch(
    html,
    /\/homepage\/featured-athlete\.webp|\/homepage\/product-spotlight\.webp/,
  );
  assert.match(html, /id="news"/);
  assert.match(html, /Brand Spotlight/);
  assert.doesNotMatch(html, /@range_captain|MEDIA SPEC|DD MON|brands\.tngo\.tv|academy\.tngo\.tv/);
});

const Link = ({ children, ...props }) => React.createElement("a", props, children);
const launchManufacturerChannels = ["archon-firearms", "example-channel"].map(brandChannelFixture);
const launchManufacturerById = (id) => launchManufacturerChannels.find((c) => c.id === id);
async function directory(channels, failed = false) {
  const { default: Page } = await load("app/brands/page.tsx", {
    ...photoPage,
    ...brandPresentation,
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
test("Brand directory with no brands keeps its heading, neutral image slots and way in, with no invented copy", async () => {
  const html = await directory([]);
  assert.match(html, /<h1[^>]*>(?:<span[^>]*>)?Brands</);
  assert.match(html, /href="\/enquire\?intent=brand"/);
  // Owner rule: nothing is hidden when empty; the image slots stay as neutral boxes.
  assert.match(html, /data-placecard="true"/);
  assert.doesNotMatch(html, /type="search"|No published|No matches|Retry directory/);
});
test("Brand directory includes every signed brand destination and its real logo", async () => {
  const html = await directory([
    ...launchManufacturerChannels,
    brandChannelFixture("proof-research"),
  ]);
  assert.doesNotMatch(html, /href="\/brands\/proof-research"/);
  assert.match(html, /Run your own channel/);
  for (const brand of launchManufacturerChannels)
    assert.ok(html.includes('href="' + brand.channelPath + '"'));
  // Each signed brand is listed once.
  for (const brand of launchManufacturerChannels)
    assert.equal(
      (html.match(new RegExp('href="' + brand.channelPath + '"', "g")) || []).length,
      1,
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
  // An empty channel says so in words instead of drawing placeholder tiles.
  assert.match(html, /has not published anything yet\./);
  assert.doesNotMatch(html, /placecard|figma/i);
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
test("brand pages show the brand's own banner, name, mark and Follow, and no media without approved media", async () => {
  for (const brand of launchManufacturerChannels) {
    const html = renderToStaticMarkup(await BrandPage({ channel: brand }));
    assert.doesNotMatch(html, /<video|<iframe/, "no media without approved brand media");
    if (brand.hero.image) assert.ok(html.includes(`src="${brand.hero.image}"`));
    else {
      assert.match(html, /class="channelBanner tv-neutral-box"/);
      assert.doesNotMatch(html, /<img[^>]+src="(?:\/hardy\/|\/brands\/(?:archon|grayboe|hardy)\/)/);
    }
    assert.match(html, new RegExp(`<h1[^>]*>${brand.name}</h1>`));
    assert.match(html, />Follow</);
    assert.doesNotMatch(html, />(?:Label|Title)<|1920×1080|placecard/);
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
      channel.contact.officialUrl +
        "?utm_source=tngo.tv&utm_medium=referral&utm_campaign=brand_page",
    );
  } finally {
    await browser.close();
  }
});

test("brand pages fill banner and the Films row from approved brand films", async () => {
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
    ...(await brandPageDeps()),
    getBrandPresentation: async () => ({ films, stories: [], flares: [], banner: films[0] }),
  });
  const brand = launchManufacturerChannels.find((c) => c.slug === "archon-firearms");
  const html = renderToStaticMarkup(await Filled({ channel: brand }));
  for (const film of films) {
    assert.ok(html.includes(`href="/watch/films/${film.id}"`), film.id);
    assert.ok(html.includes(`>${film.title}<`), film.title);
  }
  assert.ok(html.includes("brand-still/archon-firearms?item=f1"));
  // The films row plays each film; the header has no separate Play button.
  assert.doesNotMatch(html, />Play</);
  assert.ok(html.includes(`>${brand.name}</h1>`));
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
    ...photoPage,
    Link,
    CreatorBottomNav: () => null,
    SiteHeader: () => null,
    AgeGateBoundary: () => null,
    FrameFooter: () => null,
    CREATOR_SIGN_UP_PATH: "/creators/sign-up",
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
      } else if (pathname === "/social" || pathname.startsWith("/social/")) {
        // Social is one client app: every /social path renders from its catch-all page.
        await access(new URL("../app/social/[[...path]]/page.tsx", import.meta.url));
      } else if (pathname === "/academy/upcoming/get-prs-ready") {
        await access(new URL("../app/academy/upcoming/[slug]/page.tsx", import.meta.url));
      } else if (pathname.startsWith("/calendar/")) {
        await access(new URL("../app/calendar/[id]/page.tsx", import.meta.url));
      } else if (pathname.startsWith("/news/")) {
        await access(new URL("../app/news/[slug]/page.tsx", import.meta.url));
      } else throw error;
    }
  }
}
test("Creators home opens with its own photo, not a blank box or brand media, and Watch keeps its featured clip", async () => {
  const html = await creators(emptyCreatorRows);
  assert.match(html, /src="\/pages\/creators-960\.webp"/);
  assert.doesNotMatch(html, /data-placecard|tv-neutral-box/);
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
test("Shooting Sports is a kit page with valid local destinations and live calendar/news feeds", async () => {
  const Link = (props) => React.createElement("a", props);
  const { withSchedule } = await load("lib/domain/calendar-schedule.ts", {
    MASTER_CALENDAR_2027_EVENTS: [],
  });
  const { default: Page } = await load("app/shooting-sports/page.tsx", {
    ...photoPage,
    withSchedule,
    Link,
    AgeGateBoundary: () => null,
    publishedHomeMedia: async () => [],
    visibleHomeMedia: homeEditorial.visibleHomeMedia,
    LiveBroadcastTrailer: () =>
      React.createElement("section", { "data-live-broadcast-trailer": "shooting-sports" }),
    isDirectVideoUrl: (u) => typeof u === "string" && /\.(mp4|webm)(\?|$)/i.test(u),
    listCalendarEvents: async () => [
      {
        id: "ev_match_1",
        name: "National Precision Match",
        date: "2027-03-14",
        discipline: "PRS",
        location: "Texas",
      },
    ],
    homepageNewsFeed: async () => ({
      categories: {
        sport: [
          {
            slug: "sport-finals",
            headline: "Finals recap from the line",
            date: "2026-12-09",
            href: "/news/sport-finals",
          },
        ],
      },
    }),
  });
  const html = renderToStaticMarkup(await Page());
  await checkLocalDestinations(html);
  assert.match(html, /<h1[^>]*>Shooting sports</);
  assert.match(html, /Upcoming matches/);
  assert.match(html, /National Precision Match/);
  assert.match(html, /Finals recap from the line/);
  assert.doesNotMatch(html, /<video|<iframe|data-figma/);
});

for (const [file, path, title] of [
  ["app/page.tsx", "/", "TNGO TV — Independent Firearms Media"],
  ["app/watch/page.tsx", "/watch", "Watch | TNGO TV"],
  ["app/creators/page.tsx", "/creators", "Creators | TNGO TV"],
  ["app/live-shopping/page.tsx", "/live-shopping", "Live Shopping | TNGO TV"],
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
        root.generateMetadata(),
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
    // The reload-once effect only runs in a browser; static markup never runs effects.
    const { default: Page } = await load(`app/manufacturers/${file}.tsx`, {
      useReloadOnceAfterError: () => {},
    });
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
    'class="homeIntro',
    'data-live-broadcast-trailer="home"',
    'id="flares-app"',
    'id="channels"',
    'id="news"',
    'id="sporting-calendar"',
    'id="academy"',
  ].map((marker) => html.indexOf(marker));
  // The site footer comes from the root layout; the homepage draws none of its own.
  assert.doesNotMatch(html, /<footer/);
  assert.ok(
    order.every((at, i) => at >= 0 && (!i || at > order[i - 1])),
    order.join(),
  );
  const source = await readFile(new URL("../app/homepage-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /<CardWheel|<HomeFeatures|<FeaturedEvents/);
});
test("Brand page header shows the whole horizontal logo and its banner never cuts the artwork", async () => {
  const hero = "/api/v1/brand-artwork/keltec/logo_on_dark?v=art_dark%3A2";
  const channel = {
    id: "channel_manufacturer_keltec",
    slug: "keltec",
    name: "KelTec",
    description: "",
    verificationStatus: "verified",
    publishingStatus: "active",
    officialChannelDisclosure: "From KelTec’s official channel.",
    relationshipDisclosure: "",
    channelPath: "/brands/keltec",
    hero: {
      image: "/api/v1/brand-artwork/keltec/channel_hero",
      mobileImage: "/api/v1/brand-artwork/keltec/channel_hero_mobile",
      alt: "",
      position: "center",
    },
    contact: { officialUrl: "", recipients: [] },
    logo: {
      hero,
      card: "/api/v1/brand-artwork/keltec/logo_on_light?v=art_light%3A2",
      compact: "/api/v1/brand-artwork/keltec/compact_mark?v=art_mark%3A2",
      alt: "KelTec logo",
      surface: "light",
    },
  };
  const html = renderToStaticMarkup(
    await BrandPage({
      channel: {
        ...channel,
        shopLinks: [
          { label: "Buy Now", href: "https://www.keltecweapons.com/shop/" },
          { label: "Catalogue", href: "https://www.keltecweapons.com/catalog/" },
          { label: "Product Manuals", href: "https://www.keltecweapons.com/manuals/" },
        ],
        socialLinks: [
          {
            provider: "instagram",
            label: "Instagram",
            profileUrl: "https://www.instagram.com/keltecweapons/",
            handle: "",
          },
          {
            provider: "youtube",
            label: "YouTube",
            profileUrl: "https://www.youtube.com/@KelTecWeapons",
            handle: "",
          },
        ],
      },
    }),
  );
  assert.match(
    html,
    /class="channelLogo"[^>]*src="\/api\/v1\/brand-artwork\/keltec\/logo_on_dark\?v=art_dark%3A2&amp;w=240"/,
  );
  // The logo names the brand: the name is kept for screen readers only, with no Play button.
  assert.match(html, /<h1 class="channelNameHidden">KelTec<\/h1>/);
  assert.doesNotMatch(html, /class="tv-h1"/);
  assert.doesNotMatch(html, />Play</);
  const actions = html.slice(html.indexOf('class="channelActions channelActions--brand"'));
  const order = [
    "Follow",
    "Buy Now",
    "Catalogue",
    "Product Manuals",
    "KelTec on Instagram",
    "KelTec on YouTube",
  ].map((label) => actions.indexOf(label));
  assert.ok(
    order.every((at, index) => at > 0 && (index === 0 || at > order[index - 1])),
    String(order),
  );
  assert.match(html, /class="channelLogo"[^>]*alt="KelTec logo"/);
  assert.doesNotMatch(html, /compact_mark/);
  assert.doesNotMatch(html, /class="channelMark"/);
  const css = await readFile(new URL("../app/channels/channel-page.css", import.meta.url), "utf8");
  const banner = css.match(/\.channelBanner \{[^}]*\}/)[0];
  assert.match(banner, /aspect-ratio: 16 \/ 9/);
  assert.doesNotMatch(banner, /max-height/);
  assert.match(
    css,
    /\.channelLogo \{[^}]*height: 72px;[^}]*aspect-ratio: 3 \/ 1;[^}]*object-fit: contain;/,
  );
  // On phones the name takes its own full-width row, so it never breaks mid-word beside the logo.
  const phone = css.slice(css.indexOf("@media (max-width: 767px)"));
  assert.match(phone, /\.channelTitle \{[^}]*order: 3;[^}]*flex-basis: 100%;/);
});

test("Brand page Flares read as social posts: picture, then a two-line caption in reading type with more", async () => {
  const css = await readFile(new URL("../app/channels/channel-page.css", import.meta.url), "utf8");
  const caption = css.match(/\.channelFlareCaption \{[^}]*\}/)[0];
  assert.match(caption, /-webkit-line-clamp: 2;/);
  assert.match(caption, /height: calc\(2 \* 1\.45em\);/);
  assert.match(caption, /font-weight: 400;/);
  assert.match(caption, /font-size: 15px;/);
  const media = await readFile(
    new URL("../app/channels/channel-media.tsx", import.meta.url),
    "utf8",
  );
  assert.match(media, /<FlareCaption text=\{item\.body\} \/>/);
  assert.match(media, /… more/);
});

test("Brand page Stories and films carry a play mark and running time; Flares do not", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const [media, library, badge, css] = await Promise.all([
    read("../app/channels/channel-media.tsx"),
    read("../app/brands/[slug]/library/page.tsx"),
    read("../app/channels/video-badge.tsx"),
    read("../app/channels/channel-page.css"),
  ]);
  for (const source of [media, library])
    assert.match(source, /<VideoBadge durationMs=\{item\.durationMs\} \/>\s*<h3>/);
  const flares = media.slice(media.indexOf("function ChannelFlaresContent"));
  assert.doesNotMatch(flares, /VideoBadge/);
  assert.match(badge, /<path d="M3 1\.5v9l7\.5-4\.5z"/);
  assert.match(badge, /videoDuration\(durationMs\)/);
  assert.match(
    css,
    /\.channelVideoBadge \{[^}]*position: absolute;[^}]*top: 10px;[^}]*left: 10px;/,
  );
  assert.match(css, /\.channelVideoBadge svg \{\s*color: var\(--color-tv-lime\);/);
});

test("Phones are told to swipe: next card peeks, rows say Swipe for more, Stories show bars and a hint", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const [media, css] = await Promise.all([
    read("../app/channels/channel-media.tsx"),
    read("../app/channels/channel-page.css"),
  ]);
  const phone = css.slice(css.lastIndexOf("@media (max-width: 767px) {\n  .channelRow header"));
  assert.match(phone, /\.channelTrack \{\s*grid-auto-columns: 84%;/);
  assert.match(phone, /\.channelSwipeMore \{\s*display: inline-flex;/);
  assert.match(css, /\.channelSwipeMore \{\s*display: none;/);
  assert.equal(media.match(/<SwipeForMore \/>/g).length, 2);
  assert.match(media, /Swipe for more/);
  assert.match(media, /className="channelStoryProgress"/);
  assert.match(media, /Swipe up for the next Story/);
  assert.match(media, /matchMedia\?\.\("\(pointer: coarse\)"\)\.matches/);
  assert.match(media, />Next Story<\/button>/);
  assert.match(media, />Previous Story<\/button>/);
});
