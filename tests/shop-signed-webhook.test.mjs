import { fixtureLoggerPlugin } from "./support/fixture-logger.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("actual signed shared webhook dispatches shop payments, rejects live/invalid events and never trusts return pages", async (t) => {
  const f = await d1Fixture(t);
  f.db.withSession = (hint) => {
    assert.equal(hint, "first-primary");
    return f.db;
  };
  const core = await loadD1Module("lib/server/shop.ts", { getD1: () => f.db });
  f.raw.exec(
    "INSERT INTO shop_products(id,slug,title,price_minor,stock,status) VALUES('p','p','Title',2500,2,'published')",
  );
  await core.saveShopCart("clerk:user_a", { productId: "p", quantity: 1 });
  const order = await core.prepareShopOrder("clerk:user_a", "checkout-key");
  const environment = {
    STRIPE_TEST_SECRET_KEY: "sk_test_fixture",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_fixture",
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
  };
  const key = `__shop_signed_${randomUUID().replaceAll("-", "")}`;
  globalThis[key] = { db: f.db, env: environment };
  t.after(() => {
    delete globalThis[key];
  });
  const folder = resolve(".sites-runtime/shop-tests");
  await mkdir(folder, { recursive: true });
  const outfile = resolve(folder, `${key}.mjs`);
  await build({
    entryPoints: ["app/api/webhooks/stripe-academy/route.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    outfile,
    logLevel: "silent",
    plugins: [
      fixtureLoggerPlugin,
      {
        name: "private-fixture-bindings",
        setup(builder) {
          builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: "env",
            namespace: "shop-fixture",
          }));
          builder.onResolve({ filter: /^\./ }, (args) =>
            resolve(dirname(args.importer), args.path) === resolve("db")
              ? { path: "db", namespace: "shop-fixture" }
              : undefined,
          );
          builder.onLoad({ filter: /.*/, namespace: "shop-fixture" }, (args) => ({
            contents:
              args.path === "env"
                ? `export const env=globalThis[${JSON.stringify(key)}].env;`
                : `export const getD1=()=>globalThis[${JSON.stringify(key)}].db; export const getDb=()=>{throw Error('Unexpected ORM access');};`,
            loader: "js",
          }));
        },
      },
    ],
  });
  const route = await import(pathToFileURL(outfile).href);
  const metadata = { shop_order_id: order.id, shop_account_user_id: "clerk:user_a" };
  const charge = {
    id: "ch_shop",
    object: "charge",
    livemode: false,
    amount: 2500,
    currency: "usd",
    payment_intent: "pi_shop",
    paid: true,
    captured: true,
    amount_captured: 2500,
    amount_refunded: 0,
    disputed: false,
  };
  const intent = {
    id: "pi_shop",
    object: "payment_intent",
    livemode: false,
    status: "succeeded",
    amount: 2500,
    amount_received: 2500,
    currency: "usd",
    metadata,
    latest_charge: charge,
  };
  const session = {
    id: "cs_test_shop",
    object: "checkout.session",
    livemode: false,
    status: "complete",
    payment_status: "paid",
    client_reference_id: order.id,
    amount_total: 2500,
    currency: "usd",
    metadata,
    payment_intent: "pi_shop",
  };
  const objects = new Map([
    [session.id, session],
    [intent.id, intent],
    [charge.id, charge],
  ]);
  const oldFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = oldFetch;
  });
  let providerReads = 0;
  globalThis.fetch = async (url) => {
    assert.equal(new URL(url).origin, "https://api.stripe.com");
    providerReads++;
    const id = new URL(url).pathname.split("/").at(-1);
    assert.ok(objects.has(id), id);
    return Response.json(objects.get(id));
  };
  const event = {
    id: "evt_shop",
    object: "event",
    type: "checkout.session.completed",
    livemode: false,
    created: Math.floor(Date.now() / 1000),
    data: { object: session },
  };
  async function dispatch(value, valid = true) {
    const body = JSON.stringify(value),
      time = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", environment.STRIPE_TEST_WEBHOOK_SECRET)
      .update(`${time}.${body}`)
      .digest("hex");
    return route.POST(
      new Request("https://tngo.tv/api/webhooks/stripe-academy", {
        method: "POST",
        headers: { "stripe-signature": valid ? `t=${time},v1=${signature}` : "invalid" },
        body,
      }),
    );
  }
  assert.equal((await dispatch(event, false)).status, 401);
  assert.equal(providerReads, 0);
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "creating");
  assert.equal((await dispatch({ ...event, livemode: true })).status, 400);
  session.amount_total = 1;
  assert.equal((await dispatch(event)).status, 503);
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "creating");
  session.amount_total = 2500;
  assert.equal((await dispatch(event)).status, 200);
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "paid");
  assert.equal((await dispatch(event)).status, 200);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM shop_webhook_events").get().n, 1);
  const before = f.raw.prepare("SELECT * FROM shop_orders").get();
  await core.shopOrder("clerk:user_a", order.id);
  assert.deepEqual(f.raw.prepare("SELECT * FROM shop_orders").get(), before);
  charge.disputed = true;
  assert.equal(
    (
      await dispatch({
        ...event,
        id: "evt_dispute",
        type: "charge.dispute.created",
        data: { object: { id: "dp_shop", charge: "ch_shop", status: "needs_response" } },
      })
    ).status,
    200,
  );
  assert.equal(f.raw.prepare("SELECT status FROM shop_orders").get().status, "disputed");
});
