import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { bind, layout, load } from "./support/figma-layout-fixture.mjs";

test("the approved Studio directory actions retain every operator destination at all three widths", async () => {
  const layouts = await layout("studio--brands");
  const academy = await layout("studio--academy");
  for (const device of bind.DEVICES) {
    const { StudioDirectory } = await load("app/studio/studio-directory.tsx", {
      ...bind,
      layouts,
      useViewport: () => ({ device }),
      footerRoutes: {},
      Link: ({ children, href }) => React.createElement("a", { href }, children),
    });
    const { default: Directory } = await load("app/studio/brands/page.tsx", {
      layouts,
      StudioDirectory,
    });
    const { default: Academy } = await load("app/studio/academy/page.tsx", {
      layouts: academy,
      StudioDirectory,
    });
    const academyHtml = renderToStaticMarkup(React.createElement(Academy));
    assert.equal(academyHtml.match(/href="\/course-studio"/g)?.length, 2);
    assert.match(academyHtml, /Manage paywalls/);
    assert.match(academyHtml, /Open Course Studio/);
    const html = renderToStaticMarkup(React.createElement(Directory));
    for (const href of [
      "/studio/brands/capacity",
      "/channel-studio",
      "/studio/intake",
      "/studio/media-review",
      "/studio/enquiries",
    ])
      assert.ok(html.includes(`href="${href}"`), href);
  }
});
