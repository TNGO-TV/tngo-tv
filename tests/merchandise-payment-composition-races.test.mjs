import test from "node:test";
import assert from "node:assert/strict";
import {paymentReviewFixture} from "./support/merchandise-payment-review-fixture.mjs";
test("paid transition lost acknowledgement recovers exact durable paid receipt",async t=>{
 const f=await paymentReviewFixture(t),r=await f.processed();f.review.paid=true;f.review.losePaidReply=true;
 const paid=await f.request("refresh",r.operation);assert.equal(paid.order.paymentVerified,true);assert.equal(paid.order.version,f.order.version+1);assert.equal(f.review.completions,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_order_events WHERE order_id=? AND action='paid'").get(f.order.orderId).n,1);assert.doesNotMatch(f.durable(),/clientSecret|_secret_/);
});
test("paid accounting must match the journal native transaction",async t=>{
 const f=await paymentReviewFixture(t),r=await f.processed();f.review.paid=true;f.review.transactionId=702;
 await assert.rejects(f.request("refresh",r.operation));assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders WHERE id=?").get(f.order.orderId).status,"quoted");
});
test("protected customer or provider binding changed after accounting read cannot mark paid",async t=>{
 for(const patch of [{revision:2},{stripeCustomerId:"cus_rebound"},{stripeAccountId:"acct_rebound"},{providerId:78},{publishableKey:"pk_test_rebound"}])await t.test(Object.keys(patch)[0],async t=>{
  const f=await paymentReviewFixture(t),r=await f.processed();f.review.paid=true;f.review.afterEvidence=()=>{f.control.binding={...f.binding,...patch};};
  await assert.rejects(f.request("refresh",r.operation),{code:"PAYMENT_CUSTOMER_BINDING_CHANGED"});assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders WHERE id=?").get(f.order.orderId).status,"quoted");
 });
});
test("delivery or journal changes after completion guards were read cannot mark paid",async t=>{
 for(const kind of ["delivery","journal"])await t.test(kind,async t=>{
  const f=await paymentReviewFixture(t),r=await f.processed();f.review.paid=true;
  f.review.beforePaidBatch=()=>{if(kind==="delivery")f.raw.prepare("UPDATE merchandise_shipping SET operation_token='changed' WHERE order_id=?").run(f.order.orderId);else f.raw.prepare("UPDATE merchandise_payment_operations SET version=version+1 WHERE id=?").run(r.operation.operationId);};
  await assert.rejects(f.request("refresh",r.operation));assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders WHERE id=?").get(f.order.orderId).status,"quoted");
 });
});
test("browser cannot substitute accepted native source, binding or paid evidence",async t=>{
 const f=await paymentReviewFixture(t),r=await f.processed();
 for(const [key,value] of Object.entries({paymentIntentId:"pi_browser",transactionId:999,preparation:{},binding:{},paid:true,clientSecret:"pi_browser_secret_forbidden",returnUrl:"https://foreign.example.test"}))await assert.rejects(f.request("refresh",r.operation,{[key]:value}),{code:"PAYMENT_REQUEST_INVALID"});
 assert.equal(f.review.completions,0);assert.equal(f.review.evidenceReads,0);assert.doesNotMatch(f.durable(),/browser|_secret_/);
});

test("legacy refresh cannot cross a journal created during independent accounting read",async t=>{
 const f=await paymentReviewFixture(t);f.review.paid=true;f.review.afterEvidence=async()=>{await f.request("begin");};
 await assert.rejects(f.asUser(()=>f.commerce.refresh(f.account,f.order.orderId,{accountScope:f.order.accountScope,expectedVersion:f.order.version})));
 assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders WHERE id=?").get(f.order.orderId).status,"quoted");
 assert.equal(f.raw.prepare("SELECT phase FROM merchandise_payment_operations WHERE order_id=?").get(f.order.orderId).phase,"accepted");
});
