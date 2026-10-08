import assert from "node:assert/strict";
import {mock} from "node:test";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {Miniflare} from "miniflare";
import {creatorRecurringRuntimeFixture} from "../../tests/support/creator-recurring-runtime-fixture.mjs";
const cleanups=[],checks=[];
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local fixture")}}',d1Databases:["DB"],compatibilityDate:"2026-05-22"});
try{
 const f=await creatorRecurringRuntimeFixture({after:fn=>cleanups.push(fn),mock}),db=await mf.getD1Database("DB");
 const schema=f.raw.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();await db.batch(schema.map(row=>db.prepare(row.sql)));
 const seed=[db.prepare("PRAGMA defer_foreign_keys=ON")];
 for(const table of schema){assert.match(table.name,/^[A-Za-z0-9_]+$/);for(const row of f.raw.prepare('SELECT * FROM "'+table.name+'"').all()){
  const columns=Object.keys(row);seed.push(db.prepare('INSERT INTO "'+table.name+'" ('+columns.map(k=>'"'+k+'"').join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')').bind(...Object.values(row)));
 }}await db.batch(seed);
 const constraints=f.raw.prepare("SELECT name,sql FROM sqlite_master WHERE type IN ('index','trigger') AND sql IS NOT NULL").all();await db.batch(constraints.map(row=>db.prepare(row.sql)));
 const audit=(await readFile("drizzle/0000_material_millenium_guard.sql","utf8")).match(/CREATE TRIGGER `audit_events_no_(?:update|delete)`[\s\S]*?END;/g);assert.equal(audit?.length,2);
 for(const sql of audit)if(!constraints.some(row=>sql.includes('`'+row.name+'`')))await db.prepare(sql).run();
 const runtime=f.deps.createCreatorRecurringNativeRuntime({...f.options,db});
 const observe=()=>f.asUser(()=>runtime.observeAccount(f.created.subscriptionId,1));
 assert.deepEqual(await observe(),{status:"observed",replayed:false,disposition:"draft_only"});assert.equal((await observe()).replayed,true);assert.equal(f.requests.length,32);
 checks.push("Actual local D1 fixed JSON2 runtime saves paired scoped observation and exact replay from synthetic records");
 await assert.rejects(db.prepare("UPDATE audit_events SET payload_json='{}' WHERE action='creator.native_subscription.observed'").run());checks.push("Actual local D1 production append-only audit trigger protects observation receipt");
 f.rows["sale.subscription.plan"].auto_close_limit=16;let lose=true;
 const wrapped={prepare:db.prepare.bind(db),batch:async statements=>{const result=await db.batch(statements);if(lose&&statements.length>4){lose=false;throw Error("Synthetic lost observation commit acknowledgment");}return result;}};
 const lost=f.deps.createCreatorRecurringNativeRuntime({...f.options,db:wrapped});assert.equal((await f.asUser(()=>lost.observeAccount(f.created.subscriptionId,1))).replayed,true);
 assert.equal((await db.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").first()).n,2);checks.push("Actual local D1 lost observation commit reply recovers exact paired evidence");
 await db.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='runtime_owner'").run();const before=f.requests.length;
 await assert.rejects(f.asOwner(()=>runtime.observeOwner(f.created.subscriptionId,1)));assert.equal(f.requests.length,before);checks.push("Actual local D1 owner revocation rejects before native credential use or request");
 await db.prepare("UPDATE organization_memberships SET status='active' WHERE id='runtime_owner'").run();const mappings=f.deps.createCreatorRecurringMappings({db});
 await f.asOwner(()=>mappings.revoke({subscriptionId:f.created.subscriptionId,expectedRevision:1,requestId:"runtime-d1-revoke",reason:"Revoke synthetic runtime mapping"}));await assert.rejects(observe());assert.equal(f.requests.length,before);
 assert.equal((await db.prepare("SELECT count(*) n FROM academy_entitlements").first()).n,0);checks.push("Actual local D1 current mapping revocation blocks historical replay and grants no access");
 const output=resolve("docs/testing/evidence/CREATOR-RECURRING-RUNTIME-20261008/local-d1.json");await mkdir(resolve(output,".."),{recursive:true});
 await writeFile(output,JSON.stringify({runtime:"Installed Miniflare/workerd local D1",compatibilityDate:"2026-05-22",checks,passed:checks.length,nativeRecords:"synthetic",nativeTransport:"injected fetch with fixed JSON2 request validation",enterpriseLifecycleExecution:false,productionAccess:false},null,2)+"\n");console.log(JSON.stringify({passed:checks.length,checks}));
}finally{mock.restoreAll();for(const fn of cleanups.reverse())await fn();await mf.dispose();}
