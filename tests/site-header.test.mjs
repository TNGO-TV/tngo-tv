// The one site header: Antigravity's homepage design, rendered once by the root page frame for
// every page except Operations Studio, aware of the signed-in member.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./helpers/studios-fixture.mjs";

const Link = ({ children, prefetch: _prefetch, ...props }) =>
  React.createElement("a", props, children);

function find(tree, predicate) {
  if (!React.isValidElement(tree)) return undefined;
  if (predicate(tree)) return tree;
  for (const child of React.Children.toArray(tree.props.children)) {
    const found = find(child, predicate);
    if (found) return found;
  }
}

async function header({ pathname = "/brands", signedIn = false, workspaces = [] } = {}) {
  let openOn = null;
  let focused = false;
  const toggleRef = {
    current: {
      focus() {
        focused = true;
      },
    },
  };
  const HeaderAccount = () => React.createElement("span", { "data-account": "" });
  const { SiteHeader, SITE_NAVIGATION, currentSection } = await load("app/site-header.tsx", {
    React,
    Link,
    HeaderAccount,
    headerSignInHref: (path) => `/sign-in?return_to=${encodeURIComponent(path)}`,
    useHeaderWorkspaces: (session) => (session ? workspaces : []),
    hasCustomerSession: () => signedIn,
    subscribeCustomerSession: () => () => {},
    usePathname: () => pathname,
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    useState: () => [
      openOn,
      (value) => {
        openOn = value;
      },
    ],
    useRef: () => toggleRef,
  });
  return {
    SITE_NAVIGATION,
    currentSection,
    HeaderAccount,
    render: () => SiteHeader(),
    get open() {
      return openOn === pathname;
    },
    get focused() {
      return focused;
    },
  };
}

test("the header carries the homepage's nine destinations and nothing called Community or Explore", async () => {
  const fixture = await header();
  assert.deepEqual(
    fixture.SITE_NAVIGATION.map((item) => item.label),
    ["Home", "Watch", "Brands", "Academy", "Creators", "Social", "News", "Advertise", "Contact"],
  );
  const html = renderToStaticMarkup(fixture.render());
  assert.doesNotMatch(html, /Community|Explore/);
  assert.match(html, /href="\/search"/);
  assert.match(html, /aria-label="TNGO TV home"/);
});

test("the current section is marked on the desktop nav and the phone menu", async () => {
  const fixture = await header({ pathname: "/brands/hardy-rifles" });
  const html = renderToStaticMarkup(fixture.render());
  assert.equal(html.match(/href="\/brands" aria-current="page"/g)?.length, 2);
  assert.doesNotMatch(html, /href="\/" aria-current="page"/);
  assert.equal(fixture.currentSection("/", "/"), true);
  assert.equal(fixture.currentSection("/watch", "/"), false);
  assert.equal(fixture.currentSection("/newsroom", "/news"), false);
});

test("the account area is the shared session component, and the phone menu offers Sign in only when signed out", async () => {
  for (const signedIn of [false, true]) {
    const fixture = await header({ pathname: "/news", signedIn });
    const tree = fixture.render();
    assert.ok(find(tree, (node) => node.type === fixture.HeaderAccount));
    const menu = find(tree, (node) => node.props.id === "tngo-header-menu");
    const html = renderToStaticMarkup(menu);
    assert.equal(html.includes('href="/sign-in?return_to=%2Fnews"'), !signedIn);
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

test("the account menu puts the member's Studio workspaces first", async () => {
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
});

test("Menu opens and closes the phone menu; a link or Escape closes it and focus returns", async () => {
  const fixture = await header();
  const toggle = () => find(fixture.render(), (node) => node.type === "button");
  assert.equal(toggle().props["aria-expanded"], false);
  toggle().props.onClick();
  assert.equal(fixture.open, true);
  assert.equal(toggle().props.children, "Close");
  const menu = find(fixture.render(), (node) => node.props.id === "tngo-header-menu");
  assert.equal(menu.props.hidden, false);
  menu.props.onClick({ target: { closest: () => ({ tagName: "A" }) } });
  assert.equal(fixture.open, false);
  toggle().props.onClick();
  fixture.render().props.onKeyDown({ key: "Escape" });
  assert.equal(fixture.open, false);
  assert.equal(fixture.focused, true);
});

test("only the root page frame renders the header, and the old headers are gone", async () => {
  const frame = await readFile(new URL("../app/figma-page-frame.tsx", import.meta.url), "utf8");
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
          !["app/figma-page-frame.tsx", "app/page-not-found/studio-header.tsx"].includes(path)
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

test("drawn frame headers and phone bars are left out and the frame moves up by the header", async () => {
  const { frameSiteChrome } = await load("app/figma-layouts/figma-layout-view.tsx", {
    React,
    useViewport: () => ({ device: "desktop", width: 1440 }),
  });
  const source = await readFile(
    new URL("../app/figma-layouts/figma-layout-view.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /export function frameSiteChrome/);
  const layout = {
    nodes: [
      { id: "root", parent: null, visible: true, box: [0, 0, 1440, 2000], name: "Page" },
      { id: "wrap", parent: "root", visible: true, box: [0, 0, 1440, 88], name: "Site header" },
      {
        id: "head",
        parent: "wrap",
        visible: true,
        box: [0, 0, 1440, 88],
        name: "Header / Desktop",
      },
      { id: "body", parent: "root", visible: true, box: [0, 88, 1440, 1832], name: "Body" },
      {
        id: "bar",
        parent: "root",
        visible: true,
        box: [0, 1920, 1440, 80],
        name: "Bottom bar / Phone",
      },
    ],
  };
  const chrome = frameSiteChrome(layout);
  assert.deepEqual([...chrome.hidden].sort(), ["bar", "wrap"]);
  assert.equal(chrome.top, 88);
  assert.equal(chrome.bottom, 80);
});
