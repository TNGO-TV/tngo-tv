import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { load } from "./support/figma-layout-fixture.mjs";

function findButton(element, label) {
  if (!React.isValidElement(element)) return;
  if (element.type === "button" && element.props.children === label) return element;
  for (const child of React.Children.toArray(element.props.children)) {
    const button = findButton(child, label);
    if (button) return button;
  }
}

async function click(status, label, approve) {
  const events = [];
  const invite = { id: "invite-1", role: "viewer", status, expiresAt: "2030-01-01" };
  const state = [{ invites: [invite], waitlist: [], brands: [] }, "viewer", false, "", ""];
  const { InvitationAdmin } = await load("app/studio/invitations/invitation-admin.tsx", {
    useState: () => [state.shift(), () => {}],
    useEffect() {},
    FunnelCard() {},
    BulkInvites() {},
    invitationRoles: ["viewer"],
    invitationRoleLabels: { viewer: "Viewer" },
    window: {
      confirm() {
        events.push("confirm");
        return approve;
      },
    },
    fetch: async (_url, options) => {
      events.push(options.method === "POST" ? JSON.parse(options.body) : "refresh");
      return Response.json({});
    },
  });
  findButton(InvitationAdmin(), label).props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  return events;
}

test("resending a live invitation posts confirmation only after the owner accepts", async () => {
  assert.deepEqual(await click("invited", "Resend", false), ["confirm"]);
  assert.deepEqual(await click("invited", "Resend", true), [
    "confirm",
    { action: "resend", id: "invite-1", confirm: true },
    "refresh",
  ]);
});

test("expired and failed resends and revocation keep their own payloads", async () => {
  for (const status of ["expired", "failed"]) {
    assert.deepEqual(await click(status, "Resend", false), [
      { action: "resend", id: "invite-1" },
      "refresh",
    ]);
  }
  assert.deepEqual(await click("invited", "Revoke", false), [
    { action: "revoke", id: "invite-1" },
    "refresh",
  ]);
});
