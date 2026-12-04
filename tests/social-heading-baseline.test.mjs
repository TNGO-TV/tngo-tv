import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";
import { layout, load } from "./support/figma-layout-fixture.mjs";

test("Social phone headings use the approved ink baseline within their 37 px text layer", async () => {
  const layouts = await layout("social--create");
  const heading = layouts.phone.nodes.find((node) => node.text === "Create Flare");
  const Link = ({ children }) => children;
  const { FigmaLayoutView } = await load("app/figma-layouts/figma-layout-view.tsx", {
    Link,
    PublicAnchor: Link,
    useViewport: () => ({ device: "phone", width: 390 }),
  });
  const css = await readFile(
    new URL("../app/figma-layouts/figma-layout.css", import.meta.url),
    "utf8",
  );
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    for (const [route, baseline] of [
      ["/social/create", 32],
      ["/social/discover", 32],
      ["/unrelated", 31],
    ]) {
      const html = renderToStaticMarkup(
        React.createElement(FigmaLayoutView, { layouts: { ...layouts, route } }),
      );
      await page.setContent("<style>" + css + "</style>" + html);
      const rect = await page
        .locator('[data-figma-node="' + heading.id + '"] > .figmaExactText')
        .evaluate((line) => ({
          lineTop: line.getBoundingClientRect().top,
          boxTop: line.parentElement.getBoundingClientRect().top,
          boxHeight: line.parentElement.getBoundingClientRect().height,
        }));
      assert.equal(rect.boxHeight, 37);
      assert.equal(rect.lineTop - rect.boxTop, baseline, route);
    }
  } finally {
    await browser.close();
  }
});
