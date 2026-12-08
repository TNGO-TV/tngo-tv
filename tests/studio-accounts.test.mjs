import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/figma-layout-fixture.mjs";

const counts = {
  organizationAccess: 0,
  owners: 1,
  channelAccess: 2,
  pendingInvitations: 3,
  activeDevices: 4,
  openDeviceApprovals: 5,
  viewingHistory: 7,
  progressReceipts: 8,
  enrollments: 9,
  checkoutOrders: 10,
};

async function render(inventory, error = "", busy = false) {
  const state = [inventory, error, 0, busy];
  const { default: Page } = await load("app/studio/accounts/page.tsx", {
    Link: "a",
    useState: () => [state.shift(), () => {}],
    useEffect: () => {},
  });
  return renderToStaticMarkup(React.createElement(Page));
}

test("Accounts presents every aggregate count, including zero, and its operator controls", async () => {
  const html = await render({ checkedAt: "2026-12-01T10:00:00Z", counts });
  assert.match(html, /<h1>Accounts &amp; access<\/h1>/);
  assert.deepEqual(
    [...html.matchAll(/<dd>(\d+)<\/dd>/g)].map((m) => Number(m[1])),
    Object.values(counts),
  );
  assert.match(html, /Refresh counts/);
  assert.match(html, /href="\/studio\/channel-access"/);
  assert.doesNotMatch(html, /figma|· value/);
});

test("unavailable account counts remain unknown while loading and on error", async () => {
  const loading = await render(null, "", true);
  assert.match(loading, /role="status"/);
  assert.match(loading, /<button disabled/);
  const failed = await render(null, "Could not load counts");
  assert.match(failed, /role="alert">Could not load counts/);
  assert.match(failed, /Refresh counts/);
  for (const html of [loading, failed]) {
    assert.equal((html.match(/<dd>—<\/dd>/g) ?? []).length, 10);
    assert.doesNotMatch(html, /<dd>0<\/dd>/);
  }
});
