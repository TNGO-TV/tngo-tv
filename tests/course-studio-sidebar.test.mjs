import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/figma-layout-fixture.mjs";

test("CourseStudioNavigation renders curriculum and instructor tools sidebar with active state", async () => {
  for (const [path, expectedActiveHref] of [
    ["/course-studio", "/course-studio"],
    ["/course-studio/bookings", "/course-studio/bookings"],
  ]) {
    const { CourseStudioNavigation } = await load(
      "app/course-studio/course-studio-navigation.tsx",
      {
        React,
        usePathname: () => path,
        Link: ({ href, children, className, ...props }) =>
          React.createElement(
            "a",
            { href, className, "aria-current": props["aria-current"] },
            children,
          ),
      },
    );
    const html = renderToStaticMarkup(React.createElement(CourseStudioNavigation));
    assert.match(html, />CURRICULUM</);
    assert.match(html, />INSTRUCTOR TOOLS</);
    assert.match(
      html,
      new RegExp(`href="${expectedActiveHref.replaceAll("/", "\\/")}"[^>]*aria-current="page"`),
    );
    assert.match(html, /href="\/course-studio\?tab=outline"/);
    assert.match(html, /href="\/course-studio\?tab=pricing"/);
    assert.match(html, /href="\/course-studio\/bookings"/);
    assert.match(html, /href="\/academy"/);
    assert.doesNotMatch(html, /academy\.tngo\.tv/);
  }
});
