import test from "node:test";
import assert from "node:assert/strict";
import {refundSchemaFixture} from "./support/merchandise-refund-schema-fixture.mjs";
async function fixture(t){
 const f=await refundSchemaFixture(t),initial=f.paidState(),evidence=JSON.parse(initial.settlement_json),control={calls:0,onRead:null};
 const commerce=f.api.createMerchandiseCommerce({db:f.db,paymentConfigured:true,gateway:{...f.gateway,settlement:async()=>{
  control.calls++;await control.onRead?.();return {...evidence,revision:"2026-10-08T00:05:00.000Z"};
 }}});
 const refresh=()=>f.asUser(()=>commerce.refresh(f.account,f.order.orderId,{accountScope:f.order.accountScope,expectedVersion:initial.version}));
 return {...f,initial,commerce,control,refresh};
}
test("customer refresh preserves accepted refund source and reports pending without native observation",async t=>{
 const f=await fixture(t);f.insert();
 const current=await f.refresh();assert.equal(current.refundPending,true);assert.equal(current.version,f.initial.version);
 assert.equal(f.control.calls,0);assert.deepEqual(f.paidState(),f.initial);assert.equal(current.refund.amountMinor,0);
 assert.equal(Object.hasOwn(current,"providerRefundId"),false);assert.equal(Object.hasOwn(current,"nativeRefundTransactionId"),false);
});
test("refund intent arriving during native settlement read atomically blocks the legacy final write",async t=>{
 const f=await fixture(t);f.control.onRead=()=>f.insert();
 await assert.rejects(f.refresh(),{code:"ORDER_CHANGED"});assert.equal(f.control.calls,1);assert.deepEqual(f.paidState(),f.initial);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_refund_operations").get().n,1);
});
test("customer refresh committed first makes the earlier refund source version unusable",async t=>{
 const f=await fixture(t),current=await f.refresh();assert.equal(current.version,f.initial.version+1);assert.equal(current.refundPending,false);
 assert.throws(()=>f.insert());assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_refund_operations").get().n,0);
});
