import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/figma-layout-fixture.mjs";

test("the Studio directories keep every operator destination", async () => {
  const { StudioDirectory } = await load("app/studio/studio-directory.tsx", {
    Link: ({ children, href }) => React.createElement("a", { href }, children),
  });
  const { default: Directory } = await load("app/studio/brands/page.tsx", { StudioDirectory });
  const { default: Academy } = await load("app/studio/academy/page.tsx", { StudioDirectory });
  const academyHtml = renderToStaticMarkup(React.createElement(Academy));
  assert.equal(academyHtml.match(/href="\/course-studio"/g)?.length, 2);
  assert.match(academyHtml, /Manage paywalls/);
  assert.match(academyHtml, /Open Course Studio/);
  const html = renderToStaticMarkup(React.createElement(Directory));
  assert.match(html, /<h1>Brands<\/h1>/);
  for (const href of [
    "/studio/brands/capacity",
    "/channel-studio",
    "/studio/intake",
    "/studio/media-review",
    "/studio/enquiries",
  ])
    assert.ok(html.includes(`href="${href}"`), href);
  assert.doesNotMatch(html + academyHtml, /figma|Legal/);
});
