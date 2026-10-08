import test from "node:test";
import assert from "node:assert/strict";
import {merchandiseAccountMappingFixture} from "./support/merchandise-account-mapping-fixture.mjs";
const suspended=f=>f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();
test("owner captures another customer's exact mapping without customer impersonation",async t=>{
 const f=await merchandiseAccountMappingFixture(t);await f.asOwner(()=>f.registry.provision(f.input));
 const captured=await f.asOwner(()=>f.registry.captureForOwner(f.account));
 assert.deepEqual(captured.approvedAccount,f.approvedAccount);
 assert.deepEqual(captured.actor,{email:f.owner.email,accountUserId:f.owner.accountUserId});
 await f.asOwner(()=>captured.assertCurrent());assert.equal(f.count(),1);assert.equal(f.control.prepareCalls,0);
 await assert.rejects(f.asUser(()=>f.registry.captureForOwner(f.account)),{code:"MERCHANDISE_MAPPING_OWNER_REQUIRED"});
 await assert.rejects(f.asUser(()=>captured.assertCurrent()),{code:"MERCHANDISE_MAPPING_OWNER_REQUIRED"});
 await assert.rejects(f.asOwner(()=>f.registry.capture(f.account)),{code:"MERCHANDISE_MAPPING_ACCOUNT_REQUIRED"});
});
test("owner capture requires active mapping and current persisted owner membership",async t=>{
 const f=await merchandiseAccountMappingFixture(t);
 await assert.rejects(f.asOwner(()=>f.registry.captureForOwner(f.account)),{code:"MERCHANDISE_MAPPING_REQUIRED"});
 await f.asOwner(()=>f.registry.provision(f.input));await f.asOwner(()=>f.registry.revoke(f.revoke));
 await assert.rejects(f.asOwner(()=>f.registry.captureForOwner(f.account)),{code:"MERCHANDISE_MAPPING_REQUIRED"});
 suspended(f);await assert.rejects(f.asOwner(()=>f.registry.captureForOwner(f.account)),{code:"MERCHANDISE_MAPPING_OWNER_REQUIRED"});
});
for(const change of ["owner","mapping"])test("owner capture rejects "+change+" revoked at its final database guard",async t=>{
 const f=await merchandiseAccountMappingFixture(t);await f.asOwner(()=>f.registry.provision(f.input));
 f.control.beforeBatch=()=>change==="owner"?suspended(f):f.asOwner(()=>f.second.revoke(f.revoke));
 await assert.rejects(f.asOwner(()=>f.registry.captureForOwner(f.account)),{code:"MERCHANDISE_MAPPING_CHANGED"});
});
for(const change of ["owner","revoke","replace"])test("captured "+change+" change rolls back the caller's guarded atomic write",async t=>{
 const f=await merchandiseAccountMappingFixture(t);await f.asOwner(()=>f.registry.provision(f.input));
 const captured=await f.asOwner(()=>f.registry.captureForOwner(f.account));
 if(change==="owner")suspended(f);
 else if(change==="revoke")await f.asOwner(()=>f.registry.revoke(f.revoke));
 else await f.asOwner(()=>f.registry.provision({...f.input,expectedRevision:1,requestId:"owner-capture-replacement",approvedAccount:{...f.approvedAccount,binding:{...f.binding,revision:2}}}));
 await assert.rejects(f.db.batch([...captured.guardStatements,f.db.prepare("UPDATE merchandise_orders SET operation_token='unsafe-owner-refund' WHERE id=?").bind(f.order.orderId),...captured.guardStatements]));
 assert.notEqual(f.raw.prepare("SELECT operation_token FROM merchandise_orders WHERE id=?").get(f.order.orderId).operation_token,"unsafe-owner-refund");
 await assert.rejects(f.asOwner(()=>captured.assertCurrent()));
});
test("captured owner identity cannot be resumed as a different Clerk owner with the same email",async t=>{
 const f=await merchandiseAccountMappingFixture(t);await f.asOwner(()=>f.registry.provision(f.input));
 const captured=await f.asOwner(()=>f.registry.captureForOwner(f.account));
 await assert.rejects(f.deps.withCustomerContext({user:{...f.owner,accountUserId:"clerk:user_differentowner"},clerkSessionPresent:true,canUseOwnerMembership:true},()=>captured.assertCurrent()),{code:"MERCHANDISE_MAPPING_OWNER_CHANGED"});
});
