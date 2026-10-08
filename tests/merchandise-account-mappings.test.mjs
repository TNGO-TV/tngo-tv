import test from "node:test";
import assert from "node:assert/strict";
import {merchandiseAccountMappingFixture} from "./support/merchandise-account-mapping-fixture.mjs";
test("owner provisions immutable reviewed account, customer reads current binding, then revokes",async t=>{
 const f=await merchandiseAccountMappingFixture(t);assert.equal(await f.get(),null);
 assert.deepEqual(await f.asOwner(()=>f.registry.provision(f.input)),{revision:1,status:"active",replayed:false});assert.deepEqual(await f.get(),f.approvedAccount);
 const copy=await f.get();copy.binding.partnerId=999;assert.deepEqual(await f.get(),f.approvedAccount);
 assert.equal((await f.asOwner(()=>f.registry.inspect(f.account))).approvedAccount.binding.revision,1);assert.equal((await f.asOwner(()=>f.registry.provision(f.input))).replayed,true);
 assert.equal((await f.asOwner(()=>f.registry.revoke(f.revoke))).revision,2);assert.equal(await f.get(),null);assert.equal((await f.asOwner(()=>f.registry.revoke(f.revoke))).replayed,true);
 await assert.rejects(f.asOwner(()=>f.registry.provision(f.input)));assert.equal(f.count(),2);assert.equal(f.control.prepareCalls,0);
});
test("owner write and inspection require bound Clerk session plus active SQL owner membership",async t=>{
 const f=await merchandiseAccountMappingFixture(t);await assert.rejects(f.registry.provision(f.input));await assert.rejects(f.asUser(()=>f.registry.provision(f.input)));
 for(const patch of [{clerkSessionPresent:false},{canUseOwnerMembership:false},{user:{...f.owner,provider:"legacy"}}])await assert.rejects(f.deps.withCustomerContext({user:f.owner,clerkSessionPresent:true,canUseOwnerMembership:true,...patch},()=>f.registry.provision(f.input)));
 f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();await assert.rejects(f.asOwner(()=>f.registry.provision(f.input)));await assert.rejects(f.asOwner(()=>f.registry.inspect(f.account)));assert.equal(f.count(),0);
});
for(const [field,value] of [["accountUserId","clerk:user_other"],["companyId",3],["websiteId",2],["mode","live"],["currency","EUR"],["revision",2],["partnerId",true],["publishableKey","pk_live_forbidden"]])test("reviewed mapping rejects binding "+field,async t=>{
 const f=await merchandiseAccountMappingFixture(t);f.input.approvedAccount.binding[field]=value;await assert.rejects(f.asOwner(()=>f.registry.provision(f.input)));assert.equal(f.count(),0);
});
test("exact customer scope prevents foreign same-email account reads and absent Clerk sessions",async t=>{
 const f=await merchandiseAccountMappingFixture(t);await f.asOwner(()=>f.registry.provision(f.input));
 await assert.rejects(f.registry.approvedAccount(f.account));await assert.rejects(f.deps.withCustomerContext({user:{...f.user,accountUserId:"clerk:user_other"},clerkSessionPresent:true},()=>f.registry.approvedAccount(f.account)));
 await assert.rejects(f.deps.withCustomerContext({user:f.user,clerkSessionPresent:false},()=>f.registry.approvedAccount(f.account)));assert.equal(f.count(),1);
});
test("request cloning and exact latest-request replay prevent caller mutation and stale replay",async t=>{
 const f=await merchandiseAccountMappingFixture(t),original=structuredClone(f.input);const pending=f.asOwner(()=>f.registry.provision(f.input));f.input.approvedAccount.binding.partnerId=999;await pending;
 assert.deepEqual(await f.get(),original.approvedAccount);await assert.rejects(f.asOwner(()=>f.registry.provision({...original,reason:"Different reviewed justification"})),{code:"MERCHANDISE_MAPPING_REQUEST_CONFLICT"});
 const next={...original,expectedRevision:1,requestId:"merch-mapping-provision-002",approvedAccount:{...original.approvedAccount,binding:{...original.approvedAccount.binding,revision:2,shippingPartnerId:103}}};
 await f.asOwner(()=>f.registry.provision(next));assert.equal((await f.get()).binding.shippingPartnerId,103);await assert.rejects(f.asOwner(()=>f.registry.provision(original)));
});
test("missing outbox rolls back, while lost acknowledgement recovers exact immutable pair",async t=>{
 const f=await merchandiseAccountMappingFixture(t);f.control.skipOutbox=true;await assert.rejects(f.asOwner(()=>f.registry.provision(f.input)));assert.equal(f.count(),0);
 f.control.skipOutbox=false;f.control.failAfterCommit=true;assert.equal((await f.asOwner(()=>f.registry.provision(f.input))).replayed,true);assert.equal(f.count(),1);
 f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.merchandise.account-mapping.inactive'").run();await assert.rejects(f.get());await assert.rejects(f.asOwner(()=>f.registry.inspect(f.account)));
});
test("owner membership loss before save and before exact replay rejects",async t=>{
 const f=await merchandiseAccountMappingFixture(t);const revoke=()=>f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();
 f.control.beforeBatch=revoke;await assert.rejects(f.asOwner(()=>f.registry.provision(f.input)));assert.equal(f.count(),0);
 f.raw.prepare("UPDATE organization_memberships SET status='active' WHERE id='merch_mapping_owner'").run();await f.asOwner(()=>f.registry.provision(f.input));f.control.beforeBatch=revoke;await assert.rejects(f.asOwner(()=>f.registry.provision(f.input)));assert.equal(f.count(),1);
});
for(const collision of ["primary","shipping","stripe"])test("historical native "+collision+" identity cannot be reassigned to another account after revocation",async t=>{
 const f=await merchandiseAccountMappingFixture(t);await f.asOwner(()=>f.registry.provision(f.input));await f.asOwner(()=>f.registry.revoke(f.revoke));
 const binding={...f.binding,accountUserId:"clerk:user_second",partnerId:501,shippingPartnerId:502,stripeCustomerId:"cus_second"};
 if(collision==="primary")binding.shippingPartnerId=f.binding.partnerId;if(collision==="shipping")binding.partnerId=f.binding.shippingPartnerId;if(collision==="stripe")binding.stripeCustomerId=f.binding.stripeCustomerId;
 await assert.rejects(f.asOwner(()=>f.registry.provision({...f.input,accountUserId:binding.accountUserId,approvedAccount:{binding,pricelistId:201}})));assert.equal(f.count(),2);
});
test("atomic cross-account claims allow only one concurrent winner",async t=>{
 const f=await merchandiseAccountMappingFixture(t),other={...f.input,accountUserId:"clerk:user_second",approvedAccount:{...f.approvedAccount,binding:{...f.binding,accountUserId:"clerk:user_second"}}};
 const result=await Promise.allSettled([f.asOwner(()=>f.registry.provision(f.input)),f.asOwner(()=>f.registry.provision(other))]);assert.equal(result.filter(v=>v.status==="fulfilled").length,1);assert.equal(f.count(),1);
});
test("exact concurrent retries replay one revision while conflicting revision cannot overwrite",async t=>{
 const f=await merchandiseAccountMappingFixture(t);const result=await Promise.allSettled([f.asOwner(()=>f.registry.provision(f.input)),f.asOwner(()=>f.registry.provision(f.input))]);assert.equal(result.filter(v=>v.status==="fulfilled").length,2);assert.equal(f.count(),1);
 await assert.rejects(f.asOwner(()=>f.registry.provision({...f.input,requestId:"merch-other-request-001",approvedAccount:{...f.approvedAccount,pricelistId:202}})));assert.equal(f.count(),1);
});
test("customer read denies mapping revoked during final database guard",async t=>{
 const f=await merchandiseAccountMappingFixture(t);await f.asOwner(()=>f.registry.provision(f.input));f.control.beforeBatch=()=>f.asOwner(()=>f.second.revoke(f.revoke));await assert.rejects(f.get());assert.equal(await f.get(),null);
});
test("overlong padded reason and malformed pricelist fail before writing recoverable history",async t=>{
 const f=await merchandiseAccountMappingFixture(t);await assert.rejects(f.asOwner(()=>f.registry.provision({...f.input,reason:f.input.reason+" ".repeat(401)})));await assert.rejects(f.asOwner(()=>f.registry.provision({...f.input,approvedAccount:{...f.approvedAccount,pricelistId:0}})));assert.equal(f.count(),0);await f.asOwner(()=>f.registry.provision(f.input));assert.deepEqual(await f.get(),f.approvedAccount);
});

test("maximum review history remains readable and reserves the final revision for revocation",async t=>{
 const f=await merchandiseAccountMappingFixture(t),prefix="merchandise_account_mapping_"+await f.deps.sha256Hex(f.account)+":";let previous=null;
 const audit=f.raw.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,'merchandise.account.mapping','merchandise_account_mapping',?,?,?)");
 const outbox=f.raw.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_tngo','tngo.odoo.merchandise.account-mapping.inactive','merchandise_account_mapping',?,?,?)");
 for(let revision=1;revision<=999;revision++){
  const value={schemaVersion:1,organizationId:"org_tngo",accountUserId:f.account,revision,status:"active",approvedAccount:{...f.approvedAccount,binding:{...f.binding,revision}},actorEmail:f.owner.email,actorAccountUserId:f.owner.accountUserId,requestId:"merch-history-"+revision,reason:"Reviewed synthetic mapping history",previousSha256:previous,createdAt:"2026-10-08T00:00:00.000Z"};
  const payload=f.deps.creatorPostingCanonical(value),hash=await f.deps.sha256Hex(payload),id=prefix+revision;audit.run(id,f.owner.email,f.account,hash,payload);outbox.run(id,f.account,payload,value.createdAt);previous=hash;
 }
 assert.equal((await f.get()).binding.revision,999);
 await assert.rejects(f.asOwner(()=>f.registry.provision({...f.input,expectedRevision:999,requestId:"merch-history-provision",approvedAccount:{...f.approvedAccount,binding:{...f.binding,revision:1000}}})),{code:"MERCHANDISE_MAPPING_HISTORY_FULL"});
 await f.asOwner(()=>f.registry.revoke({...f.revoke,expectedRevision:999}));assert.equal(await f.get(),null);assert.equal(f.count(),1000);
});

test("customer capture requires an active mapping and guards the exact receipt in caller transactions",async t=>{
 for(const kind of ["revoke","replace"]){
  const f=await merchandiseAccountMappingFixture(t);await assert.rejects(f.asUser(()=>f.registry.capture(f.account)),{code:"MERCHANDISE_MAPPING_REQUIRED"});
  await f.asOwner(()=>f.registry.provision(f.input));const captured=await f.asUser(()=>f.registry.capture(f.account));assert.deepEqual(captured.approvedAccount,f.approvedAccount);
  if(kind==="revoke")await f.asOwner(()=>f.registry.revoke(f.revoke));
  else await f.asOwner(()=>f.registry.provision({...f.input,expectedRevision:1,requestId:"merch-capture-replace",approvedAccount:{binding:{...f.binding,revision:2},pricelistId:202}}));
  await assert.rejects(f.db.batch([captured.guardStatement,f.db.prepare("UPDATE merchandise_orders SET operation_token='unsafe-mapping' WHERE id=?").bind(f.order.orderId)]));
  assert.notEqual(f.raw.prepare("SELECT operation_token FROM merchandise_orders WHERE id=?").get(f.order.orderId).operation_token,"unsafe-mapping");
  if(kind==="revoke")await assert.rejects(f.asUser(()=>f.registry.capture(f.account)),{code:"MERCHANDISE_MAPPING_REQUIRED"});
 }
});
