import { transpileFixture } from "./support/fixture-logger.mjs";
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
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__brand_page_" + crypto.randomUUID().replaceAll("-", "");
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

const row = ({ title, items }) =>
  items.length
    ? React.createElement(
        "section",
        null,
        React.createElement("h2", null, title),
        items.map((item) =>
          React.createElement("a", { key: item.id, href: item.href }, item.title),
        ),
      )
    : null;
const { ChannelPage } = await load("app/channels/channel-page.tsx", {
  ChannelRow: row,
  ChannelFlares: ({ items }) => row({ title: "Flares", items }),
  ChannelPlay: () => null,
  BrandFollow: () => React.createElement("button", null, "Follow"),
});
const empty = {
  slug: "hardy-rifles",
  name: "Hardy Rifles",
  films: [],
  stories: [],
  flares: [],
  links: [],
};
const render = (props) =>
  renderToStaticMarkup(React.createElement(ChannelPage, { ...empty, ...props }));
test("empty brand channels show Figma placeholders with labels and no invented media or copy", () => {
  const html = render({});
  assert.match(html, />Hardy Rifles<\/h1>/);
  assert.match(html, />Films<\/h2>/);
  assert.match(html, />Stories<\/h2>/);
  assert.match(html, />Flares<\/h2>/);
  assert.equal((html.match(/channelTile--placeholder/g) || []).length, 4 + 6 + 5);
  assert.match(html, /data-row-placeholders="true"/);
  assert.match(html, /data-placeholder-kind="banner"/);
  assert.match(html, /data-placeholder-kind="mark"/);
  assert.match(
    html,
    /<h2 id="channel-about">About<\/h2><p class="edTextPlaceholder" data-placeholder="text">Text<\/p>/,
  );
  assert.doesNotMatch(html, /<picture|<video|Approved|Film title|Story title/);
  // Non-brand kinds still hide empty rows (no placecards).
  const academy = render({ kind: "academy" });
  assert.doesNotMatch(academy, />Films<\/h2>|>Stories<\/h2>|channelTile--placeholder/);
});
test("real rows preserve film, story, flare, about and link order", () => {
  const item = { id: "approved", title: "Approved asset", href: "/watch/approved" };
  const html = render({
    films: [item],
    stories: [item],
    flares: [item],
    about: "Brand-supplied text",
    links: [{ href: "https://hardyrifle.com", label: "Website" }],
  });
  let previous = -1;
  for (const title of ["Films", "Stories", "Flares", "About", "Links &amp; contact"]) {
    const next = html.indexOf(">" + title + "</h2>");
    assert.ok(next > previous, title);
    previous = next;
  }
  assert.equal((html.match(/Approved asset/g) || []).length, 3);
});
test("Academy uses the same component with Courses instead of Films", () => {
  const html = render({
    kind: "academy",
    films: [{ id: "approved", title: "Approved course", href: "/academy/course" }],
  });
  assert.match(html, />Courses<\/h2>/);
  assert.doesNotMatch(html, />Films<\/h2>/);
});
test("banner and logo preloads match the device for all media combinations", () => {
  const landscape = {
    id: "asset",
    title: "",
    image: "/landscape.webp",
    srcSet: "/landscape.webp 1920w",
    width: 1920,
    height: 1080,
  };
  const portrait = {
    ...landscape,
    image: "/portrait.webp",
    srcSet: "/portrait.webp 1080w",
    width: 1080,
    height: 1920,
  };
  for (const banner of [undefined, landscape])
    for (const phoneBanner of [undefined, portrait])
      for (const logo of [undefined, "/logo.webp"]) {
        const html = render({ banner, phoneBanner, logo });
        assert.match(html, phoneBanner ? /channelBanner hasPortrait/ : /channelBanner hasLogoOnly/);
        assert.equal(
          html.includes('media="(min-width:768px)" srcSet="/landscape.webp 1920w"'),
          Boolean(banner),
        );
        assert.equal(
          html.includes('media="(max-width:767px)" srcSet="/portrait.webp 1080w"'),
          Boolean(phoneBanner),
        );
        assert.doesNotMatch(
          html,
          /<img[^>]+src="\/(landscape|portrait)\.webp"/,
          "media is only selected by a matching source",
        );
        if (banner)
          assert.match(
            html,
            /<link[^>]+imageSrcSet="\/landscape.webp 1920w"[^>]+media="\(min-width:768px\)"/,
          );
        if (phoneBanner)
          assert.match(
            html,
            /<link[^>]+imageSrcSet="\/portrait.webp 1080w"[^>]+media="\(max-width:767px\)"/,
          );
      }
});

test("empty channels omit client media boundaries before hydration", async () => {
  const reject = () => {
    throw Error("Empty media must not create a client boundary");
  };
  const { ChannelPage } = await load("app/channels/channel-page.tsx", {
    ChannelRow: reject,
    ChannelFlares: reject,
    ChannelPlay: reject,
    BrandFollow: () => null,
  });
  assert.doesNotThrow(() => renderToStaticMarkup(React.createElement(ChannelPage, empty)));
});
