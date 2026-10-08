import test from "node:test";
import assert from "node:assert/strict";
import {creditRuntimeFixture} from "./support/merchandise-credit-runtime-fixture.mjs";
test("protected credit runtime retains allocation, explicit review and single native application",async t=>{
 const f=await creditRuntimeFixture(t),r=await f.makeCreditRuntime(),run=fn=>f.asOwner(fn);
 assert.equal((await run(()=>r.credits.preview(f.account,f.refund.operationId,f.refund.version))).preview.refundAmountMinor,f.refundInput.amountMinor);
 let op=await run(()=>r.credits.begin(f.account,f.refund.operationId,f.refund.version,f.creditInput));
 op=await run(()=>r.credits.advance(f.account,op.creditOperationId,op.version));
 await assert.rejects(run(()=>r.credits.advance(f.account,op.creditOperationId,op.version)),{code:"CREDIT_DRAFT_REVIEW_REQUIRED"});
 op=await run(()=>r.credits.reviewDraft(f.account,op.creditOperationId,op.version,f.creditApproval(op)));
 op=await run(()=>r.credits.advance(f.account,op.creditOperationId,op.version));
 assert.equal(op.phase,"applied");assert.equal(f.creditControl.applications,1);assert.equal(f.refundRow().phase,"provider_observed");
 assert.deepEqual(await run(()=>r.credits.advance(f.account,op.creditOperationId,op.version)),op);assert.equal(f.creditControl.applies,1);
 assert.doesNotMatch(f.durableCredit(),/sk_test_|_secret_/);
});
test("credit runtime requires protected key and immutable descriptor configuration",async t=>{
 const f=await creditRuntimeFixture(t);
 for(const patch of [{creditLineKeySecret:undefined},{creditLineKeySecret:new Uint8Array(31)},{configuration:{...f.configuration,credit:{...f.configuration.credit,claimActionId:804}}}])await assert.rejects(f.makeCreditRuntime(patch));
 const r=await f.makeCreditRuntime();f.options.creditLineKeySecret.fill(9);f.configuration.credit.claimActionId=999;
 assert.deepEqual([...f.runtimeState.sourceOptions.lineKeySecret],Array(32).fill(7));assert.equal(f.runtimeState.nativeOptions.descriptor.claimActionId,806);
 await assert.rejects(f.asOwner(()=>r.credits.preview("clerk:user_other",f.refund.operationId,f.refund.version)),{code:"REFUND_TARGET_ACCOUNT_CHANGED"});
 assert.equal(f.creditControl.previews,0);assert.equal(f.runtimeState.keys,0);
});
test("owner revocation before credit request or after source response prevents acceptance",async t=>{
 for(const during of [false,true])await t.test(String(during),async t=>{
  const f=await creditRuntimeFixture(t),r=await f.makeCreditRuntime();
  const revoke=()=>f.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE user_email=?").run(f.owner.email);
  if(during)f.creditControl.hook=phase=>{if(phase==="prepare")revoke();};else revoke();
  await assert.rejects(f.asOwner(()=>r.credits.begin(f.account,f.refund.operationId,f.refund.version,f.creditInput)));assert.equal(f.creditRow(),undefined);assert.equal(f.creditControl.claims,0);
 });
});
test("owner change inside credit save rolls back journal and native claim",async t=>{
 const f=await creditRuntimeFixture(t),r=await f.makeCreditRuntime();
 f.control.beforeBatch=()=>f.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE user_email=?").run(f.owner.email);
 await assert.rejects(f.asOwner(()=>r.credits.begin(f.account,f.refund.operationId,f.refund.version,f.creditInput)));assert.equal(f.creditRow(),undefined);assert.equal(f.creditControl.claims,0);
});
test("credit native reader receives fixed transport with post-response authority check",async t=>{
 const f=await creditRuntimeFixture(t);await f.makeCreditRuntime();
 f.runtimeState.httpHook=()=>f.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE user_email=?").run(f.owner.email);
 await assert.rejects(f.asOwner(()=>f.runtimeState.sourceOptions.rpc("account.account","read",{ids:[11],fields:["account_type"],context:{allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true}})));
 assert.equal(f.runtimeState.http,1);assert.equal(f.runtimeState.keys,1);
});
