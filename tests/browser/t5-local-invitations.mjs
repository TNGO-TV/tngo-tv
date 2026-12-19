// Two fresh local accounts, isolated from hosted mail, Clerk and production D1.
// A local Clerk provider double handles the email code and creates a signed fixture session.
import assert from "node:assert/strict";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { launchMediaBrowser } from "../support/browser.mjs";
import { startCheckerWorker } from "../../scripts/local-page-worker.mjs";

import { publicBrandFixture } from "./t5-local-brand.mjs";
import { localClerkDeletion, proveLocalDeletion } from "./t5-local-deletion.mjs";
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
const deletion = localClerkDeletion([identities[0]]);
const ownerPage = {
  route: "/studio/invitations",
  fixture: "tests/fixtures/pages/brand-studio.sql",
};
const invitees = identities.map((identity) => ({ route: "/welcome", identity }));
const inbox = await mkdtemp(path.join(tmpdir(), "tngo-test-inbox-"));
const mux = localStoryProvider(() => browser);
const seen = new Set();
const members = [];
let neutralImage;
let worker,
  browser,
  stage = "fixture startup";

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
      localDeletion: deletion,
    },
  );
  const destination = new URL(worker.origin);
  assert.equal(destination.hostname, "127.0.0.1");
  assert.equal(destination.protocol, "https:");
  // The mail renderer accepts only tngo.tv. Map it to the disposable TLS
  // listener; every other hostname is unresolvable in this browser.
  browser = await launchMediaBrowser(chromium, {
    args: [
      "--no-proxy-server",
      "--host-resolver-rules=MAP tngo.tv 127.0.0.1:" + destination.port + ", MAP * ~NOTFOUND",
    ],
  });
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
    const context = await browser.newContext({
      baseURL: "https://tngo.tv",
      ignoreHTTPSErrors: true,
      serviceWorkers: "block",
    });
    context.setDefaultTimeout(30000);
    {
      const code = String(randomInt(100000, 1000000));
      await context.exposeBinding("finishLocalSignup", async ({ page }) => {
        assert.equal(new URL(page.url()).origin, "https://tngo.tv");
        await worker.configure(context, account);
      });
      await context.addInitScript(
        ({ origin, email, code }) => {
          if (location.origin !== origin || location.pathname !== "/sign-up") return;
          let created = false,
            prepared = false,
            verified = false;
          const signUp = {
            async create(details) {
              if (
                details.emailAddress !== email ||
                !details.password ||
                !details.firstName ||
                !details.lastName
              )
                throw Error("Invalid fixture signup");
              created = true;
            },
            async prepareEmailAddressVerification({ strategy }) {
              if (!created || strategy !== "email_code") throw Error("Unexpected verification");
              prepared = true;
            },
            async attemptEmailAddressVerification({ code: input }) {
              if (!prepared || input !== code) throw Error("Incorrect test code");
              verified = true;
              return { status: "complete", createdSessionId: "fixture-signup" };
            },
          };
          const resources = {
            client: { sessions: [], signUp },
            session: null,
            user: null,
            organization: null,
          };
          window.Clerk = {
            ...resources,
            loaded: true,
            isSignedIn: false,
            __internal_lastEmittedResources: resources,
            addListener(callback) {
              callback(resources);
              return () => {};
            },
            async setActive({ session }) {
              if (!verified || session !== "fixture-signup") throw Error("Unverified fixture");
              await window.finishLocalSignup();
            },
          };
        },
        { origin: "https://tngo.tv", email: account.identity.email, code },
      );
      if (account === invitees[0]) {
        stage = "signed-out invitation boundary";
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
      await page.goto(link);
      await page.waitForURL(
        (u) => u.pathname === "/sign-up" && u.searchParams.get("return_to") === "/invite/accept",
      );
      await page.getByLabel("First name").fill("Beta");
      await page.getByLabel("Last name").fill("Member");
      await page.getByLabel("Email address").fill(account.identity.email);
      const password = randomUUID();
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByLabel("Confirm password").fill(password);
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Create account" }).click();
      await page.getByLabel("Verification code").fill(code);
      stage = "invitation acceptance";
      await page.getByRole("button", { name: "Verify email" }).click();
      await page.waitForURL("https://tngo.tv/welcome");
      stage = "monthly checkout";
      await context.route("https://checkout.stripe.com/c/pay/cs_test_*", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: "<title>Local Stripe Checkout</title><button>Confirm test subscription</button>",
        }),
      );
      await page.getByRole("button", { name: "Choose monthly" }).click();
      await page.getByRole("button", { name: "Confirm test subscription" }).click();
      await stripe.pay(page, worker.origin);
      stage = "request assisted review";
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
    const row = desk.locator(".invitationList article").filter({ hasText: account.identity.email });
    await row
      .getByText(/accepted/i)
      .first()
      .waitFor();
  }
  const [member, peer] = members;
  stage = "publish local Story";
  await publishStory(member.page, mux.clip, "Local Story");
  stage = "follow, closed messaging, react and moderate";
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
  await checkPreferences(member.page, "Local settings");
  stage = "local Clerk deletion and D1 erasure proof";
  await proveLocalDeletion(member, peer, identities[0], worker, deletion);
  console.log(
    "Local invited member journey passed. D1 verified paid membership, Flares, Story, follows, closed messaging, resolved report and historical-message deletion after the signed Clerk event.",
  );
} catch (error) {
  const at = error.stack?.match(/t5-[a-z-]+\.mjs:\d+/g)?.join(", ") || "unknown";
  console.error("Failure at " + at + " (" + error.name + ")");
  if (/^Member operation returned HTTP [0-9]{3} \([A-Z_]+\)$/.test(error.message))
    console.error(error.message);
  console.error("Local invitation check failed at " + stage);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await worker?.close();
  await rm(inbox, { recursive: true, force: true });
}
