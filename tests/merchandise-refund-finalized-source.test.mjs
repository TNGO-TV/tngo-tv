import test from "node:test";
import assert from "node:assert/strict";
import {refundFinalizedFixture} from "./support/merchandise-refund-finalized-fixture.mjs";
test("actual completed capture validates accounting receipt and preserves unresolved version pin",async t=>{
 const f=await refundFinalizedFixture(t);await assert.rejects(f.capture(),{code:"REFUND_FINALIZED_SOURCE_INVALID"});const done=await f.finalize(),c=await f.capture();assert.equal(done.refundedMinor,123);assert.equal(c.latestObservation.status,"succeeded");assert.equal(c.bundle.approvedRefund.result.status,"succeeded");assert.equal(c.completionReceipt.record.evidence.totalMinor,123);await f.asOwner(()=>c.assertCurrent());assert.deepEqual(await f.finalize(),done);assert.equal(f.historyControl.verifications,1);await assert.rejects(f.asOwner(()=>f.refundService.captureCredit(f.account,f.refund.operationId)));await assert.rejects(f.asOwner(()=>f.creditService.captureApplied(f.account,f.applied.creditOperationId)));
});
test("completed refund late failure stays visible with original approved success retained",async t=>{
 const f=await refundFinalizedFixture(t);await f.finalize();const before=await f.capture();await f.lateStatus(f,"failed");await assert.rejects(f.asOwner(()=>before.assertCurrent()));const c=await f.capture();assert.equal(c.latestObservation.status,"failed");assert.equal(c.bundle.approvedRefund.result.status,"succeeded");assert.equal(c.bundleSha256,before.bundleSha256);assert.equal(c.completionReceipt.payloadSha256,before.completionReceipt.payloadSha256);const replay=await f.finalize();assert.equal(replay.held,true);assert.equal(replay.providerStatus,"failed");assert.equal(f.historyControl.verifications,1);
});
test("two partial refunds then full remainder use actual history and replay earlier completion",async t=>{
 const f=await refundFinalizedFixture(t);await f.finalize();const second=await f.next(100);await second.finalize();const gross=JSON.parse(f.paidState().settlement_json).grossMinor,third=await f.next(gross-223);const done=await third.finalize();assert.equal(done.status,"refunded");assert.equal(done.refundedMinor,gross);assert.equal((await f.capture()).orderVersion,done.orderVersion);assert.equal((await second.capture()).settlement.refundedMinor,gross);assert.equal((await third.capture()).completionReceipt.record.priorReceipts.length,2);assert.equal((await f.finalize()).refundedMinor,123);assert.equal(f.historyControl.verifications,3);
});
for(const changed of ["completion pair","historical refund pair","current refund pair","credit pair","original order receipt","current order receipt","payment pair","mapping","owner","order basket"])test("completed capture rejects "+changed+" loss",async t=>{
 const f=await refundFinalizedFixture(t);await f.finalize();const c=await f.capture(),record=c.completionReceipt.record;
 if(changed==="completion pair")f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.applied.creditOperationId+":accounting");
 if(changed==="historical refund pair")f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.refund.operationId+":"+f.creditRow().source_refund_version);
 if(changed==="current refund pair")f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.refund.operationId+":"+f.refundRow().version);
 if(changed==="credit pair")f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.applied.creditOperationId+":"+f.applied.version);
 if(changed==="original order receipt")f.raw.prepare("DELETE FROM merchandise_order_events WHERE order_id=? AND order_version=?").run(f.order.orderId,record.orderBefore.version);
 if(changed==="current order receipt")f.raw.prepare("DELETE FROM merchandise_order_events WHERE id=?").run(record.orderReceipt.id);
 if(changed==="payment pair"){const p=f.raw.prepare("SELECT * FROM merchandise_payment_operations").get();f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(p.id+":"+p.version);}
 if(changed==="mapping")await f.revokeMapping();
 if(changed==="owner")f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();
 if(changed==="order basket")f.raw.prepare("UPDATE merchandise_orders SET basket_json='[]' WHERE id=?").run(f.order.orderId);
 await assert.rejects(f.capture());await assert.rejects(f.asOwner(()=>c.assertCurrent()));await assert.rejects(f.historyDb.batch([...c.guardStatements,f.historyDb.prepare("UPDATE merchandise_orders SET operation_token='unsafe' WHERE id=?").bind(f.order.orderId)]));assert.notEqual(f.raw.prepare("SELECT operation_token FROM merchandise_orders WHERE id=?").get(f.order.orderId).operation_token,"unsafe");
});
test("stale versions and customer access reject historical disclosure",async t=>{const f=await refundFinalizedFixture(t);await f.finalize();for(const key of ["expectedCreditVersion","expectedRefundVersion","expectedOrderVersion"])await assert.rejects(f.capture({[key]:1}),{code:"REFUND_FINALIZED_VERSION_CHANGED"});await assert.rejects(f.asUser(()=>f.history.capture(f.account,f.applied.creditOperationId)));});
test("latest failed prior blocks another finalization while original receipt remains available",async t=>{const f=await refundFinalizedFixture(t);await f.finalize();const second=await f.next(100);await f.lateStatus(f,"failed");await assert.rejects(second.finalize(),{code:"REFUND_COMPLETED_HISTORY_HELD"});assert.equal(second.refundRow().phase,"provider_observed");assert.equal((await f.capture()).latestObservation.status,"failed");});
test("prior completion pair deleted just before atomic second finalization rolls back",async t=>{const f=await refundFinalizedFixture(t);await f.finalize();const second=await f.next(100),before=f.paidState();f.historyControl.beforeCommit=()=>f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.applied.creditOperationId+":accounting");await assert.rejects(second.finalize());assert.equal(f.paidState().version,before.version);assert.equal(second.refundRow().phase,"provider_observed");});
test("lost finalization acknowledgement recovers through actual completed capture",async t=>{const f=await refundFinalizedFixture(t);f.historyControl.loseCommit=true;assert.equal((await f.finalize()).accountingVerified,true);assert.equal(f.historyControl.verifications,1);});

test("re-observed succeeded parent before finalization uses exact completion-era result",async t=>{const f=await refundFinalizedFixture(t);f.refundControl.resultPatch={nativeState:"pending"};await f.advanceRefund(f.refund);await f.finalize();const c=await f.capture();assert.equal(c.bundle.approvedRefund.result.nativeState,"pending");assert.ok(c.refundVersion>f.refund.version);});
test("recorded dispute remains readable without enabling another refund",async t=>{
 const f=await refundFinalizedFixture(t);await f.finalize();const row=f.raw.prepare("SELECT * FROM merchandise_orders WHERE id=?").get(f.order.orderId),settlement={...JSON.parse(row.settlement_json),disputed:true};row.version++;row.settlement_json=JSON.stringify(settlement);const payload=JSON.stringify({status:row.status,native:row.native_json,checkout:null,settlement:row.settlement_json}),hash=await f.deps.sha256Hex(payload);
 f.raw.prepare("UPDATE merchandise_orders SET version=?,settlement_json=? WHERE id=?").run(row.version,row.settlement_json,row.id);f.raw.prepare("INSERT INTO merchandise_order_events(id,organization_id,order_id,account_user_id,action,order_version,receipt_sha256,payload_json,created_at) VALUES(?,'org_tngo',?,?,?,?,?,?,?)").run("dispute-observation",row.id,f.account,row.status,row.version,hash,payload,row.updated_at);
 assert.equal((await f.capture()).settlement.disputed,true);assert.equal((await f.finalize()).held,true);await assert.rejects(f.next(100));
});
for(const damage of ["evidence input","bundle amount","order basket","parent source","prior hash"])test("rehashed completion cannot substitute "+damage+" economic evidence",async t=>{
 const f=await refundFinalizedFixture(t);await f.finalize();const c=await f.capture(),record=structuredClone(c.completionReceipt.record);
 if(damage==="evidence input")record.evidence.inputSha256="c".repeat(64);
 if(damage==="bundle amount")record.bundle.request.refund.expected.amountMinor++;
 if(damage==="order basket")record.orderAfter.basket_json="[]";
 if(damage==="parent source")record.refundAfter.source_sha256="e".repeat(64);
 if(damage==="prior hash")record.priorReceipts=[{creditOperationId:"merch_credit_"+"a".repeat(64),payloadSha256:"b".repeat(64)}];
 const payload=f.deps.creatorPostingCanonical(record),hash=await f.deps.sha256Hex(payload);
 // Inject a corrupted read at the private receipt boundary; append-only audit
 // triggers stay enabled and all actual database evidence remains unchanged.
 const db={batch:f.historyDb.batch,prepare:sql=>{const wrap=statement=>({...statement,bind:(...args)=>wrap(statement.bind(...args)),first:async()=>{const value=await statement.first();return sql.startsWith("SELECT a.payload_json AS payload,a.request_id AS hash,a.actor_email AS actor")?{...value,payload,hash}:value;},all:()=>statement.all(),run:()=>statement.run()});return wrap(f.historyDb.prepare(sql));}};
 const history=f.deps.createMerchandiseRefundFinalizedSource({db,refunds:f.refundService}),code=damage==="evidence input"?"REFUND_FINALIZED_EVIDENCE_INVALID":damage==="order basket"||damage==="parent source"?"REFUND_FINALIZED_ECONOMIC_SOURCE_CHANGED":damage==="prior hash"?"REFUND_FINALIZED_HISTORY_CHANGED":"REFUND_FINALIZED_SOURCE_INVALID";
 await assert.rejects(f.asOwner(()=>history.capture(f.account,f.applied.creditOperationId)),{code});
});

test("paired completed observation lease permits recovery reads but blocks another finalization",async t=>{
 const f=await refundFinalizedFixture(t);await f.finalize();const second=await f.next(100),row=f.refundRow();f.raw.prepare("UPDATE merchandise_refund_operations SET version=version+1,lease_token='00000000-0000-4000-8000-000000000001',lease_until=? WHERE id=?").run(f.control.now+120000,row.id);await f.journal(f.refundRow(),"refund");const c=await f.capture();assert.equal(c.pending,true);assert.equal((await f.finalize()).held,true);assert.equal(c.leaseUntil,f.control.now+120000);await assert.rejects(second.finalize(),{code:"REFUND_COMPLETED_HISTORY_HELD"});f.expire();assert.equal((await f.capture()).pending,true);await assert.rejects(second.finalize(),{code:"REFUND_COMPLETED_HISTORY_HELD"});
});

test("customer reads and refresh keep confirmed amounts while completed observations are failed or pending",async t=>{
 for(const kind of ["failed","lease"])await t.test(kind,async t=>{
  const f=await refundFinalizedFixture(t);await f.finalize();
  if(kind==="failed")await f.lateStatus(f,"failed");
  else{const row=f.refundRow();f.raw.prepare("UPDATE merchandise_refund_operations SET version=version+1,lease_token='00000000-0000-4000-8000-000000000001',lease_until=? WHERE id=?").run(f.control.now+120000,row.id);await f.journal(f.refundRow(),"refund");}
  const api=f.api.createMerchandiseCommerce({db:f.db,gateway:{...f.gateway,settlement:async()=>{throw Error("Held refresh must not read new evidence");}},resolve:async()=>[]});
  const order=await f.asUser(()=>api.getOrder(f.account,f.order.orderId));
  assert.equal(order.refundPending,true);assert.equal(order.refund.amountMinor,123);assert.deepEqual(await f.asUser(()=>api.refresh(f.account,f.order.orderId,{accountScope:order.accountScope,expectedVersion:order.version})),order);
 });
});
