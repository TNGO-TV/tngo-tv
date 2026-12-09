import assert from "node:assert/strict";
import test from "node:test";
import { problemsFor } from "../scripts/acceptance/rendered-pages-rules.mjs";

const healthy = {
  innerWidth: 1440,
  scrollWidth: 1440,
  bodyFont: "Inter, sans-serif",
  bodyMargin: "0px",
  sheets: [{ href: "/a.css", media: "all", loaded: true }],
  headers: 1,
  otherTopBars: 0,
  sideRails: 1,
  words: ["Watch"],
  headingText: "Operations overview",
  headingLines: 1,
  wrappedButtons: [],
  wide: [],
};
const check = (facts, extra = {}) =>
  problemsFor({
    route: "/news",
    width: 1440,
    status: 200,
    expectedStatus: 200,
    facts: { ...healthy, ...facts },
    consoleErrors: [],
    failedRequests: [],
    ...extra,
  });

test("a healthy page has no problems", () => assert.deepEqual(check({}), []));

test("each known breakage is reported", () => {
  // Studio overview, 8 Dec: everything squeezed into a 230px column.
  assert.match(check({ headingLines: 2 }).join(), /collapsed/);
  assert.match(
    check({ wrappedButtons: ["Upload media", "Review media", "Sync"] }).join(),
    /collapsed/,
  );
  assert.match(check({ sideRails: 2 }).join(), /side menus/);
  // /brands, 8 Dec: real stylesheets held back as media=print.
  assert.match(
    check({ sheets: [{ href: "/b.css", media: "print", loaded: true }] }).join(),
    /media=print/,
  );
  assert.match(check({ bodyFont: "Times New Roman" }).join(), /unstyled/);
  // Five headers drifting apart.
  assert.match(check({ headers: 2 }).join(), /one site header/);
  assert.match(check({ otherTopBars: 1 }).join(), /own top navigation/);
  // Figma wireframes.
  assert.match(check({ words: ["Label"] }).join(), /placeholder/);
  assert.match(check({ scrollWidth: 1500 }).join(), /sideways/);
  assert.match(check({}, { failedRequests: ["500 /api/x"] }).join(), /500/);
  assert.match(check({}, { status: 404 }).join(), /HTTP 404/);
});

test("Studio pages use their own shell, not the site header", () => {
  assert.deepEqual(check({ headers: 0 }, { route: "/studio" }), []);
});
