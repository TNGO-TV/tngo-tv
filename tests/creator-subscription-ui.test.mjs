import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const base = {
  planId: "creator-usd100-monthly-v1",
  priceMinor: 10000,
  currency: "USD",
  interval: "month",
  mode: "test",
  eligible: true,
  checkoutConfigured: true,
  canStart: true,
  subscriptions: [],
  hasMore: false,
  instructorMonthlyFeeMinor: 0,
  instructorDataRateMinor: null,
};
const subscription = {
  id: "creator_sub_fixture",
  status: "active",
  providerStatus: "active",
  version: 3,
  priceMinor: 10000,
  currency: "USD",
  interval: "month",
  periodStart: 1791331200,
  periodEnd: 1793923200,
  cancelAtPeriodEnd: false,
  cancellation: "not_requested",
  checkoutAvailable: false,
  invoices: [
    {
      id: "in_fixture",
      status: "partially_refunded",
      periodStart: 1791331200,
      periodEnd: 1793923200,
      totalMinor: 10000,
      paidMinor: 10000,
      refundedMinor: 2500,
      currency: "USD",
      accountingAuthority: "tngo",
    },
  ],
  createdAt: "2026-10-07",
  updatedAt: "2026-10-07",
};
const tick = () => new Promise((done) => setImmediate(done));
async function harness(value) {
  const states = [];
  let cursor = 0,
    initial = true,
    effect,
    model = structuredClone(value),
    nextFailure = false,
    checkoutUrl = "https://checkout.stripe.com/c/pay/test-fixture";
  const requests = [],
    redirects = [];
  const hooks = {
    React,
    useState(initial) {
      const i = cursor++;
      if (!(i in states)) states[i] = initial;
      return [states[i], (v) => (states[i] = typeof v === "function" ? v(states[i]) : v)];
    },
    useRef(initial) {
      const i = cursor++;
      if (!(i in states)) states[i] = { current: initial };
      return states[i];
    },
    useCallback(fn) {
      return fn;
    },
    useEffect(fn) {
      if (initial) effect = fn;
    },
    useAuth: () => ({}),
    useCustomerSessionEnabled: () => false,
    window: { location: { assign: (url) => redirects.push(url) } },
    async fetch(url, init = {}) {
      const payload = init.body ? JSON.parse(init.body) : null;
      requests.push({ url, payload });
      if (!payload) return Response.json(model);
      if (nextFailure) {
        nextFailure = false;
        if (payload.action === "cancel") model.subscriptions[0].cancellation = "pending";
        return Response.json({ code: "UNAVAILABLE" }, { status: 503 });
      }
      if (payload.action === "start") return Response.json({ checkoutUrl });
      if (payload.action === "cancel") {
        model.subscriptions[0].cancelAtPeriodEnd = true;
        model.subscriptions[0].cancellation = "confirmed";
      }
      return Response.json({ accepted: true });
    },
  };
  const raw = await readFile(
    new URL("../app/account/billing/subscription-panel.tsx", import.meta.url),
    "utf8",
  );
  const ast = ts.createSourceFile(
    "panel.tsx",
    raw,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const source = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "__creator_billing_ui_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = hooks;
  const js = transpileFixture(
    `const {${Object.keys(hooks).join(",")}}=globalThis[${JSON.stringify(key)}];\n${source}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  const component = (
    await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"))
  ).CreatorSubscriptionWorkspace;
  delete globalThis[key];
  const render = () => {
    cursor = 0;
    return component();
  };
  render();
  initial = false;
  const cleanup = effect();
  await tick();
  return {
    render,
    requests,
    redirects,
    cleanup,
    failNext() {
      nextFailure = true;
    },
    checkout(url) {
      checkoutUrl = url;
    },
  };
}
function find(tree, predicate) {
  if (!React.isValidElement(tree)) return null;
  if (predicate(tree)) return tree;
  return (
    React.Children.toArray(tree.props.children)
      .map((child) => find(child, predicate))
      .find(Boolean) || null
  );
}
test("billing renders actual refund and subscription values without claiming posted invoices", async () => {
  const h = await harness({ ...base, canStart: false, subscriptions: [subscription] });
  const html = renderToStaticMarkup(h.render());
  assert.match(html, /\$100\.00 USD \/ month/);
  assert.match(html, /Partially refunded/);
  assert.match(html, /Refunded: \$25\.00/);
  assert.match(html, /Instructor accounts have no monthly fee/);
  assert.match(html, /rates have not been set yet/);
  assert.match(html, /Invoices appear with each subscription once payment is confirmed/);
  assert.doesNotMatch(html, /No recurring subscription is active/);
  h.cleanup();
});
test("recurring checkout requires explicit consent and sends no caller-controlled price or account", async () => {
  const h = await harness(base);
  const form = find(h.render(), (e) => e.type === "form");
  form.props.onSubmit({ preventDefault() {} });
  await tick();
  assert.equal(h.requests.filter((r) => r.payload).length, 0);
  find(h.render(), (e) => e.type === "input").props.onChange({ target: { checked: true } });
  find(h.render(), (e) => e.type === "form").props.onSubmit({ preventDefault() {} });
  await tick();
  const posted = h.requests.find((r) => r.payload).payload;
  assert.equal(posted.action, "start");
  assert.equal(posted.acceptedTerms, base.planId);
  assert.deepEqual(Object.keys(posted).sort(), ["acceptedTerms", "action", "requestId"]);
  assert.deepEqual(h.redirects, ["https://checkout.stripe.com/c/pay/test-fixture"]);
  h.cleanup();
});
test("uncertain cancellation displays pending evidence and retry only confirms after the server confirms", async () => {
  const h = await harness({ ...base, canStart: false, subscriptions: [subscription] });
  h.failNext();
  find(
    h.render(),
    (e) => e.type === "button" && e.props.children === "Cancel at period end",
  ).props.onClick();
  await tick();
  let html = renderToStaticMarkup(h.render());
  assert.match(html, /waiting for the payment service to confirm it/);
  assert.doesNotMatch(html, /Cancellation is confirmed/);
  assert.match(html, /Retry cancellation/);
  find(
    h.render(),
    (e) => e.type === "button" && e.props.children === "Retry cancellation",
  ).props.onClick();
  await tick();
  html = renderToStaticMarkup(h.render());
  assert.match(html, /Cancellation is confirmed/);
  assert.match(html, /Cancellation scheduled for/);
  assert.doesNotMatch(html, /Retry cancellation/);
  h.cleanup();
});
test("unsafe checkout links are withheld and retries retain the same request identity", async () => {
  const h = await harness(base);
  h.checkout("https://evil.test/checkout");
  find(h.render(), (e) => e.type === "input").props.onChange({ target: { checked: true } });
  find(h.render(), (e) => e.type === "form").props.onSubmit({ preventDefault() {} });
  await tick();
  assert.deepEqual(h.redirects, []);
  assert.match(renderToStaticMarkup(h.render()), /could not be confirmed/);
  h.checkout("https://checkout.stripe.com/c/pay/retry");
  find(h.render(), (e) => e.type === "form").props.onSubmit({ preventDefault() {} });
  await tick();
  const mutations = h.requests.filter((r) => r.payload);
  assert.equal(mutations[0].payload.requestId, mutations[1].payload.requestId);
  assert.deepEqual(h.redirects, ["https://checkout.stripe.com/c/pay/retry"]);
  h.cleanup();
});
test("unconfigured checkout and a refunded plan do not render a false active state or enabled purchase", async () => {
  const h = await harness({
    ...base,
    checkoutConfigured: false,
    canStart: false,
    subscriptions: [
      {
        ...subscription,
        status: "payment_refunded",
        invoices: [{ ...subscription.invoices[0], status: "refunded", refundedMinor: 10000 }],
      },
    ],
  });
  const html = renderToStaticMarkup(h.render());
  assert.match(html, /Payment refunded/);
  assert.match(html, /You cannot start a Creator subscription online yet/);
  assert.doesNotMatch(html, /\btest\b/i);
  assert.doesNotMatch(html, /Start test subscription/);
  assert.match(html, /Cancel at period end/);
  h.cleanup();
});
