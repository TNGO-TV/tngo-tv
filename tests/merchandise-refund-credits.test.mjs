import test from "node:test";
import assert from "node:assert/strict";
import {refundCreditFixture} from "./support/merchandise-refund-credit-fixture.mjs";
test("preview provides opaque allocation choices without claiming or persisting a credit",async t=>{
 const f=await refundCreditFixture(t),p=await f.previewCredit();assert.match(p.preview.lines[0].lineKey,/^credit_line_[a-f0-9]{64}$/);assert.equal(p.preview.refundAmountMinor,123);assert.equal(p.preview.requiresDraftReview,true);assert.equal(f.creditRow(),undefined);assert.equal(f.creditControl.claims,0);assert.doesNotMatch(JSON.stringify(p),/paymentId|invoiceId|transactionId/);
});
test("credit lifecycle retains request, commits draft, requires explicit snapshot review, then applies without closing accounting",async t=>{
 const f=await refundCreditFixture(t);let op=await f.beginCredit();assert.equal(op.phase,"request_retained");assert.equal(f.creditControl.claims,0);const original=f.creditRow().request_json;
 op=await f.advanceCredit(op);assert.equal(op.phase,"draft_claimed");assert.equal(op.requiresDraftReview,true);await assert.rejects(f.advanceCredit(op),{code:"CREDIT_DRAFT_REVIEW_REQUIRED"});assert.equal(f.creditControl.applies,0);
 op=await f.reviewCredit(op);assert.equal(op.phase,"review_approved");assert.equal(f.creditControl.applies,0);op=await f.advanceCredit(op);assert.equal(op.phase,"applied");assert.equal(f.creditControl.credits,1);assert.equal(f.creditControl.applications,1);assert.equal(f.creditRow().request_json,original);assert.equal(f.refundRow().phase,"provider_observed");assert.equal(f.refundRow().credit_note_id,null);assert.equal(f.paidState().status,"paid");assert.deepEqual(await f.advanceCredit(op),op);
});
test("retained credit replay does not rebuild preview or allocation after native claim",async t=>{
 const f=await refundCreditFixture(t),first=await f.beginCredit(),claimed=await f.advanceCredit(first);assert.deepEqual(await f.beginCredit(),claimed);assert.equal(f.creditControl.prepares,1);await assert.rejects(f.previewCredit(),{code:"CREDIT_OPERATION_ALREADY_RETAINED"});
 for(const patch of [{requestId:"different-credit-002"},{reason:"Changed allocation reason"},{allocation:{...f.creditInput.allocation,lines:[{...f.creditInput.allocation.lines[0],unitPriceMinor:1}]}}])await assert.rejects(f.beginCredit(patch),{code:"CREDIT_REVIEW_CHANGED"});
});
test("customer or foreign target cannot access owner credit flow",async t=>{
 const f=await refundCreditFixture(t),op=await f.beginCredit();for(const action of [()=>f.creditService.preview(f.account,f.refund.operationId,f.refund.version),()=>f.creditService.begin(f.account,f.refund.operationId,f.refund.version,f.creditInput),()=>f.creditService.get(f.account,op.creditOperationId),()=>f.creditService.advance(f.account,op.creditOperationId,op.version)])await assert.rejects(f.asUser(action),{code:"MERCHANDISE_MAPPING_OWNER_REQUIRED"});
 await assert.rejects(f.asOwner(()=>f.creditService.get("clerk:user_other",op.creditOperationId)));assert.equal(f.creditControl.claims,0);
});
for(const patch of [{invoiceId:901},{reason:""},{requestId:"short"},{allocation:{reviewed:true}},{allocation:{sourceFingerprint:"a".repeat(64),date:"2026-02-30",lines:[],reviewed:true}}])test("invalid credit allocation review rejects before native source prepare "+Object.keys(patch)[0],async t=>{
 const f=await refundCreditFixture(t);await assert.rejects(f.beginCredit(patch));assert.equal(f.creditControl.prepares,0);assert.equal(f.creditRow(),undefined);
});
for(const status of ["pending","requires_action","failed","canceled"])test("provider "+status+" blocks credit preview and request",async t=>{
 const f=await refundCreditFixture(t);f.refundControl.status=status;const current=await f.advanceRefund(f.refund);await assert.rejects(f.asOwner(()=>f.creditService.preview(f.account,current.operationId,current.version)),{code:"CREDIT_SUCCEEDED_REFUND_REQUIRED"});await assert.rejects(f.asOwner(()=>f.creditService.begin(f.account,current.operationId,current.version,f.creditInput)),{code:"CREDIT_SUCCEEDED_REFUND_REQUIRED"});assert.equal(f.creditControl.prepares,0);
});
test("draft approval rejects stale hash, false review, caller credit selector and conflicting review replay",async t=>{
 const f=await refundCreditFixture(t),op=await f.advanceCredit(await f.beginCredit());for(const patch of [{snapshotSha256:"f".repeat(64)},{reviewed:false},{creditId:1001}])await assert.rejects(f.reviewCredit(op,patch));assert.equal(f.creditControl.applies,0);const approved=await f.reviewCredit(op);assert.deepEqual(await f.reviewCredit(op),approved);await assert.rejects(f.reviewCredit(op,{reason:"Different approval"}),{code:"CREDIT_DRAFT_REVIEW_CHANGED"});
});
for(const phase of ["claim","apply"])test("lost native "+phase+" reply reuses exact request and snapshot after lease expiry",async t=>{
 const f=await refundCreditFixture(t);let op=await f.beginCredit();if(phase==="apply")op=await f.reviewCredit(await f.advanceCredit(op));f.creditControl.lose=phase;await assert.rejects(f.advanceCredit(op),{code:"CREDIT_NATIVE_OUTCOME_UNKNOWN"});op=await f.getCredit(op.creditOperationId);assert.equal(op.pending,true);assert.equal(op.retryAvailable,false);await assert.rejects(f.advanceCredit(op),{code:"CREDIT_OPERATION_IN_PROGRESS"});f.expire();op=await f.getCredit(op.creditOperationId);assert.equal(op.pending,true);assert.equal(op.retryAvailable,true);op=await f.advanceCredit(op);assert.equal(op.pending,false);assert.equal(f.creditControl.credits,1);assert.equal(f.creditControl.applications,phase==="apply"?1:0);assert.equal(f.creditControl.prepares,1);assert.doesNotMatch(f.durableCredit(),/sk_test_secret/);
});
test("lost local acknowledgements recover exact review, draft and approval",async t=>{
 const f=await refundCreditFixture(t);f.creditControl.loseWrite=true;let op=await f.beginCredit();f.creditControl.loseWrite=true;op=await f.advanceCredit(op);f.creditControl.loseWrite=true;op=await f.reviewCredit(op);f.creditControl.hook=async kind=>{if(kind==="apply")f.creditControl.loseWrite=true;};op=await f.advanceCredit(op);assert.equal(op.phase,"applied");assert.equal(f.creditControl.credits,1);assert.equal(f.creditControl.applications,1);
});
test("missing credit outbox rolls back initial request before any native claim",async t=>{
 const f=await refundCreditFixture(t);f.control.skipOutbox=true;await assert.rejects(f.beginCredit());assert.equal(f.creditRow(),undefined);assert.equal(f.creditControl.claims,0);
});
for(const kind of ["credit","refund"])test("missing previous "+kind+" receipt at atomic lease prevents credit dispatch",async t=>{
 const f=await refundCreditFixture(t),op=await f.beginCredit();f.creditControl.beforeWrite=async()=>{f.creditControl.beforeWrite=null;const id=kind==="credit"?op.creditOperationId+":"+op.version:f.refund.operationId+":"+f.refund.version;f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(id);};await assert.rejects(f.advanceCredit(op));assert.equal(f.creditRow().version,op.version);assert.equal(f.creditControl.claims,0);
});
test("concurrent same request and advances retain one native draft",async t=>{
 const f=await refundCreditFixture(t),[a,b]=await Promise.all([f.beginCredit(),f.beginCredit()]);assert.equal(a.creditOperationId,b.creditOperationId);const results=await Promise.allSettled([f.advanceCredit(a),f.advanceCredit(a)]);assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal(f.creditControl.credits,1);assert.equal(f.creditControl.claims,1);
});
for(const phase of ["prepare","claim","apply"])test("mapping revoked during credit "+phase+" prevents result disclosure",async t=>{
 const f=await refundCreditFixture(t);let op;if(phase!=="prepare")op=await f.beginCredit();if(phase==="apply")op=await f.reviewCredit(await f.advanceCredit(op));f.creditControl.hook=async kind=>{if(kind===phase)await f.revokeMapping();};await assert.rejects(phase==="prepare"?f.beginCredit():f.advanceCredit(op));if(phase==="prepare")assert.equal(f.creditRow(),undefined);else assert.ok(f.creditRow().lease_token);
});
test("paid source drift or owner suspension before credit lease prevents dispatch",async t=>{
 for(const kind of ["order","owner"]){const f=await refundCreditFixture(t),op=await f.beginCredit();f.creditControl.beforeWrite=async()=>{f.creditControl.beforeWrite=null;if(kind==="order")f.raw.prepare("UPDATE merchandise_orders SET operation_token='changed-credit-source' WHERE id=?").run(f.order.orderId);else f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();};await assert.rejects(f.advanceCredit(op));assert.equal(f.creditControl.claims,0);assert.equal(f.creditRow().version,op.version);}
});
test("parent refund may be reobserved unchanged without rebuilding retained credit request",async t=>{
 const f=await refundCreditFixture(t),op=await f.beginCredit(),version=f.creditRow().source_refund_version;await f.advanceRefund(f.refund);const claimed=await f.advanceCredit(op);assert.equal(claimed.phase,"draft_claimed");assert.equal(f.creditRow().source_refund_version,version);assert.equal(f.creditControl.prepares,1);
});
test("late failed provider observation remains visible and holds further credit work",async t=>{
 const f=await refundCreditFixture(t),op=await f.beginCredit();f.refundControl.status="failed";await f.advanceRefund(f.refund);assert.equal((await f.getCredit(op.creditOperationId)).providerStatus,"failed");await assert.rejects(f.advanceCredit(op),{code:"CREDIT_SUCCEEDED_REFUND_REQUIRED"});assert.equal(f.creditControl.claims,0);
});
test("new current owner may approve and apply while original allocation actor remains unchanged",async t=>{
 const f=await refundCreditFixture(t),draft=await f.advanceCredit(await f.beginCredit()),other={provider:"clerk",accountUserId:"clerk:user_creditreviewer",email:"creditreviewer@fixture.test"};f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('credit_owner','org_tngo',?,'owner','active')").run(other.email);
 const act=fn=>f.deps.withCustomerContext({user:other,clerkSessionPresent:true,canUseOwnerMembership:true},fn);let op=await act(()=>f.creditService.reviewDraft(f.account,draft.creditOperationId,draft.version,f.creditApproval(draft)));op=await act(()=>f.creditService.advance(f.account,op.creditOperationId,op.version));assert.equal(op.phase,"applied");assert.equal(f.creditRow().requested_by_email,f.owner.email);assert.equal(f.creditRow().approved_by_email,other.email);assert.equal(f.creditRow().updated_by_email,other.email);
});
test("native already-applied claim flag is not treated as local draft approval",async t=>{
 const f=await refundCreditFixture(t),op=await f.beginCredit();f.creditControl.resultPatch={requiresReview:false};await assert.rejects(f.advanceCredit(op),{code:"CREDIT_UNREVIEWED_NATIVE_APPLICATION"});assert.equal(f.creditRow().approval_json,null);assert.equal(f.creditRow().phase,"request_retained");assert.equal(f.creditControl.applies,0);
});
for(const phase of ["claim","apply"])test("foreign native credit "+phase+" identity preserves uncertain state",async t=>{
 const f=await refundCreditFixture(t);let op=await f.beginCredit();if(phase==="apply")op=await f.reviewCredit(await f.advanceCredit(op));f.creditControl.resultPatch={invoiceId:999};await assert.rejects(f.advanceCredit(op),{code:"CREDIT_NATIVE_RESULT_UNVERIFIED"});assert.ok(f.creditRow().lease_token);assert.equal(f.creditRow().phase,phase==="claim"?"request_retained":"review_approved");
});
test("wrong allocation evidence digest cannot freeze a credit request",async t=>{
 const f=await refundCreditFixture(t),service=f.deps.createMerchandiseRefundCredits({db:f.creditDb,refunds:f.refundService,source:{...f.creditSource,prepare:async(...args)=>{const result=await f.creditSource.prepare(...args);result.evidence.allocationReviewSha256="f".repeat(64);return result;}},native:f.creditNative});await assert.rejects(f.asOwner(()=>service.begin(f.account,f.refund.operationId,f.refund.version,f.creditInput)),{code:"CREDIT_SOURCE_RESULT_UNVERIFIED"});assert.equal(f.creditRow(),undefined);
});

test("preview rejects extra native selectors or malformed amounts from source seam",async t=>{
 for(const patch of [{nativeLineId:501},{quantity:Infinity},{lineKey:"501"},{unitPriceMinor:-1}]){const f=await refundCreditFixture(t),service=f.deps.createMerchandiseRefundCredits({db:f.creditDb,refunds:f.refundService,source:{...f.creditSource,preview:async input=>{const result=await f.creditSource.preview(input);Object.assign(result.lines[0],patch);return result;}},native:f.creditNative});await assert.rejects(f.asOwner(()=>service.preview(f.account,f.refund.operationId,f.refund.version)),{code:"CREDIT_PREVIEW_UNVERIFIED"});}
});
test("concurrent reviewed application has one committed native attempt",async t=>{
 const f=await refundCreditFixture(t),op=await f.reviewCredit(await f.advanceCredit(await f.beginCredit())),results=await Promise.allSettled([f.advanceCredit(op),f.advanceCredit(op)]);assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal(f.creditControl.applies,1);assert.equal(f.creditControl.applications,1);
});
test("expired credit lease takeover cannot be overwritten by stale in-flight result",async t=>{
 const f=await refundCreditFixture(t),op=await f.beginCredit();let entered,release,calls=0;const ready=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 f.creditControl.hook=async kind=>{if(kind==="claim"&&++calls===1){entered();await gate;}};const first=f.advanceCredit(op);await ready;f.expire();const next=await f.advanceCredit(await f.getCredit(op.creditOperationId));release();await assert.rejects(first);assert.equal(next.phase,"draft_claimed");assert.equal(f.creditRow().version,next.version);assert.equal(f.creditControl.credits,1);
});
test("native response mutation during guarded persistence cannot change copied draft",async t=>{
 const f=await refundCreditFixture(t);let returned=null;const db={prepare:f.creditDb.prepare,batch:async statements=>{if(returned)returned.reviewedSnapshot[12]=999;return f.creditDb.batch(statements);}};
 const service=f.deps.createMerchandiseRefundCredits({db,refunds:f.refundService,source:f.creditSource,native:{...f.creditNative,claim:async request=>{returned=await f.creditNative.claim(request);return returned;}}});
 let op=await f.asOwner(()=>service.begin(f.account,f.refund.operationId,f.refund.version,f.creditInput));op=await f.asOwner(()=>service.advance(f.account,op.creditOperationId,op.version));assert.equal(op.draftReview.snapshot[12],123);assert.equal(returned.reviewedSnapshot[12],999);
});
test("mapping revoked after applied receipt suppresses response while keeping immutable result",async t=>{
 const f=await refundCreditFixture(t),op=await f.reviewCredit(await f.advanceCredit(await f.beginCredit()));f.creditControl.hook=async kind=>{if(kind==="apply")f.creditControl.afterWrite=async()=>{f.creditControl.afterWrite=null;await f.revokeMapping();};};await assert.rejects(f.advanceCredit(op));assert.equal(f.creditRow().phase,"applied");assert.equal(f.creditRow().lease_token,null);assert.equal(f.refundRow().phase,"provider_observed");
});
