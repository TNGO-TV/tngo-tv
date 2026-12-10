import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

export const btn = (p, name) => p.getByRole("button", { name, exact: true });
export async function post(page, suffix, action, method = "POST") {
  const [r] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname.endsWith(suffix) && r.request().method() === method,
    ),
    action(),
  ]);
  assert.ok(r.ok(), "Member operation returned HTTP " + r.status());
  return r;
}
async function follow(page, id) {
  await page.goto("/social/profiles/" + encodeURIComponent(id));
  const profile = page.locator("header.sx-profile");
  await profile.waitFor();
  const path = "/profiles/" + id + "/follow";
  const following = btn(profile, "Following");
  if (await following.isVisible()) {
    await post(page, path, () => following.click());
  }
  await post(page, path, () => btn(profile, "Follow").click());
  await following.waitFor();
}

export async function interact(member, peer, owner, me, other, flareId, tag) {
  await follow(member, other.id);
  await follow(peer, me.id);
  await member.goto("/social/messages/" + encodeURIComponent(other.id));
  await member.locator("#social-message-input").fill(tag);
  await post(member, "/messages/" + other.id, () => btn(member, "Send").click());
  await peer.goto("/social/messages/" + encodeURIComponent(me.id));
  await peer.getByText(tag, { exact: true }).last().waitFor();

  const detail = "/social/flares/" + encodeURIComponent(flareId);
  await member.goto(detail);
  const card = member.locator('article[data-detail="true"]');
  await post(member, "/reaction", () => btn(card, "Hit").click());
  await btn(card, "Flip").click();
  await post(member, "/reaction", () => btn(member, "Flip to my followers").click());
  await post(member, "/reaction", () => btn(card, "Save to Bunker").click());
  await card.getByRole("link", { name: "Reply" }).click();
  await member.getByPlaceholder("Add a comment").fill(tag);
  await btn(member, "Comment").click();
  await member.locator(".sx-comment").getByText(tag, { exact: true }).first().waitFor();
  await member.goto(detail);
  await card.getByLabel("More actions").click();
  await btn(card, "Report").click();
  const report = member.getByRole("dialog");
  await report.getByRole("radio").last().check();
  await report.getByLabel("Anything else we should know").fill(tag);
  await post(member, "/reports", () => btn(report, "Send report").click());
  await owner.goto("/studio/social-moderation");
  const row = owner.locator("button.moderationRow").filter({ hasText: tag });
  await row.click();
  await btn(owner, "Accept").click();
  await row.waitFor({ state: "detached" });
}

export async function publishStory(member, file, tag) {
  await member.goto("/social/stories/create");
  await member.locator('input[type="file"]').setInputFiles(file);
  await member.getByLabel("Caption").fill(tag);
  await btn(member, "Save draft").click();
  const processed = Date.now() + 200000;
  while (
    !(
      (await btn(member, "Publish Story").isVisible()) &&
      (await btn(member, "Publish Story").isEnabled())
    ) &&
    Date.now() < processed
  ) {
    const check = btn(member, "Check processing");
    if ((await check.isVisible()) && (await check.isEnabled())) await check.click();
    await delay(2000);
  }
  await post(member, "/publish", () => btn(member, "Publish Story").click());
}
