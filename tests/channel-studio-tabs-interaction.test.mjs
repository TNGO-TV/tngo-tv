import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/page-fixture.mjs";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("PL1: Channel Studio tabs are strictly isolated across all 7 areas", async () => {
  const Link = ({ prefetch: _prefetch, ...props }) => React.createElement("a", props);
  const { StudioFrame } = await load("app/brand-studio/studio-frame.tsx", { Link });

  const areas = [
    { area: "overview", marker: "UNIQUE_OVERVIEW_MARKER" },
    { area: "content", marker: "UNIQUE_CONTENT_MARKER" },
    { area: "submissions", marker: "UNIQUE_SUBMISSIONS_MARKER" },
    { area: "appearance", marker: "UNIQUE_APPEARANCE_MARKER" },
    { area: "distribution", marker: "UNIQUE_DISTRIBUTION_MARKER" },
    { area: "team", marker: "UNIQUE_TEAM_MARKER" },
    { area: "analytics", marker: "UNIQUE_ANALYTICS_MARKER" },
  ];

  for (const current of areas) {
    const props = {
      kind: "channel",
      channelName: "POF USA",
      tabs: { area: current.area, select: () => undefined, invoices: null, zinzan: false },
      overview: React.createElement("div", null, "UNIQUE_OVERVIEW_MARKER"),
      tool:
        current.area === "overview"
          ? undefined
          : { body: React.createElement("div", null, current.marker) },
    };
    const html = renderToStaticMarkup(React.createElement(StudioFrame, props));
    assert.match(html, new RegExp(current.marker), `Missing active marker for ${current.area}`);
    assert.equal(
      html.match(/aria-pressed="true"/g)?.length,
      1,
      `Expected exactly one pressed tab for ${current.area}`,
    );
    for (const other of areas) {
      if (other.area === current.area) continue;
      assert.doesNotMatch(
        html,
        new RegExp(other.marker),
        `Leaked ${other.area} content while on ${current.area} tab`,
      );
    }
  }
});

test("CS2: MediaManagement exposes search, type filters, Mux/Flare thumbnails, and pagination", () => {
  const mgmt = read("app/brand-studio/media-management.tsx");
  assert.match(mgmt, /placeholder="Search titles…"/);
  assert.match(mgmt, /Filter media by type/);
  assert.match(mgmt, /PAGE_SIZE = 10/);
  assert.match(mgmt, /Media pagination/);
  assert.match(mgmt, /\/thumbnail`/);
  assert.match(mgmt, /\/flares\/\$\{encodeURIComponent\(item\.id\)\}\/image`/);
  assert.match(mgmt, /item\.kind === "flare" &&/);

  const app = read("app/brand-studio/studio-app.tsx");
  assert.match(app, /className="bsContentDrawer"/);
  assert.match(app, /Upload films &amp; Stories/);
});
