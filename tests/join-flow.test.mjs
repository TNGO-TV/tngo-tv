import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest, NextResponse } from "next/server.js";
import * as figma from "./support/figma-layout-fixture.mjs";
import { load, insert, studiosFixture } from "./helpers/studios-fixture.mjs";

const site = "https://tngo.tv";
const { routeAccess } = await loadD1Module("lib/domain/access.ts");
const join = await load("lib/auth/join.ts", { routeAccess });
const cookies = await load("lib/server/account-join.ts", {
  ...join,
  ...(await load("lib/server/crypto.ts")),
});
const { safeAccountReturnTo } = await load("lib/auth/customer.ts", { PAYWALL_ENFORCED: true });
const destination = "/brands/archon-firearms?tab=a%26b#films";

test("join keeps a recognised page, query and fragment across Clerk and checkout", async () => {
  assert.equal(join.joinReferrer(site + destination), destination);
  assert.equal(join.joinDestination(join.joinPath(destination)), destination);
  assert.equal(safeAccountReturnTo(join.joinPath(destination)), join.joinPath(destination));
  for (const path of [
    "//outside.invalid",
    "/x/..//outside.invalid",
    "/%2foutside.invalid",
    "/sign-up?return_to=/",
    "/%73ign-up",
    "/sign-in",
    "/account/community?join_return_to=%2F",
    "/api/account/access",
    "/watch/films/a%5cb",
    "/watch.rsc",
    "/not-a-page",
    "/_vinext/image?url=%2Ffavicon.svg&w=64&q=75",
    "/__clerk/v1/client",
    "/watch\\bad",
  ])
    assert.equal(join.joinDestination(path), "/", path);
  for (const value of [null, "https://outside.invalid/watch", "invalid"])
    assert.equal(join.joinReferrer(value), "/");
  assert.equal(await cookies.resumeCheckout("malformed", "account"), null);
});

test("join follows Clerk, checkout, account-bound Billing return, current verification and welcome", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  const account = "clerk:user_join";
  let user = null;
  const getCustomerContext = () => ({ user, db: f.db });
  const access = await load("lib/server/access.ts", {
    getCustomerContext,
    ...(await load("lib/server/membership-state.ts")),
    ...(await load("lib/server/community-verification-state.ts")),
  });
  const redirect = (location) => {
    throw Object.assign(new Error("redirect"), { location });
  };
  const { JoinFrame } = await load("app/sign-up/join-frame.tsx", {
    React,
    ...figma.bind,
    layouts: await figma.layout("sign-up"),
    FigmaLayoutView: figma.FigmaLayoutView,
    bindFooter: () => {},
  });
  const { JoinIntroductionFrame } = await load("app/sign-up/join-introduction-frame.tsx", {
    React,
  });
  const page = async (params, pricePending = false) => {
    const { default: render, metadata } = await load("app/sign-up/page.tsx", {
      React,
      PAYWALL_ENFORCED: true,
      ...access,
      ...join,
      headers: async () => new Headers({ referer: site + destination }),
      redirect,
      AccountScreen: (props) =>
        React.createElement("a", { href: props.returnTo }, "Create account"),
      JoinFrame,
      JoinIntroductionFrame,
      CommunityProfilePage: () => React.createElement("div", {}, "community profile frame"),
      CheckoutButton: () => React.createElement("button", {}, "Checkout"),
      MEMBERSHIP_PRICE_PENDING: pricePending,
    });
    assert.equal(metadata.title, "Join TNGO");
    return renderToStaticMarkup(await render({ searchParams: Promise.resolve(params) }));
  };
  const resume = join.joinPath(destination);
  const params = Object.fromEntries(new URL(resume, site).searchParams);
  assert.match(await page({}), /A paid membership for verified shooters/);
  assert.ok((await page({})).includes(resume));
  let checkouts = 0;
  const intervals = [];
  let invited = false;
  const { POST } = await load("app/sign-up/checkout/route.ts", {
    PAYWALL_ENFORCED: true,
    getD1: () => ({}),
    invitationRequired: async () =>
      invited
        ? null
        : Response.json(
            { code: "INVITATION_REQUIRED", message: "TNGO membership is by invitation only." },
            { status: 403 },
          ),
    ...(await load("lib/domain/membership-plans.ts")),
    ...access,
    ...join,
    ...cookies,
    ...(await load("lib/server/request.ts")),
    membershipCheckout: async (id, interval) => {
      assert.equal(id, account);
      intervals.push(interval);
      checkouts++;
      return { status: 200, body: { url: "https://checkout.stripe.com/c/pay/cs_test_fixture" } };
    },
  });
  const checkout = (origin = site, plan) =>
    POST(
      new Request(site + "/sign-up/checkout?" + new URLSearchParams({ ...params, ...plan }), {
        method: "POST",
        headers: { origin },
      }),
    );
  assert.equal((await checkout()).status, 401);
  user = { accountUserId: account };
  assert.equal((await checkout("https://outside.invalid")).status, 403);
  assert.equal(checkouts, 0);
  assert.match(await page(params, true), /Membership opens soon/);
  assert.doesNotMatch(await page(params, true), /<form/);
  assert.match(await page({ ...params, verification: "1" }), /Checkout/);
  // Membership is by invitation only: an uninvited account never reaches Checkout.
  assert.equal((await checkout()).status, 403);
  assert.equal(checkouts, 0);
  invited = true;
  const start = await checkout();
  assert.equal(start.status, 200);
  assert.equal((await start.json()).url, "https://checkout.stripe.com/c/pay/cs_test_fixture");
  const cookie = start.headers.get("set-cookie");
  assert.match(cookie, /Path=\/account\/billing; Secure; HttpOnly; SameSite=Lax/);
  assert.equal((await checkout(site, { plan: "year" })).status, 200);
  assert.equal((await checkout(site, { plan: "weekly" })).status, 400);
  assert.deepEqual(intervals, ["month", "year"]);
  const { default: proxy } = await load("proxy.ts", {
    PAYWALL_ENFORCED: true,
    NextResponse,
    ...join,
    ...cookies,
    getCustomerContext,
  });
  const billing = (withCookie = true, path = "/account/billing", extra = {}) =>
    proxy(
      new NextRequest(site + path, {
        headers: withCookie ? { cookie: cookie.split(";")[0], ...extra } : {},
      }),
    );
  assert.equal((await billing(false)).headers.get("location"), null);
  assert.equal((await billing(true, "/account/billing?tab=history")).headers.get("location"), null);
  assert.equal(
    (await billing(true, "/account/billing", { "sec-fetch-site": "same-origin" })).headers.get(
      "location",
    ),
    null,
  );
  user = { accountUserId: "clerk:user_other" };
  assert.equal((await billing()).headers.get("location"), null);
  user = { accountUserId: account };
  const returned = await billing();
  assert.match(returned.headers.get("set-cookie"), /Max-Age=0/);
  const paymentReturn = new URL(returned.headers.get("location"));
  assert.equal(paymentReturn.searchParams.get("return_to"), destination);
  assert.match(await page(Object.fromEntries(paymentReturn.searchParams)), /Checkout/);
  const future = new Date(Date.now() + 86400000).toISOString();
  insert(f.raw, "memberships", {
    account_user_id: account,
    status: "active",
    current_period_end: future,
    cancel_at_period_end: 1,
    version: 1,
  });
  const verification = "/account/community?" + new URLSearchParams({ join_return_to: destination });
  const paidReturn = await page(Object.fromEntries(paymentReturn.searchParams));
  assert.match(paidReturn, /Start verification/);
  assert.ok(paidReturn.includes('href="' + verification + '"'));
  await assert.rejects(page(params), (error) => error.location === verification);
  const community = await proxy(new NextRequest(site + verification));
  const rewrite = new URL(community.headers.get("x-middleware-rewrite"));
  assert.equal(rewrite.pathname, "/sign-up");
  const verifyParams = Object.fromEntries(rewrite.searchParams);
  assert.match(await page(verifyParams), /community profile frame/);
  assert.doesNotMatch(await page(verifyParams), /You're verified/);
  assert.equal((await (await checkout()).json()).url, resume);
  assert.equal(checkouts, 2);
  insert(f.raw, "community_member_profiles", { account_user_id: account, display_name: "Fixture" });
  insert(f.raw, "community_verifications", {
    account_user_id: account,
    status: "approved",
    version: 1,
    reviewed_at: new Date().toISOString(),
    reviewer_account_id: "reviewer",
    method: "assisted_identity_review",
    evidence_reference: "fixture",
    expires_at: future,
  });
  const welcome = await page(params);
  assert.match(welcome, /Welcome to TNGO/);
  assert.ok(welcome.includes('href="' + destination + '"'));
  f.raw.prepare("UPDATE memberships SET status='refunded' WHERE account_user_id=?").run(account);
  assert.match(await page(verifyParams), /Checkout/);
});

test("the checkout control posts to the same-origin join endpoint before opening the provider", async () => {
  const resume = join.joinPath(destination);
  const assigned = [],
    messages = [];
  let response;
  const plans = await load("lib/domain/membership-plans.ts");
  let expectedPlan = "month";
  const { CheckoutButton } = await load("app/sign-up/checkout-button.tsx", {
    React,
    ...plans,
    useState: (initial) => [initial, (value) => messages.push(value)],
    window: { location: { assign: (url) => assigned.push(url) } },
    fetch: async (path, options) => {
      assert.equal(
        path,
        "/sign-up/checkout?" + new URLSearchParams({ return_to: destination, plan: expectedPlan }),
      );
      assert.equal(options.method, "POST");
      return response;
    },
  });
  const buttons = CheckoutButton({ destination, resume }).props.children[0];
  assert.deepEqual(
    buttons.map((button) => button.props.children),
    ["$4.99 a month", "$49.99 a year"],
  );
  const click = (index = 0) => buttons[index].props.onClick();
  response = Response.json({ message: "Membership opens soon." }, { status: 503 });
  await click();
  assert.ok(messages.includes("Membership opens soon."));
  assert.deepEqual(assigned, []);
  response = new Response(null, { status: 401 });
  await click();
  const provider = "https://checkout.stripe.com/c/pay/cs_test_fixture";
  response = Response.json({ url: provider });
  await click();
  expectedPlan = "year";
  response = Response.json({ url: provider });
  await click(1);
  assert.deepEqual(assigned, [resume, provider, provider]);
});

test("flag off serves the original registration frame, metadata and destination for every access level", async () => {
  const { safeAccountReturnTo } = await load("lib/auth/customer.ts", { PAYWALL_ENFORCED: false });
  const AccountScreen = ({ mode, returnTo }) =>
    React.createElement("form", { action: safeAccountReturnTo(returnTo) }, mode);
  for (const user of [
    null,
    { level: "visitor" },
    { level: "member_unverified" },
    { level: "member" },
  ]) {
    const { metadata, default: page } = await load("app/sign-up/page.tsx", {
      React,
      AccountScreen,
      PAYWALL_ENFORCED: false,
      getAccess: () => assert.fail("registration must not read access for " + user?.level),
    });
    assert.deepEqual(metadata, { title: "Create an account | TNGO TV" });
    for (const returnTo of [
      undefined,
      "/watch?tab=films",
      "/activate?code=ABC",
      "/invite/accept",
      join.joinPath(destination),
    ]) {
      const actual = await page({
        searchParams: Promise.resolve({
          return_to: returnTo,
          verification: "1",
          checkout_return: "1",
        }),
      });
      assert.equal(actual.type, AccountScreen);
      assert.deepEqual(actual.props, { mode: "sign-up", returnTo });
      assert.equal(
        renderToStaticMarkup(actual),
        renderToStaticMarkup(React.createElement(AccountScreen, { mode: "sign-up", returnTo })),
      );
    }
  }
  assert.equal(safeAccountReturnTo(join.joinPath(destination)), "/account");
});
test("flag off rejects checkout and lets both normal account pages pass through the proxy", async () => {
  const { POST } = await load("app/sign-up/checkout/route.ts", { PAYWALL_ENFORCED: false });
  const res = await POST(
    new Request(site + "/sign-up/checkout", { method: "POST", headers: { origin: site } }),
  );
  assert.equal(res.status, 404);
  assert.equal(res.headers.get("set-cookie"), null);
  const { default: proxy } = await load("proxy.ts", {
    NextResponse,
    PAYWALL_ENFORCED: false,
  });
  const cookie = await cookies.checkoutReturnCookie("clerk:user_join", destination);
  for (const path of ["/account/billing", "/account/community?join_return_to=%2Fwatch"]) {
    const outcome = await proxy(
      new NextRequest(site + path, { headers: { cookie: cookie.split(";")[0] } }),
    );
    assert.equal(outcome.headers.get("x-middleware-next"), "1");
    for (const key of ["location", "set-cookie", "x-middleware-rewrite"])
      assert.equal(outcome.headers.get(key), null);
  }
});
