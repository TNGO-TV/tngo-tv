import { logError, logEvent } from "../../tests/support/log-stub.mjs";
import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
// Actual billing page + client component + API/webhook handlers against migrated SQLite.
// Identity and Stripe transport are synthetic. Every browser request is intercepted;
// no provider, production account, live payment or deployed Site is changed.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { creatorSubscriptionFixture } from "../../tests/support/creator-subscription-fixture.mjs";
import { load } from "../../tests/helpers/studios-fixture.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const output =
  process.env.TNGO_EVIDENCE_DIR || repo + ".sites-runtime/creator-subscription-browser";
mkdirSync(output, { recursive: true });
const cleanups = [];
const fixture = await creatorSubscriptionFixture({ after: (fn) => cleanups.push(fn), mock });
const billing = await load("lib/server/customer-billing.ts", {
  ...fixture.deps,
  ...(await load("lib/server/academy-order-source.ts", fixture.cryptoHelpers)),
});
let identity = fixture.user;
let failBillingRead = false;
let failPageRead = false;
const pageFile = "app/account/billing/page.tsx";
const source = readFileSync(repo + pageFile, "utf8");
const ast = ts.createSourceFile(pageFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const pageBody = ast.statements
  .filter((n) => !ts.isImportDeclaration(n))
  .map((n) => n.getFullText(ast))
  .join("\n");
const pageModule = { exports: {} };
const compiled = ts.transpileModule(pageBody, {
  fileName: pageFile,
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.React,
  },
}).outputText;
const pageDependencies = {
  logError,
  logEvent,
  React,
  getD1: () => fixture.db,
  getCustomerBillingHistory: (...args) => {
    if (failPageRead) throw Error("Synthetic local database outage");
    return billing.getCustomerBillingHistory(...args);
  },
  requireCustomerUser: async () => {
    assert.ok(identity, "Page fixture requires its synthetic signed-in identity");
    return identity;
  },
  SiteHeader: () =>
    React.createElement(
      "header",
      {
        style: {
          padding: "16px 20px",
          borderBottom: "1px solid #303630",
          color: "#A5ADA5",
          fontSize: 12,
        },
      },
      "ISOLATED ACCEPTANCE · Synthetic verified account and Stripe transport · Local migrated SQLite · Header fixture",
    ),
  CreatorSubscriptionPanel: () => React.createElement("div", { id: "subscription-root" }),
};
new Function("module", "exports", ...Object.keys(pageDependencies), compiled)(
  pageModule,
  pageModule.exports,
  ...Object.values(pageDependencies),
);
const BillingPage = pageModule.exports.default;
await build({
  stdin: {
    contents: `import React from 'react';import {createRoot} from 'react-dom/client';
      import {CreatorSubscriptionWorkspace} from './app/account/billing/subscription-panel';
      import './app/globals.css';import './app/account/billing/billing.css';
      const element=document.getElementById('subscription-root');
      if(element)createRoot(element).render(<CreatorSubscriptionWorkspace/>);`,
    resolveDir: repo,
    loader: "tsx",
  },
  bundle: true,
  conditions: ["style"],
  outfile: output + "/fixture.js",
  jsx: "automatic",
  external: ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"],
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "unused-session-wrapper-fixtures",
      setup(b) {
        b.onResolve({ filter: /^(@clerk\/react|\.\.\/account-panel)$/ }, (a) => ({
          path: a.path,
          namespace: "fixture-session",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture-session" }, () => ({
          contents:
            "export function useAuth(){throw Error('Wrapper is not under test')}export function useCustomerSessionEnabled(){return false}",
        }));
      },
    },
  ],
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  ...(process.env.TNGO_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE }
    : {}),
  args: ["--no-sandbox"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: "en-US",
  serviceWorkers: "block",
});
const page = await context.newPage();
page.setDefaultTimeout(8000);
const pageErrors = [],
  routeErrors = [],
  requests = [],
  checks = [],
  blockedExternalRequests = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
const ownerSubject = fixture.user.accountUserId;
let navigationToTestCheckout = 0;
await context.route("**/*", async (route) => {
  const request = route.request(),
    url = new URL(request.url());
  try {
    if (url.origin === "https://checkout.stripe.com") {
      navigationToTestCheckout++;
      return route.fulfill({
        contentType: "text/html",
        body: "<h1>Synthetic Stripe test checkout destination</h1><p>No provider request or payment occurred.</p>",
      });
    }
    if (url.origin !== "http://127.0.0.1:5193") {
      blockedExternalRequests.push(url.origin + url.pathname);
      return route.abort();
    }
    if (url.pathname === "/account/billing") {
      const html = renderToStaticMarkup(await BillingPage());
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Isolated billing acceptance</title><link rel="stylesheet" href="/fixture.css"></head><body>${html}<script src="/fixture.js"></script></body></html>`,
      });
    }
    if (url.pathname === "/fixture.js" || url.pathname === "/fixture.css")
      return route.fulfill({
        contentType: url.pathname.endsWith(".js") ? "text/javascript" : "text/css",
        body: readFileSync(output + url.pathname),
      });
    if (
      ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(
        url.pathname,
      )
    )
      return route.fulfill({
        contentType: "font/ttf",
        body: readFileSync(repo + "public" + url.pathname),
      });
    if (url.pathname === "/api/account/subscription") {
      // Canonical production origin is normalized by this isolated transport only.
      // The actual handler still performs its normal origin and verified-context checks.
      const apiRequest = new Request("https://tngo.tv" + url.pathname + url.search, {
        method: request.method(),
        headers: { "content-type": "application/json", origin: "https://tngo.tv" },
        ...(request.method() === "POST" ? { body: request.postData() } : {}),
      });
      const prepare = fixture.db.prepare;
      if (failBillingRead && request.method() === "GET")
        fixture.db.prepare = () => {
          throw Error("Synthetic local database read outage");
        };
      let response;
      try {
        response = await fixture.as(identity, () =>
          fixture.routes.account[request.method()](apiRequest),
        );
      } finally {
        fixture.db.prepare = prepare;
      }
      const body = await response.text();
      requests.push({
        method: request.method(),
        status: response.status,
        identity:
          identity?.accountUserId === ownerSubject
            ? "owner"
            : identity
              ? "other-subject-same-email"
              : "anonymous",
        action: request.method() === "POST" ? JSON.parse(request.postData()).action : "read",
        cacheControl: response.headers.get("cache-control"),
      });
      return route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body,
      });
    }
    throw Error("Unexpected browser request: " + url.pathname);
  } catch (error) {
    routeErrors.push(error.message);
    return route.fulfill({ status: 500, json: { fixtureFailure: true } });
  }
});
const gotoBilling = async () => {
  await page.goto("http://127.0.0.1:5193/account/billing");
  await page.getByRole("heading", { name: "Billing history", exact: true }).waitFor();
  assert.equal(
    await page.getByRole("link", { name: "← Your account", exact: true }).count(),
    1,
    "UTF-8 server render",
  );
  await page.evaluate(async () => {
    const faces = await Promise.all([
      document.fonts.load("400 16px Inter"),
      document.fonts.load('600 32px "Barlow Condensed"'),
    ]);
    if (!faces.every((group) => group.length && group.every((font) => font.status === "loaded")))
      throw Error("Approved fonts not loaded");
    await document.fonts.ready;
  });
};
const refresh = async () => {
  const received = page.waitForResponse(
    (r) => r.url().endsWith("/api/account/subscription") && r.request().method() === "GET",
  );
  await page.getByRole("button", { name: "Refresh billing", exact: true }).click();
  await received;
};
const heading = (name) => page.getByRole("heading", { name, exact: true });
const screenshot = async (name) => {
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
    "No horizontal overflow: " + name,
  );
  await page.screenshot({ path: output + "/" + name + ".png", fullPage: true });
};
const check = (name, details = {}) => checks.push({ name, passed: true, ...details });
try {
  const order = await fixture.createOrder({ accountUserId: fixture.user.accountUserId });
  await fixture.pay(order.id);
  await gotoBilling();
  await page.getByRole("button", { name: "Start test subscription" }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Start test subscription" }).isDisabled(),
    true,
  );
  await page.getByText("Payment confirmed", { exact: true }).waitFor();
  await page.getByText("$25.00", { exact: true }).waitFor();
  await page.getByText(/Instructor accounts have no monthly fee/).waitFor();
  await page.getByText(/rates are not configured/).waitFor();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Start test subscription" }).click();
  await heading("Synthetic Stripe test checkout destination").waitFor();
  assert.equal(navigationToTestCheckout, 1);
  assert.equal(fixture.providerCounts().creates, 1);
  check(
    "Real page course-order proof and explicit USD100 monthly consent; one idempotent synthetic checkout",
  );

  const id = fixture.raw.prepare("SELECT id FROM creator_subscriptions").get().id;
  const remote = fixture.complete(id, { paid: false });
  await fixture.body(await fixture.notify("invoice.payment_failed", remote.invoice));
  await gotoBilling();
  await heading("Payment overdue").waitFor();
  await page.getByText("Paid: $0.00", { exact: true }).waitFor();
  await page.getByText("Awaiting payment", { exact: true }).waitFor();
  check("Signed payment failure produces actual persisted overdue subscription and unpaid invoice");

  remote.invoice.status = "paid";
  remote.invoice.amount_paid = 10000;
  remote.invoice.amount_remaining = 0;
  remote.sub.status = "active";
  remote.checkout.payment_status = "paid";
  await fixture.body(await fixture.notify("invoice.paid", remote.invoice));
  await refresh();
  await heading("Active").waitFor();
  await page.getByText("Paid: $100.00", { exact: true }).waitFor();
  assert.equal(fixture.counts().invoices, 1);
  await screenshot("paid-desktop");
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await screenshot("paid-" + width);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  check(
    "Same invoice recovers to verified paid state; approved CSS/fonts at 1440,768,390,320 without overflow",
  );

  const now = Date.now();
  mock.method(Date, "now", () => now + 30 * 86400000);
  const renewal = fixture.complete(id);
  renewal.invoice.billing_reason = "subscription_cycle";
  renewal.invoice.id = "in_creatorbrowserrenewal";
  renewal.sub.latest_invoice = renewal.invoice.id;
  renewal.payments.data[0].invoice = renewal.invoice.id;
  renewal.payments.data[0].payment.payment_intent = "pi_creatorbrowserrenewal";
  renewal.pi.id = "pi_creatorbrowserrenewal";
  renewal.pi.latest_charge = "ch_creatorbrowserrenewal";
  renewal.charge.id = "ch_creatorbrowserrenewal";
  renewal.charge.payment_intent = renewal.pi.id;
  fixture.provider.set("/v1/invoices/" + renewal.invoice.id, renewal.invoice);
  fixture.provider.set(
    "/v1/invoice_payments?invoice=" + renewal.invoice.id + "&limit=10&status=paid",
    renewal.payments,
  );
  fixture.provider.set("/v1/payment_intents/" + renewal.pi.id, renewal.pi);
  fixture.provider.set("/v1/charges/" + renewal.charge.id, renewal.charge);
  await fixture.body(await fixture.notify("invoice.paid", renewal.invoice));
  await refresh();
  await heading("Active").waitFor();
  assert.equal(await page.getByText("Paid: $100.00", { exact: true }).count(), 2);
  assert.equal(fixture.counts().invoices, 2);
  await screenshot("renewal-desktop");
  check(
    "Server fixture clock advanced one month; renewal adds separate paid invoice and preserves first period",
  );

  renewal.charge.amount_refunded = 2500;
  await fixture.body(await fixture.notify("charge.refunded", renewal.charge));
  await refresh();
  await page.getByText("Partially refunded", { exact: true }).waitFor();
  await page.getByText("Paid: $100.00 · Refunded: $25.00", { exact: true }).waitFor();
  renewal.charge.amount_refunded = 10000;
  await fixture.body(await fixture.notify("charge.refunded", renewal.charge));
  await refresh();
  await heading("Payment refunded").waitFor();
  await page.getByText("Paid: $100.00 · Refunded: $100.00", { exact: true }).waitFor();
  await screenshot("refunded-desktop");
  check(
    "Cumulative partial and full refunds are displayed from persisted verified invoice amounts",
  );

  renewal.charge.disputed = true;
  await fixture.body(
    await fixture.notify("charge.dispute.created", {
      id: "dp_creatorbrowser",
      object: "dispute",
      charge: renewal.charge.id,
    }),
  );
  await refresh();
  await heading("Payment under review").waitFor();
  await page.getByText("Under review", { exact: true }).waitFor();
  const ledger = fixture.raw
    .prepare("SELECT payload_json FROM outbox_events WHERE topic='tngo.creator.billing.inactive'")
    .all()
    .map((r) => JSON.parse(r.payload_json));
  assert.ok(ledger.some((r) => r.settlement === "held"));
  await screenshot("disputed-desktop");
  check("Charge dispute produces held billing state; no posting or automatic entitlement claim");

  fixture.control.loseCancelReply = true;
  await page.getByRole("button", { name: "Cancel at period end", exact: true }).click();
  await page.getByRole("button", { name: "Retry cancellation", exact: true }).waitFor();
  await page
    .getByRole("alert")
    .filter({ hasText: "Cancellation could not yet be confirmed" })
    .waitFor();
  await page
    .getByText("Cancellation was requested and is awaiting provider confirmation.", { exact: true })
    .waitFor();
  await screenshot("cancellation-pending");
  // Prove a separate invoice provider outage does not trap the customer in recurring billing.
  fixture.control.failProviderPaths.add("/v1/invoices/" + renewal.invoice.id);
  await page.getByRole("button", { name: "Retry cancellation", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Cancellation is confirmed" }).waitFor();
  await page.getByText(/Cancellation scheduled for/).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Retry cancellation", exact: true }).count(),
    0,
  );
  assert.equal(fixture.providerCounts().cancels, 1);
  assert.equal((await fixture.state()).subscriptions[0].cancellation, "confirmed");
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot("cancellation-confirmed-mobile");
  fixture.control.failProviderPaths.clear();
  check(
    "Lost cancellation acknowledgement is shown as pending; retry confirms one provider operation despite invoice outage",
  );

  failBillingRead = true;
  await refresh();
  await page
    .getByRole("alert")
    .filter({ hasText: "Your subscription could not be loaded" })
    .waitFor();
  assert.equal(
    await page.getByText(/Cancellation scheduled for/).count(),
    0,
    "Failed reload must clear stale financial state",
  );
  failBillingRead = false;
  await refresh();
  await page.getByText(/Cancellation scheduled for/).waitFor();
  assert.equal(await page.getByRole("alert").count(), 0);
  check("Real API database failure returns 503, clears stale state, and Refresh billing recovers");

  fixture.control.failProvider = true;
  await page.getByRole("button", { name: "Refresh payment status", exact: true }).click();
  await page.getByRole("alert").filter({ hasText: "The update could not be confirmed" }).waitFor();
  await page.getByText(/Cancellation scheduled for/).waitFor();
  fixture.control.failProvider = false;
  await page.getByRole("button", { name: "Refresh payment status", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Billing status refreshed." }).waitFor();
  assert.equal(await page.getByRole("alert").count(), 0);
  check(
    "Provider refresh outage preserves saved billing facts and recovers through the real refresh action",
  );

  const providerCalls = fixture.calls.length;
  identity = { ...fixture.user, accountUserId: "clerk:user_other" }; // Deliberately same email, different verified subject.
  await gotoBilling();
  await page.getByText("You have no course orders yet.", { exact: true }).waitFor();
  await page
    .getByText("No Creator subscription is recorded for this account.", { exact: true })
    .waitFor();
  assert.equal(await page.getByRole("button", { name: "Start test subscription" }).count(), 0);
  const denied = await page.evaluate(async (subscriptionId) => {
    const r = await fetch("/api/account/subscription", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "cancel", subscriptionId }),
    });
    return { status: r.status, body: await r.json() };
  }, id);
  assert.equal(denied.status, 404);
  assert.equal(fixture.calls.length, providerCalls);
  check(
    "Different verified subject with same email sees neither invoices nor orders; forged cancellation is 404 before provider access",
  );

  identity = null;
  const anonymous = await page.evaluate(async () => {
    const r = await fetch("/api/account/subscription");
    return { status: r.status, body: await r.json() };
  });
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.body.code, "ACCOUNT_REQUIRED");
  identity = fixture.user;
  failPageRead = true;
  await gotoBilling();
  await page
    .getByRole("alert")
    .filter({ hasText: "Your billing history could not load." })
    .waitFor();
  failPageRead = false;
  await page.getByRole("link", { name: "Try again", exact: true }).click();
  await page.getByText(/Cancellation scheduled for/).waitFor();
  check(
    "Anonymous API is 401; real server-rendered billing error link recovers both order and subscription state",
  );

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(routeErrors, []);
  assert.deepEqual(blockedExternalRequests, []);
  assert.ok(requests.every((r) => r.cacheControl === "private, no-store"));
  const receipt = {
    sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repo,
      encoding: "utf8",
    }).trim(),
    generatedAt: new Date().toISOString(),
    browser: await browser.version(),
    checks,
    requests,
    providerOperations: fixture.providerCounts(),
    databaseCounts: fixture.counts(),
    provenance: {
      actual: [
        "BillingPage server render",
        "CreatorSubscriptionWorkspace client React component",
        "billing.css and globals.css with bundled Inter/Barlow",
        "protected account API",
        "signed Stripe webhook dispatcher",
        "local SQLite using all checkout SQL migrations",
        "paired audit/outbox persistence",
      ],
      synthetic: [
        "verified account context",
        "Stripe test transport and HMAC fixture secret",
        "shared site header",
        "30-day provider/server clock advance",
        "controlled database/provider acknowledgement faults",
        "loopback canonical-origin transport",
      ],
      excluded: [
        "real Clerk sign-in",
        "Stripe-hosted page/payment acceptance",
        "deployed Worker acceptance",
        "production data writes",
      ],
    },
    pageErrors,
    routeErrors,
    blockedExternalRequests,
    actualExternalNetworkRequests: 0,
  };
  writeFileSync(output + "/browser-checks.json", JSON.stringify(receipt, null, 2) + "\n");
  writeFileSync(
    output + "/billing-snapshot.json",
    JSON.stringify(await fixture.state(), null, 2) + "\n",
  );
  console.log(
    JSON.stringify({ passed: checks.length, failed: 0, output, databaseCounts: fixture.counts() }),
  );
} catch (error) {
  await page.screenshot({ path: output + "/failure.png", fullPage: true }).catch(() => {});
  writeFileSync(
    output + "/failure.json",
    JSON.stringify(
      { error: error.stack, checks, requests, pageErrors, routeErrors, blockedExternalRequests },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser.close();
  mock.reset();
  for (const cleanup of cleanups.reverse()) await cleanup();
}
