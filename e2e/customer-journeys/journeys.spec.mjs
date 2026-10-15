import { test as base, expect } from "@playwright/test";
import { prepareJourneyEnv } from "./support/env.mjs";
import { isolationProblems } from "./support/isolation.mjs";
import { blockProduction } from "./support/production-block.mjs";
import { requireSecrets } from "./support/secrets.mjs";
import { applySavedSession, journeyAccounts, signInAccount } from "./support/session.mjs";
import { checkoutResponseProblem, readStripeTestProof } from "./support/stripe-guard.mjs";
import { ensureUndersizeFilm } from "./support/undersize-film.mjs";

prepareJourneyEnv();

const test = base.extend({
  page: async ({ page }, visit) => {
    const hits = await blockProduction(page);
    await visit(page);
    expect(hits, "A journey requested the production site.").toEqual([]);
  },
});

const primed = new WeakSet();

async function openPath(page, path) {
  if (!primed.has(page)) {
    primed.add(page);
    await page.addInitScript(() => {
      try { sessionStorage.setItem("tngo-age-confirmed", "yes"); } catch { /* storage can be blocked */ }
    });
  }
  const response = await page.goto(path);
  const gate = page.locator("dialog.age");
  if (await gate.count()) await gate.waitFor({ state: "hidden", timeout: 15_000 }).catch(() => {});
  return response;
}

async function brandHrefs(page) {
  await openPath(page, "/brands");
  return page.locator("a.brandDirectoryCard").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")).filter(Boolean));
}

async function privateSurface(page) {
  await openPath(page, "/account");
  const email = (await page.locator(".accountIdentity h2 + p").innerText()).trim();
  const accountText = await page.locator("main").innerText();
  await openPath(page, "/account/billing");
  const billingText = await page.locator("main").innerText();
  await openPath(page, "/academy/library");
  const libraryText = await page.locator("main").innerText();
  const billing = await page.evaluate(async () => {
    const response = await fetch("/api/account/billing", { cache: "no-store" });
    const body = await response.json().catch(() => null);
    return {
      status: response.status,
      mode: body && body.mode ? body.mode : null,
      orderIds: Array.isArray(body?.orders) ? body.orders.map((order) => order.orderId).filter(Boolean) : [],
      statusHrefs: Array.isArray(body?.orders) ? body.orders.map((order) => order.statusHref).filter(Boolean) : [],
    };
  });
  const userId = await page.evaluate(() => (window.Clerk && window.Clerk.user && window.Clerk.user.id) || "");
  return {
    email,
    userId,
    pageText: [accountText, billingText, libraryText].join("\n"),
    billingStatus: billing.status,
    billingMode: billing.mode,
    orderIds: billing.orderIds,
    statusHrefs: billing.statusHrefs,
  };
}

test.beforeAll(() => {
  requireSecrets();
});

test("age gate", async ({ page }) => {
  await test.step("Confirm age", async () => {
    await page.goto("/");
    const button = page.getByRole("button", { name: /I am 18 or older/ });
    await expect(button).toBeEnabled();
    await button.click();
    await expect(button).toBeHidden();
    await expect(page.locator("dialog.age")).toHaveCount(0);
  });
});

test("sign up screen", async ({ page }) => {
  await test.step("Open sign-up", async () => {
    await page.goto("/sign-up");
    await expect(page.getByRole("heading", { name: "Your TNGO starts here." })).toBeVisible();
    await expect(page.getByText("Account access is unavailable.")).toHaveCount(0);
    await expect(page.locator(".cl-rootBox, [data-clerk-component]").first()).toBeVisible();
    const keys = await page.evaluate(() => {
      const text = document.documentElement.innerHTML;
      return { live: text.includes("pk_live_"), test: text.includes("pk_test_") };
    });
    expect(keys.live, "Sign-up embedded a live Clerk key.").toBe(false);
    expect(keys.test, "Sign-up page has no Clerk test key.").toBe(true);
  });
});

test("sign in", async ({ page }) => {
  await test.step("Sign in", async () => {
    const { a: email } = journeyAccounts();
    await signInAccount(page, email);
    await openPath(page, "/account");
    await expect(page.getByRole("heading", { name: "My TNGO" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });
});

test("brand page", async ({ page }) => {
  await test.step("Open brand page", async () => {
    const hrefs = await brandHrefs(page);
    expect(hrefs.length, "No brand page is published on the test site.").toBeGreaterThan(0);
    await openPath(page, hrefs[0]);
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(page).toHaveURL(/\/brands\/[^/]+$/);
  });
});

async function playFilm(page) {
  const hrefs = await brandHrefs(page);
  expect(hrefs.length, "No brand page is published on the test site.").toBeGreaterThan(0);
  for (const href of hrefs.slice(0, 8)) {
    await openPath(page, href);
    const play = page.getByRole("button", { name: /Play .+ in the TNGO player/ }).first();
    if (await play.count() === 0) continue;
    await play.click();
    await page.waitForFunction(() => {
      const video = document.querySelector(".officialPlayerStage video");
      return Boolean(video && (video.currentTime > 0 || video.readyState >= 2));
    });
    return;
  }
  throw new Error("No playable film was found on the first brand pages.");
}

test("play a film on desktop", async ({ page }) => {
  await test.step("Play film", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await playFilm(page);
  });
});

test("play a film on phone", async ({ page }) => {
  await test.step("Play film", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await playFilm(page);
  });
});

test("flares", async ({ page }) => {
  await test.step("Open Flares", async () => {
    const hrefs = await brandHrefs(page);
    for (const href of hrefs.slice(0, 8)) {
      await openPath(page, href);
      const board = page.getByRole("region", { name: /Flares$/ });
      if (await board.count() === 0) continue;
      const hit = board.getByRole("button", { name: "Hit" }).first();
      await hit.click();
      await expect(hit).toHaveAttribute("aria-pressed", "true");
      return;
    }
    throw new Error("No public Flares were found on the first brand pages.");
  });
});

test("news", async ({ page }) => {
  await test.step("Open News", async () => {
    await openPath(page, "/news");
    await expect(page.getByRole("heading", { name: "News", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /approve|publish/i })).toHaveCount(0);
    const lead = page.locator("a.newsLeadCard");
    if (await lead.count()) {
      await lead.click();
      const gate = page.locator("dialog.age");
      if (await gate.count()) await gate.waitFor({ state: "hidden", timeout: 15_000 }).catch(() => {});
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page.getByRole("button", { name: /approve|publish/i })).toHaveCount(0);
      await expect(page).not.toHaveURL(/\/studio\/news/);
    } else {
      await expect(page.getByText("The first edition is on its way.")).toBeVisible();
    }
  });
});

test("academy course", async ({ page }) => {
  await test.step("Open Academy course", async () => {
    await openPath(page, "/academy");
    const course = page.getByRole("link", { name: /View course|View course plan|Explore Firearms 101/ }).first();
    await expect(course).toBeVisible();
    await course.click();
    await acceptAge(page);
    await expect(page.locator("h1").first()).toBeVisible();
  });
});

test("stripe test checkout", async ({ page }) => {
  const paidCalls = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    if (/api\.stripe\.com\/v1\/(?:charges|payment_intents\/[^/?]+\/confirm)/.test(request.url())) paidCalls.push("stripe-payment");
  });
  await test.step("Open Stripe test checkout", async () => {
    const { stripeSecretKey } = journeyAccounts();
    const before = await readStripeTestProof(stripeSecretKey);
    await applySavedSession(page, "a");
    await openPath(page, "/academy");
    const hrefs = await page.locator('a[href*="/academy/courses/"]').evaluateAll((nodes) => [...new Set(nodes.map((node) => node.getAttribute("href")).filter(Boolean))]);
    if (hrefs.length === 0) throw new Error("STRIPE_TEST_CHECKOUT_UNAVAILABLE: no published Academy course is linked. Stopped before any payment.");
    let opened = false;
    for (const href of hrefs.slice(0, 8)) {
      await openPath(page, href);
      const button = page.getByRole("button", { name: "Open test checkout" });
      if (await button.count() === 0) continue;
      const responsePromise = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/api/academy/courses/") && response.url().includes("/checkout"));
      await button.click();
      const payload = await (await responsePromise).json();
      const problem = checkoutResponseProblem(payload);
      if (problem) throw new Error(`${problem}. Stopped before any payment.`);
      await page.waitForURL(/checkout\.stripe\.com/);
      await expect(page.getByText(/test mode/i).first()).toBeVisible();
      const after = await readStripeTestProof(stripeSecretKey);
      if (before.latestChargeId !== after.latestChargeId) throw new Error("A Stripe charge appeared during test checkout. Stopped.");
      opened = true;
      break;
    }
    if (!opened) throw new Error("STRIPE_TEST_CHECKOUT_UNAVAILABLE: no course is offering Stripe test checkout. Stopped before any payment.");
    expect(paidCalls, "A Stripe payment call was made.").toEqual([]);
  });
});

test("studio upload rules", async ({ page }) => {
  let uploadPosts = 0;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    const method = request.method();
    if (method === "POST" && (url.includes("/stream-uploads") || url.includes("/publish") || /\/flares(?:\?|$)/.test(url))) {
      uploadPosts += 1;
      await route.abort();
      return;
    }
    await route.fallback();
  });
  await test.step("Refuse undersized studio upload", async () => {
    await applySavedSession(page, "a");
    const response = await openPath(page, "/brand-studio#content");
    if (response && response.status() === 404) {
      throw new Error("STUDIO_UPLOAD_UNAVAILABLE: this test account cannot open Brand Studio. Stopped before any upload.");
    }
    const uploadHeading = page.getByRole("heading", { name: "Upload one film—or a complete batch." });
    const content = page.getByRole("button", { name: "Content" });
    if (await content.count()) await content.click();
    try {
      await expect(uploadHeading).toBeVisible({ timeout: 20_000 });
    } catch {
      throw new Error("STUDIO_UPLOAD_UNAVAILABLE: this test account has no upload form. Stopped before any upload.");
    }
    if (await page.getByText("Viewer access is read-only.").count()) {
      throw new Error("STUDIO_UPLOAD_UNAVAILABLE: this test account cannot upload. Stopped before any upload.");
    }
    const probe = ensureUndersizeFilm();
    await page.locator("#upload input[type=file]").setInputFiles(probe);
    await expect(page.getByText("1 original film selected")).toBeVisible();
    const submit = page.getByRole("button", { name: "Upload one private film" });
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByRole("alert")).toContainText("This file is 320×240. Films must be 16:9 and at least 1920×1080.");
    expect(uploadPosts, "An upload or publish request left the browser.").toBe(0);
  });
});

test("sign out", async ({ page }) => {
  await test.step("Sign out", async () => {
    const { a: email } = journeyAccounts();
    await signInAccount(page, email);
    await openPath(page, "/account");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(/\/sign-in/);
    await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  });
});

test("one account cannot see another account", async ({ browser }) => {
  await test.step("Compare accounts", async () => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    const hitsA = await blockProduction(pageA);
    const hitsB = await blockProduction(pageB);
    try {
      await applySavedSession(pageA, "a");
      await applySavedSession(pageB, "b");
      const left = await privateSurface(pageA);
      const right = await privateSurface(pageB);
      right.crossOrderStatuses = [];
      left.crossOrderStatuses = [];
      for (const href of left.statusHrefs.slice(0, 5)) {
        const status = await pageB.evaluate(async (path) => (await fetch(path, { cache: "no-store" })).status, href);
        right.crossOrderStatuses.push({ status });
      }
      for (const href of right.statusHrefs.slice(0, 5)) {
        const status = await pageA.evaluate(async (path) => (await fetch(path, { cache: "no-store" })).status, href);
        left.crossOrderStatuses.push({ status });
      }
      const problems = isolationProblems(left, right);
      expect(problems, problems.join("; ")).toEqual([]);
      expect(hitsA.concat(hitsB), "A journey requested the production site.").toEqual([]);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});

test("stripe never makes a real charge", async () => {
  await test.step("Read Stripe charges", async () => {
    const proof = await readStripeTestProof(journeyAccounts().stripeSecretKey);
    expect(proof.livemode).toBe(false);
  });
});
