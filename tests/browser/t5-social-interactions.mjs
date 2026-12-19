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
  if (!r.ok()) {
    const payload = await r.json().catch(() => ({}));
    const code = /^[A-Z][A-Z_]+$/.test(payload?.error) ? payload.error : "FAILED";
    throw Error("Member operation returned HTTP " + r.status() + " (" + code + ")");
  }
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
  for (const [page, recipient] of [
    [member, other.id],
    [peer, me.id],
  ]) {
    const privateRequests = [];
    const record = (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/social/messages"))
        privateRequests.push(request.method());
    };
    page.on("request", record);
    await page.goto("/social/messages/" + encodeURIComponent(recipient));
    await page
      .getByRole("heading", { name: "Private messaging is unavailable", exact: true })
      .waitFor();
    assert.equal(await page.locator("#social-message-input").count(), 0);
    assert.equal(await page.getByRole("button", { name: "Send", exact: true }).count(), 0);
    assert.equal(await page.getByText(tag, { exact: true }).count(), 0);
    page.off("request", record);
    assert.deepEqual(privateRequests, []);
    for (const method of ["GET", "POST"]) {
      const result = await page.evaluate(
        async ({ recipient, method, tag }) => {
          const response = await fetch("/api/social/messages/" + encodeURIComponent(recipient), {
            method,
            ...(method === "POST"
              ? {
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ id: crypto.randomUUID(), body: tag }),
                }
              : {}),
          });
          return {
            status: response.status,
            cache: response.headers.get("cache-control"),
            body: await response.json(),
          };
        },
        { recipient, method, tag },
      );
      assert.deepEqual(result, {
        status: 503,
        cache: "private, no-store",
        body: { error: "PRIVATE_MESSAGING_UNAVAILABLE", status: "unavailable", e2ee: false },
      });
    }
  }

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
  await member.bringToFront();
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
  await member.waitForURL((url) => /^\/social\/stories\/(?!create$)[^/]+$/.test(url.pathname));
}

export async function checkPreferences(page, tag) {
  await page.goto("/account/settings");
  await page.getByLabel(/^Bio/).fill(tag);
  for (const label of ["Email notifications", "Private profile"]) {
    const control = page.getByRole("checkbox", { name: label });
    await control.setChecked(!(await control.isChecked()));
  }
  await btn(page.getByRole("group", { name: "Comments", exact: true }), "Followers").click();
  for (const name of [
    "Follows",
    "Comments",
    "Replies",
    "Hits",
    "Flips",
    "Upload published",
    "Course receipt",
  ]) {
    const group = page
      .locator('[aria-labelledby="settings-notifications"]')
      .getByRole("group", { name, exact: true });
    await group.locator('button[aria-pressed="false"]').click();
  }
  await post(page, "/preferences", () => btn(page, "Save changes").click(), "PATCH");
  await page.getByText("Changes saved.", { exact: true }).first().waitFor();
  await page.reload();
  await page.waitForFunction(
    (bio) => [...document.querySelectorAll("textarea")].some((input) => input.value === bio),
    tag,
  );
  assert.equal(await page.getByLabel(/^Bio/).inputValue(), tag);
  const toggle = btn(page, "Blocked accounts");
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await toggle.click();
  const exportUrl = await page.getByRole("link", { name: "Download data" }).getAttribute("href");
  assert.ok(await page.evaluate(async (url) => (await fetch(url)).ok, exportUrl));
}
export async function followBrand(member, brand) {
  let route;
  if (!brand) {
    await member.goto("/brands");
    await member.locator('a[href^="/brands/"]').first().waitFor();
    const published = await member
      .locator('a[href^="/brands/"]')
      .evaluateAll(
        (links) =>
          links
            .map((link) => new URL(link.href))
            .find((url) => url.origin === location.origin && /^\/brands\/[^/]+$/.test(url.pathname))
            ?.pathname,
      );
    assert.ok(published, "No published brand on the directory");
    route = published;
  } else {
    route = "/brands/" + encodeURIComponent(brand);
  }
  const state = member.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/account" + route + "/follow" &&
      r.request().method() === "GET",
  );
  const page = await member.goto(route);
  assert.ok(page?.ok(), "Published brand page must load");
  assert.ok((await state).ok(), "Signed-in brand follow state must load");
  await post(member, "/follow", () => btn(member, "Follow").click(), "PUT");
  await btn(member, "Following").waitFor();
}
export async function checkBrandFeed(member) {
  await member.goto("/social");
  await member.getByText("For you", { exact: true }).first().click();
  await member.locator("article.sx-brandFlare").first().waitFor();
}

export async function requestDeletion(member, email) {
  assert.ok(await btn(member, email).isVisible(), "Signed-in identity does not match invitee");
  await btn(member, "Delete account").click();
  const deletion = member.getByRole("dialog");
  await deletion.getByLabel("Type DELETE").fill("DELETE");
  const response = await post(member, "/api/account/delete", () =>
    btn(deletion, "Delete account").click(),
  );
  // The route returns 202 when Clerk deletion is still pending.
  assert.equal(response.status(), 200, "Clerk must acknowledge account deletion");
}
