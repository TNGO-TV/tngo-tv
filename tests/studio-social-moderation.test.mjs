import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/figma-layout-fixture.mjs";

async function render(reports) {
  const { default: Moderation } = await load("app/studio/social-moderation/page.tsx", {
    useState: React.useState,
    useSocialData: () => ({ data: { reports } }),
    DataState: () => null,
    Link: "a",
  });
  return renderToStaticMarkup(React.createElement(Moderation));
}

test("the empty moderation queue says so and offers no decisions", async () => {
  const html = await render([]);
  assert.match(html, /No reports are waiting\./);
  assert.doesNotMatch(html, /Report details|· value|<button/);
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
  const flare = await render([
    report,
    { ...report, id: "report-two", target_name: "Another item" },
  ]);
  assert.match(flare, /Another item/);
  assert.match(flare, /href="\/social\/flares\/item"/);
  assert.match(flare, />Warn</);
  const message = await render([
    { ...report, target_type: "message", message_body: "Reported content" },
  ]);
  assert.match(message, /<blockquote>Reported content<\/blockquote>/);
  assert.doesNotMatch(message, />Warn<|href="\/social\/messages/);
  for (const label of ["Accept", "Remove", "Ban"]) assert.ok(message.includes(">" + label + "<"));
});
