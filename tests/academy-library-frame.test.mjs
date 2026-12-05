import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  academyBindings,
  bind,
  FigmaLayoutView,
  layout,
  load,
} from "./support/figma-layout-fixture.mjs";

test("the library keeps its approved empty slots and binds enrolments and certificates to their own destinations", async () => {
  const { LibraryFrame } = await load("app/academy/library/library-frame.tsx", {
    ...bind,
    data: await layout("academy--library"),
    FigmaLayoutView,
    bindFooter: (await academyBindings()).bindFooter,
    humanize: (value) => value,
    formatCourseDuration: () => null,
  });
  const render = (courses, certificates) =>
    renderToStaticMarkup(React.createElement(LibraryFrame, { courses, certificates }));
  const empty = render([], []);
  assert.match(empty, /In progress/);
  assert.match(empty, /Certificates/);
  assert.doesNotMatch(empty, /href="\/academy\/(?:learn|certificates)\//);
  const populated = render(
    [{ id: "course-one", slug: "course-one", title: "Enrolled course", progressPercent: 38 }],
    [{ id: "certificate-one", title: "Completed course", issuedAt: "2026-11-29" }],
  );
  assert.match(populated, /href="\/academy\/learn\/course-one"/);
  assert.match(populated, /Progress · 38%/);
  assert.match(populated, /href="\/academy\/certificates\/certificate-one"/);
  assert.match(populated, /Completed course/);
});
