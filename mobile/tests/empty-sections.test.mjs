import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { homeSlots } from "../src/public-content.ts";
import { academyChannels } from "../src/site-data.ts";
import { AppError } from "../src/contracts.ts";

const tngoIcons = Object.fromEntries(
  [
    "TngoHomeIcon",
    "TngoFeedIcon",
    "TngoWatchIcon",
    "TngoStoreIcon",
    "TngoEventsIcon",
    "TngoSearchIcon",
    "TngoMessagesIcon",
    "TngoAlertsIcon",
    "TngoSquadIcon",
    "TngoRangeDayIcon",
    "TngoFeaturedIcon",
    "TngoAcademyIcon",
    "TngoExternalHandoffIcon",
    "TngoFflShieldIcon",
  ].map((name) => [name, name]),
);
async function load(file, deps) {
  deps = {
    useThemeColors: () => colors,
    useThemeMode: () => "light",
    themeColors: { light: colors, dark: colors },
    ThemeModeContext: { Provider: "ThemeProvider" },
    AppError,
    ...tngoIcons,
    ...deps,
  };
  const source = await readFile(new URL(`../src/${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body =
    ast.statements
      .filter((n) => !ts.isImportDeclaration(n))
      .map((n) => n.getFullText(ast))
      .join("\n") +
    (file === "App.tsx" ? "\nexport {FilmPlayer,Page,Brand,MediaRows,Home};" : "") +
    (file === "home-screen.tsx" ? "\nexport {HomeWatch,HomeBrands};" : "") +
    (file === "watch-screen.tsx" ? "\nexport {Featured,RangeDay};" : "");
  const key = `empty_${crypto.randomUUID()}`;
  globalThis[key] = deps;
  const code = ts.transpileModule(
    `const {${Object.keys(deps).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const h = (type, props, ...children) => ({ type, props: props ?? {}, children });
const nodes = (tree) =>
  !tree || typeof tree !== "object"
    ? []
    : Array.isArray(tree)
      ? tree.flatMap(nodes)
      : [tree, ...tree.children.flatMap(nodes)];
const hooks = {
  useState: (v) => [typeof v === "function" ? v() : v, () => {}],
  useEffect() {},
  useCallback: (fn) => fn,
};
const colors = { panel: "#151816" };

test("empty rails retain their heading and exact media shape without invented records", async () => {
  const { Rail, EmptyMedia, Picture } = await load("foundations.tsx", {
    ...hooks,
    h,
    require: (p) => p,
    View: "View",
    Image: "Image",
    Text: "Text",
    ScrollView: "ScrollView",
    Pressable: "Pressable",
    colors,
    StyleSheet: { create: (v) => v },
  });
  for (const ratio of [16 / 9, 9 / 16, 4 / 5]) {
    const tree = Rail({
      title: "Films",
      items: [],
      width: 350,
      ratio,
      render() {
        throw Error("No content to render");
      },
    });
    const empty = nodes(tree).find((n) => n.type === EmptyMedia);
    assert.equal(empty.props.ratio, ratio);
    const slot = EmptyMedia(empty.props);
    assert.equal(slot.props.style.width, 350);
    assert.equal(slot.props.style.height, 350 / ratio);
    assert.ok(!JSON.stringify(slot).match(/placeholder|\d+:\d+|size label/i));
  }
  assert.equal(Picture({ uri: null, ratio: 4 / 5, width: 350, alt: "" }).type, EmptyMedia);
});

test("Home keeps every section, in order, when nothing is published", async () => {
  const { HomeScreen, HomeWatch, HomeBrands } = await load("home-screen.tsx", {
    ...hooks,
    Trailer: "Trailer",
    Rail: "Rail",
    Tile: "Tile",
    SquadList: "SquadList",
    MissingChannels: "MissingChannels",
    siteImage: (value) => value,
    React: { Fragment: "fragment" },
    h,
    View: "View",
    Image: "Image",
    Pressable: "Pressable",
    ScrollView: "ScrollView",
    Action: "Action",
    Copy: "Copy",
    Picture: "Picture",
    EmptyMedia: "EmptyMedia",
    colors,
    palette: { light: {} },
    academyChannels,
    homeSlots,
    usePublicResource: () => ({ data: { media: [], events: [] } }),
    LiveShoppingEntry: "LiveShoppingEntry",
    CalendarPreview: "CalendarPreview",
    PublicStatus: "PublicStatus",
  });
  const tree = HomeScreen({ api: {}, width: 350, open() {}, news: "News", footer: "Footer" });
  const sections = nodes(tree)
    .map((n) => n.props.testID)
    .filter(Boolean);
  assert.deepEqual(sections, [
    "home-screen",
    "home-trailer",
    "home-calendar",
    "home-squad",
    "home-academy",
  ]);
  assert.equal(tree.children[1], "News");
  const parts = tree.children.map((node) => node.type);
  assert.ok(parts.indexOf(HomeWatch) > 0 && parts.indexOf(HomeBrands) > parts.indexOf(HomeWatch));
  assert.equal(tree.children.at(-1).children[0], "Footer");
  const calendar = nodes(tree).find((n) => n.type === "CalendarPreview");
  assert.deepEqual(calendar.props.events, []);
  const trailer = nodes(tree).find((n) => n.type === "Trailer");
  assert.deepEqual(trailer.props, {
    video: null,
    poster: null,
    title: "Live broadcasts",
    width: 350,
  });
  const opened = [];
  const watch = HomeWatch({ api: {}, width: 350, open: (href) => opened.push(href), onFlare() {} });
  assert.deepEqual(
    nodes(watch)
      .filter((n) => n.type === "Rail")
      .map((n) => [n.props.title, n.props.items]),
    [
      ["Watch", []],
      ["Flares", []],
    ],
  );
  nodes(watch)
    .find((n) => n.type === "Action")
    .props.onPress();
  assert.deepEqual(opened, ["/watch"]);
  assert.ok(!JSON.stringify(tree).match(/placeholder|DD MON|event_[0-9]/));
});

test("empty Sporting calendar preserves five row slots without inventing dates or events", async () => {
  const { CalendarPreview } = await load("calendar-screens.tsx", {
    ...hooks,
    h,
    React: { Fragment: "fragment" },
    View: "View",
    ScrollView: "ScrollView",
    Pressable: "Pressable",
    Copy: "Copy",
    EmptyMedia: "EmptyMedia",
    colors,
    palette: { light: {} },
  });
  const tree = CalendarPreview({
    events: [],
    width: 350,
    openCalendar() {},
    openEvent() {
      throw Error("No event exists");
    },
  });
  const slots = nodes(tree).filter((n) => n.type === "EmptyMedia");
  assert.equal(slots.length, 5);
  assert.ok(slots.every((n) => n.props.width / n.props.ratio === 76));
  assert.ok(!JSON.stringify(tree).match(/DD|MON|placeholder|event_[0-9]/));
});

test("unavailable playback keeps the main media box and Films section without invented records", async () => {
  let resource = {};
  const store = {
    snapshot: () => ({ pending: false }),
    subscribe() {
      return () => {};
    },
    load() {},
    suspend() {},
    dispose() {},
  };
  const { FilmPlayer } = await load("App.tsx", {
    ...hooks,
    siteImage: (value) => value,
    h,
    React: { Fragment: "fragment" },
    DarkTheme: { colors: {} },
    createNativeStackNavigator: () => ({}),
    colors,
    View: "View",
    Copy: "Copy",
    EmptyMedia: "EmptyMedia",
    Rail: "Rail",
    Tile: "Tile",
    Player: "Player",
    Action: "Action",
    NativeAccess: {},
    useContext: () => true,
    useMemo: (fn) => fn(),
    useSyncExternalStore: (_, snapshot) => snapshot(),
    createFilmActions: () => store,
    usePublicResource: () => resource,
    PanResponder: { create: () => ({ panHandlers: {} }) },
  });
  for (const state of [{}, { error: Error("unavailable") }]) {
    resource = state;
    const tree = FilmPlayer({
      api: {},
      id: "film_1",
      width: 350,
      more() {},
      play() {},
      signedIn: false,
      signIn() {},
    });
    const slot = nodes(tree).find((node) => node.type === "EmptyMedia");
    assert.equal(slot.props.width, 350);
    assert.equal(slot.props.ratio, 16 / 9);
    const rail = nodes(tree).find((node) => node.type === "Rail");
    assert.equal(rail.props.title, "Films");
    assert.deepEqual(rail.props.items, []);
    assert.equal(rail.props.ratio, 16 / 9);
    assert.ok(!nodes(tree).some((node) => node.type === "Player"));
  }
});

const shellColors = {
  ...colors,
  cinema: "#0B0D0C",
  accent: "#C6D92C",
  navIdle: "#9BA59E",
  text: "#F4F5EF",
};
test("Join TNGO opens canonical web signup while the installed app retains its own sign-in flow", async () => {
  const opened = [],
    routes = [];
  const deps = {
    ...hooks,
    h,
    academyChannels,
    InvitationGate: "InvitationGate",
    React: { Fragment: "fragment" },
    DarkTheme: { colors: {} },
    createNativeStackNavigator: () => ({}),
    colors: shellColors,
    View: "View",
    SafeAreaView: "SafeAreaView",
    Pressable: "Pressable",
    Copy: "Copy",
    ScrollView: "ScrollView",
    Mark: "Mark",
    FoundationIcon: "FoundationIcon",
    HomeScreen: "HomeScreen",
    FeedbackButton: "FeedbackButton",
    palette: { light: { page: "#fff" }, dark: { page: "#000" } },
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
    SITE: "https://tngo.tv",
    Linking: {
      openURL: async (url) => {
        opened.push(url);
      },
    },
    publicHref: (value) => value,
  };
  const { Page } = await load("App.tsx", deps);
  const props = {
    route: { name: "Home" },
    navigation: {
      canGoBack: () => false,
      navigate: (name) => routes.push(name),
      push: (name, params) => routes.push([name, params]),
    },
    api: {},
    width: 390,
    authReady: false,
    signOut: async () => {},
  };
  props.storeOn = true;
  let tree = Page({ ...props, signedIn: false });
  nodes(tree)
    .find((node) => typeof node.type === "function" && node.type.name === "Home")
    .props.open("/sign-up");
  assert.deepEqual(opened, ["https://tngo.tv/sign-up"]);
  assert.deepEqual(routes, []);
  tree = Page({ ...props, signedIn: true });
  nodes(tree)
    .find((node) => typeof node.type === "function" && node.type.name === "Home")
    .props.open("/sign-up");
  assert.deepEqual(routes, ["Account"]);
  assert.equal(opened.length, 1);
  const open = nodes(tree).find(
    (node) => typeof node.type === "function" && node.type.name === "Home",
  ).props.open;
  open("/brands/proof-research");
  assert.deepEqual(routes, ["Account"]);
  assert.equal(opened.length, 1);
  open("/news/proof-research-product-spotlight");
  assert.deepEqual(routes.at(-1), ["Article", { slug: "proof-research-product-spotlight" }]);
  assert.equal(opened.length, 1);

  // Cinema Black shell: proprietary TNGO icons, lime only for the active tab.
  const all = nodes(tree);
  const tablist = all.find((node) => node.props.accessibilityRole === "tablist");
  assert.equal(tablist.props.style.backgroundColor, "#0B0D0C");
  const tabs = nodes(tablist).filter((node) => node.props.accessibilityRole === "tab");
  assert.deepEqual(
    tabs.map((tab) => tab.props.accessibilityLabel),
    ["Home", "Feed", "Watch", "Store", "Events"],
  );
  // The one Store switch takes its tab away and leaves the others in place.
  const labels = nodes(Page({ ...props, signedIn: true, storeOn: false }))
    .filter((node) => node.props.accessibilityRole === "tab")
    .map((tab) => tab.props.accessibilityLabel);
  assert.deepEqual(labels, ["Home", "Feed", "Watch", "Events"]);
  const icons = tabs.map((tab) => tab.children.flat().find((n) => n?.type?.startsWith?.("Tngo")));
  assert.deepEqual(
    icons.map((icon) => icon.type),
    ["TngoHomeIcon", "TngoFeedIcon", "TngoWatchIcon", "TngoStoreIcon", "TngoEventsIcon"],
  );
  assert.deepEqual(
    icons.map((icon) => [icon.props.active, icon.props.color]),
    [
      [true, "#C6D92C"],
      [false, "#9BA59E"],
      [false, "#9BA59E"],
      [false, "#9BA59E"],
      [false, "#9BA59E"],
    ],
  );
  for (const name of ["TngoSearchIcon", "TngoAlertsIcon"])
    assert.ok(
      all.some((node) => node.type === name),
      `${name} in the header`,
    );
  assert.ok(!all.some((node) => node.type === "FoundationIcon" && node.props.name !== "Account"));
  const header = all.find(
    (node) => node.props.style?.minHeight === 64 && node.props.style?.flexDirection === "row",
  );
  assert.equal(header.props.style.backgroundColor, "#0B0D0C");
});

test("failed Brand reads retain every media row, the phone banner and About panel", async () => {
  const { Brand, MediaRows } = await load("App.tsx", {
    ...hooks,
    h,
    React: { Fragment: "fragment" },
    DarkTheme: { colors: {} },
    createNativeStackNavigator: () => ({}),
    colors,
    View: "View",
    Copy: "Copy",
    EmptyMedia: "EmptyMedia",
    Picture: "Picture",
    Rail: "Rail",
    Tile: "Tile",
    Pressable: "Pressable",
    Action: "Action",
    FilmRail: "FilmRail",
    usePublicResource: () => ({ error: Error("unavailable") }),
    useWindowDimensions: () => ({ width: 390, height: 844 }),
  });
  for (const tree of [Brand({ api: {}, slug: "tngo", width: 390, play() {} })]) {
    const rows = nodes(tree).find((node) => node.type === MediaRows);
    assert.deepEqual(rows.props.page, { films: [], stories: [], flares: [] });
    assert.deepEqual(
      nodes(MediaRows(rows.props))
        .filter((node) => ["FilmRail", "Rail"].includes(node.type))
        .map((node) => [node.props.title, node.props.items]),
      [
        ["Films", []],
        ["Stories", []],
        ["Flares", []],
      ],
    );
  }
  const brand = Brand({ api: {}, slug: "tngo", width: 390, play() {} });
  assert.ok(
    nodes(brand).some(
      (node) =>
        node.type === "Picture" &&
        node.props.ratio === 9 / 16 &&
        node.props.width === 390 &&
        node.props.uri === null,
    ),
  );
  assert.equal(
    nodes(brand).find((node) => node.props.testID === "brand-about").props.style.minHeight,
    144,
  );
});

test("failed Featured Watch preserves tabs, neutral widescreen slot and error status without invented films", async () => {
  const resource = { error: Error("unavailable") };
  const { WatchScreen, Featured } = await load("watch-screen.tsx", {
    ...hooks,
    Chip: "Chip",
    siteImage: (value) => value,
    h,
    React: { Fragment: "fragment" },
    View: "View",
    Copy: "Copy",
    Pressable: "Pressable",
    Picture: "Picture",
    EmptyMedia: "EmptyMedia",
    Action: "Action",
    PublicStatus: "PublicStatus",
    usePublicResource: () => resource,
  });
  const tree = WatchScreen({
    api: {},
    width: 350,
    query: "",
    play() {
      throw Error("No film exists");
    },
    academy: "Academy",
  });
  const tabs = nodes(tree).filter((n) => n.props.accessibilityRole === "tab");
  assert.deepEqual(
    tabs.map((n) => n.props.accessibilityLabel),
    ["Squad", "Range Day", "Featured", "Academy"],
  );
  assert.deepEqual(
    tabs.map((n) => n.props.accessibilityState.selected),
    [false, false, true, false],
  );
  assert.deepEqual(
    tabs.map((n) => {
      const icon = n.children.flat().find((c) => c?.type?.startsWith?.("Tngo"));
      return [icon.type, icon.props.active];
    }),
    [
      ["TngoSquadIcon", false],
      ["TngoRangeDayIcon", false],
      ["TngoFeaturedIcon", true],
      ["TngoAcademyIcon", false],
    ],
  );
  const feed = nodes(tree).find((n) => n.type === Featured);
  const shown = Featured(feed.props);
  assert.equal(nodes(shown).find((n) => n.type === "PublicStatus").props.resource, resource);
  const slots = nodes(shown).filter((n) => n.type === "EmptyMedia");
  assert.equal(slots.length, 1);
  assert.equal(slots[0].props.width, 350);
  assert.ok(!nodes(shown).some((n) => n.type === "Picture"));
  assert.equal(nodes(shown).find((n) => n.type === "Action").props.label, "My Academy");
});

test("Home shows one published News lead and exactly two dispatches before calendar and Watch", async () => {
  const articles = [1, 2, 3, 4].map((n) => ({
    slug: `news-${n}`,
    title: `Published dispatch ${n}`,
    path: `/news/news-${n}`,
    date: "2026-12-19",
    image: null,
  }));
  const opened = [];
  const { Home } = await load("App.tsx", {
    ...hooks,
    h,
    React: { Fragment: "fragment" },
    DarkTheme: { colors: {} },
    createNativeStackNavigator: () => ({}),
    colors,
    View: "View",
    Pressable: "Pressable",
    Copy: "Copy",
    Picture: "Picture",
    Action: "Action",
    HomeScreen: "HomeScreen",
    usePublicResource: () => ({ data: articles }),
    SITE: "https://tngo.tv",
    Linking: {
      openURL: async (path) => {
        opened.push(path);
      },
    },
  });
  const home = Home({ api: {}, width: 350, open: (path) => opened.push(path) });
  const news = home.props.news;
  assert.equal(news.props.testID, "home-news");
  const links = nodes(news).filter((n) => n.props.accessibilityRole === "link");
  assert.deepEqual(
    links.map((n) => n.props.accessibilityLabel),
    articles.slice(0, 3).map((a) => a.title),
  );
  assert.deepEqual(
    links.map((n) => nodes(n).filter((child) => child.type === "Picture").length),
    [1, 0, 0],
  );
  const lead = nodes(links[0]).find((n) => n.type === "Picture");
  assert.equal(lead.props.ratio, 16 / 9);
  assert.equal(lead.props.width, 350);
  assert.deepEqual(
    links.map(
      (n) =>
        nodes(n).find((child) => child.type === "Copy" && child.props.kind === "label").children[0],
    ),
    ["Latest", "Dispatch", "Dispatch"],
  );
  for (const link of links) link.props.onPress();
  nodes(news)
    .find((n) => n.type === "Action" && n.props.label === "All news")
    .props.onPress();
  assert.deepEqual(opened, ["/news/news-1", "/news/news-2", "/news/news-3", "/news"]);
});

test("Store hands off non-regulated partner gear, optics and TNGO Merch to shop.tngo.tv without regulated links", async () => {
  const opened = [];
  const { StoreScreen, storeBrands } = await load("store-screen.tsx", {
    h,
    React: { Fragment: "fragment" },
    View: "View",
    Pressable: "Pressable",
    Copy: "Copy",
    Action: "Action",
  });
  const tree = StoreScreen({ open: (url) => opened.push(url) });
  const all = nodes(tree);
  assert.deepEqual(
    storeBrands.map((brand) => brand.name),
    ["Leupold Optics", "Vortex Optics", "Grayboe", "MDT", "Mission First Tactical"],
  );
  const links = all.filter((node) => node.props.accessibilityRole === "link");
  for (const brand of storeBrands)
    assert.ok(links.some((link) => link.props.accessibilityLabel.startsWith(`${brand.name},`)));
  assert.ok(
    links.some((link) => link.props.accessibilityLabel.startsWith("TNGO Merch, made in the USA")),
  );
  for (const link of links) link.props.onPress();
  all.find((node) => node.type === "Action").props.onPress();
  assert.equal(opened.length, links.length + 1);
  for (const url of opened) assert.equal(new URL(url).origin, "https://shop.tngo.tv");
  const targets = opened.map((url) => {
    const { pathname, search } = new URL(url);
    return pathname + search;
  });
  assert.ok(targets.includes("/?q=Leupold+Optics"));
  assert.ok(targets.includes("/collections/optics"));
  assert.ok(targets.includes("/collections/apparel"));
  const disclosure = all.find((node) => node.props.testID === "store-handoff-disclosure");
  assert.match(disclosure.props.accessibilityLabel, /Checkout completes on shop\.tngo\.tv/);
  assert.ok(nodes(disclosure).some((node) => node.type === "TngoExternalHandoffIcon"));
  const text = JSON.stringify(tree);
  assert.doesNotMatch(text, /Firearm|Ammunition|FFL|\$\d|Add to cart|Buy now|Purchase|In-App/i);
});
