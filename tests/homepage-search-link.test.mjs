import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/figma-layout-fixture.mjs";

test("every approved home frame exposes the Search icon as a named keyboard link", async () => {
  const frameSlot = ({ frame }) => frame;
  const news = await load("lib/domain/home-news.ts");
  const editorial = await load("lib/domain/home-editorial.ts");
  for (const [device, width] of [
    ["phone", 390],
    ["desktop", 1440],
    ["tv", 1920],
  ]) {
    const frame = JSON.parse(
      await readFile(new URL(`../app/homepage/frames/${device}.json`, import.meta.url)),
    );
    const { HomepageView } = await load("app/homepage-view.tsx", {
      ...news,
      ...editorial,
      EditorialHeader: frameSlot,
      EditorialFooter: frameSlot,
      CalendarSection: frameSlot,
      HomeNewsSection: frameSlot,
      useViewport: () => ({ device, width }),
      Link: ({ children, prefetch, ...props }) => React.createElement("a", props, children),
    });
    const html = renderToStaticMarkup(
      React.createElement(HomepageView, { frames: { [device]: frame } }),
    );
    const search = html.match(/<a\b[^>]*data-home-layer="Icon\/Search"[^>]*>/g);
    assert.equal(search?.length, 1, device);
    assert.match(search[0], /href="\/search"/);
    assert.match(search[0], /aria-label="Search TNGO"/);
    assert.doesNotMatch(search[0], /tabindex="-1"/i);
  }
});
