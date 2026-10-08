import test from "node:test";
import assert from "node:assert/strict";
import {protectedMerchandiseRuntimeFixture as fixture} from "./support/merchandise-protected-runtime-fixture.mjs";
test("protected runtime begins accepted journal using only fixed native reads and current account",async t=>{
 const f=await fixture(t),runtime=f.asUser(f.make);assert.equal(f.control.keys,0);const result=await f.begin(runtime);assert.equal(result.operation.phase,"accepted");assert.equal(result.payment,null);
 assert.ok(f.control.calls.length>0);assert.ok(f.control.calls.every(c=>["https://tngo-tv.odoo.com","https://api.stripe.com"].includes(c.origin)));assert.doesNotMatch(f.durable(),/syntheticOdooCredential|sk_test_|_secret_/);
});
test("unbound sessions and different account arguments reject before credentials or network",async t=>{
 const f=await fixture(t);assert.throws(f.make,/PAYMENT_ACCOUNT_REQUIRED/);const runtime=f.asUser(f.make);
 await assert.rejects(f.asUser(()=>runtime.commerce.getOrder("clerk:user_other",f.order.orderId)),/PAYMENT_ACCOUNT_REQUIRED/);
 await assert.rejects(runtime.commerce.getOrder(f.account,f.order.orderId),/PAYMENT_ACCOUNT_REQUIRED/);assert.equal(f.control.keys,0);assert.equal(f.control.calls.length,0);
});
test("fixed configuration rejects live key, arbitrary endpoint and colliding native actions",async t=>{
 for(const patch of [{publishableKey:"pk_live_synthetic"},{endpoint:"https://foreign.test"},{completion:{actionId:11,modelId:2,administratorGroupId:3}}])await t.test(Object.keys(patch)[0],async t=>{
  const f=await fixture(t);Object.assign(f.configuration,patch);assert.throws(()=>f.asUser(f.make));assert.equal(f.control.keys,0);
 });
});
test("configuration and loader mutation after construction cannot redirect protected requests",async t=>{
 const f=await fixture(t),runtime=f.asUser(f.make);f.configuration.origin="https://foreign.test";f.configuration.stripeAccountId="acct_foreign";f.options.fetch=()=>assert.fail("replacement transport used");f.options.getOdooKey=()=>assert.fail("replacement loader used");
 const result=await f.begin(runtime);assert.equal(result.operation.phase,"accepted");assert.ok(f.control.calls.every(c=>c.origin!=="https://foreign.test"));
});
test("foreign reviewed provider binding rejects before native effects",async t=>{
 const f=await fixture(t),runtime=f.asUser(f.make);f.control.record.binding.publishableKey="pk_test_foreign";await assert.rejects(f.begin(runtime),/PAYMENT_CUSTOMER_BINDING_CHANGED/);assert.equal(f.control.calls.length,0);assert.equal(f.control.keys,0);
});

test("account change during credential loading prevents dispatch and operation creation",async t=>{
 const f=await fixture(t);f.options.getOdooKey=async()=>{f.deps.getCustomerContext().user={...f.user,accountUserId:"clerk:user_replaced"};return "syntheticOdooCredential";};
 const runtime=f.asUser(f.make);await assert.rejects(f.begin(runtime));assert.equal(f.control.calls.length,0);assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n,0);
});
test("account change during native response suppresses the result and all later requests",async t=>{
 const f=await fixture(t),runtime=f.asUser(f.make);f.control.hook=()=>{f.deps.getCustomerContext().user={...f.user,accountUserId:"clerk:user_replaced"};};
 await assert.rejects(f.begin(runtime));assert.equal(f.control.calls.length,1);assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n,0);
});
test("live secret cannot reach Stripe through protected runtime",async t=>{
 const f=await fixture(t);f.options.getStripeTestKey=async()=>"sk_live_synthetic";const runtime=f.asUser(f.make);await assert.rejects(f.begin(runtime),/MERCHANDISE_STRIPE_TEST_KEY_REQUIRED/);
 assert.equal(f.control.calls.filter(c=>c.origin==="https://api.stripe.com").length,0);assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n,0);
});
