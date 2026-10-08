import assert from "node:assert/strict";
import {mock} from "node:test";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {Miniflare} from "miniflare";
import {creatorRecurringFixture} from "../../tests/support/creator-recurring-mapping-fixture.mjs";
import {load} from "../../tests/helpers/studios-fixture.mjs";
const cleanups=[],checks=[];
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local fixture")}}',d1Databases:["DB"],compatibilityDate:"2026-05-22"});
try{
 const f=await creatorRecurringFixture({after:fn=>cleanups.push(fn),mock}),db=await mf.getD1Database("DB");
 const schema=f.raw.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
 await db.batch(schema.map(row=>db.prepare(row.sql)));
 const seed=[db.prepare("PRAGMA defer_foreign_keys=ON")];
 for(const table of schema){
  assert.match(table.name,/^[A-Za-z0-9_]+$/);
  for(const row of f.raw.prepare('SELECT * FROM "'+table.name+'"').all()){
   const columns=Object.keys(row);seed.push(db.prepare('INSERT INTO "'+table.name+'" ('+columns.map(k=>'"'+k+'"').join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')').bind(...Object.values(row)));
  }
 }
 await db.batch(seed);
 const productionSchema=await readFile("drizzle/0000_material_millenium_guard.sql","utf8");
 const immutableTriggers=productionSchema.match(/CREATE TRIGGER `audit_events_no_(?:update|delete)`[\s\S]*?END;/g);assert.equal(immutableTriggers?.length,2);
 await db.batch(immutableTriggers.map(sql=>db.prepare(sql)));
 const owner={accountUserId:"clerk:user_recurringd1owner",email:"recurringd1@fixture.test",provider:"clerk"};
 await db.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('recurring_d1_owner','org_tngo',?,'owner','active')").bind(owner.email).run();
 const deps={...f.deps};for(const file of ["lib/server/creator-native-subscription-mappings.ts","lib/server/creator-native-subscription-service.ts"])Object.assign(deps,await load(file,deps));
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 const service=deps.createCreatorRecurringSubscriptionService({db,read:f.transport.read});
 const input={subscriptionId:f.created.subscriptionId,expectedRevision:0,sourceSha256:f.source.sourceSha256,requestId:"recurring-d1-provision",reason:"Reviewed native fixture records",mapping:f.mapping};
 assert.equal((await asOwner(()=>service.provision(input))).revision,1);assert.equal((await asOwner(()=>service.provision(input))).replayed,true);checks.push("Actual local D1 paired provisioning and exact replay");
 await assert.rejects(db.prepare("UPDATE audit_events SET payload_json='{}' WHERE entity_type='creator_recurring_mapping'").run());
 await assert.rejects(db.prepare("DELETE FROM audit_events WHERE entity_type='creator_recurring_mapping'").run());checks.push("Production append-only audit triggers reject mutation and deletion in actual D1");
 assert.equal((await asOwner(()=>service.observeOwner(f.created.subscriptionId,1))).status,"observed");checks.push("Actual local D1 scoped native observation composition");
 const wrapped={prepare:db.prepare.bind(db),batch:async statements=>db.batch(statements.map(s=>s))};
 // A failing statement after the real inserts proves native D1 batch rollback.
 wrapped.batch=statements=>db.batch([...statements,db.prepare("SELECT json_extract('forced rollback','$')")]);
 const rollback=deps.createCreatorRecurringSubscriptionService({db:wrapped,read:f.transport.read});
 await assert.rejects(asOwner(()=>rollback.revoke({subscriptionId:f.created.subscriptionId,expectedRevision:1,requestId:"recurring-d1-rollback",reason:"Native D1 rollback fault probe"})));
 assert.equal((await asOwner(()=>service.inspect(f.created.subscriptionId))).revision,1);checks.push("Actual D1 batch rolls back both receipt halves on final-statement failure");
 await asOwner(()=>service.revoke({subscriptionId:f.created.subscriptionId,expectedRevision:1,requestId:"recurring-d1-revoke",reason:"Revoke native fixture mapping"}));
 await assert.rejects(asOwner(()=>service.observeOwner(f.created.subscriptionId,1)));checks.push("Actual D1 revocation prevents historical observation acceptance");
 const output=resolve("docs/testing/evidence/CREATOR-RECURRING-MAPPINGS-20261008/local-d1.json");await mkdir(resolve(output,".."),{recursive:true});
 await writeFile(output,JSON.stringify({runtime:"Installed Miniflare/workerd local D1",compatibilityDate:"2026-05-22",checks,passed:checks.length,providerRecords:"synthetic",productionAccess:false,nativeEnterpriseExecution:false},null,2)+"\n");
 console.log(JSON.stringify({passed:checks.length,checks}));
}finally{mock.restoreAll();for(const fn of cleanups.reverse())await fn();await mf.dispose();}
