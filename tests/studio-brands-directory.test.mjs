import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/page-fixture.mjs";

test("the Studio directories keep every operator destination", async () => {
  const { StudioDirectory } = await load("app/studio/studio-directory.tsx", {
    Link: ({ children, href }) => React.createElement("a", { href }, children),
  });
  const { default: Directory } = await load("app/studio/brands/page.tsx", { StudioDirectory });
  const counts = [4, 2, 7, 19];
  let countIndex = 0;
  const { default: Academy } = await load("app/studio/academy/page.tsx", {
    StudioDirectory,
    getD1: () => ({
      prepare: () => ({
        first: async () => ({ count: counts[countIndex++] ?? 0 }),
      }),
    }),
  });
  const academyHtml = renderToStaticMarkup(await Academy());
  assert.equal(academyHtml.match(/href="\/course-studio"/g)?.length, 2);
  assert.match(academyHtml, /href="\/course-studio\/bookings"/);
  assert.match(academyHtml, /Manage paywalls/);
  assert.match(academyHtml, /Open Course Studio/);
  assert.match(academyHtml, /Published courses/);
  assert.match(academyHtml, /Active enrolments/);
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
