import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { load } from "./support/page-fixture.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { triggerWorker } from "./helpers/trigger-worker.mjs";
const checkerAccountId = (identity) => "trigger:" + identity.id;
import {
  AGE_COOKIE,
  inspectPage,
  problemsFor,
} from "../scripts/acceptance/rendered-pages-rules.mjs";

const contact = {
  phoneNumber: "+12025550123",
  commsTermsAccepted: true,
  commsTermsVersion: "2026-12-20",
};
const details = {
  ...contact,
  password: "fixture-password",
  legalAccepted: true,
};
const fields = {
  phoneNumber: contact.phoneNumber,
  password: details.password,
  confirm: details.password,
  terms: "on",
};
const Link = ({ prefetch: _prefetch, ...props }) => React.createElement("a", props);
const scope = await load("lib/domain/account-scope.ts");
const helpers = await load("app/account/email-sign-up.ts");

async function harness(options = {}) {
  const states = [],
    refs = [],
    created = [],
    vaulted = [],
    assigned = [],
    markers = [];
  let stateCursor = 0,
    refCursor = 0;
  const deps = {
    React,
    Link,
    ...scope,
    useState(initial) {
      const index = stateCursor++;
      if (index === states.length) states.push(initial);
      return [
        states[index],
        (value) => {
          states[index] = value;
        },
      ];
    },
    useRef(initial) {
      const index = refCursor++;
      if (index === refs.length) refs.push({ current: initial });
      return refs[index];
    },
    useSignUp: () => ({
      isLoaded: true,
      signUp: {
        create: async (value) => {
          created.push(value);
          await options.create?.(value);
        },
        prepareEmailAddressVerification: async () => {},
        attemptEmailAddressVerification: async () => ({
          status: "complete",
          createdSessionId: "session_fixture",
          createdUserId: "user_fixture",
        }),
      },
    }),
    useClerk: () => ({ setActive: async () => {} }),
    useUser: () => ({ isSignedIn: false }),
    fetch: async (url, init) => {
      vaulted.push({ url, ...init });
      return options.fetch
        ? options.fetch(url, init)
        : Response.json({ url: "https://customer-auth.tervory.com/authorize?state=fixture" });
    },
    localStorage: {
      setItem() {
        assert.fail("No local storage writes");
      },
    },
    sessionStorage: { setItem: (...args) => markers.push(args) },
    window: { location: { assign: (path) => assigned.push(path) } },
    FormData: URLSearchParams,
    safeAccountReturnTo: (path) => path || "/account",
  };
  const hook = await load("app/account/email-sign-up.ts", deps);
  const frame = await load("app/account/sign-up-frame.tsx", { ...deps, ...hook });
  const component = frame.SignUpFrame({ returnTo: "/invite/accept", enabled: true });
  const reset = () => {
    stateCursor = 0;
    refCursor = 0;
  };
  const render = () => {
    reset();
    return component.type(component.props).props;
  };
  const flow = () => {
    reset();
    return hook.useEmailSignUp();
  };
  return {
    render,
    flow,
    created,
    vaulted,
    assigned,
    markers,
    submit: (value) => render().submit({ preventDefault() {}, currentTarget: value }),
  };
}

test("contact phone accepts international format and rejects missing, local, overlong and extension values", () => {
  for (const value of [
    undefined,
    null,
    1234,
    "",
    "2025550123",
    "0012025550123",
    "+012025550123",
    "+123456",
    "+1234567890123456",
    "+1 202 555 0123 ext 2",
    "+1/202/555/0123",
    "+1\nfoo",
  ])
    assert.equal(helpers.normalizeSignUpPhone(value), null);
  for (const value of ["+12025550123", " +1 (202) 555-0123 ", "+1.202.555.0123"])
    assert.equal(helpers.normalizeSignUpPhone(value), "+12025550123");
  assert.equal(helpers.normalizeSignUpPhone("+123456789012345"), "+123456789012345");
});

test("direct hook callers cannot bypass explicit consent, phone validation or version", async () => {
  const h = await harness();
  for (const accepted of [undefined, false, "true", "on", 1]) {
    assert.equal(await h.flow().start({ ...details, commsTermsAccepted: accepted }), false);
    assert.match(h.flow().error, /Consent box/);
  }
  for (const value of [undefined, false, "true"])
    assert.equal(await h.flow().start({ ...details, legalAccepted: value }), false);
  assert.equal(await h.flow().start({ ...details, phoneNumber: "2025550123" }), false);
  assert.match(h.flow().error, /country code/);
  assert.equal(await h.flow().start({ ...details, commsTermsVersion: "old" }), false);
  assert.match(h.flow().error, /Reload/);
  assert.equal(h.created.length, 0);
  assert.equal(h.vaulted.length, 0);
});

test("form submissions fail closed even when native validation and disabled submit are bypassed", async () => {
  const h = await harness();
  for (const terms of [undefined, "", "false", "true"]) {
    const value = { ...fields, terms };
    if (terms === undefined) delete value.terms;
    await h.submit(value);
    assert.match(h.render().error, /Consent box/);
  }
  await h.submit({ ...fields, phoneNumber: "" });
  assert.match(h.render().error, /country code/);
  assert.equal(h.created.length, 0);
  assert.equal(h.vaulted.length, 0);
});

test("sign-up hands the consent contract to a server transaction without password or browser storage", async () => {
  const h = await harness();
  await h.submit({ ...fields, phoneNumber: "+1 (202) 555-0123" });
  assert.equal(h.vaulted.length, 1);
  const call = h.vaulted[0];
  assert.equal(call.url, "/api/auth/login");
  assert.equal(call.method, "POST");
  assert.equal(call.redirect, "error");
  assert.deepEqual(JSON.parse(call.body), {
    mode: "sign-up",
    returnTo: "/invite/accept",
    phoneNumber: contact.phoneNumber,
    commsTermsAccepted: true,
    commsTermsVersion: contact.commsTermsVersion,
  });
  assert.equal(h.created.length, 0);
  assert.deepEqual(h.markers, []);
  assert.deepEqual(h.assigned, ["https://customer-auth.tervory.com/authorize?state=fixture"]);
});
test("unconfirmed transaction responses never navigate or claim signup completion, and offer retry", async () => {
  for (const bad of [
    () => new Response(null, { status: 503 }),
    () => Response.json({ vaulted: true }),
    () => Response.json(null),
    () => Response.json({ url: "http://insecure.invalid" }),
    () => {
      throw Error("private provider response");
    },
  ]) {
    let fail = true;
    const h = await harness({
      fetch: () =>
        fail
          ? bad()
          : Response.json({ url: "https://customer-auth.tervory.com/authorize?state=fixture" }),
    });
    await h.submit(fields);
    assert.match(h.render().error, /could not start/);
    assert.doesNotMatch(h.render().error, /private provider/);
    assert.deepEqual(h.assigned, []);
    assert.deepEqual(h.markers, []);
    fail = false;
    await h.submit(fields);
    assert.deepEqual(h.assigned, ["https://customer-auth.tervory.com/authorize?state=fixture"]);
    assert.equal(h.created.length, 0);
  }
});
test("concurrent submit creates one server transaction and fresh mounts require consent again", async () => {
  let release;
  const h = await harness({
    fetch: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  const pending = h.submit(fields);
  await h.submit(fields);
  assert.equal(h.vaulted.length, 1);
  release(Response.json({ url: "https://customer-auth.tervory.com/authorize?state=fixture" }));
  await pending;
  assert.equal(h.markers.length, 0);
  const fresh = await harness();
  assert.equal(fresh.render().consent, false);
  assert.equal(fresh.render().phone, "");
  await fresh.submit({ ...fields, terms: "" });
  assert.equal(fresh.vaulted.length, 0);
});

test("rendered consent is required, unchecked and disables submit until phone and consent are valid", async () => {
  const access = await load("app/access-kit/access-shell.tsx", { Link });
  const { SignUpView } = await load("app/account/sign-up-frame.tsx", {
    Link,
    ...access,
    ...helpers,
    safeAccountReturnTo: (p) => p,
  });
  const render = (props) =>
    renderToStaticMarkup(
      React.createElement(SignUpView, {
        returnTo: "/account",
        enabled: true,
        isLoaded: true,
        ...props,
      }),
    );
  const html = render({});
  const box = html.match(/<input[^>]*type="checkbox"[^>]*>/)[0];
  assert.match(box, /required=""/);
  assert.doesNotMatch(box, /checked/);
  assert.match(html, /Contact Phone Number/);
  assert.match(html, /aria-describedby="signUpPhoneHelp"/);
  assert.match(html, /Terms of Use &amp; Communications Consent/);
  assert.match(html, /separate consent and opt-out choices/);
  for (const props of [
    {},
    { consent: true },
    { phone: contact.phoneNumber },
    { consent: true, phone: "123" },
  ])
    assert.match(render(props), /<button class="ax-btn" type="submit" disabled=""/);
  assert.doesNotMatch(
    render({ consent: true, phone: contact.phoneNumber }),
    /<button class="ax-btn" type="submit" disabled/,
  );
  assert.match(render({ error: "Check the consent box." }), /role="alert">Check the consent box/);
});

test(
  "built deletion page is public for exact GET/HEAD, responsive and accessible; private actions stay protected",
  { timeout: 180000 },
  async (t) => {
    const entry = {
      route: "/account/delete",
      identity: { id: "fixture_signup", email: "signup@tngo.test" },
    };
    const worker = await triggerWorker(t, [entry.identity.id], {
      bindings: {
        TNGO_VAULT_URL: "https://vault.fixture.invalid",
        TNGO_VAULT_INGEST_TOKEN: "isolated-fixture",
      },
      outbound: (request) => {
        assert.equal(request.method, "DELETE");
        assert.equal(
          request.url,
          "https://vault.fixture.invalid/v1/tngo-vault/contacts/trigger%3Afixture_signup",
        );
        return new Response(null, { status: 204 });
      },
      env: {
        TRIGGER_ACCOUNT_ADMIN: {
          type: "fetcher",
          handler: async (request) =>
            Response.json({
              accountUserId: (await request.json()).accountUserId,
              deleted: true,
              sessionsRevoked: true,
            }),
        },
      },
    });
    const db = await worker.runtime.getD1Database("DB");
    await db
      .prepare(
        "INSERT INTO memberships(account_user_id,status,current_period_end,cancel_at_period_end,stripe_customer_id,stripe_subscription_id,stripe_event_created,version) VALUES (?,'active','2099-01-01',0,'fixture-customer','fixture-subscription',0,1)",
      )
      .bind(checkerAccountId(entry.identity))
      .run();
    await db
      .prepare(
        "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES (?,'Fixture member',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
      )
      .bind(checkerAccountId(entry.identity))
      .run();
    await db
      .prepare(
        "INSERT INTO community_verifications(account_user_id,status,version,requested_at,reviewed_at,reviewer_account_id,method,evidence_reference,expires_at) VALUES (?,'approved',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'fixture-reviewer','assisted_identity_review','fixture','2099-01-01')",
      )
      .bind(checkerAccountId(entry.identity))
      .run();
    const browser = await launchBrowser(chromium, worker.browserOptions);
    t.after(() => browser.close());
    assert.equal(worker.origin, "https://tngo.tv");
    for (const signedIn of [false, true]) {
      const context = await browser.newContext({ baseURL: worker.origin });
      t.after(() => context.close());
      await worker.configure(context, signedIn ? entry.identity.id : null);
      const requests = {
        fetch: (path, options) => worker.api(context, path, options),
        get: (path, options) => worker.api(context, path, options),
        post: (path, options) => worker.api(context, path, { ...options, method: "POST" }),
      };
      for (const method of ["GET", "HEAD"]) {
        const response = await requests.fetch("/account/delete", {
          method,
          maxRedirects: 0,
        });
        assert.equal(response.status(), 200, `${method}, signedIn=${signedIn}`);
        if (method === "HEAD") assert.equal((await response.body()).length, 0);
      }
      if (!signedIn) {
        for (const path of [
          "/account/settings",
          "/api/account/delete",
          "/api/account/vault-contact",
          "/account/delete/extra",
          "/account/delete-other",
        ])
          assert.notEqual((await requests.get(path, { maxRedirects: 0 })).status(), 200, path);
        for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
          assert.ok(
            (await requests.fetch("/account/delete", { method, maxRedirects: 0 })).status() >= 300,
            method,
          );
      }
      await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
      for (const width of [390, 1440, 1920]) {
        const page = await context.newPage();
        await page.setViewportSize({ width, height: 900 });
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
        const failed = [];
        page.on("response", (response) => {
          if (
            new URL(response.url()).origin === worker.origin &&
            response.status() >= 400 &&
            response.request().resourceType() !== "fetch"
          )
            failed.push(response.status());
        });
        assert.equal((await page.goto("/account/delete")).status(), 200);
        await page.getByRole("heading", { name: "Delete your TNGO TV account" }).waitFor();
        await page.waitForLoadState("networkidle");
        const facts = await page.evaluate(inspectPage);
        assert.deepEqual(
          problemsFor({
            route: "/account/delete",
            width,
            facts,
            consoleErrors: errors,
            failedRequests: failed,
            status: 200,
            expectedStatus: 200,
          }),
          [],
        );
        assert.equal(
          await page
            .locator(".accountDeletePage")
            .evaluate((el) => getComputedStyle(el).backgroundColor),
          "rgb(255, 255, 255)",
        );
        assert.equal(
          await page.locator(".accountDeletePage").evaluate((el) => getComputedStyle(el).color),
          "rgb(17, 19, 21)",
        );
        assert.equal(
          await page
            .locator(".accountDeleteAction")
            .evaluate((el) => getComputedStyle(el).backgroundColor),
          "rgb(198, 217, 44)",
        );
        const axe = await new AxeBuilder({ page })
          .include(".accountDeletePage")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        assert.deepEqual(
          axe.violations.map((v) => ({ id: v.id, impact: v.impact })),
          [],
        );
        await page.close();
      }
      if (signedIn) {
        const headers = {
          origin: worker.origin,
          "x-tngo-account-scope": await scope.accountSubjectScope(checkerAccountId(entry.identity)),
        };
        const invalid = await requests.post("/api/account/delete", {
          headers,
          data: { confirm: "delete" },
        });
        assert.equal(invalid.status(), 400);
        const wrongAccount = await requests.post("/api/account/delete", {
          headers: { ...headers, "x-tngo-account-scope": "wrong" },
          data: { confirm: "DELETE" },
        });
        assert.equal(wrongAccount.status(), 409);
        const deleted = await requests.post("/api/account/delete", {
          headers,
          data: { confirm: "DELETE" },
        });
        assert.equal(deleted.status(), 200, JSON.stringify(worker.outboundCalls));
        const result = await deleted.json();
        assert.equal(result.deleted, true);
        assert.ok(Number.isFinite(Date.parse(result.purgeAfter)));
        // Success requires the actual account-scoped erasure path and both acknowledged adapters.
      }
    }
  },
);

test("deletion copy documents limits instead of promising immediate vault, server or browser erasure", async () => {
  const { default: Page } = await load("app/account/delete/page.tsx", { Link });
  const html = renderToStaticMarkup(React.createElement(Page));
  for (const text of [
    /tngo\.tv/,
    /tv\.tngo\.app/,
    /Flares/,
    /Stories/,
    /Local E2EE/,
    /Sessions/,
    /payment and order records/,
    /does not automatically clear browser/,
    /In-app availability depends/,
    /This may not be immediate/,
    /does not mean that everything, including shared records, has been erased yet/,
    /How long depends on the record/,
  ])
    assert.match(html, text);
  assert.match(html, /href="\/account\/settings"/);
  const map = JSON.parse(await readFile(new URL("./fixtures/pages/routes.json", import.meta.url)));
  assert.equal(map.pages["/account/delete"].source, "app/account/delete/page.tsx");
});

test(
  "actual signup entry rejects consent bypasses, retains no contact storage, and safely retries a failed vault handoff",
  { timeout: 180000 },
  async (t) => {
    let vaultAvailable = false;
    const vaults = [];
    const worker = await triggerWorker(t, ["fixture_signup"], {
      bindings: {
        TNGO_VAULT_URL: "https://vault.fixture.invalid",
        TNGO_VAULT_INGEST_TOKEN: "isolated-fixture",
      },
      outbound: async (request) => {
        assert.equal(new URL(request.url).origin, "https://vault.fixture.invalid");
        vaults.push(await request.json());
        return new Response(null, { status: vaultAvailable ? 204 : 503 });
      },
    });
    const browser = await launchBrowser(chromium, worker.browserOptions);
    t.after(() => browser.close());
    const context = await browser.newContext({ baseURL: worker.origin });
    t.after(() => context.close());
    await worker.configure(context);
    await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
    const authorizations = [];
    await context.route(worker.issuer.issuer + "/**", async (route) => {
      authorizations.push(route.request().url());
      const callback = worker.issuer.authorize(route.request().url(), "fixture_signup");
      await route.fulfill({ status: 302, headers: { location: callback }, body: "" });
    });
    const page = await context.newPage();
    const open = async () => {
      assert.equal((await page.goto("/sign-up?return_to=%2Finvite%2Faccept")).status(), 200);
    };
    await open();
    const button = page.getByRole("button", { name: "Continue", exact: true });
    const phone = page.getByRole("textbox", { name: /Contact Phone Number/ });
    const checkbox = page.getByRole("checkbox", { name: /I agree to the TNGO Terms/ });
    assert.equal(await checkbox.isChecked(), false);
    assert.equal(await button.isDisabled(), true);
    const fill = async () => {
      await phone.fill(contact.phoneNumber);
    };
    await fill();
    assert.equal(await button.isDisabled(), true);
    const bypass = () =>
      page
        .locator("form.ax-form")
        .evaluate((form) =>
          form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
        );
    await bypass();
    await page.getByRole("alert").filter({ hasText: "Consent box" }).waitFor();
    assert.equal(authorizations.length, 0);
    await checkbox.check();
    await phone.fill("2025550123");
    assert.equal(await button.isDisabled(), true);
    await bypass();
    await page.getByRole("alert").filter({ hasText: "country code" }).waitFor();
    assert.equal(authorizations.length, 0);
    await phone.fill("+1 (202) 555-0123");
    assert.equal(await button.isEnabled(), true);
    await checkbox.uncheck();
    assert.equal(await button.isDisabled(), true);
    await checkbox.check();
    for (const width of [390, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    const responses = [];
    page.on("response", (r) => {
      const path = new URL(r.url()).pathname;
      if (path.startsWith("/api/auth/")) responses.push({ path, status: r.status() });
    });
    const failed = page
      .waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/callback")
      .catch(() => {
        throw Error(
          JSON.stringify({
            responses,
            issuerCalls: worker.issuer.calls,
            vaultCalls: vaults.length,
          }),
        );
      });
    const loginResponse = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/auth/login",
    );
    await button.click();
    const loginResult = await loginResponse;
    assert.equal(
      loginResult.status(),
      200,
      loginResult.status() === 200 ? undefined : await loginResult.text(),
    );
    assert.equal((await failed).status(), 503);
    assert.equal((await worker.api(context, "/api/auth/session")).status(), 200);
    assert.equal((await (await worker.api(context, "/api/auth/session")).json()).signedIn, false);
    assert.equal(vaults.length, 1);
    assert.equal(vaults[0].accountUserId, "trigger:fixture_signup");
    assert.equal(vaults[0].email, "fixture_signup@tngo.test");
    assert.equal(vaults[0].displayName, "Ada Fixture");
    for (const url of authorizations) assert.doesNotMatch(url, /tngo\.test|12025550123/);
    assert.doesNotMatch(
      JSON.stringify(await context.storageState()),
      /fixture_signup@|12025550123/,
    );
    // A consumed failed transaction cannot mint a session; retry uses fresh consent and PKCE.
    vaultAvailable = true;
    await open();
    assert.equal(await checkbox.isChecked(), false);
    await fill();
    await checkbox.check();
    const success = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/callback");
    await button.click();
    assert.equal((await success).status(), 303);
    await page.waitForURL(
      (url) => url.pathname === "/invite/accept" || url.pathname === "/sign-up",
    );
    assert.equal(vaults.length, 2);
    assert.equal(vaults[1].accountUserId, vaults[0].accountUserId);
    assert.equal(vaults[1].termsAccepted, true);
    assert.deepEqual(vaults[1].policyAcceptance, vaults[0].policyAcceptance);
    for (const key of ["terms", "privacy"]) {
      assert.match(vaults[1].policyAcceptance[key].sha256, /^[a-f0-9]{64}$/);
    }
    assert.equal(authorizations.length, 2);
    assert.notEqual(
      new URL(authorizations[0]).searchParams.get("state"),
      new URL(authorizations[1]).searchParams.get("state"),
    );
    assert.equal(
      (await (await worker.api(context, "/api/auth/session")).json()).userId,
      "trigger:fixture_signup",
    );
    const { accountSubjectScope } = await load("lib/domain/account-scope.ts");
    const subject = "trigger:fixture_signup";
    for (const displayName of ["Corrected Name", "", undefined]) {
      const before = vaults.length;
      const update = await worker.api(context, "/api/account/vault-contact", {
        method: "POST",
        headers: {
          origin: worker.origin,
          "x-tngo-account-scope": await accountSubjectScope(subject),
        },
        data: { ...contact, email: "corrected@example.test", displayName },
      });
      assert.equal(update.status(), 200);
      assert.equal(vaults.length, before + 1);
      const sent = vaults.at(-1);
      assert.equal(sent.accountUserId, subject);
      assert.equal(sent.displayName, displayName ?? "");
      assert.equal(sent.email, "corrected@example.test");
      assert.equal(Object.hasOwn(sent, "policyAcceptance"), false);
    }
    assert.doesNotMatch(
      JSON.stringify(await context.storageState()),
      /fixture_signup@|12025550123/,
    );
  },
);
