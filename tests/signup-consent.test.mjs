import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { load } from "./support/page-fixture.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { startCheckerWorker } from "../scripts/local-page-worker.mjs";
import { checkerAccountId } from "../scripts/local-sessions.mjs";
import {
  AGE_COOKIE,
  inspectPage,
  problemsFor,
} from "../scripts/acceptance/rendered-pages-rules.mjs";

const contact = {
  emailAddress: "member@example.test",
  phoneNumber: "+12025550123",
  commsTermsAccepted: true,
  commsTermsVersion: "2026-12-20",
};
const details = {
  ...contact,
  firstName: "Ada",
  lastName: "Fixture",
  password: "fixture-password",
  legalAccepted: true,
};
const fields = {
  firstName: "Ada",
  lastName: "Fixture",
  email: contact.emailAddress,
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
        : Response.json({ vaulted: true, termsVersion: contact.commsTermsVersion });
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

test("sign-up hands off the versioned contact contract only after verification with account scope", async () => {
  const h = await harness();
  await h.submit({ ...fields, phoneNumber: "+1 (202) 555-0123" });
  assert.deepEqual(h.created, [
    {
      firstName: "Ada",
      lastName: "Fixture",
      emailAddress: contact.emailAddress,
      password: details.password,
      legalAccepted: true,
    },
  ]);
  assert.equal(h.vaulted.length, 0);
  await h.submit({ code: "123456" });
  const call = h.vaulted[0];
  assert.equal(call.url, "/api/account/vault-contact");
  assert.equal(call.method, "POST");
  assert.equal(call.redirect, "error");
  assert.equal(
    call.headers["x-tngo-account-scope"],
    await scope.accountSubjectScope("clerk:user_fixture"),
  );
  assert.deepEqual(JSON.parse(call.body), {
    email: contact.emailAddress,
    phoneNumber: contact.phoneNumber,
    commsTermsAccepted: true,
    commsTermsVersion: contact.commsTermsVersion,
    source: "web",
  });
  assert.deepEqual(h.markers, [["tngo_signup_completed", "1"]]);
  assert.deepEqual(h.assigned, ["/invite/accept"]);
  assert.equal(
    await h.flow().confirm("123456"),
    false,
    "completed contacts are discarded from memory",
  );
});

test("unconfirmed vault responses cannot report signup success and can be retried without recreating", async () => {
  for (const response of [
    () => new Response(null, { status: 503 }),
    () => Response.json({ vaulted: false }),
    () => Response.json({ vaulted: true, termsVersion: "old" }),
    () => Response.json(null),
    () => {
      throw new Error("private provider response");
    },
  ]) {
    let fail = true;
    const h = await harness({
      fetch: () =>
        fail
          ? response()
          : Response.json({ vaulted: true, termsVersion: contact.commsTermsVersion }),
    });
    await h.submit(fields);
    await h.submit({ code: "123456" });
    assert.equal(h.render().completionPending, true);
    assert.match(h.render().error, /contact setup is incomplete/);
    assert.doesNotMatch(h.render().error, /private provider response/);
    assert.deepEqual(h.assigned, []);
    assert.deepEqual(h.markers, []);
    fail = false;
    await h.submit({});
    assert.deepEqual(h.assigned, ["/invite/accept"]);
    assert.equal(h.created.length, 1);
  }
});

test("consent resets when restarting and concurrent submit cannot create two accounts", async () => {
  let release;
  const h = await harness({
    create: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  const pending = h.submit(fields);
  await h.submit(fields);
  assert.equal(h.created.length, 1);
  release();
  await pending;
  h.render().changeConsent(true);
  h.render().changePhone(contact.phoneNumber);
  h.render().restart();
  assert.equal(h.render().consent, false);
  assert.equal(h.render().phone, "");
  assert.equal(h.render().verify, false);
  assert.equal(await h.flow().confirm("123456"), false);
  assert.equal(h.vaulted.length, 0);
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
    const worker = await startCheckerWorker(
      process.cwd(),
      [entry],
      {},
      {
        localDeletion: {
          accept: (id) => id === checkerAccountId(entry.identity).slice("clerk:".length),
        },
      },
    );
    t.after(() => worker.close());
    const browser = await launchBrowser(chromium);
    t.after(() => browser.close());
    assert.equal(new URL(worker.origin).hostname, "127.0.0.1");
    for (const signedIn of [false, true]) {
      const context = await browser.newContext({ baseURL: worker.origin });
      t.after(() => context.close());
      if (signedIn) await worker.configure(context, entry);
      for (const method of ["GET", "HEAD"]) {
        const response = await context.request.fetch("/account/delete", {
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
          assert.notEqual(
            (await context.request.get(path, { maxRedirects: 0 })).status(),
            200,
            path,
          );
        for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
          assert.ok(
            (
              await context.request.fetch("/account/delete", { method, maxRedirects: 0 })
            ).status() >= 300,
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
        const invalid = await context.request.post("/api/account/delete", {
          headers,
          data: { confirm: "delete" },
        });
        assert.equal(invalid.status(), 400);
        const wrongAccount = await context.request.post("/api/account/delete", {
          headers: { ...headers, "x-tngo-account-scope": "wrong" },
          data: { confirm: "DELETE" },
        });
        assert.equal(wrongAccount.status(), 409);
        const deleted = await context.request.post("/api/account/delete", {
          headers,
          data: { confirm: "DELETE" },
        });
        assert.equal(deleted.status(), 200);
        const result = await deleted.json();
        assert.equal(result.deleted, true);
        assert.ok(Number.isFinite(Date.parse(result.purgeAfter)));
        // This local success has no vault binding: it proves that deleted=true does not
        // establish vault erasure, precisely why the public page does not promise it.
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
    /Payment and order/,
    /does not automatically clear browser/,
    /In-app availability depends/,
    /fixed legal retention/,
  ])
    assert.match(html, text);
  assert.match(html, /href="\/account\/settings"/);
  const map = JSON.parse(await readFile(new URL("./fixtures/pages/routes.json", import.meta.url)));
  assert.equal(map.pages["/account/delete"].source, "app/account/delete/page.tsx");
});

test(
  "actual sign-up entry rejects bypasses, keeps contacts out of browser storage and retries an unavailable vault",
  { timeout: 180000 },
  async (t) => {
    const entry = {
      route: "/sign-up",
      identity: { id: "fixture_signup", email: "signup@tngo.test" },
    };
    const worker = await startCheckerWorker(process.cwd(), [entry]);
    t.after(() => worker.close());
    const browser = await launchBrowser(chromium);
    t.after(() => browser.close());
    const context = await browser.newContext({ baseURL: worker.origin, serviceWorkers: "block" });
    t.after(() => context.close());
    await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
    const calls = [];
    await context.exposeBinding("fixtureCreated", (_source, value) => calls.push(value));
    await context.exposeBinding("fixtureActivate", () => worker.configure(context, entry));
    await context.addInitScript(
      ({ origin, userId }) => {
        if (location.origin !== origin || location.pathname !== "/sign-up") return;
        const signUp = {
          create: async (value) => {
            await window.fixtureCreated(value);
          },
          prepareEmailAddressVerification: async () => {},
          attemptEmailAddressVerification: async ({ code }) => {
            if (code !== "123456") throw Error("Incorrect synthetic code");
            return {
              status: "complete",
              createdSessionId: "session_fixture",
              createdUserId: userId,
            };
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
          async setActive() {
            await window.fixtureActivate();
          },
        };
      },
      { origin: worker.origin, userId: checkerAccountId(entry.identity).slice("clerk:".length) },
    );
    // Only synthetic identity-provider methods are doubled. The page and first vault request
    // use the real built Worker; its unconfigured vault must fail closed.
    const page = await context.newPage();
    assert.equal((await page.goto("/sign-up?return_to=%2Finvite%2Faccept")).status(), 200);
    const button = page.getByRole("button", { name: "Create account", exact: true });
    await button.waitFor();
    const phone = page.getByRole("textbox", { name: /Contact Phone Number/ });
    const checkbox = page.getByRole("checkbox", { name: /I agree to the TNGO Terms/ });
    assert.equal(await checkbox.isChecked(), false);
    assert.equal(await button.isDisabled(), true);
    await page.getByLabel("First name", { exact: true }).fill("Ada");
    await page.getByLabel("Last name", { exact: true }).fill("Fixture");
    await page.getByLabel("Email address", { exact: true }).fill(entry.identity.email);
    await page.getByLabel("Password", { exact: true }).fill(details.password);
    await page.getByLabel("Confirm password", { exact: true }).fill(details.password);
    await phone.fill(contact.phoneNumber);
    assert.equal(await button.isDisabled(), true);
    const bypass = () =>
      page
        .locator("form.ax-form")
        .evaluate((form) =>
          form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
        );
    await bypass();
    await page.getByRole("alert").filter({ hasText: "Consent box" }).waitFor();
    assert.equal(calls.length, 0);
    await checkbox.check();
    await phone.fill("2025550123");
    assert.equal(await button.isDisabled(), true);
    await bypass();
    await page.getByRole("alert").filter({ hasText: "country code" }).waitFor();
    assert.equal(calls.length, 0);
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
    await button.click();
    await page.getByLabel("Verification code").waitFor();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].legalAccepted, true);
    assert.equal(
      Object.hasOwn(calls[0], "phoneNumber"),
      false,
      "contact phone is not an authentication factor",
    );
    assert.equal(Object.hasOwn(calls[0], "unsafeMetadata"), false);
    await page.getByLabel("Verification code").fill("123456");
    const unavailable = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/account/vault-contact",
    );
    await page.getByRole("button", { name: "Verify email", exact: true }).click();
    assert.equal((await unavailable).status(), 503);
    await page.getByRole("heading", { name: "Finish contact setup" }).waitFor();
    assert.match(await page.getByRole("alert").textContent(), /contact setup is incomplete/);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("tngo_signup_completed")), null);
    const stored = await page.evaluate(() =>
      [JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join(" "),
    );
    for (const value of [entry.identity.email, contact.phoneNumber, details.password])
      assert.ok(!stored.includes(value));
    let handoff;
    await page.route("**/api/account/vault-contact", async (route) => {
      handoff = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ vaulted: true, termsVersion: contact.commsTermsVersion }),
      });
    });
    const destination = page.waitForRequest(
      (request) => new URL(request.url()).pathname === "/invite/accept",
    );
    await page.getByRole("button", { name: "Retry contact setup" }).click();
    await destination;
    assert.deepEqual(handoff, {
      email: entry.identity.email,
      phoneNumber: contact.phoneNumber,
      commsTermsAccepted: true,
      commsTermsVersion: contact.commsTermsVersion,
      source: "web",
    });
    assert.equal(calls.length, 1);
  },
);
