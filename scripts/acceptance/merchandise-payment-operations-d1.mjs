import assert from "node:assert/strict";
import {mock} from "node:test";
import {writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {Miniflare} from "miniflare";
import {paymentOperationFixture} from "../../tests/support/merchandise-payment-operation-fixture.mjs";
const cleanups=[],checks=[];
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local fixture")}}',d1Databases:["DB"],compatibilityDate:"2026-05-22"});
try{
 const f=await paymentOperationFixture({after:fn=>cleanups.push(fn),mock}),db=await mf.getD1Database("DB");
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
 const controls=f.raw.prepare("SELECT sql FROM sqlite_master WHERE type IN ('index','trigger') AND sql IS NOT NULL").all();
 await db.batch(controls.map(row=>db.prepare(row.sql)));
 const create=database=>f.deps.createMerchandisePaymentOperations({db:database,adapters:f.adapters,now:()=>f.control.now});
 const service=create(db),begin=()=>f.asUser(()=>service.begin(f.account,f.input));
 const advance=op=>f.asUser(()=>service.advance(f.account,op.operationId,op.version));
 const get=id=>f.asUser(()=>service.get(f.account,id));
 const rollback=create({prepare:db.prepare.bind(db),batch:statements=>db.batch([...statements,db.prepare("SELECT json_extract('forced rollback','$')")])});
 await assert.rejects(f.asUser(()=>rollback.begin(f.account,f.input)));assert.equal((await db.prepare("SELECT count(*) n FROM merchandise_payment_operations").first()).n,0);assert.equal(f.control.prepareCalls,0);
 checks.push("Actual D1 final-statement failure rolls back operation and both receipt halves before native effects");
 let op=await begin();assert.equal(op.phase,"accepted");assert.deepEqual(await begin(),op);assert.equal(f.control.prepareCalls,0);
 checks.push("Actual D1 accepted source, preparation and binding persist before native effects; replay is stable");
 await assert.rejects(db.prepare("UPDATE merchandise_payment_operations SET lease_until=123,version=version+1 WHERE id=?").bind(op.operationId).run());
 await assert.rejects(db.prepare("DELETE FROM merchandise_payment_operations WHERE id=?").bind(op.operationId).run());
 await assert.rejects(db.prepare("UPDATE audit_events SET payload_json='{}' WHERE entity_type='merchandise_payment_operation'").run());
 checks.push("Actual D1 enforces complete leases, retained operations and append-only audit");
 let loseCommit=true;const lost=create({prepare:db.prepare.bind(db),batch:async statements=>{const result=await db.batch(statements);if(loseCommit&&statements.length>2){loseCommit=false;throw Error("Synthetic lost local acknowledgment");}return result;}});
 op=await f.asUser(()=>lost.advance(f.account,op.operationId,op.version));assert.equal(op.phase,"native_prepared");assert.equal(f.control.nativeTransactions,1);
 checks.push("Actual D1 lost commit acknowledgement recovers exact paired receipt without repeating native preparation");
 op=await advance(op);assert.equal(op.phase,"claimed");f.control.lose="process";await assert.rejects(advance(op),{code:"PAYMENT_NATIVE_OUTCOME_UNKNOWN"});
 op=await get(op.operationId);assert.equal(op.pending,true);await assert.rejects(advance(op),{code:"PAYMENT_OPERATION_IN_PROGRESS"});f.control.now+=120001;
 op=await advance(op);assert.equal(op.phase,"processed");assert.match(op.payment.clientSecret,/^pi_.*_secret_/);assert.equal(f.control.intents,1);
 checks.push("Actual D1 lease and immutable request recover lost processing reply with one synthetic PaymentIntent");
 const rows=await db.prepare("SELECT * FROM merchandise_payment_operations").all(),audit=await db.prepare("SELECT * FROM audit_events WHERE entity_type='merchandise_payment_operation'").all(),outbox=await db.prepare("SELECT * FROM outbox_events WHERE aggregate_type='merchandise_payment_operation'").all();
 assert.doesNotMatch(JSON.stringify({rows,audit,outbox}),/clientSecret|_secret_|returnUrl/);assert.equal(audit.results.length,outbox.results.length);
 const replay=await advance(await get(op.operationId));assert.equal(replay.payment.clientSecret,op.payment.clientSecret);assert.equal(f.control.intents,1);
 checks.push("Actual D1 retains IDs and phases only; secrets remain transient on initial and recovery responses");
 const completion=await f.asUser(()=>service.completion(f.account,replay.operationId,replay.version));assert.equal(completion.paymentIntentId,"pi_journalfixture");assert.equal(completion.processing.transactionId,701);assert.doesNotMatch(JSON.stringify(completion),/clientSecret|_secret_/);
 checks.push("Actual D1 protected completion lookup reads only current persisted processing evidence");
 const guards=await f.asUser(()=>service.completionGuards(f.account,replay.operationId,replay.version));assert.equal(guards.sourceOrderVersion,f.order.version);
 await advance(await get(op.operationId));await assert.rejects(db.batch([...guards.statements,db.prepare("UPDATE merchandise_orders SET status='paid' WHERE id=?").bind(f.order.orderId)]));
 assert.equal((await db.prepare("SELECT status FROM merchandise_orders WHERE id=?").bind(f.order.orderId).first()).status,"quoted");
 checks.push("Actual D1 captured completion guards reject changed operation before caller paid transition");
 const output=resolve("docs/testing/evidence/MERCHANDISE-PAYMENT-OPERATIONS-20261008/local-d1.json");await mkdir(resolve(output,".."),{recursive:true});
 await writeFile(output,JSON.stringify({runtime:"Installed Miniflare/workerd local D1",compatibilityDate:"2026-05-22",checks,passed:checks.length,providerRecords:"synthetic",productionAccess:false,nativeProviderExecution:false},null,2)+"\n");
 console.log(JSON.stringify({passed:checks.length,checks}));
}finally{mock.restoreAll();for(const fn of cleanups.reverse())await fn();await mf.dispose();}
