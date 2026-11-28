import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { resolve, dirname } from "node:path";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { d1Fixture } from "./support/academy-d1-fixture.mjs";

async function fixture(t, { priceConfigured = false } = {}) {
  const f = await d1Fixture(t);
  f.db.withSession = () => f.db;
  const key = crypto.randomUUID();
  const env = {
    STRIPE_TEST_SECRET_KEY: "sk_test_fixture",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_fixture",
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
  };
  globalThis[key] = { env, db: f.db };
  t.after(() => delete globalThis[key]);
  const output = await build({
    stdin: {
      contents: `export {POST as webhook} from "./app/api/webhooks/stripe-academy/route";
      export {POST as checkout} from "./app/api/account/subscription/membership/route";
      export {withCustomerContext} from "./lib/server/customer-context";
      export {getMembership} from "./lib/server/membership";`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    plugins: [
      {
        name: "bindings",
        setup(builder) {
          if (priceConfigured) {
            builder.onLoad({ filter: /[\/]membership\.ts$/ }, async ({ path }) => {
              const source = await readFile(path, "utf8");
              return {
                loader: "ts",
                contents: source.replace(
                  "MEMBERSHIP_PRICE_PENDING = true",
                  "MEMBERSHIP_PRICE_PENDING = false",
                ),
              };
            });
          }
          builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: "env",
            namespace: "bindings",
          }));
          builder.onResolve({ filter: /^\./ }, (args) =>
            resolve(dirname(args.importer), args.path) === resolve("db")
              ? { path: "db", namespace: "bindings" }
              : undefined,
          );
          builder.onLoad({ filter: /.*/, namespace: "bindings" }, (args) => ({
            contents:
              args.path === "env"
                ? `export const env=globalThis[${JSON.stringify(key)}].env`
                : `export const getD1=()=>globalThis[${JSON.stringify(key)}].db;export const getDb=()=>{throw Error()}`,
          }));
        },
      },
    ],
  });
  const api = await import(
    "data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64")
  );
  const account = "clerk:member_fixture",
    now = Math.floor(Date.now() / 1000),
    end = now + 86400;
  const sub = {
    id: "sub_fixture",
    object: "subscription",
    livemode: false,
    status: "active",
    customer: "cus_fixture",
    cancel_at_period_end: false,
    metadata: { tngo_plan_id: "tngo_membership", tngo_account_user_id: account },
    items: {
      data: [
        {
          price: {
            id: "price_fixture",
            lookup_key: "tngo_membership",
            type: "recurring",
            livemode: false,
          },
          current_period_end: end,
        },
      ],
      has_more: false,
    },
    latest_invoice: {
      id: "in_fixture",
      object: "invoice",
      livemode: false,
      customer: "cus_fixture",
      subscription: "sub_fixture",
      status: "paid",
      amount_paid: 1234,
      lines: { data: [{ amount: 1234, period: { end }, price: { id: "price_fixture" } }] },
    },
  };
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(
      String(url),
      "https://api.stripe.com/v1/subscriptions/sub_fixture?expand[]=latest_invoice",
    );
    return Response.json(sub);
  });
  const event = {
    id: "evt_Member1",
    object: "event",
    type: "customer.subscription.updated",
    created: now,
    livemode: false,
    data: { object: sub },
  };
  async function deliver(value = event, valid = true) {
    const body = JSON.stringify(value),
      signature = createHmac("sha256", valid ? env.STRIPE_TEST_WEBHOOK_SECRET : "invalid")
        .update(now + "." + body)
        .digest("hex");
    return api.webhook(
      new Request("https://tngo.tv/api/webhooks/stripe-academy", {
        method: "POST",
        headers: { "stripe-signature": "t=" + now + ",v1=" + signature },
        body,
      }),
    );
  }
  function checkout(body, origin = "https://tngo.tv", user = { accountUserId: account }) {
    return api.withCustomerContext({ user, clerkSessionPresent: true }, () =>
      api.checkout(
        new Request("https://tngo.tv/api/account/subscription/membership", {
          method: "POST",
          headers: { origin },
          body: JSON.stringify(body),
        }),
      ),
    );
  }
  function verify() {
    f.raw
      .prepare(
        "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES(?,'Member',?,?)",
      )
      .run(account, now, now);
    f.raw
      .prepare(
        "INSERT INTO community_verifications(account_user_id,status,version,requested_at,reviewed_at,reviewer_account_id,method,evidence_reference,expires_at) VALUES(?,'approved',1,?,?,'reviewer','assisted_identity_review','private',?)",
      )
      .run(account, now, now, new Date(end * 1000).toISOString());
  }
  return { ...f, api, account, sub, event, deliver, checkout, fetch, verify, end };
}

test("signed payment activates unverified membership and replay preserves the receipt and version", async (t) => {
  const f = await fixture(t);
  const status = () => f.api.getMembership(f.account);
  assert.equal((await f.deliver(f.event, false)).status, 401);
  assert.equal(f.fetch.mock.callCount(), 0);
  assert.equal((await status()).active, false);
  assert.equal((await f.deliver()).status, 200);
  assert.equal((await status()).active, true);
  f.verify();
  assert.deepEqual(await status(), {
    active: true,
    periodEnd: new Date(f.end * 1000).toISOString(),
    cancelAtPeriodEnd: false,
  });
  assert.equal((await f.deliver()).status, 200);
  assert.equal(f.raw.prepare("SELECT version FROM memberships").get().version, 1);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM membership_events").get().n, 1);
  assert.equal(f.fetch.mock.callCount(), 1);
  f.raw.exec("UPDATE community_verifications SET status='revoked'");
  assert.equal((await status()).active, true);
  f.raw.exec("UPDATE memberships SET current_period_end='2000-01-01T00:00:00.000Z'");
  assert.equal((await status()).active, false);
});

test("checkout enforces account and origin and refuses pending pricing even if the client claims payment", async (t) => {
  const f = await fixture(t);
  const claim = {
    paid: true,
    status: "active",
    price: 1,
    currency: "USD",
    return_url: "https://fixture.invalid",
  };
  assert.equal((await f.checkout(claim, "https://tngo.tv", null)).status, 401);
  assert.equal((await f.checkout(claim, "https://fixture.invalid")).status, 403);
  const response = await f.checkout(claim);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { message: "Membership opens soon." });
  assert.equal(f.fetch.mock.callCount(), 0);
  for (const table of ["memberships", "membership_events"])
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM " + table).get().n, 0);
});

test("a signed-in unverified account can start Checkout once the owner configures pricing", async (t) => {
  const f = await fixture(t, { priceConfigured: true });
  const checkoutUrl = "https://checkout.stripe.com/c/pay/cs_test_fixture";
  f.fetch.mock.mockImplementation(async (url, init) => {
    const target = new URL(url);
    if (target.pathname === "/v1/prices") {
      assert.equal(target.searchParams.get("lookup_keys[]"), "tngo_membership");
      return Response.json({ data: [f.sub.items.data[0].price], has_more: false });
    }
    assert.equal(target.pathname, "/v1/checkout/sessions");
    assert.equal(init.body.get("line_items[0][price]"), f.sub.items.data[0].price.id);
    assert.equal(init.body.get("client_reference_id"), f.account);
    return Response.json({ id: "cs_test_fixture", livemode: false, url: checkoutUrl });
  });
  const response = await f.checkout({});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { url: checkoutUrl });
  assert.equal(f.fetch.mock.callCount(), 2);
  assert.equal((await f.api.getMembership(f.account)).active, false);
});
