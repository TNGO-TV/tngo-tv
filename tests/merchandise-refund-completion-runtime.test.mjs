import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {refundFinalizedFixture} from "./support/merchandise-refund-finalized-fixture.mjs";
import {creditRuntimeFixture} from "./support/merchandise-credit-runtime-fixture.mjs";
async function fixture(t){
 const base=await refundFinalizedFixture(t),f=await creditRuntimeFixture(t,{base,accountingSource:base.accountingSource}),runtime=await f.makeCreditRuntime();
 const {createMerchandiseCreditHttp}=await load("lib/server/merchandise-credit-http.ts",{...f.deps,...await load("lib/server/odoo-bridge-body.ts"),getD1:()=>({withSession:()=>f.db}),requireStudioOwner:async()=>({actor:f.owner.email})});
 const handler=createMerchandiseCreditHttp(()=>runtime),request=body=>new Request(f.configuration.origin+"/api/studio/merchandise-credits",{method:"POST",headers:{origin:f.configuration.origin,"content-type":"application/json"},body:JSON.stringify({accountUserId:f.account,creditOperationId:f.applied.creditOperationId,...body})});
 return {...f,runtime,dispatch:body=>f.asOwner(()=>handler(request(body)))};
}
test("explicit finalize HTTP uses real history and atomic accounting; GET and advance recover retained completion",async t=>{
 const f=await fixture(t),before=f.paidState();let response=await f.dispatch({action:"finalize",expectedVersion:f.applied.version});assert.equal(response.status,200);const done=await response.json();
 assert.equal(done.phase,"accounting_verified");assert.equal(done.version,f.applied.version);assert.equal(done.accounting.held,false);assert.equal(done.accounting.refundedMinor,123);assert.equal(f.paidState().version,before.version+1);
 response=await f.dispatch({action:"get"});assert.deepEqual(await response.json(),done);
 response=await f.dispatch({action:"advance",expectedVersion:f.applied.version});assert.deepEqual(await response.json(),done);assert.equal(f.historyControl.verifications,1);assert.equal(f.creditControl.applies,1);
 const refund=await f.asOwner(()=>f.runtime.refunds.get(f.account,f.refund.operationId));assert.equal(refund.phase,"accounting_verified");assert.equal(refund.version,f.refundRow().version);
 await f.lateStatus(f,"failed");response=await f.dispatch({action:"get"});const held=await response.json();assert.equal(held.providerStatus,"failed");assert.equal(held.accounting.held,true);assert.equal(held.version,done.version);
});
test("finalize rejects stale credit version and browser native selectors",async t=>{
 const f=await fixture(t);assert.equal((await f.dispatch({action:"finalize",expectedVersion:f.applied.version-1})).status,409);
 assert.equal((await f.dispatch({action:"finalize",expectedVersion:f.applied.version,nativeCreditId:1001})).status,400);assert.equal(f.historyControl.verifications,0);assert.equal(f.refundRow().phase,"provider_observed");
});
test("completed replay still requires exact current owner mapping",async t=>{
 const f=await fixture(t);assert.equal((await f.dispatch({action:"finalize",expectedVersion:f.applied.version})).status,200);await f.revokeMapping();assert.notEqual((await f.dispatch({action:"get"})).status,200);assert.equal(f.historyControl.verifications,1);
});
