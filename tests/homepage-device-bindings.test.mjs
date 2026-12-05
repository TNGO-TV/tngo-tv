import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { load } from "./helpers/studios-fixture.mjs";

const media = await load("lib/domain/home-editorial.ts");
const news = await load("lib/domain/home-news.ts");
async function homepageBindings(clock = Date) {
  const source = await readFile(new URL("../app/homepage-view.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile("homepage-view.tsx", source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__home_bindings_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { ...media, ...news, Date: clock, React };
  const js = transpileFixture(
    `const {visibleHomeMedia,emptyHomeNewsFeed,Date,React}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: "homepage-view.tsx",
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  const sourceLayouts = Object.fromEntries(
    await Promise.all(
      ["desktop", "phone", "tv"].map(async (device) => [
        device,
        JSON.parse(
          await readFile(new URL(`../app/homepage/frames/${device}.json`, import.meta.url), "utf8"),
        ),
      ]),
    ),
  );
  try {
    return {
      ...(await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"))),
      sourceLayouts,
    };
  } finally {
    delete globalThis[key];
  }
}

test("published News binds every lead, side and category card in all actual device layouts", async () => {
  const { homeBindings, sourceLayouts } = await homepageBindings();
  const story = (id) => ({
    slug: id,
    headline: `Published ${id}`,
    date: "2026-11-03",
    image: `/news/${id}.webp`,
    alt: `News ${id}`,
    href: `/news/${id}`,
  });
  const feed = news.emptyHomeNewsFeed();
  feed.lead = story("lead");
  feed.side = Array.from({ length: 4 }, (_, index) => story(`side-${index}`));
  for (const category of ["sport", "brand-spotlight", "industry-watch"])
    feed.categories[category] = Array.from({ length: 3 }, (_, index) =>
      story(`${category}-${index}`),
    );
  const stories = [
    feed.lead,
    ...feed.side,
    ...feed.categories.sport,
    ...feed.categories["brand-spotlight"],
    ...feed.categories["industry-watch"],
  ];
  for (const [device, layout] of Object.entries(sourceLayouts)) {
    const bound = [...homeBindings(layout.nodes, [], feed).values()];
    for (const item of stories) {
      assert.ok(
        bound.some((value) => value.href === item.href),
        `${device}: missing link ${item.slug}`,
      );
      assert.ok(
        bound.some((value) => value.text === item.headline),
        `${device}: missing title ${item.slug}`,
      );
      assert.ok(
        bound.some((value) => value.media?.image === item.image),
        `${device}: missing image ${item.slug}`,
      );
    }
    assert.equal(
      [...homeBindings(layout.nodes, [], news.emptyHomeNewsFeed()).values()].filter(
        (value) => value.media?.slot === "news",
      ).length,
      0,
      `${device}: empty feed must retain placeholders`,
    );
  }
});

test("homepage month links remain consecutive at month ends and across year boundaries", async () => {
  for (const [now, expected] of [
    ["2026-01-31T23:30:00Z", ["2026-01", "2026-02", "2026-03"]],
    ["2028-01-31T12:00:00Z", ["2028-01", "2028-02", "2028-03"]],
    ["2026-12-31T23:30:00Z", ["2026-12", "2027-01", "2027-02"]],
  ]) {
    class CalendarDate extends Date {
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
    }
    const { homeBindings, sourceLayouts } = await homepageBindings(CalendarDate);
    for (const [device, layout] of Object.entries(sourceLayouts)) {
      const months = [...homeBindings(layout.nodes, []).values()]
        .map((value) => value.href)
        .filter((href) => href?.startsWith("/calendar?month="))
        .map((href) => href.split("=")[1]);
      assert.deepEqual(months, expected, `${device}: ${now}`);
    }
  }
});

test("empty homepage Explore and News More controls keep their actual destinations on every device", async () => {
  const { homeBindings, sourceLayouts } = await homepageBindings();
  const destinations = {
    Brands: "/brands",
    Creators: "/creators",
    Academy: "/academy",
    News: "/news",
  };
  const anchors = {
    News: "feature",
    Sport: "sport",
    "Brand Spotlight": "brand-spotlight",
    "Industry Watch": "industry-watch",
  };
  for (const [device, layout] of Object.entries(sourceLayouts)) {
    const bound = homeBindings(layout.nodes, []);
    const channels = layout.nodes.find((node) => node.name.startsWith("3 · Channels"));
    const channelCards = layout.nodes.find(
      (node) => node.parent === channels.id && node.name.startsWith("Channel cards"),
    );
    const cards = layout.nodes.filter(
      (node) => node.parent === channelCards.id && Object.hasOwn(destinations, node.name),
    );
    assert.equal(cards.length, 4, `${device}: four Channel destinations`);
    for (const card of cards) {
      const button = layout.nodes.find((node) => node.parent === card.id && node.name === "Button");
      assert.ok(button, `${device}: missing Explore control for ${card.name}`);
      assert.equal(
        bound.get(button.id)?.href,
        destinations[card.name],
        `${device}: ${card.name} Explore`,
      );
    }
    const actions = layout.nodes.filter(
      (node) => node.text === null && ["Hit", "Miss", "Flip", "Bunker"].includes(node.name),
    );
    assert.equal(actions.length, 4, `${device}: four Flare actions`);
    for (const action of actions)
      assert.equal(
        bound.get(action.id)?.href,
        "/watch?tab=flares#watch-flares",
        `${device}: ${action.name}`,
      );
    const section = layout.nodes.find((node) => node.name === "6 · News");
    const headings = layout.nodes.filter(
      (node) => node.parent === section.id && node.name === "Row header",
    );
    assert.equal(headings.length, 4, `${device}: four News headings`);
    for (const heading of headings) {
      const title = layout.nodes.find(
        (node) => node.id.startsWith(`I${heading.id};`) && node.name === "Title",
      );
      const more = layout.nodes.find((node) => node.parent === heading.id && node.name === "More");
      assert.equal(
        bound.get(more.id)?.href,
        `/news#${anchors[title.text]}`,
        `${device}: ${title.text} More`,
      );
    }
  }
});
