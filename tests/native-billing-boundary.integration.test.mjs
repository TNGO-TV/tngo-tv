import { loadSplitRoute } from "./support/split-route-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("Worker billing paths authenticate before actual migrated-D1 route dispatch", async (t) => {
  const f = await d1Fixture(t);
  const context = await loadD1Module("lib/server/customer-context.ts", { AsyncLocalStorage });
  const configuration = await loadD1Module("lib/server/clerk-configuration.ts");
  const policy = await loadD1Module("lib/domain/commerce-policy.ts");
  const core = await loadD1Module("lib/server/native-billing.ts", { ...policy });
  const settlements = await loadD1Module("lib/server/billing-settlements.ts");
  const readInput = await loadD1Module("lib/server/billing-input.ts", {
    CommerceError: policy.CommerceError,
  });
  let signedIn = true,
    authenticateCalls = 0;
  const env = {
    TNGO_CLERK_ENABLED: "true",
    CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("clerk.tngo.tv$").toString("base64"),
    CLERK_SECRET_KEY: ["sk", "test", "fixture"].join("_"),
  };
  const boundary = await loadD1Module("lib/server/clerk-customer.ts", {
    ...configuration,
    ...context,
    createClerkClient: () => ({
      authenticateRequest: async () => {
        authenticateCalls++;
        return {
          status: "signed-in",
          isAuthenticated: signedIn,
          headers: new Headers(),
          toAuth: () => ({
            userId: "user_Billing",
            sessionStatus: "active",
            sessionClaims: { iss: "https://clerk.tngo.tv", azp: "https://tngo.tv" },
          }),
        };
      },
      users: {
        getUser: async () => ({
          id: "user_Billing",
          primaryEmailAddressId: "email",
          emailAddresses: [
            {
              id: "email",
              emailAddress: "billing@example.invalid",
              verification: { status: "verified" },
            },
          ],
        }),
      },
    }),
  });
  const requireStudioOwner = async () =>
    context.getCustomerContext()?.user
      ? { principal: {} }
      : { response: new Response(null, { status: 403 }) };
  const route = await loadSplitRoute("app/api/billing/[scope]/route.ts", "lib/server/billing", {
    ...core,
    ...settlements,
    ...readInput,
    ...context,
    getD1: () => ({ ...f.db, withSession: () => f.db }),
    requireStudioOwner,
    requireSameOrigin: () => null,
  });
  const scopes = [
    "bookings",
    "invoices",
    "settlements",
    "enquiries",
    "advertising",
    "advertising-studio",
    "creator-settlements",
  ];
  for (const scope of scopes) {
    const req = new Request("https://tngo.tv/api/billing/" + scope, {
      headers: { cookie: "__session=fixture" },
    });
    const res = await boundary.handleCustomerAuthentication(req, env, () =>
      route.GET(req, { params: Promise.resolve({ scope }) }),
    );
    assert.equal(res.status, 200, scope);
    assert.deepEqual((await res.json()).rows, []);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  }
  assert.equal(authenticateCalls, scopes.length);
  signedIn = false;
  for (const scope of scopes) {
    const req = new Request("https://tngo.tv/api/billing/" + scope);
    const res = await boundary.handleCustomerAuthentication(req, env, () =>
      route.GET(req, { params: Promise.resolve({ scope }) }),
    );
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, "ACCOUNT_REQUIRED");
  }
  for (const path of [
    "/api/billing-foreign/bookings",
    "/api/billing/not-a-scope",
    "/api/billing/bookings/foreign",
    "/api/webhooks/stripe-academy",
  ])
    assert.equal(boundary.isCustomerPath(path), false, path);
  signedIn = true;
  const req = new Request("https://tngo.tv/api/billing/bookings", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "__session=fixture" },
    body: JSON.stringify({
      action: "book",
      slotId: "missing",
      editorAccountUserId: "clerk:user_Other",
    }),
  });
  const mismatch = await boundary.handleCustomerAuthentication(req, env, () =>
    route.POST(req, { params: Promise.resolve({ scope: "bookings" }) }),
  );
  assert.equal(mismatch.status, 409);
  assert.equal((await mismatch.json()).code, "ACCOUNT_CHANGED");
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM billing_orders").get().n, 0);
});

test("Connect onboarding refresh and return remain on the recipient-accessible route", async (t) => {
  const f = await d1Fixture(t);
  f.raw
    .prepare("INSERT INTO billing_connect_accounts(account_user_id,stripe_account_id) VALUES(?,?)")
    .run("clerk:user_Creator", "acct_Creator");
  const calls = [];
  const core = await loadD1Module("lib/server/billing-settlements.ts", {
    billingAccount: (x) => x,
    billingStripe: async (path, params) => {
      calls.push({ path, params });
      return { url: "https://connect.stripe.com/setup/fixture" };
    },
    stripePaymentUrl: (x) => x,
  });
  await core.connectBillingAccount(f.db, "clerk:user_Creator", "creator@example.invalid");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, "/v1/account_links");
  assert.equal(calls[0].params.account, "acct_Creator");
  for (const key of ["refresh_url", "return_url"])
    assert.equal(calls[0].params[key], "https://tngo.tv/channel-studio/settlements");
});

test("an editor remains bound to its user and session across account replacement", async () => {
  const { billingSessionMatches: matches } = await loadD1Module("lib/client/billing-identity.ts");
  const editor = { userId: "user_A", sessionId: "sess_A" };
  assert.equal(matches(editor, "user_A", "sess_A"), true);
  for (const [user, session] of [
    [undefined, undefined],
    ["user_B", "sess_B"],
    ["user_B", "sess_A"],
    ["user_A", "sess_B"],
  ])
    assert.equal(matches(editor, user, session), false);
  assert.equal(matches(null, "user_A", "sess_A"), false);
});
