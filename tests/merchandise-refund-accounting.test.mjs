import test from "node:test";
import assert from "node:assert/strict";
import {refundAccountingFixture} from "./support/merchandise-refund-accounting-fixture.mjs";
test("final accounting atomically records exact proof, parent and customer order; replay never increments twice",async t=>{
 const f=await refundAccountingFixture(t),before=f.paidState(),done=await f.finalize();
 assert.equal(done.accountingVerified,true);assert.equal(done.refundedMinor,123);assert.equal(done.status,"partially_refunded");assert.equal(done.held,false);assert.equal(f.refundRow().phase,"accounting_verified");assert.equal(f.paidState().version,before.version+1);
 const saved=await f.accountingReceipts.read(f.account,f.applied.creditOperationId);assert.ok(saved);assert.equal(saved.record.evidence.totalMinor,123);assert.equal(saved.record.bundle.result.creditId,1001);
 assert.deepEqual(await f.finalize(),done);assert.equal(f.accountingControl.verifications,1);assert.equal(f.creditControl.applies,1);
 const order=await f.asUser(()=>f.api.createMerchandiseCommerce({db:f.db,gateway:f.gateway,resolve:async()=>[]}).getOrder(f.account,f.order.orderId));assert.equal(order.refundPending,false);assert.equal(order.refund.amountMinor,123);
});
test("lost atomic acknowledgement recovers only exact retained completion",async t=>{
 const f=await refundAccountingFixture(t);f.accountingControl.loseCommit=true;
 const done=await f.finalize();assert.equal(done.accountingVerified,true);assert.equal(f.accountingControl.verifications,1);assert.equal(f.refundRow().phase,"accounting_verified");
});
for(const missing of ["INSERT INTO merchandise_order_events","INSERT INTO outbox_events","INSERT INTO audit_events"])test("missing "+missing+" rolls back all accounting changes",async t=>{
 const f=await refundAccountingFixture(t),before=f.paidState();f.accountingControl.skip=missing;
 await assert.rejects(f.finalize());assert.equal(f.paidState().version,before.version);assert.equal(f.refundRow().phase,"provider_observed");assert.equal(f.refundRow().credit_note_id,null);assert.equal(await f.accountingReceipts.read(f.account,f.applied.creditOperationId),null);
});
for(const changed of ["credit receipt","refund receipt","order","mapping","owner"])test("final batch rechecks "+changed+" and performs no partial finalization",async t=>{
 const f=await refundAccountingFixture(t),before=f.paidState();
 f.accountingControl.beforeCommit=async()=>{
  if(changed==="credit receipt")f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.applied.creditOperationId+":"+f.applied.version);
  if(changed==="refund receipt")f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.refund.operationId+":"+f.refund.version);
  if(changed==="order")f.raw.prepare("UPDATE merchandise_orders SET operation_token='changed' WHERE id=?").run(f.order.orderId);
  if(changed==="mapping")await f.revokeMapping();
  if(changed==="owner")f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();
 };
 await assert.rejects(f.finalize());assert.equal(f.paidState().version,before.version);assert.equal(f.refundRow().phase,"provider_observed");assert.equal(f.refundRow().credit_note_id,null);
});
test("substituted totals, request proof, native identities or review hashes cannot finalize",async t=>{
 for(const change of [e=>e.totalMinor++,e=>e.inputSha256="c".repeat(64),e=>e.bindings[0].creditId++,e=>e.bindings[0].reviewSha256="d".repeat(64),e=>e.scope.companyId=3])await t.test(String(change),async t=>{
  const f=await refundAccountingFixture(t);f.accountingControl.proofChange=change;await assert.rejects(f.finalize(),{code:"REFUND_ACCOUNTING_EVIDENCE_INVALID"});assert.equal(f.refundRow().phase,"provider_observed");
 });
});
test("concurrent finalization writes one completion and one order increment",async t=>{
 const f=await refundAccountingFixture(t),before=f.paidState(),results=await Promise.allSettled([f.finalize(),f.finalize()]);
 assert.ok(results.some(r=>r.status==="fulfilled"));assert.equal(f.paidState().version,before.version+1);assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='merchandise_refund_accounting'").get().n,1);
 assert.equal(f.creditControl.applies,1);
});
test("completed receipt pair tampering blocks replay without another observation",async t=>{
 const f=await refundAccountingFixture(t);await f.finalize();f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.applied.creditOperationId+":accounting");
 await assert.rejects(f.finalize(),{code:"REFUND_ACCOUNTING_RECEIPT_INVALID"});assert.equal(f.accountingControl.verifications,1);
});
test("customer context cannot finalize owner accounting",async t=>{
 const f=await refundAccountingFixture(t);await assert.rejects(f.asUser(()=>f.accountingService.finalize(f.account,f.applied.creditOperationId,f.applied.version)));assert.equal(f.accountingControl.verifications,0);
});
