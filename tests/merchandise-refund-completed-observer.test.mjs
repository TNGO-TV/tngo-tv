import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {refundFinalizedFixture} from "./support/merchandise-refund-finalized-fixture.mjs";
async function fixture(t){
 const f=await refundFinalizedFixture(t);await f.finalize();
 const {createMerchandiseRefundCompletedObserver}=await load("lib/server/merchandise-refund-completed-observer.ts",f.deps);
 const control={reads:0,status:"succeeded",disputed:false,fail:false,hook:null,patch:null,batches:0,lose:0,omit:false,omitOrder:false};
 const db={prepare:f.db.prepare,batch:async statements=>{
  const write=statements.some(s=>s.sql.startsWith("UPDATE merchandise_refund_operations SET version=?")&&s.sql.includes("provider_status=?"));
  if(write)control.batches++;
  if(control.omit)statements=statements.filter(s=>!(s.sql.startsWith("INSERT INTO outbox_events")&&s.args.includes("tngo.odoo.merchandise.refund.provider.inactive")));
  if(control.omitOrder)statements=statements.filter(s=>!s.sql.startsWith("INSERT INTO merchandise_order_events"));
  const result=await f.db.batch(statements);if(write&&control.lose===control.batches)throw Error("lost local acknowledgement");return result;
 }};
 const provider={read:async bundle=>{
  control.reads++;await control.hook?.();if(control.fail)throw Error("private provider failure");
  const hash=v=>f.deps.sha256Hex(f.deps.creatorPostingCanonical(v)),inputSha256=await hash(bundle),providerSha256="a".repeat(64);
  const result={refundId:bundle.result.refundId,status:control.status,disputed:control.disputed,amountRefundedMinor:JSON.parse(f.paidState().settlement_json).refundedMinor,requestSha256:bundle.request.refund.requestSha256,mode:"test",evidence:{schemaVersion:1,inputSha256,providerSha256,sourceFingerprint:await hash({schemaVersion:1,inputSha256,providerSha256}),observedAt:new Date(f.control.now).toISOString()}};
  control.patch?.(result);return result;
 }};
 const service=createMerchandiseRefundCompletedObserver({db,history:f.history,provider,now:()=>f.control.now});
 return {...f,observationControl:control,observer:service,observe:(id=f.refund.operationId,version=f.refundRow().version)=>f.asOwner(()=>service.observe(f.account,id,version))};
}
test("completed late failure retains accounting and last native state, with paired provider proof",async t=>{
 const f=await fixture(t),before=f.paidState(),nativeCalls=f.creditControl.applies;f.observationControl.status="failed";
 const result=await f.observe();assert.equal(result.phase,"accounting_verified");assert.equal(result.providerStatus,"failed");assert.equal(result.pending,false);
 const c=await f.capture();assert.equal(c.latestObservation.nativeState,"done");assert.equal(c.bundle.approvedRefund.result.status,"succeeded");assert.deepEqual(f.paidState(),before);assert.equal((await f.finalize()).held,true);assert.equal(f.creditControl.applies,nativeCalls);
 const proof=f.raw.prepare("SELECT payload_json FROM audit_events WHERE entity_type='merchandise_refund_provider_observation'").get();assert.equal(JSON.parse(proof.payload_json).lastNativeStateRetained,true);
 await assert.rejects(f.next(100),{code:"REFUND_COMPLETED_HISTORY_HELD"});
});
test("old completed refund remains observable after sequential partial and full refunds",async t=>{
 const f=await fixture(t);const second=await f.next(100);await second.finalize();const gross=JSON.parse(f.paidState().settlement_json).grossMinor,third=await f.next(gross-223);await third.finalize();
 f.observationControl.status="failed";assert.equal((await f.observe()).providerStatus,"failed");assert.equal((await f.capture()).settlement.refundedMinor,gross);assert.equal((await second.finalize()).held,true);assert.equal((await third.finalize()).held,true);
});
test("provider dispute writes one current order receipt and remains held after later clear provider flag",async t=>{
 const f=await fixture(t),before=f.paidState();f.observationControl.disputed=true;await f.observe();
 const c=await f.capture();assert.equal(c.settlement.disputed,true);assert.equal(c.orderVersion,before.version+1);assert.equal(c.settlement.refundedMinor,123);assert.equal((await f.finalize()).held,true);
 f.observationControl.disputed=false;await f.observe();assert.equal((await f.capture()).settlement.disputed,true);assert.equal(f.paidState().version,c.orderVersion);
});
test("uncertain GET retains a lease; active retry is blocked and explicit expired recovery reads same refund",async t=>{
 const f=await fixture(t);f.observationControl.fail=true;await assert.rejects(f.observe(),{code:"REFUND_PROVIDER_OBSERVATION_UNKNOWN"});
 assert.equal((await f.capture()).pending,true);assert.equal((await f.finalize()).held,true);await assert.rejects(f.observe(),{code:"REFUND_OPERATION_IN_PROGRESS"});assert.equal(f.observationControl.reads,1);
 f.expire();f.observationControl.fail=false;assert.equal((await f.observe()).pending,false);assert.equal(f.observationControl.reads,2);
});
test("changed owner mapping during GET cannot save the result",async t=>{
 const f=await fixture(t);f.observationControl.hook=()=>f.revokeMapping();await assert.rejects(f.observe());assert.notEqual(f.refundRow().lease_token,null);assert.equal(f.refundRow().provider_status,"succeeded");
});
test("missing provider receipt rolls final observation back and preserves pending lease",async t=>{
 const f=await fixture(t);f.observationControl.omit=true;f.observationControl.status="failed";await assert.rejects(f.observe());assert.notEqual(f.refundRow().lease_token,null);assert.equal(f.refundRow().provider_status,"succeeded");assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='merchandise_refund_provider_observation'").get().n,0);
});
for(const lose of [1,2])test("lost journal acknowledgement "+lose+" recovers exact receipt without another GET",async t=>{
 const f=await fixture(t);f.observationControl.lose=lose;const result=await f.observe();assert.equal(result.pending,false);assert.equal(f.observationControl.reads,1);
});
test("concurrent observation acquires only one lease and dispatches one GET sequence",async t=>{
 const f=await fixture(t),version=f.refundRow().version,results=await Promise.allSettled([f.observe(undefined,version),f.observe(undefined,version)]);
 assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal(f.observationControl.reads,1);
});
test("missing completion pair blocks provider reads",async t=>{
 const f=await fixture(t);f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(f.applied.creditOperationId+":accounting");await assert.rejects(f.observe());assert.equal(f.observationControl.reads,0);
});
test("customer cannot observe another account's completed refund",async t=>{
 const f=await fixture(t);await assert.rejects(f.asUser(()=>f.observer.observe(f.account,f.refund.operationId,f.refundRow().version)));assert.equal(f.observationControl.reads,0);
});
test("unbound provider proof keeps the lease and cannot change customer accounting",async t=>{
 const f=await fixture(t),before=f.paidState();f.observationControl.patch=r=>r.evidence.inputSha256="c".repeat(64);await assert.rejects(f.observe(),{code:"REFUND_PROVIDER_RESULT_UNVERIFIED"});assert.notEqual(f.refundRow().lease_token,null);assert.deepEqual(f.paidState(),before);
});

test("missing disputed order receipt atomically rolls result and customer hold change back",async t=>{
 const f=await fixture(t),before=f.paidState();f.observationControl.disputed=true;f.observationControl.status="failed";f.observationControl.omitOrder=true;
 await assert.rejects(f.observe());assert.deepEqual(f.paidState(),before);assert.equal(f.refundRow().provider_status,"succeeded");assert.notEqual(f.refundRow().lease_token,null);assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='merchandise_refund_provider_observation'").get().n,0);
});
