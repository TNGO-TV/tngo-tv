import assert from "node:assert/strict";
import { expect } from "playwright/test";

// Sessions are supplied by the caller. Keep invitation codes entirely in browser memory.
export async function channelEditorRun(
  owner,
  editor,
  origin,
  editorEmail,
  editorAccountUserId,
  requestFor = (page) => page.request,
) {
  const slug = "archon-firearms";
  await owner.goto(origin + "/channel-studio?channel=" + slug);
  await owner
    .getByRole("navigation", { name: "Studio areas" })
    .getByRole("button", { name: "Team" })
    .click();
  await owner.getByRole("link", { name: "Manage channel access" }).click();
  const form = owner
    .locator("form")
    .filter({ has: owner.getByRole("heading", { name: "Create a one-time invitation" }) });
  await form.getByLabel("Channel Studio workspace").selectOption({ label: "Archon Firearms" });
  await form.getByLabel("Verified Trigger account").fill(editorAccountUserId);
  await form.getByLabel("Owner review reference").fill("fixture:verified-oidc-editor");
  await form.getByLabel(/^Role/).selectOption("brand_editor");
  await form.getByRole("button", { name: "Create invitation" }).click();
  const oneTime = owner.getByLabel("One-time invitation acceptance link");
  await expect(oneTime).toBeVisible();
  const invitation = new URL(await oneTime.inputValue());
  assert.ok(
    invitation.origin === origin &&
      invitation.pathname === "/channel-access" &&
      invitation.hash.startsWith("#invite="),
    "Invalid invitation destination",
  );
  await editor.goto(origin + "/channel-access");
  // Use the acceptance form's paste-code path. The private code never enters navigation logs.
  await editor.getByLabel("Invitation code").evaluate(
    (input, token) => {
      input.value = token;
    },
    new URLSearchParams(invitation.hash.slice(1)).get("invite"),
  );
  await editor.getByRole("button", { name: "Accept invitation" }).click();
  await expect(editor.getByRole("status")).toContainText("Archon Firearms · Channel editor");
  await editor.getByRole("link", { name: "Open Channel Studio" }).click();
  await editor
    .getByRole("navigation", { name: "Studio areas" })
    .getByRole("button", { name: "Team" })
    .click();
  await expect(editor.getByRole("region", { name: "Your access" })).toContainText("Channel editor");
  const accessResponse = await requestFor(editor).get(origin + "/api/brand-studio/session");
  assert.equal(accessResponse.status(), 200);
  const access = await accessResponse.json();
  assert.equal(access.isOwner, false);
  assert.deepEqual(
    access.channels.map(({ slug, role }) => ({ slug, role })),
    [{ slug, role: "brand_editor" }],
  );
  const otherChannel = await requestFor(editor).get(origin + "/api/brand-studio/channels/pof-usa");
  assert.ok([403, 404].includes(otherChannel.status()), "Another channel must be inaccessible");
  const memberships = await requestFor(owner).get(origin + "/api/studio/brand-access");
  assert.equal(memberships.status(), 200);
  const rows = (await memberships.json()).memberships.filter(
    (row) => row.accountUserId === editorAccountUserId && row.status === "active",
  );
  assert.ok(editorAccountUserId && !editorAccountUserId.includes("@"));
  assert.equal(rows.length, 1);
  assert.ok(!JSON.stringify(rows).includes(editorEmail));
  assert.equal(rows[0].role, "brand_editor");
  assert.equal(rows[0].channelName, "Archon Firearms");
}
