import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Calendar index and event detail use matte broadcast charcoal without FigmaLayoutView", () => {
  const indexSrc = read("app/calendar/page.tsx");
  const detailSrc = read("app/calendar/[id]/page.tsx");
  const viewSrc = read("app/calendar/[id]/calendar-event-view.tsx");

  assert.match(indexSrc, /tngo-cal-r1/);
  assert.match(indexSrc, /listCalendarEvents/);
  assert.doesNotMatch(indexSrc, /FigmaLayoutView|figma-layouts\/data/);

  assert.match(detailSrc, /CalendarEventView/);
  assert.doesNotMatch(detailSrc, /FigmaLayoutView|figma-layouts\/data/);

  assert.match(viewSrc, /tngo-cal-r1/);
  assert.match(viewSrc, /Back to Sporting Calendar/);
});

test("Calendar layout leaves the header to the root frame and keeps AgeGateBoundary", () => {
  const layoutSrc = read("app/calendar/layout.tsx");
  assert.doesNotMatch(layoutSrc, /<SiteHeader/);
  assert.match(layoutSrc, /AgeGateBoundary/);
});
