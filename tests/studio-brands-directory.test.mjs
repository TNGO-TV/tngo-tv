import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { bind, layout, load } from "./support/figma-layout-fixture.mjs";

test("the approved Studio brand actions retain every operator destination at all three widths", async () => {
  const layouts = await layout("studio--brands");
  for (const device of bind.DEVICES) {
    const { default: Directory } = await load("app/studio/brands/page.tsx", {
      ...bind,
      layouts,
      useViewport: () => ({ device }),
      footerRoutes: {},
      Link: ({ children, href }) => React.createElement("a", { href }, children),
    });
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
