import test from "node:test";
import assert from "node:assert/strict";
import {refundCreditFixture} from "./support/merchandise-refund-credit-fixture.mjs";
async function fixture(t){const f=await refundCreditFixture(t),op=await f.advanceCredit(await f.reviewCredit(await f.advanceCredit(await f.beginCredit()))),capture=()=>f.asOwner(()=>f.creditService.captureApplied(f.account,op.creditOperationId,op.version));return {...f,applied:op,captureApplied:capture};}
test("private applied capture returns exact approved bundle and both guarded journals",async t=>{
 const f=await fixture(t),c=await f.captureApplied();assert.deepEqual(await f.deps.validateNativeCreditRequest(c.bundle.request),c.bundle.request);assert.deepEqual(f.deps.validateNativeCreditReview(c.bundle.review,c.bundle.request),c.bundle.review);assert.equal(c.bundle.result.applied,true);assert.equal(c.bundle.approvedRefund.result.status,"succeeded");assert.equal(c.bundle.result.creditId,1001);assert.equal(c.bundleSha256,await f.deps.sha256Hex(f.deps.creatorPostingCanonical(c.bundle)));await f.asOwner(()=>c.assertCurrent());assert.equal(f.refundRow().phase,"provider_observed");assert.equal(f.paidState().status,"paid");
});
test("applied capture rejects incomplete lifecycle, stale version and customer access",async t=>{
 const f=await refundCreditFixture(t);let op=await f.beginCredit();for(let i=0;i<3;i++){await assert.rejects(f.asOwner(()=>f.creditService.captureApplied(f.account,op.creditOperationId,op.version)),{code:"CREDIT_APPLIED_RESULT_REQUIRED"});op=i===0?await f.advanceCredit(op):i===1?await f.reviewCredit(op):await f.advanceCredit(op);}
 await assert.rejects(f.asOwner(()=>f.creditService.captureApplied(f.account,op.creditOperationId,op.version-1)),{code:"CREDIT_OPERATION_CHANGED"});await assert.rejects(f.asUser(()=>f.creditService.captureApplied(f.account,op.creditOperationId,op.version)),{code:"MERCHANDISE_MAPPING_OWNER_REQUIRED"});
});
for(const changed of ["credit receipt","refund receipt","order","mapping","owner"])test("applied capture blocks atomic caller write after "+changed+" changes",async t=>{
 const f=await fixture(t),c=await f.captureApplied(),before=f.raw.prepare("SELECT operation_token FROM merchandise_orders WHERE id=?").get(f.order.orderId).operation_token;
 if(changed==="credit receipt")f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.applied.creditOperationId+":"+f.applied.version);
 if(changed==="refund receipt")f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.refund.operationId+":"+f.refund.version);
 if(changed==="order")f.raw.prepare("UPDATE merchandise_orders SET operation_token='changed-source' WHERE id=?").run(f.order.orderId);
 if(changed==="mapping")await f.revokeMapping();
 if(changed==="owner")f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();
 await assert.rejects(f.asOwner(()=>c.assertCurrent()));await assert.rejects(f.creditDb.batch([...c.guardStatements,f.creditDb.prepare("UPDATE merchandise_orders SET operation_token='unsafe-accounting' WHERE id=?").bind(f.order.orderId)]));assert.equal(f.raw.prepare("SELECT operation_token FROM merchandise_orders WHERE id=?").get(f.order.orderId).operation_token,changed==="order"?"changed-source":before);
});
test("current parent re-observation invalidates old capture and fresh capture preserves immutable credit bundle",async t=>{
 const f=await fixture(t),old=await f.captureApplied();await f.advanceRefund(f.refund);await assert.rejects(f.asOwner(()=>old.assertCurrent()));const fresh=await f.captureApplied();assert.equal(fresh.bundleSha256,old.bundleSha256);assert.ok(fresh.refundVersion>old.refundVersion);
});
test("late failed refund status blocks accounting capture without erasing applied evidence",async t=>{
 const f=await fixture(t);f.refundControl.status="failed";await f.advanceRefund(f.refund);await assert.rejects(f.captureApplied(),{code:"CREDIT_SUCCEEDED_REFUND_REQUIRED"});assert.equal(f.creditRow().phase,"applied");assert.equal((await f.getCredit(f.applied.creditOperationId)).providerStatus,"failed");
});
