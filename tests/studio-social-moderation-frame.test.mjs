import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { bind, layout, load } from "./support/figma-layout-fixture.mjs";

const layouts = await layout("studio--social-moderation");

async function render(device, reports) {
  const { default: Moderation } = await load("app/studio/social-moderation/page.tsx", {
    ...bind,
    layouts,
    useState: React.useState,
    useViewport: () => ({ device }),
    useSocialData: () => ({ data: { reports } }),
    DataState: () => null,
    footerRoutes: {},
    Link: "a",
  });
  return renderToStaticMarkup(React.createElement(Moderation));
}

test("the empty moderation queue renders its three frame rows and offers no decisions", async () => {
  for (const device of bind.DEVICES) {
    const html = await render(device, []);
    assert.equal((html.match(/Target  \/  Reason  \/  Details  \/  Date/g) ?? []).length, 3);
    assert.doesNotMatch(html, /· value/);
    assert.match(html, /Report details/);
    assert.equal((html.match(/aria-disabled="true"/g) ?? []).length, 4);
    assert.doesNotMatch(html, /<button/);
  }
});

test("populated moderation uses real reports, links to reported content and restricts message decisions", async () => {
  const report = {
    id: "report-one",
    target_id: "item",
    target_type: "flare",
    target_name: "Flagged item",
    reason: "Spam",
    details: "Repeated posting",
    created_at: "2026-10-01T12:00:00Z",
  };
  const flare = await render("desktop", [
    report,
    { ...report, id: "report-two", target_name: "Another item" },
  ]);
  assert.match(flare, /Another item/);
  assert.match(flare, /href="\/social\/flares\/item"/);
  assert.match(flare, />Warn</);
  assert.doesNotMatch(flare, /Target · value/);
  const message = await render("phone", [
    { ...report, target_type: "message", message_body: "Reported content" },
  ]);
  assert.match(message, /<blockquote>Reported content<\/blockquote>/);
  assert.doesNotMatch(message, />Warn<|href="\/social\/messages/);
  for (const label of ["Accept", "Remove", "Ban"]) assert.ok(message.includes(">" + label + "<"));
});
