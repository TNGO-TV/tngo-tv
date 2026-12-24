// The one site header: four dropdown menus, direct News and Social links, Sign Up and Log in, Search icon,
// and matching mobile accordion drawer rendered once by the root page frame.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./helpers/studios-fixture.mjs";

const Link = ({ children, prefetch: _prefetch, forceJoin: _forceJoin, ...props }) =>
  React.createElement("a", props, children);

function find(tree, predicate) {
  if (!React.isValidElement(tree)) return undefined;
  if (predicate(tree)) return tree;
  for (const child of React.Children.toArray(tree.props.children)) {
    const found = find(child, predicate);
    if (found) return found;
  }
}

async function header({
  pathname = "/brands",
  signedIn = false,
  workspaces = [],
  now = Date.now(),
} = {}) {
  const states = [];
  let stateCursor = 0;
  let refCursor = 0;
  const refs = [];
  let focusedToggle = false;
  let focusedTrigger = null;

  const HeaderAccount = () => React.createElement("span", { "data-account": "" });
  const { SiteHeader, SITE_NAVIGATION, currentSection, activeNavGroup } = await load(
    "app/site-header.tsx",
    {
      React,
      Link,
      HeaderAccount,
      ChannelLinkIcon: () => null,
      Date: { now: () => now, parse: Date.parse },
      headerSignInHref: (path) => `/sign-in?return_to=${encodeURIComponent(path)}`,
      useHeaderWorkspaces: (session) => (session ? workspaces : []),
      hasCustomerSession: () => signedIn,
      subscribeCustomerSession: () => () => {},
      usePathname: () => pathname,
      useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
      useEffect: () => {},
      useState: (initial) => {
        const index = stateCursor++;
        if (!(index in states)) states[index] = initial;
        return [
          states[index],
          (next) => {
            states[index] = typeof next === "function" ? next(states[index]) : next;
          },
        ];
      },
      useRef: (initial) => {
        const index = refCursor++;
        if (!(index in refs)) {
          if (index === 1) {
            refs[index] = {
              current: {
                focus() {
                  focusedToggle = true;
                },
              },
            };
          } else if (index === 2) {
            refs[index] = {
              current: new Proxy(
                {},
                {
                  get: (_target, prop) => ({
                    focus() {
                      focusedTrigger = String(prop);
                    },
                  }),
                },
              ),
            };
          } else {
            refs[index] = { current: initial };
          }
        }
        return refs[index];
      },
    },
  );
  return {
    SITE_NAVIGATION,
    currentSection,
    activeNavGroup,
    HeaderAccount,
    render: () => {
      stateCursor = 0;
      refCursor = 0;
      return SiteHeader();
    },
    get open() {
      return states[0] === pathname;
    },
    get desktopMenu() {
      return states[1];
    },
    get mobileGroup() {
      return states[2];
    },
    get focusedToggle() {
      return focusedToggle;
    },
    get focusedTrigger() {
      return focusedTrigger;
    },
  };
}

test("the header carries the primary menus and exact destinations with zero blur or glow", async () => {
  const fixture = await header();
  assert.deepEqual(
    fixture.SITE_NAVIGATION.map((group) => group.label),
    ["Watch", "Academy", "News", "Social", "Shop Now", "Contact"],
  );
  assert.deepEqual(
    fixture.SITE_NAVIGATION.map((group) => group.items.map((item) => [item.label, item.href])),
    [
      [
        ["Feature Originals", "/watch"],
        ["Live Broadcasts", "/shooting-sports"],
        ["Brand Channels", "/brands"],
        ["Creators", "/creators"],
      ],
      [
        ["On The Range", "/academy/skills-and-training"],
        ["Courses", "/academy"],
        ["Be an Instructor", "/academy/teach"],
      ],
      [],
      [],
      [
        ["Live Shopping", "/live-shopping"],
        ["Our Store", "/shop"],
      ],
      [
        ["Support", "/contact#support"],
        ["Join Us", "/sign-up"],
        ["Advertise", "/advertise"],
        ["Pro Squad", "/creators/onboarding"],
        ["Contact", "/contact"],
      ],
    ],
  );
  const html = renderToStaticMarkup(fixture.render());
  assert.match(html, /href="\/news"/);
  assert.doesNotMatch(html, /tngo-nav-panel-news|tngo-mobile-panel-news/);
  assert.match(html, /action="\/search"/);
  assert.match(html, /name="q"/);
  for (const label of ["X", "Instagram", "YouTube"])
    assert.ok(html.includes('aria-label="' + label + '"'));
  assert.doesNotMatch(html, /Community|Explore/);
  assert.match(html, /href="\/search"/);
  assert.match(html, /aria-label="TNGO TV home"/);

  const css = await readFile(new URL("../app/site-header.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /backdrop-filter|radial-gradient|linear-gradient|text-shadow/);
  assert.match(css, /--th-panel:\s*#181b1e/i);
  assert.match(css, /--th-border:\s*#262a2f/i);
});

test("the current section is marked on the desktop dropdown trigger, active link, and phone drawer", async () => {
  const fixture = await header({ pathname: "/brands/hardy-rifles" });
  const html = renderToStaticMarkup(fixture.render());
  assert.equal(html.match(/href="\/brands"[^>]*aria-current="page"/g)?.length, 2);
  assert.match(html, /aria-controls="tngo-nav-panel-watch"[^>]*data-active="true"/);
  assert.equal(fixture.currentSection("/", "/"), true);
  assert.equal(fixture.currentSection("/watch", "/"), false);
  assert.equal(fixture.currentSection("/newsroom", "/news"), false);
  assert.equal(fixture.currentSection("/news", "/news?category=sport"), true);
});

test("the account area is the shared session component, and the phone menu offers Sign Up and Log in only when signed out", async () => {
  for (const signedIn of [false, true]) {
    const fixture = await header({ pathname: "/news", signedIn });
    const tree = fixture.render();
    assert.ok(find(tree, (node) => node.type === fixture.HeaderAccount));
    const menu = find(tree, (node) => node.props.id === "tngo-header-menu");
    const html = renderToStaticMarkup(menu);
    assert.equal(html.includes('href="/sign-in?return_to=%2Fnews"'), !signedIn);
    assert.equal(html.includes('class="tngoHeaderJoin tngoHeaderMenuJoin"'), !signedIn);
  }
});

test("the phone menu lists the Studio workspaces the signed-in member may open", async () => {
  const studio = { label: "TNGO Studio", href: "/studio" };
  const channel = { label: "Channel Studio", href: "/channel-studio" };
  const menuHtml = async (options) => {
    const tree = (await header({ pathname: "/watch", ...options })).render();
    return renderToStaticMarkup(find(tree, (node) => node.props.id === "tngo-header-menu"));
  };
  const owner = await menuHtml({ signedIn: true, workspaces: [studio, channel] });
  assert.match(owner, /href="\/studio"[^>]*>TNGO Studio</);
  assert.match(owner, /href="\/channel-studio"[^>]*>Channel Studio</);
  const viewer = await menuHtml({ signedIn: true });
  assert.doesNotMatch(viewer, /Studio</);
  const visitor = await menuHtml({ signedIn: false, workspaces: [studio] });
  assert.doesNotMatch(visitor, /TNGO Studio/);
});

test("the account menu puts the member's Studio workspaces first and signed-out rail renders Sign Up and Log in", async () => {
  const source = await readFile(
    new URL("../app/account/account-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /fetch\("\/api\/account\/access"/);
  assert.match(
    source,
    /workspaces\.map\(\(workspace\) => \([\s\S]*?className="tngoHeaderWorkspace"[\s\S]*?ACCOUNT_LINKS\.map/,
  );
  assert.match(source, /rememberWorkspaces\(null\);\s*await onSignOut\(\)/);
  assert.match(
    source,
    /className="tngoHeaderJoin"[^>]*href="\/sign-up"[\s\S]*?>\s*Sign Up\s*<\/a>[\s\S]*?className="tngoHeaderGhost"[^>]*href=\{headerSignInHref\(pathname\)\}[\s\S]*?>\s*Log in\s*<\/a>/,
  );
});

test("desktop dropdowns open on click/hover and close on Escape returning focus to their trigger", async () => {
  const fixture = await header();
  const watchTrigger = () =>
    find(
      fixture.render(),
      (node) => node.type === "button" && node.props["aria-controls"] === "tngo-nav-panel-watch",
    );
  assert.equal(watchTrigger().props["aria-expanded"], false);
  watchTrigger().props.onClick();
  assert.equal(watchTrigger().props["aria-expanded"], true);
  const panel = find(fixture.render(), (node) => node.props.id === "tngo-nav-panel-watch");
  assert.equal(panel.props.hidden, false);
  fixture.render().props.onKeyDown({ key: "Escape" });
  assert.equal(watchTrigger().props["aria-expanded"], false);
  assert.equal(fixture.focusedTrigger, "watch");
});

test("Menu opens and closes the phone accordion drawer; a link or Escape closes it and focus returns", async () => {
  const fixture = await header();
  const toggle = () =>
    find(
      fixture.render(),
      (node) => node.type === "button" && node.props.className === "tngoHeaderMenuToggle",
    );
  assert.equal(toggle().props["aria-expanded"], false);
  toggle().props.onClick();
  assert.equal(fixture.open, true);
  assert.equal(toggle().props.children, "Close");
  const menu = find(fixture.render(), (node) => node.props.id === "tngo-header-menu");
  assert.equal(menu.props.hidden, false);

  // Accordion group opens inside the mobile drawer
  const accBtn = () =>
    find(
      fixture.render(),
      (node) =>
        node.type === "button" && node.props["aria-controls"] === "tngo-mobile-panel-academy",
    );
  assert.equal(accBtn().props["aria-expanded"], false);
  accBtn().props.onClick();
  assert.equal(accBtn().props["aria-expanded"], true);

  menu.props.onClick({ target: { closest: () => ({ tagName: "A" }) } });
  assert.equal(fixture.open, false);
  toggle().props.onClick();
  fixture.render().props.onKeyDown({ key: "Escape" });
  assert.equal(fixture.open, false);
  assert.equal(fixture.focusedToggle, true);
});

test("only the site chrome renders the header, and the old headers are gone", async () => {
  const frame = await readFile(new URL("../app/site-chrome.tsx", import.meta.url), "utf8");
  assert.match(frame, /<SiteHeader \/>/);
  const offenders = [];
  async function walk(dir) {
    for (const entry of await readdir(new URL(`../${dir}`, import.meta.url), {
      withFileTypes: true,
    })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) await walk(path);
      else if (/\.tsx$/.test(entry.name)) {
        const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
        if (
          /<SiteHeader\b/.test(source) &&
          !["app/site-chrome.tsx", "app/page-not-found/studio-header.tsx"].includes(path)
        )
          offenders.push(path);
        if (/FoundationsHeader|EditorialHeader|BrandsNavigation|ShopHeader|r1-header/.test(source))
          offenders.push(path);
      }
    }
  }
  await walk("app");
  assert.deepEqual(offenders, []);
});

test("Social opens the preview before February, sign-up on launch, and the member feed for signed-in users", async () => {
  for (const [time, signedIn, destination] of [
    ["2027-01-31T23:59:59Z", false, "/#flares-app"],
    ["2027-02-01T00:00:00Z", false, "/sign-up"],
    ["2027-02-01T00:00:00Z", true, "/social"],
  ]) {
    const fixture = await header({ now: Date.parse(time), signedIn });
    const html = renderToStaticMarkup(fixture.render());
    const destinations = [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>Social<\/a>/g)].map(
      (match) => match[1],
    );
    assert.deepEqual(destinations, [destination, destination]);
  }
});
