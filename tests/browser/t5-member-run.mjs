// Run in a headed browser with an invitation delivered to a controlled test inbox.
// TNGO_TEST_INVITE_FILE contains the private /invite#invite=... URL. The tester
// enters Clerk's verification code. Run --signup for each fresh identity, then
// --profile after genuine assisted verification, --social with both identities,
// and --delete-released-account only after the Academy and Studio runs release it.
// TNGO_MEMBER_STATE is a private file in the operator's secure scratch directory.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { launchBrowser } from "../support/browser.mjs";

const required = (name) => {
  if (!process.env[name]) throw new Error(name + " is required");
  return process.env[name];
};
const origin = "https://tngo.tv";
const mode = process.argv[2];
assert.ok(
  ["--signup", "--profile", "--social", "--delete-released-account"].includes(mode),
  "Choose one member journey stage",
);
const email = required("TNGO_TEST_EMAIL");
const statePath = required("TNGO_MEMBER_STATE");
const brand = process.env.TNGO_TEST_BRAND_SLUG || "archon-firearms";
const tag = "Beta check " + randomUUID();
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const browser = await launchBrowser(chromium, { headless: false });
let stage = "sign up";
async function post(page, suffix, action, method = "POST") {
  const [r] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname.endsWith(suffix) && r.request().method() === method,
    ),
    action(),
  ]);
  assert.ok(r.ok(), stage + " HTTP " + r.status());
  return r;
}
async function actor(state) {
  const context = await browser.newContext({
    baseURL: origin,
    ...(state ? { storageState: state } : {}),
  });
  context.setDefaultTimeout(30000);
  return context.newPage();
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
async function publishFlare(actor, caption) {
  await actor.goto("/social/create");
  await actor.locator('input[type="file"]').setInputFiles(required("TNGO_TEST_FLARE_IMAGE"));
  await actor.getByRole("textbox", { name: "Caption" }).fill(caption);
  await post(actor, "/flares", () => btn(actor, "Publish Flare").click());
  await actor.waitForURL((url) => /^\/social\/flares\/[^/]+$/.test(url.pathname));
  const id = new URL(actor.url()).pathname.split("/").at(-1);
  const response = await actor.request.get("/api/social/flares/" + encodeURIComponent(id));
  assert.equal((await response.json()).flare.status, "published");
  return id;
}
async function exerciseSettings(page) {
  await page.goto("/account/settings");
  await page.getByLabel("Bio", { exact: true }).fill(tag);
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
  await page.getByText("Changes saved.", { exact: true }).waitFor();
  await page.reload();
  assert.equal(await page.getByLabel("Bio", { exact: true }).inputValue(), tag);
  const toggle = btn(page, "Blocked accounts");
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await toggle.click();
  const exportUrl = await page.getByRole("link", { name: "Download data" }).getAttribute("href");
  assert.ok((await page.request.get(exportUrl)).ok());
  for (const control of [
    btn(page, email),
    btn(page, "Change password"),
    btn(page, "Name, username and photo"),
    page.getByRole("button", { name: /two-step sign-in$/ }),
  ]) {
    await control.click();
    const modal = page.locator(".cl-userProfile-root");
    await modal.waitFor();
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
  }
  await btn(page, "Delete account").click();
  await btn(page.getByRole("dialog"), "Cancel").click();
}
async function saveMemberSession(member) {
  const state = await member.context().storageState();
  const belongsToTngo = (host) => host === "tngo.tv" || host.endsWith(".tngo.tv");
  const privateState = {
    cookies: state.cookies.filter((cookie) => belongsToTngo(cookie.domain.replace(/^\./, ""))),
    origins: state.origins.filter((item) => belongsToTngo(new URL(item.origin).hostname)),
  };
  const temporary = statePath + "." + randomUUID();
  await writeFile(temporary, JSON.stringify(privateState), { flag: "wx", mode: 0o600 });
  await rename(temporary, statePath);
}
async function signup(member) {
  const invite = new URL((await readFile(required("TNGO_TEST_INVITE_FILE"), "utf8")).trim());
  assert.ok(
    invite.origin === origin &&
      invite.pathname === "/invite" &&
      /^#invite=[A-Za-z0-9_-]{43}$/.test(invite.hash),
    "Expected a TNGO invitation",
  );
  const password = required("TNGO_TEST_PASSWORD");
  await member.goto(invite.href);
  await member.waitForURL((u) => u.origin === origin && u.pathname === "/sign-up");
  await member.getByLabel("First name").fill("Beta");
  await member.getByLabel("Last name").fill("Tester");
  await member.getByLabel("Email address").fill(email);
  await member.getByLabel("Password", { exact: true }).fill(password);
  await member.getByLabel("Confirm password").fill(password);
  await member.getByRole("checkbox").check();
  await btn(member, "Create account").click();
  await member.getByLabel("Verification code").waitFor();
  await member.waitForURL(origin + "/welcome", { timeout: 600000 });
  await saveMemberSession(member);
  stage = "Stripe test checkout";
  await btn(member, "Choose monthly").click();
  await member.waitForURL(
    (u) => u.origin === "https://checkout.stripe.com" && u.pathname.includes("/cs_test_"),
  );
  await member
    .getByText(/(?:US)?\$\s*4\.99(?:\s|$)/)
    .first()
    .waitFor();
  await member.locator('input[autocomplete="cc-number"]').fill("4242424242424242");
  await member.locator('input[autocomplete="cc-exp"]').fill("1235");
  await member.locator('input[autocomplete="cc-csc"]').fill("123");
  const name = member.locator('input[autocomplete="cc-name"]');
  if (await name.isVisible()) await name.fill("Beta Tester");
  const zip = member.locator('input[autocomplete="postal-code"]');
  if (await zip.isVisible()) await zip.fill("10001");
  await member.getByRole("button", { name: /Subscribe|Pay \$4\.99/ }).click();
  await member.waitForURL((u) => u.origin === origin && u.pathname === "/welcome");
  await member.getByText(/Your membership is active/).waitFor();
  stage = "assisted verification";
  await member.getByRole("link", { name: "Request verification" }).click();
  await member.getByLabel("Display name").fill(tag);
  await post(member, "/community-profile", () => btn(member, "Save profile").click(), "PUT");
  await post(member, "/community-verification", () => btn(member, "Request verification").click());
  await saveMemberSession(member);
  console.log("Invited member requested assisted verification.");
}
async function setupProfile(member) {
  await member.goto("/welcome");
  await member.getByText(/You're verified\./).waitFor();
  stage = "Social profile";
  await member.getByRole("link", { name: "Set up my profile" }).click();
  await member.getByLabel("Display name").waitFor();
  // The actual tester confirms the site's age prompt in the headed browser.
  const age = member.getByRole("button", { name: /I am 18 or older/ });
  if (await age.isVisible()) await age.waitFor({ state: "hidden", timeout: 600000 });
  await member.getByLabel("Display name").fill(tag);
  await btn(member, "Save and continue").click();
  await btn(member, "Continue").click();
  await btn(member, "Go to my Feed").click();
  await saveMemberSession(member);
  console.log("Verified member completed Social profile setup.");
}
async function social(member, peer, owner) {
  const expectedPeer = required("TNGO_PEER_EMAIL");
  assert.ok(expectedPeer.toLowerCase() !== email.toLowerCase());
  await peer.goto("/account/settings");
  await btn(peer, expectedPeer).waitFor();
  const password = required("TNGO_TEST_PASSWORD");
  const me = (await (await member.request.get("/api/social/me")).json()).profile;
  const other = (await (await peer.request.get("/api/social/me")).json()).profile;
  assert.ok(me.id && other.id && me.id !== other.id);
  stage = "Flare and Story";
  await publishFlare(member, tag);
  await member.goto("/social/stories/create");
  await member.locator('input[type="file"]').setInputFiles(required("TNGO_TEST_STORY_VIDEO"));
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
  stage = "follow and message";
  await member.goto("/brands/" + encodeURIComponent(brand));
  await post(member, "/follow", () => btn(member, "Follow").click(), "PUT");
  await btn(member, "Following").waitFor();
  await follow(member, other.id);
  await follow(peer, me.id);
  await member.goto("/social/messages/" + encodeURIComponent(other.id));
  await member.locator("#social-message-input").fill(tag);
  await post(member, "/messages/" + other.id, () => btn(member, "Send").click());
  await peer.goto("/social/messages/" + encodeURIComponent(me.id));
  await peer.getByText(tag, { exact: true }).last().waitFor();
  stage = "Flare interactions and moderation";
  const detail = "/social/flares/" + encodeURIComponent(await publishFlare(peer, tag + " peer"));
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
  stage = "brand feed";
  await member.goto("/social");
  await member.getByText("For you", { exact: true }).first().click();
  await member.locator("article.sx-brandFlare").first().waitFor();
  stage = "account settings";
  await exerciseSettings(member);
  await btn(member, "Sign out").click();
  await member.waitForURL((url) => url.origin === origin && url.pathname === "/sign-in");
  await member.goto("/sign-in?return_to=%2Faccount%2Fsettings");
  await member.locator('input[name="identifier"]').fill(email);
  await btn(member, "Continue").click();
  await member.locator('input[name="password"]').fill(password);
  await btn(member, "Continue").click();
  // If Clerk asks for a second factor, the tester enters it in the provider's UI.
  await member.waitForURL(origin + "/account/settings", { timeout: 600000 });
  await saveMemberSession(member);
  console.log(
    "Social and settings walk passed. The disposable account remains available for Academy and Studio.",
  );
}
async function deleteReleasedAccount(member, peer) {
  stage = "Clerk deletion and Social erasure";
  await member.goto("/account/settings");
  const me = (await (await member.request.get("/api/social/me")).json()).profile;
  assert.ok(me?.id, "Disposable Social identity is required");
  assert.ok(await btn(member, email).isVisible(), "Signed-in identity does not match invitee");
  await btn(member, "Delete account").click();
  const deletion = member.getByRole("dialog");
  await deletion.getByLabel("Type DELETE").fill("DELETE");
  const deleted = await (
    await post(member, "/api/account/delete", () => btn(deletion, "Delete account").click())
  ).json();
  assert.equal(deleted.deleted, true);
  const end = Date.now() + 600000;
  do {
    const response = await peer.request.get("/api/social/profiles/" + encodeURIComponent(me.id));
    if (response.status() === 404) break;
    assert.equal(response.status(), 200);
    await delay(3000);
  } while (Date.now() < end);
  assert.equal(
    (await peer.request.get("/api/social/profiles/" + encodeURIComponent(me.id))).status(),
    404,
  );
  console.log(
    "Disposable account deleted and its Social profile is gone. Verify the deletion row in D1.",
  );
}
try {
  stage = mode.slice(2);
  const member = await actor(mode === "--signup" ? undefined : statePath);
  if (mode !== "--signup") {
    await member.goto("/account/settings");
    await btn(member, email).waitFor();
  }
  if (mode === "--signup") await signup(member);
  if (mode === "--profile") await setupProfile(member);
  if (mode === "--social")
    await social(
      member,
      await actor(required("TNGO_PEER_STATE")),
      await actor(required("TNGO_OWNER_STATE")),
    );
  if (mode === "--delete-released-account")
    await deleteReleasedAccount(member, await actor(required("TNGO_PEER_STATE")));
} catch {
  console.error("T5 live browser walk failed at " + stage);
  process.exitCode = 1;
} finally {
  await browser.close();
}
