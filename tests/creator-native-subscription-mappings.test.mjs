import test from "node:test";
import assert from "node:assert/strict";
import {creatorRecurringFixture} from "./support/creator-recurring-mapping-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await creatorRecurringFixture(t),deps={...f.deps};
 for(const file of ["lib/server/creator-native-subscription-mappings.ts","lib/server/creator-native-subscription-service.ts"])Object.assign(deps,await load(file,deps));
 const owner={accountUserId:"clerk:user_recurringowner",email:"mappingowner@fixture.test",provider:"clerk"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('recurring_owner','org_tngo',?,'owner','active')").run(owner.email);
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 const service=deps.createCreatorRecurringSubscriptionService({db:f.db,read:f.transport.read});
 const repo=deps.createCreatorRecurringMappings({db:f.db});
 const input={subscriptionId:f.created.subscriptionId,expectedRevision:0,sourceSha256:f.source.sourceSha256,requestId:"recurring-provision-001",reason:"Reviewed native Creator records",mapping:f.mapping};
 const directDb={prepare:f.db.prepare,batch:async statements=>{f.raw.exec("BEGIN IMMEDIATE");try{const results=[];for(const s of statements)results.push(await s.run());f.raw.exec("COMMIT");return results;}catch(e){if(f.raw.isTransaction)f.raw.exec("ROLLBACK");throw e;}}};
 const second=deps.createCreatorRecurringSubscriptionService({db:directDb,read:f.transport.read});
 const revoke={subscriptionId:f.created.subscriptionId,expectedRevision:1,requestId:"recurring-revoke-001",reason:"Withdraw the current native mapping"};
 const count=()=>f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='creator_recurring_mapping'").get().n;
 return {...f,deps,owner,asOwner,service,repo,input,second,revoke,count};
}
test("owner provisions paired immutable mapping and scoped observation, then revokes",async t=>{
 const f=await fixture(t);assert.deepEqual(await f.asOwner(()=>f.service.provision(f.input)),{revision:1,status:"active",replayed:false});
 assert.deepEqual(await f.repo.get(f.created.subscriptionId),f.mapping);
 assert.equal((await f.asOwner(()=>f.service.provision(f.input))).replayed,true);assert.equal(f.count(),1);
 assert.equal((await f.asOwner(()=>f.service.observeOwner(f.created.subscriptionId,1))).status,"observed");
 assert.equal((await f.asUser(()=>f.service.observeAccount(f.created.subscriptionId,1))).replayed,true);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_entitlements").get().n,0);
 assert.equal((await f.asOwner(()=>f.service.revoke(f.revoke))).revision,2);assert.equal(await f.repo.get(f.created.subscriptionId),null);
 assert.equal((await f.asOwner(()=>f.service.revoke(f.revoke))).replayed,true);
 await assert.rejects(f.asOwner(()=>f.service.provision(f.input)));assert.equal(f.count(),2);
 await assert.rejects(f.asUser(()=>f.service.observeAccount(f.created.subscriptionId,1)));
});
test("owner authority requires bound Clerk context and active membership",async t=>{
 const f=await fixture(t);await assert.rejects(f.service.provision(f.input));await assert.rejects(f.asUser(()=>f.service.provision(f.input)));
 await assert.rejects(f.deps.withCustomerContext({user:f.owner,clerkSessionPresent:true,canUseOwnerMembership:false},()=>f.service.provision(f.input)));
 f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='recurring_owner'").run();await assert.rejects(f.asOwner(()=>f.service.provision(f.input)));assert.equal(f.count(),0);
});
for(const [name,change] of [["foreign account",m=>m.accountUserId="clerk:user_other"],["company3",m=>m.companyId=3],["website",m=>m.websiteId=2],["live",m=>m.mode="live"],["revision",m=>m.revision=2],["boolean native id",m=>m.nativeOrderId=true]])test("mapping rejects "+name,async t=>{
 const f=await fixture(t);change(f.input.mapping);await assert.rejects(f.asOwner(()=>f.service.provision(f.input)));assert.equal(f.count(),0);assert.equal(f.calls.length,0);
});
test("foreign same-email account cannot observe mapping or expose native ids",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.service.provision(f.input));
 await assert.rejects(f.deps.withCustomerContext({user:{...f.user,accountUserId:"clerk:user_foreign"},clerkSessionPresent:true},()=>f.service.observeAccount(f.created.subscriptionId,1)),{code:"CREATOR_MAPPING_ACCOUNT_REQUIRED"});assert.equal(f.calls.length,0);
});
test("source or owner mutation immediately before save rolls back mapping",async t=>{
 for(const mutate of [f=>f.raw.prepare("UPDATE creator_subscriptions SET version=version+1 WHERE id=?").run(f.created.subscriptionId),f=>f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='recurring_owner'").run()]){
  const f=await fixture(t);f.databaseControl.beforeBatch=()=>mutate(f);await assert.rejects(f.asOwner(()=>f.service.provision(f.input)));assert.equal(f.count(),0);
 }
});
test("missing outbox rolls back; lost acknowledgment recovers exact paired revision",async t=>{
 const f=await fixture(t);f.databaseControl.skipOutbox=true;await assert.rejects(f.asOwner(()=>f.service.provision(f.input)));assert.equal(f.count(),0);
 f.databaseControl.skipOutbox=false;f.databaseControl.failAfterCommit=true;assert.equal((await f.asOwner(()=>f.service.provision(f.input))).replayed,true);assert.equal(f.count(),1);
 f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.creator.recurring-mapping.inactive'").run();await assert.rejects(f.repo.get(f.created.subscriptionId));
});
for(const replacement of [false,true])test((replacement?"replace":"revoke")+" immediately before observation transaction cannot save stale native proof",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.service.provision(f.input));
 f.databaseControl.beforeBatch=()=>f.asOwner(()=>replacement?f.second.provision({...f.input,expectedRevision:1,requestId:"recurring-replace-002",mapping:{...f.mapping,revision:2,planId:102}}):f.second.revoke(f.revoke));
 await assert.rejects(f.asOwner(()=>f.service.observeOwner(f.created.subscriptionId,1)));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,0);
});
test("historical observation replay is denied when mapping is revoked at final acceptance",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.service.provision(f.input));await f.asOwner(()=>f.service.observeOwner(f.created.subscriptionId,1));
 f.databaseControl.beforeBatch=()=>f.asOwner(()=>f.second.revoke(f.revoke));
 await assert.rejects(f.asOwner(()=>f.service.observeOwner(f.created.subscriptionId,1)));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,1);
});
test("provider lifecycle changes require a reviewed current-source mapping revision",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.service.provision(f.input));f.remote.sub.status="past_due";await f.body(await f.notify("customer.subscription.updated",f.remote.sub));
 await assert.rejects(f.repo.get(f.created.subscriptionId));await assert.rejects(f.asOwner(()=>f.service.provision(f.input)));
 const current=await f.sources.get(f.created.subscriptionId);await f.asOwner(()=>f.service.provision({...f.input,sourceSha256:current.sourceSha256,expectedRevision:1,requestId:"recurring-source-002",mapping:{...f.mapping,revision:2}}));
 assert.equal((await f.repo.get(f.created.subscriptionId)).revision,2);
});
test("concurrent conflicting mapping revision has only one winner",async t=>{
 const f=await fixture(t),other={...f.input,requestId:"recurring-conflict-002",mapping:{...f.mapping,planId:102}};
 const result=await Promise.allSettled([f.asOwner(()=>f.service.provision(f.input)),f.asOwner(()=>f.service.provision(other))]);assert.equal(result.filter(r=>r.status==="fulfilled").length,1);assert.equal(f.count(),1);
});

test("request mutation during owner lookup cannot substitute native mapping",async t=>{
 const f=await fixture(t),original=structuredClone(f.input),pending=f.asOwner(()=>f.service.provision(f.input));
 f.input.mapping.nativeOrderId=999;f.input.reason="Changed caller-owned request";
 await pending;const saved=await f.asOwner(()=>f.service.inspect(f.created.subscriptionId));assert.deepEqual(saved.mapping,original.mapping);assert.equal(saved.reason,original.reason);
});
test("same idempotency request with changed content rejects, but exact concurrent retries recover",async t=>{
 const f=await fixture(t);const attempts=await Promise.allSettled([f.asOwner(()=>f.service.provision(f.input)),f.asOwner(()=>f.service.provision(f.input))]);
 assert.equal(attempts.filter(r=>r.status==="fulfilled").length,2);assert.equal(f.count(),1);
 await assert.rejects(f.asOwner(()=>f.service.provision({...f.input,reason:"Changed operator justification"})),{code:"CREATOR_MAPPING_REQUEST_CONFLICT"});
});
test("another subscription's native recurring order claim blocks provisioning atomically",async t=>{
 const f=await fixture(t);f.databaseControl.beforeBatch=()=>f.raw.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES('other_claim','org_tngo','owner@fixture.test','creator.recurring.mapping','creator_recurring_mapping','creator_sub_other','other',?)").run(JSON.stringify({mapping:{nativeOrderId:501}}));
 await assert.rejects(f.asOwner(()=>f.service.provision(f.input)));assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_id=? AND entity_type='creator_recurring_mapping'").get(f.created.subscriptionId).n,0);
});
test("owner revoked before historical mapping replay cannot recover an authorization",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.service.provision(f.input));
 f.databaseControl.beforeBatch=()=>f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='recurring_owner'").run();
 await assert.rejects(f.asOwner(()=>f.service.provision(f.input)));assert.equal(f.count(),1);
});

test("owner revocation before observation save prevents new receipt",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.service.provision(f.input));f.databaseControl.beforeBatch=()=>f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='recurring_owner'").run();
 await assert.rejects(f.asOwner(()=>f.service.observeOwner(f.created.subscriptionId,1)));assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,0);
});
test("lost observation acknowledgment recovers only while current mapping remains active",async t=>{
 const f=await fixture(t);await f.asOwner(()=>f.service.provision(f.input));f.databaseControl.failAfterCommit=true;
 assert.equal((await f.asOwner(()=>f.service.observeOwner(f.created.subscriptionId,1))).replayed,true);
 await f.asOwner(()=>f.service.revoke(f.revoke));await assert.rejects(f.asOwner(()=>f.service.observeOwner(f.created.subscriptionId,1)));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,1);
});

test("maximum reviewed history remains readable and reserves its final revision for revocation",async t=>{
 const f=await fixture(t),prefix="creator_recurring_mapping_"+await f.deps.sha256Hex(f.created.subscriptionId)+":";let previous=null;
 const audit=f.raw.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,'creator.recurring.mapping','creator_recurring_mapping',?,?,?)");
 const outbox=f.raw.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_tngo','tngo.odoo.creator.recurring-mapping.inactive','creator_recurring_mapping',?,?,?)");
 for(let revision=1;revision<=999;revision++){
  const value={schemaVersion:1,subscriptionId:f.created.subscriptionId,revision,status:"active",mapping:{...f.mapping,revision},source:f.source,
   actorEmail:f.owner.email,actorAccountUserId:f.owner.accountUserId,requestId:"recurring-history-"+revision,reason:"Reviewed native Creator mapping revision",
   previousSha256:previous,createdAt:"2026-10-08T00:00:00.000Z"};
  const payload=f.deps.creatorPostingCanonical(value),hash=await f.deps.sha256Hex(payload),id=prefix+revision;
  audit.run(id,f.owner.email,f.created.subscriptionId,hash,payload);outbox.run(id,f.created.subscriptionId,payload,value.createdAt);previous=hash;
 }
 assert.equal((await f.repo.get(f.created.subscriptionId)).revision,999);
 await assert.rejects(f.asOwner(()=>f.service.provision({...f.input,expectedRevision:999,requestId:"recurring-history-provision",mapping:{...f.mapping,revision:1000}})),{code:"CREATOR_MAPPING_HISTORY_FULL"});
 await f.asOwner(()=>f.service.revoke({...f.revoke,expectedRevision:999}));assert.equal(await f.repo.get(f.created.subscriptionId),null);assert.equal(f.count(),1000);
});
