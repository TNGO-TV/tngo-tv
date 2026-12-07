import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/figma-layout-fixture.mjs";

test("StudioNavigation renders the 4-pillar grouped sidebar with active state and studioHost links", async () => {
  const { StudioNavigation } = await load("app/studio/studio-navigation.tsx", {
    React,
    usePathname: () => "/studio/homepage",
    Link: ({ href, children, className, ...props }) =>
      React.createElement(
        "a",
        { href, className, "aria-current": props["aria-current"] },
        children,
      ),
  });
  const html = renderToStaticMarkup(React.createElement(StudioNavigation));
  for (const pillar of ["STUDIO", "OPERATIONS", "BUSINESS", "CMS FOR WEBSITE"]) {
    assert.match(html, new RegExp(`>${pillar}<`));
  }
  assert.match(html, /href="\/studio\/homepage"[^>]*aria-current="page"/);
  assert.match(html, /href="\/studio\/broadcasts"/);
  assert.match(html, /href="\/studio\/social-moderation"/);
  assert.match(html, /href="\/studio\/news"/);
  assert.match(html, /href="\/studio\/calendar"/);

  const hostedHtml = renderToStaticMarkup(
    React.createElement(StudioNavigation, { studioHost: true }),
  );
  assert.match(hostedHtml, /href="https:\/\/studio\.tngo\.tv\/homepage"/);
  assert.match(hostedHtml, /href="https:\/\/tngo\.tv\/"/);
});
