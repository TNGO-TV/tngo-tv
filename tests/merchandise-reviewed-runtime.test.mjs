import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {protectedMerchandiseRuntimeFixture} from "./support/merchandise-protected-runtime-fixture.mjs";
async function fixture(t){
 const f=await protectedMerchandiseRuntimeFixture(t),deps={...f.deps};
 Object.assign(deps,await load("lib/server/merchandise-account-mappings.ts",deps));
 Object.assign(deps,await load("lib/server/merchandise-reviewed-runtime.ts",deps));
 const owner={accountUserId:"clerk:user_reviewowner",email:"reviewowner@fixture.test",provider:"clerk"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('review_runtime_owner','org_tngo',?,'owner','active')").run(owner.email);
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn),registry=deps.createMerchandiseAccountMappings({db:f.db});
 const provision={accountUserId:f.account,expectedRevision:0,requestId:"runtime-provision-001",reason:"Reviewed synthetic native customer",approvedAccount:f.control.record};
 const revoke=()=>asOwner(()=>registry.revoke({accountUserId:f.account,expectedRevision:1,requestId:"runtime-revocation-01",reason:"Withdraw synthetic native customer"}));
 const make=()=>f.asUser(()=>deps.createReviewedMerchandiseRuntime(f.options));
 return {...f,deps,registry,asOwner,provision,revoke,make};
}
test("reviewed runtime requires an active immutable mapping before checkout",async t=>{
 const f=await fixture(t);await assert.rejects(f.make(),/MERCHANDISE_MAPPING_REQUIRED/);assert.equal(f.control.keys,0);
 await f.asOwner(()=>f.registry.provision(f.provision));const runtime=await f.make(),r=await f.begin(runtime);assert.equal(r.operation.phase,"accepted");assert.equal(r.payment,null);assert.doesNotMatch(f.durable(),/clientSecret|sk_test_|_secret_/);
});
test("mapping revoked after runtime capture blocks even read-only order response",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.registry.provision(f.provision));const runtime=await f.make();await f.revoke();
 await assert.rejects(f.asUser(()=>runtime.commerce.getOrder(f.account,f.order.orderId)),/MERCHANDISE_MAPPING_CHANGED/);assert.equal(f.control.keys,0);assert.equal(f.control.calls.length,0);
});
test("revocation during native read suppresses response and prevents accepted operation",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.registry.provision(f.provision));const runtime=await f.make();f.control.hook=async()=>{f.control.hook=null;await f.revoke();};
 await assert.rejects(f.begin(runtime));assert.equal(f.control.calls.length,1);assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n,0);
});
test("revocation at payment lease batch rolls back claim before any native dispatch",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.registry.provision(f.provision));let inject=false;
 f.options.db={prepare:f.db.prepare,batch:async statements=>{if(inject&&statements.some(s=>s.sql.startsWith("UPDATE merchandise_payment_operations SET"))){inject=false;await f.revoke();}return f.db.batch(statements);}};
 const runtime=await f.make(),r=await f.begin(runtime),calls=f.control.calls.length;inject=true;
 await assert.rejects(f.asUser(()=>runtime.payments.execute(f.account,f.order.orderId,{action:"advance",accountScope:f.order.accountScope,expectedVersion:f.order.version,operationId:r.operation.operationId,expectedOperationVersion:r.operation.version})));
 assert.equal(f.control.calls.length,calls);const row=f.raw.prepare("SELECT phase,lease_token,version FROM merchandise_payment_operations WHERE id=?").get(r.operation.operationId);
 assert.equal(row.phase,"accepted");assert.equal(row.lease_token,null);assert.equal(row.version,1);
});
