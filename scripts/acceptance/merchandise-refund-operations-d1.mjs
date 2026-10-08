import assert from "node:assert/strict";
import {mock} from "node:test";
import {writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {Miniflare} from "miniflare";
import {refundOperationFixture} from "../../tests/support/merchandise-refund-operation-fixture.mjs";
const cleanups=[],checks=[];
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local fixture")}}',d1Databases:["DB"],compatibilityDate:"2026-05-22"});
try{
 const f=await refundOperationFixture({after:fn=>cleanups.push(fn),mock}),db=await mf.getD1Database("DB");
 const schema=f.raw.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();await db.batch(schema.map(row=>db.prepare(row.sql)));
 const seed=[db.prepare("PRAGMA defer_foreign_keys=ON")];for(const table of schema){assert.match(table.name,/^[A-Za-z0-9_]+$/);for(const row of f.raw.prepare('SELECT * FROM "'+table.name+'"').all()){
  const cols=Object.keys(row);seed.push(db.prepare('INSERT INTO "'+table.name+'" ('+cols.map(k=>'"'+k+'"').join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')').bind(...Object.values(row)));
 }}await db.batch(seed);await db.batch(f.raw.prepare("SELECT sql FROM sqlite_master WHERE type IN ('index','trigger') AND sql IS NOT NULL").all().map(row=>db.prepare(row.sql)));
 f.refundControl.readRow=()=>db.prepare("SELECT * FROM merchandise_refund_operations").first();
 const create=database=>f.deps.createMerchandiseRefundOperations({db:database,adapters:f.refundAdapters,now:()=>f.control.now}),service=create(db);
 const begin=()=>f.asOwner(()=>service.begin(f.account,f.refundInput)),advance=op=>f.asOwner(()=>service.advance(f.account,op.operationId,op.version)),get=id=>f.asOwner(()=>service.get(f.account,id));
 const rollback=create({prepare:db.prepare.bind(db),batch:statements=>db.batch(statements.length>=10?[...statements,db.prepare("SELECT json_extract('forced rollback','$')")]:statements)});
 await assert.rejects(f.asOwner(()=>rollback.begin(f.account,f.refundInput)));assert.equal((await db.prepare("SELECT count(*) n FROM merchandise_refund_operations").first()).n,0);assert.equal(f.refundControl.claims,0);checks.push("Actual D1 final-statement failure rolls back refund review and paired receipts before native dispatch");
 let op=await begin();assert.deepEqual(await begin(),op);await assert.rejects(f.asOwner(()=>service.begin(f.account,{...f.refundInput,requestId:"second-intent-002"})));checks.push("Actual D1 retains immutable review before effects, replays exact intent and blocks a second unresolved key");
 await assert.rejects(db.prepare("UPDATE merchandise_refund_operations SET version=version+1,request_json='{}' WHERE id=?").bind(op.operationId).run());await assert.rejects(db.prepare("DELETE FROM merchandise_refund_operations WHERE id=?").bind(op.operationId).run());await assert.rejects(db.prepare("UPDATE merchandise_refund_operations SET version=version+1,lease_until=123 WHERE id=?").bind(op.operationId).run());checks.push("Actual D1 enforces immutable intent, retained rows and complete leases");
 let lose=true;const lost=create({prepare:db.prepare.bind(db),batch:async statements=>{const result=await db.batch(statements);if(lose&&statements.length>=10){lose=false;throw Error("Synthetic lost journal acknowledgement");}return result;}});
 op=await f.asOwner(()=>lost.advance(f.account,op.operationId,op.version));assert.equal(op.phase,"native_claimed");assert.equal(f.refundControl.children,1);checks.push("Actual D1 recovers lost lease commit acknowledgement and persists exact native child before process");
 f.refundControl.lose="process";await assert.rejects(advance(op),{code:"REFUND_NATIVE_OUTCOME_UNKNOWN"});op=await get(op.operationId);await assert.rejects(advance(op),{code:"REFUND_OPERATION_IN_PROGRESS"});f.expire();op=await advance(op);assert.equal(op.providerStatus,"succeeded");assert.equal(f.refundControl.refunds,1);checks.push("Actual D1 uncertain process retains lease and original request/child, recovering one synthetic provider refund");
 f.refundControl.status="failed";op=await advance(op);assert.equal(op.providerStatus,"failed");assert.equal((await db.prepare("SELECT status FROM merchandise_orders WHERE id=?").bind(f.order.orderId).first()).status,"paid");checks.push("Actual D1 records late failure without implying accounting completion or changing the paid order");
 const rows=await db.prepare("SELECT * FROM merchandise_refund_operations").all(),audit=await db.prepare("SELECT * FROM audit_events WHERE entity_type='merchandise_refund_operation'").all(),outbox=await db.prepare("SELECT * FROM outbox_events WHERE aggregate_type='merchandise_refund_operation'").all();assert.equal(audit.results.length,outbox.results.length);assert.doesNotMatch(JSON.stringify({rows,audit,outbox}),/client_secret|sk_test_secret/);checks.push("Actual D1 retains paired immutable receipts and bounded evidence without provider secrets");
 const registry=f.deps.createMerchandiseAccountMappings({db});await f.asOwner(()=>registry.revoke(f.revoke));await assert.rejects(get(op.operationId));await assert.rejects(advance(op));checks.push("Actual D1 owner mapping revocation prevents further disclosure or native dispatch");
 const output=resolve("docs/testing/evidence/MERCHANDISE-REFUND-OPERATIONS-20261008/local-d1.json");await mkdir(resolve(output,".."),{recursive:true});await writeFile(output,JSON.stringify({runtime:"Installed Miniflare/workerd local D1",compatibilityDate:"2026-05-22",passed:checks.length,checks,nativeProviderRecords:"synthetic",nativeProviderExecution:false,productionAccess:false},null,2)+"\n");console.log(JSON.stringify({passed:checks.length,checks}));
}finally{mock.restoreAll();for(const fn of cleanups.reverse())await fn();await mf.dispose();}
