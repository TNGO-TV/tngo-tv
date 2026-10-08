import test from "node:test";
import assert from "node:assert/strict";
import {reviewedPaymentFixture} from "./support/merchandise-reviewed-payment-fixture.mjs";
for(const change of ["revoke","replace"])test("mapping "+change+" at final paid batch blocks settlement and receipt atomically",async t=>{
 const f=await reviewedPaymentFixture(t),runtime=await f.make(),r=await f.processed(runtime);f.review.paid=true;
 f.review.beforePaid=async()=>{f.review.beforePaid=null;await(change==="revoke"?f.revokeMapping():f.replaceMapping());};
 await assert.rejects(f.request(runtime,"refresh",r.operation));assert.equal(f.paidState().status,"quoted");assert.equal(f.paidState().settlement_json,null);assert.equal(f.paidReceipts(),0);assert.doesNotMatch(f.durable(),/clientSecret|_secret_/);
});
test("reviewed runtime recovers exact paid receipt after lost acknowledgment with unchanged mapping",async t=>{
 const f=await reviewedPaymentFixture(t),runtime=await f.make(),r=await f.processed(runtime);f.review.paid=true;f.review.losePaid=true;
 const result=await f.request(runtime,"refresh",r.operation);assert.equal(result.order.paymentVerified,true);assert.equal(f.paidReceipts(),1);assert.equal(f.review.completions,1);
});
for(const lost of [false,true])test("mapping revoked after committed paid write suppresses response"+(lost?" even with lost acknowledgment":""),async t=>{
 const f=await reviewedPaymentFixture(t),runtime=await f.make(),r=await f.processed(runtime);f.review.paid=true;f.review.losePaid=lost;
 f.review.afterPaid=async()=>{f.review.afterPaid=null;await f.revokeMapping();};
 await assert.rejects(f.request(runtime,"refresh",r.operation));assert.equal(f.paidState().status,"paid");assert.equal(f.paidReceipts(),1);assert.equal(f.review.completions,1);
 await assert.rejects(f.make(),{code:"MERCHANDISE_MAPPING_REQUIRED"});await assert.rejects(f.asUser(()=>runtime.commerce.getOrder(f.account,f.order.orderId)));assert.equal(f.paidReceipts(),1);assert.doesNotMatch(f.durable(),/clientSecret|_secret_/);
});
for(const lost of [false,true])test("mapping revoked after accepted journal commit blocks reply and native dispatch"+(lost?" with lost acknowledgment":""),async t=>{
 const f=await reviewedPaymentFixture(t),runtime=await f.make();f.review.loseJournal=lost;
 f.review.afterJournal=async()=>{f.review.afterJournal=null;await f.revokeMapping();};await assert.rejects(f.request(runtime,"begin"));
 const row=f.raw.prepare("SELECT phase,version,lease_token FROM merchandise_payment_operations WHERE account_user_id=?").get(f.account);assert.deepEqual({...row},{phase:"accepted",version:1,lease_token:null});assert.equal(f.control.prepareCalls,0);await assert.rejects(f.make());
});
test("mapping revocation after synthetic provider processing blocks receipt and secret release",async t=>{
 const f=await reviewedPaymentFixture(t),runtime=await f.make();let r=await f.request(runtime,"begin");r=await f.request(runtime,"advance",r.operation);r=await f.request(runtime,"advance",r.operation);
 f.control.hook=async phase=>{if(phase==="process")await f.revokeMapping();};await assert.rejects(f.request(runtime,"advance",r.operation));
 assert.equal(f.control.intents,1);const row=f.raw.prepare("SELECT phase,payment_intent_id FROM merchandise_payment_operations WHERE account_user_id=?").get(f.account);assert.equal(row.phase,"claimed");assert.equal(row.payment_intent_id,null);assert.doesNotMatch(f.durable(),/clientSecret|_secret_/);
});
