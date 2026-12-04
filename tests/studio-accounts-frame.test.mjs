import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { bind, layout, load } from "./support/figma-layout-fixture.mjs";

const frames = await layout("studio--accounts");
const { footerRoutes } = await load("app/figma-layouts/footer.ts", bind);
const counts = {
  organizationAccess: 0,
  owners: 1,
  channelAccess: 2,
  pendingInvitations: 3,
  activeDevices: 4,
  openDeviceApprovals: 5,
  activePlaybackSessions: 6,
  viewingHistory: 7,
  progressReceipts: 8,
  enrollments: 9,
  checkoutOrders: 10,
};

async function render(device, inventory, error = "", busy = false) {
  const state = [inventory, error, 0, busy];
  const { default: Page } = await load("app/studio/accounts/page.tsx", {
    ...bind,
    layouts: frames,
    footerRoutes,
    Link: "a",
    useState: () => [state.shift(), () => {}],
    useEffect: () => {},
    useViewport: () => ({ device }),
  });
  return renderToStaticMarkup(React.createElement(Page));
}

test("each Accounts frame presents every aggregate count, including zero, and its operator controls", async () => {
  for (const device of ["phone", "desktop", "tv"]) {
    const html = await render(device, { checkedAt: "2026-12-01T10:00:00Z", counts });
    const tree = bind.frameTree(frames[device]);
    const content = tree.section("Content");
    for (const node of [content, ...tree.descendants(content)]) {
      assert.ok(html.includes(`data-figma-node="${node.id}"`), node.name);
    }
    assert.deepEqual(
      [...html.matchAll(/<dd>(\d+)<\/dd>/g)].map((m) => Number(m[1])),
      Object.values(counts),
    );
    assert.match(html, /Refresh counts/);
    assert.match(html, /href="\/studio\/channel-access"/);
  }
});

test("unavailable account counts remain unknown while loading and on error", async () => {
  const loading = await render("phone", null, "", true);
  assert.match(loading, /role="status"/);
  assert.match(loading, /<button disabled/);
  const failed = await render("phone", null, "Could not load counts");
  assert.match(failed, /role="alert">Could not load counts/);
  assert.match(failed, /Refresh counts/);
  for (const html of [loading, failed]) {
    assert.equal((html.match(/<dd>—<\/dd>/g) ?? []).length, 11);
    assert.doesNotMatch(html, /<dd>0<\/dd>/);
  }
});
