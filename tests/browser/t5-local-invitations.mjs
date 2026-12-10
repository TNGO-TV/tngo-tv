// Two fresh local accounts, isolated from hosted mail, Clerk and production D1.
// A local Clerk provider double handles the email code and creates a signed fixture session.
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { launchBrowser } from "../support/browser.mjs";
import { startCheckerWorker } from "../../scripts/local-page-worker.mjs";

const identities = ["first", "second"].map((name) => ({
  id: "fixture_" + name,
  email: name + "@tngo.test",
}));
const ownerPage = { route: "/studio/invitations" };
const invitees = identities.map((identity) => ({ route: "/welcome", identity }));
const inbox = await mkdtemp(path.join(tmpdir(), "tngo-test-inbox-"));
const seen = new Set();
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
    { freshInvitees: identities, mailDirectory: inbox },
  );
  const destination = new URL(worker.origin);
  assert.equal(destination.hostname, "127.0.0.1");
  assert.equal(destination.protocol, "https:");
  // The mail renderer accepts only tngo.tv. Map it to the disposable TLS
  // listener; every other hostname is unresolvable in this browser.
  browser = await launchBrowser(chromium, {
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
    try {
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
      const page = await context.newPage();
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
      await page.getByRole("button", { name: "Choose monthly" }).waitFor();
    } finally {
      await context.close();
    }
    await desk.reload();
    const row = desk.locator(".invitationList article").filter({ hasText: account.identity.email });
    await row
      .getByText(/accepted/i)
      .first()
      .waitFor();
  }
  console.log("Two local invitations delivered and accepted with separate fixture sessions.");
} catch (error) {
  const line = error.stack?.match(/t5-local-invitations\.mjs:(\d+)/)?.[1];
  console.error("Failure at script line " + (line ?? "unknown") + " (" + error.name + ")");
  console.error("Local invitation check failed at " + stage);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await worker?.close();
  await rm(inbox, { recursive: true, force: true });
}
