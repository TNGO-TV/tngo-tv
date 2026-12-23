import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { publicWorker } from "./helpers/public-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

// Render the built application at its real entry URLs. All network is intercepted locally.
// The isolated issuer issues no real identities; there are no live provider calls.
test(
  "built web entry: mandatory consent reaches Trigger with no PII in navigation or browser storage at 390/1440/1920",
  { timeout: 120000 },
  async (t) => {
    const issuer = "https://customer-auth.fixture.invalid";
    const outbound = async (request) => {
      assert.equal(request.url, issuer + "/.well-known/openid-configuration");
      return Response.json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        revocation_endpoint: issuer + "/revoke",
        jwks_uri: issuer + "/jwks",
        code_challenge_methods_supported: ["S256"],
      });
    };
    const runtime = await publicWorker(
      t,
      {
        TRIGGER_CUSTOMER_ISSUER: issuer,
        TRIGGER_CUSTOMER_CLIENT_ID: "entry-client",
        TRIGGER_CUSTOMER_ORG_ID: "entry-org",
        TRIGGER_SESSION_SECRET: "isolated-entry-fixture-secret-only-".repeat(2),
        TNGO_VAULT_URL: "https://vault.fixture.invalid",
        TNGO_VAULT_INGEST_TOKEN: "entry-fixture-only",
      },
      process.cwd(),
      outbound,
      {
        exports: { TriggerAuthState: { type: "durable-object", storage: "sqlite" } },
        env: {
          TRIGGER_AUTH_STATE: {
            type: "durable-object",
            worker: "",
            exportName: "TriggerAuthState",
          },
        },
      },
    );
    const browser = await launchBrowser(chromium, { headless: true });
    t.after(() => browser.close());
    for (const width of [390, 1440, 1920]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        serviceWorkers: "block",
      });
      await context.addCookies([{ name: "tngo_age", value: "1", url: "https://tngo.tv" }]);
      const navigations = [],
        errors = [];
      let scripts = Promise.resolve();
      await context.route("**/*", async (route) => {
        const req = route.request(),
          url = new URL(req.url());
        if (url.origin === issuer) {
          navigations.push(url.href);
          return route.fulfill({
            status: 200,
            contentType: "text/html",
            body: "<!doctype html><title>Isolated Trigger issuer</title><h1>Isolated Trigger issuer</h1>",
          });
        }
        if (url.origin !== "https://tngo.tv")
          throw Error("Unexpected browser request: " + url.origin);
        if (url.pathname.endsWith(".js")) await scripts;
        const response = await runtime.dispatchFetch(req.url(), {
          method: req.method(),
          headers: await req.allHeaders(),
          ...(req.postDataBuffer() ? { body: req.postDataBuffer() } : {}),
          redirect: "manual",
        });
        const headers = Object.fromEntries(response.headers);
        const cookies = response.headers.getSetCookie();
        if (cookies.length) headers["set-cookie"] = cookies.join("\n");
        await route.fulfill({
          status: response.status,
          headers,
          body: Buffer.from(await response.arrayBuffer()),
        });
      });
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      const response = await page.goto("https://tngo.tv/sign-up?return_to=%2Finvite%2Faccept");
      assert.equal(response.status(), 200);
      assert.equal(await page.locator('input[name="email"], input[name$="Name"]').count(), 0);
      await page.getByRole("textbox", { name: /^Contact Phone Number/ }).fill("+12025550123");
      const submit = page.getByRole("button", { name: "Continue", exact: true });
      assert.equal(await submit.isDisabled(), true);
      await page.locator('input[name="terms"]').check();
      await submit.waitFor({ state: "visible" });
      assert.equal(await submit.isDisabled(), false);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
      assert.equal(await page.locator('input[type="password"]').count(), 0);
      await submit.click();
      await page.waitForURL((url) => url.origin === issuer);
      assert.equal(navigations.length, 1);
      assert.doesNotMatch(navigations[0], /12025550123/);
      const state = new URL(navigations[0]);
      assert.equal(state.searchParams.get("code_challenge_method"), "S256");
      assert.equal(state.searchParams.get("redirect_uri"), "https://tngo.tv/api/auth/callback");
      const storage = await context.storageState();
      assert.doesNotMatch(JSON.stringify(storage), /12025550123/);
      // On a slow connection people type before the page's scripts run. Nothing typed is lost.
      let release;
      scripts = new Promise((resolve) => (release = resolve));
      const slow = await context.newPage();
      slow.on("pageerror", (error) => errors.push(error.message));
      await slow.goto("https://tngo.tv/sign-up", { waitUntil: "commit" });
      const early = slow.getByRole("textbox", { name: /^Contact Phone Number/ });
      await early.fill("+12025550123");
      await slow.locator('input[name="terms"]').check();
      const next = slow.getByRole("button", { name: "Continue", exact: true });
      assert.equal(await next.isDisabled(), true);
      release();
      await next.and(slow.locator(":enabled")).waitFor();
      assert.equal(await early.inputValue(), "+12025550123");
      assert.equal(await slow.locator('input[name="terms"]').isChecked(), true);
      assert.deepEqual(errors, []);
      // Let the page finish what it is still loading before its server goes away.
      await slow.waitForLoadState("networkidle");
      await context.unrouteAll({ behavior: "wait" });
      await context.close();
    }
  },
);
