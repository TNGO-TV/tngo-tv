import test from "node:test";
import assert from "node:assert/strict";
import {refundOperationFixture} from "./support/merchandise-refund-operation-fixture.mjs";
test("owner review freezes sole invoice and native request before committed claim and processing",async t=>{
 const f=await refundOperationFixture(t);let op=await f.beginRefund();assert.equal(op.phase,"reviewed");assert.equal(f.refundControl.claims,0);assert.equal(JSON.parse(f.refundRow().review_json).invoiceId,901);
 const original=f.refundRow().request_json;op=await f.advanceRefund(op);assert.equal(op.phase,"native_claimed");assert.equal(f.refundControl.processes,0);op=await f.advanceRefund(op);assert.equal(op.phase,"provider_observed");assert.equal(op.providerStatus,"succeeded");assert.equal(f.refundRow().request_json,original);assert.equal(f.refundRow().credit_note_id,null);
 assert.equal(f.refundControl.children,1);assert.equal(f.refundControl.refunds,1);assert.equal(f.refundControl.reads,1);assert.equal(f.paidState().status,"paid");assert.doesNotMatch(f.durableRefund(),/client_secret|sk_test_secret/);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='merchandise_refund_operation'").get().n,5);
});
test("duplicate owner review returns retained intent without rebuilding source; changed review and second key reject",async t=>{
 const f=await refundOperationFixture(t),op=await f.beginRefund();assert.deepEqual(await f.beginRefund(),op);assert.equal(f.refundControl.reads,1);
 for(const patch of [{amountMinor:124},{reason:"Changed reason"}])await assert.rejects(f.beginRefund(patch),{code:"REFUND_REVIEW_CHANGED"});
 await assert.rejects(f.beginRefund({requestId:"refund-review-002"}),{code:"REFUND_ORDER_HAS_UNRESOLVED_OPERATION"});assert.equal(f.refundControl.reads,1);
});
test("customer, client-native selector and stale paid order cannot create owner refunds",async t=>{
 const f=await refundOperationFixture(t);await assert.rejects(f.asUser(()=>f.refundService.begin(f.account,f.refundInput)),{code:"MERCHANDISE_MAPPING_OWNER_REQUIRED"});
 for(const patch of [{invoiceId:901},{accountUserId:f.account},{amountMinor:true},{reason:""},{requestId:"short"},{expectedOrderVersion:f.refundInput.expectedOrderVersion-1}])await assert.rejects(f.beginRefund(patch));
 assert.equal(f.refundRow(),undefined);assert.equal(f.refundControl.reads,0);
});
for(const phase of ["claim","process"])test("unknown "+phase+" retries retained request and child only after lease expiry",async t=>{
 const f=await refundOperationFixture(t);let op=await f.beginRefund();if(phase==="process")op=await f.advanceRefund(op);f.refundControl.lose=phase;
 await assert.rejects(f.advanceRefund(op),{code:"REFUND_NATIVE_OUTCOME_UNKNOWN"});op=await f.getRefund(op.operationId);assert.equal(op.pending,true);assert.equal(op.retryAvailable,false);
 await assert.rejects(f.advanceRefund(op),{code:"REFUND_OPERATION_IN_PROGRESS"});f.expire();op=await f.getRefund(op.operationId);assert.equal(op.pending,true);assert.equal(op.retryAvailable,true);op=await f.advanceRefund(op);assert.equal(op.pending,false);assert.equal(f.refundControl.children,1);assert.equal(f.refundControl.reads,1);assert.equal(f.refundControl.refunds,phase==="process"?1:0);assert.doesNotMatch(f.durableRefund(),/sk_test_secret/);
});
test("lost local commit acknowledgement recovers exact durable receipt",async t=>{
 const f=await refundOperationFixture(t);f.refundControl.loseWrite=true;let op=await f.beginRefund();f.refundControl.loseWrite=true;op=await f.advanceRefund(op);assert.equal(op.phase,"native_claimed");assert.equal(f.refundControl.children,1);
});
test("missing outbox pair rolls back review and never dispatches a claim",async t=>{
 const f=await refundOperationFixture(t);f.control.skipOutbox=true;await assert.rejects(f.beginRefund());assert.equal(f.refundRow(),undefined);assert.equal(f.refundControl.claims,0);
});
test("missing latest receipt rejects subsequent use",async t=>{
 const f=await refundOperationFixture(t),op=await f.beginRefund();f.raw.prepare("DELETE FROM outbox_events WHERE aggregate_type='merchandise_refund_operation'").run();await assert.rejects(f.getRefund(op.operationId),{code:"REFUND_OPERATION_RECEIPT_INVALID"});await assert.rejects(f.advanceRefund(op));assert.equal(f.refundControl.claims,0);
});
test("simultaneous advances allow one committed claimant",async t=>{
 const f=await refundOperationFixture(t),op=await f.beginRefund(),results=await Promise.allSettled([f.advanceRefund(op),f.advanceRefund(op)]);assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal(f.refundControl.claims,1);assert.equal(f.refundControl.children,1);
});
test("simultaneous same-key begin converges and different-key begin retains one unresolved intent",async t=>{
 const f=await refundOperationFixture(t),results=await Promise.all([f.beginRefund(),f.beginRefund()]);assert.equal(results[0].operationId,results[1].operationId);assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_refund_operations").get().n,1);
 const g=await refundOperationFixture(t),out=await Promise.allSettled([g.beginRefund(),g.beginRefund({requestId:"refund-review-002"})]);assert.equal(out.filter(r=>r.status==="fulfilled").length,1);assert.equal(g.raw.prepare("SELECT count(*) n FROM merchandise_refund_operations").get().n,1);
});
for(const status of ["pending","requires_action","failed","canceled"])test("provider "+status+" retains unresolved order and original key",async t=>{
 const f=await refundOperationFixture(t);let op=await f.advanceRefund(await f.beginRefund());f.refundControl.status=status;op=await f.advanceRefund(op);assert.equal(op.providerStatus,status);assert.equal(op.phase,"provider_observed");await assert.rejects(f.beginRefund({requestId:"new-review-002"}),{code:"REFUND_ORDER_HAS_UNRESOLVED_OPERATION"});assert.equal(f.paidState().status,"paid");
});
test("succeeded refund may record a late failed observation without replacing ID",async t=>{
 const f=await refundOperationFixture(t);let op=await f.advanceRefund(await f.advanceRefund(await f.beginRefund()));f.refundControl.status="failed";op=await f.advanceRefund(op);assert.equal(op.providerStatus,"failed");assert.equal(f.refundRow().provider_refund_id,"re_refundFixture");assert.equal(f.refundControl.refunds,1);
});
for(const phase of ["claim","process"])test("foreign "+phase+" response retains uncertainty and never changes accepted identity",async t=>{
 const f=await refundOperationFixture(t);let op=await f.beginRefund();if(phase==="process")op=await f.advanceRefund(op);f.refundControl.resultPatch={refundTransactionId:999};if(phase==="claim")f.refundControl.resultPatch={parentTransactionId:999};await assert.rejects(f.advanceRefund(op),{code:"REFUND_NATIVE_RESULT_UNVERIFIED"});assert.equal(f.refundRow().phase,phase==="claim"?"reviewed":"native_claimed");assert.ok(f.refundRow().lease_token);
});
for(const stage of ["read","claim","process"])test("mapping revocation during "+stage+" prevents retained result disclosure",async t=>{
 const f=await refundOperationFixture(t);let op;if(stage!=="read")op=await f.beginRefund();if(stage==="process")op=await f.advanceRefund(op);
 f.refundControl.hook=async kind=>{if(kind===stage)await f.revokeMapping();};await assert.rejects(stage==="read"?f.beginRefund():f.advanceRefund(op));if(stage==="read")assert.equal(f.refundRow(),undefined);else assert.ok(f.refundRow().lease_token);
});
test("mapping replacement and paid order drift stop dispatch",async t=>{
 for(const kind of ["mapping","order"]){const f=await refundOperationFixture(t),op=await f.beginRefund();if(kind==="mapping")await f.replaceMapping();else f.raw.prepare("UPDATE merchandise_orders SET operation_token='changed' WHERE id=?").run(f.order.orderId);await assert.rejects(f.advanceRefund(op));assert.equal(f.refundControl.claims,0);}
});
test("revocation immediately before atomic lease rolls back and prevents dispatch",async t=>{
 const f=await refundOperationFixture(t),op=await f.beginRefund();f.refundControl.beforeWrite=async()=>{f.refundControl.beforeWrite=null;await f.revokeMapping();};await assert.rejects(f.advanceRefund(op));assert.equal(f.refundRow().version,1);assert.equal(f.refundControl.claims,0);
});
test("revocation after committed lease suppresses native dispatch",async t=>{
 const f=await refundOperationFixture(t),op=await f.beginRefund();f.refundControl.afterWrite=async()=>{f.refundControl.afterWrite=null;await f.revokeMapping();};await assert.rejects(f.advanceRefund(op));assert.equal(f.refundRow().version,2);assert.equal(f.refundControl.claims,0);
});
test("another active authorized owner may recover while original review actor remains immutable",async t=>{
 const f=await refundOperationFixture(t),op=await f.beginRefund(),other={provider:"clerk",accountUserId:"clerk:user_recovery",email:"recovery@fixture.test"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('refund_recovery_owner','org_tngo',?,'owner','active')").run(other.email);
 const r=await f.deps.withCustomerContext({user:other,clerkSessionPresent:true,canUseOwnerMembership:true},()=>f.refundService.advance(f.account,op.operationId,op.version));assert.equal(r.phase,"native_claimed");assert.equal(f.refundRow().reviewed_by_email,f.owner.email);assert.equal(f.refundRow().updated_by_email,other.email);
});
test("owner suspension during source read prevents review commit",async t=>{
 const f=await refundOperationFixture(t);f.refundControl.hook=async kind=>{if(kind==="read")f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();};await assert.rejects(f.beginRefund());assert.equal(f.refundRow(),undefined);
});

test("expired lease allows one replacement attempt while stale in-flight result cannot overwrite it",async t=>{
 const f=await refundOperationFixture(t),op=await f.beginRefund();let release,entered;const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r);let calls=0;
 f.refundControl.hook=async kind=>{if(kind==="claim"&&++calls===1){entered();await gate;}};
 const first=f.advanceRefund(op);await ready;f.expire();const second=await f.advanceRefund(await f.getRefund(op.operationId));release();await assert.rejects(first);assert.equal(second.phase,"native_claimed");assert.equal(f.refundRow().version,second.version);assert.equal(f.refundControl.children,1);
});
test("pending provider observation may become succeeded without rebuilding reviewed source",async t=>{
 const f=await refundOperationFixture(t);f.refundControl.status="pending";let op=await f.advanceRefund(await f.advanceRefund(await f.beginRefund()));f.refundControl.status="succeeded";op=await f.advanceRefund(op);assert.equal(op.providerStatus,"succeeded");assert.equal(f.refundControl.reads,1);assert.equal(f.refundControl.refunds,1);
});
test("known provider ID substitution cannot replace the retained refund",async t=>{
 const f=await refundOperationFixture(t);const op=await f.advanceRefund(await f.advanceRefund(await f.beginRefund()));f.refundControl.resultPatch={refundId:"re_foreign"};await assert.rejects(f.advanceRefund(op),{code:"REFUND_NATIVE_RESULT_UNVERIFIED"});assert.equal(f.refundRow().provider_refund_id,"re_refundFixture");assert.ok(f.refundRow().lease_token);
});
test("lost final receipt acknowledgement preserves one provider observation",async t=>{
 const f=await refundOperationFixture(t);const op=await f.advanceRefund(await f.beginRefund());f.refundControl.hook=async kind=>{if(kind==="process")f.refundControl.loseWrite=true;};const saved=await f.advanceRefund(op);assert.equal(saved.providerStatus,"succeeded");assert.equal(f.refundControl.processes,1);
});
test("revocation after committed provider result suppresses response while retaining exact observation",async t=>{
 const f=await refundOperationFixture(t);const op=await f.advanceRefund(await f.beginRefund());f.refundControl.hook=async kind=>{if(kind==="process")f.refundControl.afterWrite=async()=>{f.refundControl.afterWrite=null;await f.revokeMapping();};};await assert.rejects(f.advanceRefund(op));assert.equal(f.refundRow().provider_status,"succeeded");assert.equal(f.refundRow().lease_token,null);
});
test("native source evidence for different input cannot be frozen",async t=>{
 const f=await refundOperationFixture(t),read=f.refundAdapters.readSource;
 const service=f.deps.createMerchandiseRefundOperations({db:f.db,adapters:{...f.refundAdapters,readSource:async input=>{const built=await read(input);built.evidence.sourceSha256="f".repeat(64);return built;}}});
 await assert.rejects(f.asOwner(()=>service.begin(f.account,f.refundInput)),{code:"REFUND_SOURCE_RESULT_UNVERIFIED"});assert.equal(f.refundRow(),undefined);
});

test("adapter result mutation during guarded persistence cannot rewrite validated refund identity",async t=>{
 const f=await refundOperationFixture(t);let returned=null;
 const db={prepare:f.db.prepare,batch:async statements=>{if(returned)returned.refundId="re_mutated";return f.db.batch(statements);}};
 const service=f.deps.createMerchandiseRefundOperations({db,adapters:{...f.refundAdapters,process:async(...args)=>{returned=await f.refundAdapters.process(...args);return returned;}}});
 let op=await f.asOwner(()=>service.begin(f.account,f.refundInput));op=await f.asOwner(()=>service.advance(f.account,op.operationId,op.version));op=await f.asOwner(()=>service.advance(f.account,op.operationId,op.version));assert.equal(op.providerStatus,"succeeded");assert.equal(f.refundRow().provider_refund_id,"re_refundFixture");assert.equal(returned.refundId,"re_mutated");
});

test("previous paired receipt removed just before lease blocks native dispatch atomically",async t=>{
 const f=await refundOperationFixture(t),op=await f.beginRefund();f.refundControl.beforeWrite=async()=>{f.refundControl.beforeWrite=null;f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(op.operationId+":"+op.version);};
 await assert.rejects(f.advanceRefund(op),{code:"REFUND_OPERATION_RECEIPT_INVALID"});assert.equal(f.refundRow().version,op.version);assert.equal(f.refundRow().lease_token,null);assert.equal(f.refundControl.claims,0);
});
test("leased receipt removed before native result save prevents a new journal version",async t=>{
 const f=await refundOperationFixture(t),op=await f.beginRefund();f.refundControl.hook=async kind=>{if(kind==="claim")f.refundControl.beforeWrite=async()=>{f.refundControl.beforeWrite=null;const row=f.refundRow();f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(row.id+":"+row.version);};};
 await assert.rejects(f.advanceRefund(op),{code:"REFUND_OPERATION_RECEIPT_INVALID"});assert.equal(f.refundRow().version,op.version+1);assert.equal(f.refundRow().phase,"reviewed");assert.ok(f.refundRow().lease_token);assert.equal(f.refundControl.claims,1);assert.equal(f.refundControl.processes,0);
});
