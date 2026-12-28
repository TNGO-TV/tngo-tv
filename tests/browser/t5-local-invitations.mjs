// Two fresh accounts, native Worker/DO/D1 and an isolated Trigger OIDC issuer.
// No real identity registration, provider payment or production database.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { launchMediaBrowser } from "../support/browser.mjs";
import { startCheckerWorker } from "../helpers/trigger-page-worker.mjs";
import { checkerAccountId } from "../helpers/trigger-page-worker.mjs";

import { publicBrandFixture } from "./t5-local-brand.mjs";

import { localStoryProvider } from "./t5-local-story.mjs";
import {
  interact,
  publishStory,
  followBrand,
  checkBrandFeed,
  checkPreferences,
} from "./t5-social-interactions.mjs";
import { localMembershipCheckout } from "./t5-local-checkout.mjs";

const stripe = localMembershipCheckout();
const identities = ["first", "second"].map((name) => ({
  id: "fixture_" + name,
  email: name + "@tngo.test",
}));
const vaultedContacts = [];
const vaultToken = randomBytes(24).toString("hex");
const ownerPage = {
  route: "/studio/invitations",
  fixture: "tests/fixtures/pages/brand-studio.sql",
};
const invitees = identities.map((identity) => ({ route: "/welcome", identity }));
const inbox = await mkdtemp(path.join(tmpdir(), "tngo-test-inbox-"));
const mux = localStoryProvider(() => browser);
const seen = new Set();
const members = [];
const storyStatusReceipts = [];
let neutralImage;
let worker,
  browser,
  stage = "fixture startup";
console.log("T5 stage: " + stage);

async function nextInvitation() {
  const deadline = Date.now() + 30000;
  do {
    const messages = (await readdir(inbox, { recursive: true })).filter(
      (f) => f.endsWith(".txt") && !seen.has(f),
    );
    for (const file of messages) {
      const content = await readFile(path.join(inbox, file), "utf8");
      const link = content.match(/https:\/\/tngo\.tv\/invite#invite=[\w-]+/)?.[0];
      if (link) {
        seen.add(file);
        assert.equal(new URL(link).origin, "https://tngo.tv");
        return link;
      }
    }
    await sleep(100);
  } while (Date.now() < deadline);
  throw Error("Local invitation email missing");
}
try {
  worker = await startCheckerWorker(
    process.cwd(),
    [ownerPage, ...invitees],
    {},
    {
      freshInvitees: identities,
      mailDirectory: inbox,
      localStripe: stripe,
      localMux: mux,
      bindings: {
        TNGO_VAULT_URL: "https://vault.t5.test",
        TNGO_VAULT_INGEST_TOKEN: vaultToken,
        TNGO_E2EE_ENABLED: "true",
      },
      exports: { ChatLog: { type: "durable-object", storage: "sqlite" } },
      env: { CHAT_LOG: { type: "durable-object", worker: "", exportName: "ChatLog" } },
      outbound: async (request) => {
        const url = new URL(request.url);
        assert.equal(url.origin, "https://vault.t5.test");
        assert.equal(url.pathname, "/v1/tngo-vault/contacts");
        assert.equal(request.method, "POST");
        assert.equal(request.headers.get("authorization"), `Bearer ${vaultToken}`);
        const body = await request.json();
        assert.equal(body.termsAccepted, true);
        assert.equal(body.termsVersion, "2026-12-20");
        assert.equal(body.phoneNumber, "+12025550123");
        assert.ok(
          identities.some(
            (identity) =>
              checkerAccountId(identity) === body.accountUserId && identity.email === body.email,
          ),
        );
        assert.match(body.policyAcceptance.terms.sha256, /^[a-f0-9]{64}$/);
        assert.match(body.policyAcceptance.privacy.sha256, /^[a-f0-9]{64}$/);
        vaultedContacts.push(body);
        return new Response(null, { status: 204 });
      },
    },
  );
  // Each member types and confirms their own address with the isolated issuer.
  for (const identity of identities)
    worker.issuer.users.get(checkerAccountId(identity).slice("trigger:".length)).email =
      identity.email;
  browser = await launchMediaBrowser(chromium, worker.browserOptions);
  const owner = await browser.newContext({
    baseURL: "https://tngo.tv",
    ignoreHTTPSErrors: true,
    serviceWorkers: "block",
  });
  await worker.configure(owner, ownerPage);
  owner.setDefaultTimeout(30000);
  const desk = await owner.newPage();
  await desk.goto("/studio/invitations");
  for (const account of invitees) {
    stage = "owner invitation";
    console.log("T5 stage: " + stage);
    const age = desk.getByRole("button", { name: /I am 18 or older/ });
    if (await age.isVisible()) await age.click();
    await desk.getByLabel("Email addresses").fill(account.identity.email);
    const [queued] = await Promise.all([
      desk.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/studio/invitations" &&
          r.request().method() === "POST",
      ),
      desk.getByRole("button", { name: "Send invitations", exact: true }).click(),
    ]);
    assert.equal(queued.status(), 202);
    await desk.getByRole("button", { name: "Send queued invitations", exact: true }).click();
    const link = await nextInvitation();
    stage = "invited sign-up";
    console.log("T5 stage: " + stage);
    const context = await browser.newContext({
      baseURL: "https://tngo.tv",
      ignoreHTTPSErrors: true,
      serviceWorkers: "block",
    });
    context.setDefaultTimeout(30000);
    context.on("response", async (response) => {
      if (new URL(response.url()).pathname === "/api/auth/callback")
        console.log(
          "T5 callback cookie names: " +
            (await response.headersArray())
              .filter((h) => h.name.toLowerCase() === "set-cookie")
              .map((h) => h.value.split("=")[0])
              .join(","),
        );
      if (response.status() >= 400 || new URL(response.url()).pathname.startsWith("/api/auth/"))
        console.log("T5 HTTP " + response.status() + " " + new URL(response.url()).pathname);
    });
    {
      const phoneNumber = "+12025550123";
      const accountId = checkerAccountId(account.identity);
      await context.route(worker.issuer.issuer + "/authorize**", async (route) => {
        const callback = worker.issuer.authorize(
          route.request().url(),
          accountId.slice("trigger:".length),
        );
        await route.fulfill({ status: 302, headers: { location: callback }, body: "" });
      });
      if (account === invitees[0]) {
        stage = "signed-out invitation boundary";
        console.log("T5 stage: " + stage);
        const probe = await context.newPage();
        // The local bootstrap displays an error for an unknown token, and
        // acceptance still requires a signed-in account.
        await probe.goto("/invite#invite=" + randomBytes(32).toString("base64url"));
        await probe.getByRole("heading", { name: "This link can't be used" }).waitFor();
        assert.equal(
          await probe.evaluate(
            async () =>
              (
                await fetch("/api/invitations/accept", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: "{}",
                })
              ).status,
          ),
          401,
        );
        await probe.close();
      }
      const page = await context.newPage();
      stage = "invited sign-up";
      console.log("T5 stage: " + stage);
      await page.goto(link);
      await page.waitForURL(
        (u) => u.pathname === "/sign-up" && u.searchParams.get("return_to") === "/invite/accept",
      );
      await page.getByRole("textbox", { name: /Contact Phone Number/ }).fill(phoneNumber);
      const consent = page.getByRole("checkbox", { name: /I agree to the TNGO Terms/ });
      assert.equal(await consent.isChecked(), false);
      assert.equal(
        await page.getByRole("button", { name: "Continue", exact: true }).isDisabled(),
        true,
      );
      await consent.check();
      // Bind through the actual owner-only producer after reviewing the exact
      // isolated issuer subject, never deriving a subject from a matching email.
      await desk.reload();
      const bindingForm = desk
        .getByRole("button", { name: "Bind verified recipient" })
        .last()
        .locator("..");
      await bindingForm.getByLabel("Verified Trigger account").fill(accountId);
      await bindingForm
        .getByLabel("Owner review reference")
        .fill("fixture:issuer-subject-" + account.identity.id);
      await bindingForm.getByRole("checkbox").check();
      const bindingResponse = desk.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/studio/invitations" &&
          r.request().method() === "POST",
      );
      await bindingForm.getByRole("button", { name: "Bind verified recipient" }).click();
      assert.equal((await bindingResponse).status(), 200);
      // As on a slow connection: a plan pressed before the page's scripts have
      // started must wait for them, not be lost.
      await context.route(/\.js(\?|$)/, async (route) => {
        if (new URL(page.url()).pathname === "/welcome")
          await new Promise((resolve) => setTimeout(resolve, 1000));
        await route.fallback();
      });
      stage = "invitation acceptance";
      console.log("T5 stage: " + stage);
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await page.waitForURL("https://tngo.tv/welcome").catch(async (error) => {
        console.log("T5 signup stopped at " + new URL(page.url()).pathname);
        console.log(
          "T5 cookies present: " + (await context.cookies()).map((c) => c.name).join(","),
        );
        console.log(
          "T5 signup alert: " +
            (await page.getByRole("alert").allTextContents())
              .map((text) => text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+/gi, "[contact]"))
              .join("; "),
        );
        console.log("T5 issuer paths: " + worker.issuer.calls.map((call) => call.path).join(","));
        throw error;
      });
      assert.equal(
        vaultedContacts.filter((c) => c.accountUserId === accountId).length,
        1,
        "Real Worker callback must bind and vault contacts before session creation",
      );
      stage = "monthly checkout";
      console.log("T5 stage: " + stage);
      await context.route("https://checkout.stripe.com/c/pay/cs_test_*", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: "<title>Local Stripe Checkout</title><button>Confirm test subscription</button>",
        }),
      );
      await page.getByRole("button", { name: "Choose monthly" }).click();
      await page.getByRole("button", { name: "Confirm test subscription" }).click();
      await context.unroute(/\.js(\?|$)/);
      await stripe.pay(page, (await worker.runtime.ready).origin);
      stage = "request assisted review";
      console.log("T5 stage: " + stage);
      await page.getByRole("link", { name: "Request verification" }).click();
      await page.getByLabel("Display name").fill("Local " + account.identity.id);
      const save = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/account/community-profile" &&
          r.request().method() === "PUT",
      );
      await page.getByRole("button", { name: "Save profile" }).click();
      assert.ok((await save).ok(), "Fixture community profile save failed");
      const review = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/account/community-verification" &&
          r.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Request verification", exact: true }).click();
      assert.ok((await review).ok(), "Fixture verification request failed");
      stage = "local reviewer desk";
      console.log("T5 stage: " + stage);
      // This attestation belongs exclusively to generated identities in the
      // disposable database. The live runner waits for a human review.
      const localDesk = await owner.newPage();
      await localDesk.goto("/studio/community-verification");
      const row = localDesk
        .locator("article.verificationReview")
        .filter({ hasText: "Local " + account.identity.id });
      await row.getByRole("button", { name: "Approve", exact: true }).click();
      await row.getByLabel("Review reference").fill("fixture-" + randomUUID());
      await row
        .getByLabel("Valid until")
        .fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16));
      const approved = localDesk.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/studio/community-verification" &&
          r.request().method() === "PATCH",
      );
      await row.getByRole("button", { name: "Confirm approval", exact: true }).click();
      assert.ok((await approved).ok(), "Local owner decision failed");
      await localDesk.close();
      stage = "social onboarding";
      console.log("T5 stage: " + stage);
      await page.goto("/welcome");
      await page.getByText(/You're verified\./).waitFor();
      await page.getByRole("link", { name: "Set up my profile" }).click();
      const age = page.getByRole("button", { name: /I am 18 or older/ });
      await age.click();
      await page.getByLabel("Display name").fill("Local " + account.identity.id);
      await page.getByRole("button", { name: "Save and continue", exact: true }).click();
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await page.getByRole("button", { name: "Go to my Feed", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/social");
      stage = "publish local Flare";
      console.log("T5 stage: " + stage);
      const photo = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 1080;
        canvas.height = 1350;
        const paint = canvas.getContext("2d");
        paint.fillStyle = "#40565a";
        paint.fillRect(0, 0, 1080, 1350);
        return canvas.toDataURL("image/png").split(",")[1];
      });
      neutralImage = Buffer.from(photo, "base64");
      await page.goto("/social/create");
      await page.locator('input[type="file"]').setInputFiles({
        name: "neutral.png",
        mimeType: "image/png",
        buffer: neutralImage,
      });
      await page.getByRole("textbox", { name: "Caption" }).fill("Local " + account.identity.id);
      const published = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/social/flares" && r.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Publish Flare", exact: true }).click();
      assert.ok((await published).ok(), "Local Flare publication failed");
      await page.waitForURL((url) => /^\/social\/flares\/[^/]+$/.test(url.pathname));
      assert.equal(
        await page.evaluate(async () => {
          const id = location.pathname.split("/").at(-1);
          const response = await fetch("/api/social/flares/" + encodeURIComponent(id));
          return (await response.json()).flare?.status;
        }),
        "published",
      );
      const me = await page.evaluate(
        async () => (await (await fetch("/api/social/me")).json()).profile,
      );
      members.push({ page, profile: me, flareId: new URL(page.url()).pathname.split("/").at(-1) });
    }
    await desk.reload();
    const row = desk
      .locator(".invitationList article")
      .filter({ hasText: checkerAccountId(account.identity) });
    await row
      .getByText(/accepted/i)
      .first()
      .waitFor();
  }
  const [member, peer] = members;
  stage = "publish local Story";
  console.log("T5 stage: " + stage);
  member.page.on("response", async (response) => {
    if (!/^\/api\/social\/stories\/[^/]+\/status$/.test(new URL(response.url()).pathname)) return;
    const receipt = await response.json().catch(() => null);
    if (receipt)
      storyStatusReceipts.push({
        status: receipt.status,
        duration: receipt.duration,
        width: receipt.width,
        height: receipt.height,
      });
  });
  await publishStory(member.page, mux.clip, "Local Story");
  stage = "follow, message, react and moderate";
  console.log("T5 stage: " + stage);
  await interact(
    member.page,
    peer.page,
    desk,
    member.profile,
    peer.profile,
    peer.flareId,
    "Local test " + randomUUID(),
  );
  stage = "brand follow and brand feed";
  console.log("T5 stage: " + stage);
  const brand = await publicBrandFixture(desk, worker, neutralImage);
  await followBrand(member.page, brand);
  await checkBrandFeed(member.page);
  const card = member.page
    .locator("article.sx-brandFlare")
    .filter({ hasText: "Local brand fixture" });
  await card.waitFor();
  await member.page.waitForFunction(() =>
    [...document.querySelectorAll("article.sx-brandFlare img")].some(
      (img) => img.complete && img.naturalWidth > 0,
    ),
  );
  stage = "member settings";
  console.log("T5 stage: " + stage);
  await checkPreferences(member.page, "Local settings");
  stage = "unconfigured issuer deletion fails closed";
  console.log("T5 stage: " + stage);
  const account = checkerAccountId(identities[0]);
  const number = (sql, id) => worker.localDatabase.prepare(sql).bind(id).first("n");
  assert.equal(
    await number(
      "SELECT count(*) n FROM memberships WHERE account_user_id=? AND status='active'",
      account,
    ),
    1,
  );
  for (const [table, column, clause] of [
    ["social_flares", "profile_id", "status='published'"],
    ["social_stories", "profile_id", "status='published'"],
    ["social_follows", "follower_id", "1"],
    ["social_reports", "reporter_id", "resolved_at IS NOT NULL AND status='accepted'"],
  ])
    assert.ok(
      (await number(
        `SELECT count(*) n FROM ${table} WHERE ${column}=? AND ${clause}`,
        member.profile.id,
      )) >= 1,
      "Missing persisted journey evidence in " + table,
    );
  assert.equal(
    await number("SELECT count(*) n FROM social_messages WHERE sender_id=?", member.profile.id),
    0,
    "Readable messages must never reach the server",
  );
  const before = await worker.localDatabase
    .prepare("SELECT status FROM social_profiles WHERE account_user_id=?")
    .bind(account)
    .first();
  const deletionResponse = await worker.request(member.page.context()).post("/api/account/delete", {
    headers: {
      origin: "https://tngo.tv",
      "x-tngo-account-scope": await (
        await import("../../lib/domain/account-scope.ts")
      ).accountSubjectScope(account),
    },
    data: { confirm: "DELETE" },
  });
  assert.equal(deletionResponse.status(), 503);
  assert.equal((await deletionResponse.json()).error, "TRIGGER_DELETION_NOT_CONFIGURED");
  assert.deepEqual(
    await worker.localDatabase
      .prepare("SELECT status FROM social_profiles WHERE account_user_id=?")
      .bind(account)
      .first(),
    before,
  );
  assert.equal(
    await worker.localDatabase
      .prepare("SELECT count(*) n FROM account_erasure_acknowledgements WHERE account_user_id=?")
      .bind(account)
      .first("n"),
    0,
  );
  console.log(
    "Native Trigger invited member journey passed: bound invitation, vault callback, paid fixture membership, Flares, Story, follows, messaging, moderation and fail-closed pending issuer deletion. Live issuer deletion is not verified.",
  );
} catch (error) {
  const at = error.stack?.match(/t5-[a-z-]+\.mjs:\d+/g)?.join(", ") || "unknown";
  console.error("Failure at " + at + " (" + error.name + ")");
  if (/^Member operation returned HTTP [0-9]{3} \([A-Z_]+\)$/.test(error.message))
    console.error(error.message);
  console.error("Local invitation check failed at " + stage);
  if (stage === "publish local Story")
    console.error("Synthetic Story metadata: " + JSON.stringify(storyStatusReceipts));
  process.exitCode = 1;
} finally {
  await browser?.close();
  await worker?.close();
  await rm(inbox, { recursive: true, force: true });
}
