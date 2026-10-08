import assert from "node:assert/strict";
import {mock} from "node:test";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {Miniflare} from "miniflare";
import {load} from "../../tests/helpers/studios-fixture.mjs";
import {refundFinalizedFixture} from "../../tests/support/merchandise-refund-finalized-fixture.mjs";
// Local-only acceptance. All lifecycle setup and provider facts are synthetic;
// observer/history/receipt guards execute unchanged against actual workerd D1.
const names=["LOST_LEASE","LOST_RESULT","DROP_ORDER","DROP_PROVIDER_AUDIT","DROP_PROVIDER_OUTBOX","REVOKE_MAPPING","SEQUENTIAL_FAILURE","PENDING_RECOVERY","DISPUTE_HOLD","MISSING_COMPLETION"];
const cleanups=[],checks=[],output=resolve("docs/testing/evidence/MERCHANDISE-COMPLETED-OBSERVER-D1-20261008/result.json");
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local observer acceptance")}}',d1Databases:names,compatibilityDate:"2026-05-22"});
let source;
try{
 const f=await refundFinalizedFixture({after:fn=>cleanups.push(fn),mock});await f.finalize();const second=await f.next(100);await second.finalize();const gross=JSON.parse(f.paidState().settlement_json).grossMinor,third=await f.next(gross-223);await third.finalize();
 const {createMerchandiseRefundCompletedObserver}=await load("lib/server/merchandise-refund-completed-observer.ts",f.deps);
 const watched=["lib/server/merchandise-refund-completed-observer.ts","lib/server/merchandise-refund-finalized-source.ts","lib/server/merchandise-refund-local-source.ts","lib/server/merchandise-refund-accounting-receipt.ts","scripts/acceptance/merchandise-completed-observer-d1.mjs"];
 source={head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),files:Object.fromEntries(await Promise.all(watched.map(async path=>[path,createHash("sha256").update(await readFile(path)).digest("hex")])))};
 const schema=f.raw.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all(),constraints=f.raw.prepare("SELECT sql FROM sqlite_master WHERE type IN ('index','trigger') AND sql IS NOT NULL").all();
 const hash=v=>f.deps.sha256Hex(f.deps.creatorPostingCanonical(v));
 async function instance(name){
  const raw=await mf.getD1Database(name);await raw.batch(schema.map(table=>raw.prepare(table.sql)));const seed=[raw.prepare("PRAGMA defer_foreign_keys=ON")];
  for(const table of schema){assert.match(table.name,/^[A-Za-z0-9_]+$/);for(const row of f.raw.prepare('SELECT * FROM "'+table.name+'"').all()){const columns=Object.keys(row);seed.push(raw.prepare('INSERT INTO "'+table.name+'" ('+columns.map(k=>'"'+k+'"').join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')').bind(...Object.values(row)));}}
  await raw.batch(seed);await raw.batch(constraints.map(row=>raw.prepare(row.sql)));
  const control={now:f.control.now,reads:0,batches:0,lose:0,omit:null,status:"succeeded",disputed:false,fail:false,hook:null,inputs:[]},metadata=new WeakMap();
  function tracked(sql,args,native){const statement={bind:(...values)=>tracked(sql,values,native.bind(...values)),first:(...values)=>native.first(...values),all:(...values)=>native.all(...values),run:(...values)=>native.run(...values),raw:(...values)=>native.raw(...values)};metadata.set(statement,{sql,args,native});return statement;}
  const db={prepare:sql=>tracked(sql,[],raw.prepare(sql)),batch:async statements=>{
   const records=statements.map(statement=>{const entry=metadata.get(statement);assert.ok(entry,"All observer/history statements must use tracked local D1 adapter");return entry;});
   const write=records.some(s=>s.sql.startsWith("UPDATE merchandise_refund_operations SET version=?")&&s.sql.includes("provider_status=?"));if(write)control.batches++;
   const filtered=records.filter(s=>!(control.omit==="order"&&s.sql.startsWith("INSERT INTO merchandise_order_events"))&&!(control.omit==="providerAudit"&&s.sql.startsWith("INSERT INTO audit_events")&&s.args.includes("merchandise_refund_provider_observation"))&&!(control.omit==="providerOutbox"&&s.sql.startsWith("INSERT INTO outbox_events")&&s.args.includes("tngo.odoo.merchandise.refund.provider.inactive")));
   const result=await raw.batch(filtered.map(s=>s.native));if(write&&control.lose===control.batches)throw Error("Synthetic lost local D1 commit acknowledgement");return result;
  }};
  const refunds=f.deps.createMerchandiseRefundOperations({db,adapters:f.refundAdapters,now:()=>control.now}),history=f.deps.createMerchandiseRefundFinalizedSource({db,refunds});
  const provider={read:async bundle=>{control.reads++;control.inputs.push({refundId:bundle.result.refundId,refundTransactionId:bundle.result.refundTransactionId,inputSha256:await hash(bundle)});await control.hook?.();if(control.fail)throw Error("Synthetic provider read unavailable");const inputSha256=await hash(bundle),providerSha256="a".repeat(64);return {refundId:bundle.result.refundId,status:control.status,disputed:control.disputed,amountRefundedMinor:gross,requestSha256:bundle.request.refund.requestSha256,mode:"test",evidence:{schemaVersion:1,inputSha256,providerSha256,sourceFingerprint:await hash({schemaVersion:1,inputSha256,providerSha256}),observedAt:new Date(control.now).toISOString()}};}};
  const observer=createMerchandiseRefundCompletedObserver({db,history,provider,now:()=>control.now});
  const parent=()=>raw.prepare("SELECT * FROM merchandise_refund_operations WHERE id=?").bind(f.refund.operationId).first(),order=()=>raw.prepare("SELECT * FROM merchandise_orders WHERE id=?").bind(f.order.orderId).first(),credit=()=>raw.prepare("SELECT * FROM merchandise_refund_credit_operations WHERE id=?").bind(f.applied.creditOperationId).first();
  const capture=(creditId=f.applied.creditOperationId)=>f.asOwner(()=>history.capture(f.account,creditId));
  const observe=async version=>{const currentVersion=version??(await parent()).version;return f.asOwner(()=>observer.observe(f.account,f.refund.operationId,currentVersion));};
  const providerRows=async()=>({audit:(await raw.prepare("SELECT * FROM audit_events WHERE entity_type='merchandise_refund_provider_observation'").all()).results,outbox:(await raw.prepare("SELECT * FROM outbox_events WHERE aggregate_type='merchandise_refund_provider_observation'").all()).results});
  const baseline={parent:await parent(),order:await order(),credit:await credit(),capture:await capture()};
  async function assertAccountingRetained(){const c=await capture();assert.equal(c.bundleSha256,baseline.capture.bundleSha256);assert.equal(c.completionReceipt.payloadSha256,baseline.capture.completionReceipt.payloadSha256);assert.equal(c.bundle.approvedRefund.result.status,"succeeded");assert.equal(c.latestObservation.nativeState,baseline.capture.latestObservation.nativeState);assert.equal(c.settlement.refundedMinor,gross);assert.deepEqual(await credit(),baseline.credit);return c;}
  async function assertResultRolledBack(){const row=await parent();assert.equal(row.version,baseline.parent.version+1);assert.ok(row.lease_token);assert.equal(row.provider_status,baseline.parent.provider_status);assert.equal(row.observation_json,baseline.parent.observation_json);assert.deepEqual(await order(),baseline.order);assert.deepEqual(await credit(),baseline.credit);const proof=await providerRows();assert.equal(proof.audit.length,0);assert.equal(proof.outbox.length,0);}
  return {raw,db,control,history,observer,parent,order,credit,capture,observe,providerRows,baseline,assertAccountingRetained,assertResultRolledBack};
 }
 for(const [name,lose] of [["LOST_LEASE",1],["LOST_RESULT",2]]){
  const s=await instance(name);s.control.lose=lose;const result=await s.observe();assert.equal(result.pending,false);assert.equal(s.control.reads,1);assert.equal(s.control.batches,2);assert.equal((await s.parent()).version,s.baseline.parent.version+2);assert.deepEqual(await s.order(),s.baseline.order);await s.assertAccountingRetained();const proof=await s.providerRows();assert.equal(proof.audit.length,1);assert.equal(proof.outbox.length,1);assert.equal(proof.audit[0].payload_json,proof.outbox[0].payload_json);checks.push({id:name,passed:true,detail:"Lost local acknowledgement recovers exact paired commit with one provider observation"});
 }
 for(const [name,omit] of [["DROP_ORDER","order"],["DROP_PROVIDER_AUDIT","providerAudit"],["DROP_PROVIDER_OUTBOX","providerOutbox"]]){
  const s=await instance(name);s.control.omit=omit;s.control.disputed=true;s.control.status="failed";await assert.rejects(s.observe());assert.equal(s.control.reads,1);await s.assertResultRolledBack();checks.push({id:name,passed:true,detail:"Omitted result receipt rolls parent/provider/dispute changes back while preserving committed lease"});
 }
 {
  const s=await instance("REVOKE_MAPPING");s.control.hook=()=>f.asOwner(()=>f.deps.createMerchandiseAccountMappings({db:s.db}).revoke(f.revoke));await assert.rejects(s.observe());assert.equal(s.control.reads,1);await s.assertResultRolledBack();await assert.rejects(s.capture());checks.push({id:"REVOKE_MAPPING",passed:true,detail:"Mapping revoked during synthetic provider observation blocks result save and disclosure"});
 }
 {
  const s=await instance("SEQUENTIAL_FAILURE");s.control.status="failed";const result=await s.observe();assert.equal(result.phase,"accounting_verified");assert.equal(result.providerStatus,"failed");assert.equal(result.pending,false);assert.deepEqual(await s.order(),s.baseline.order);const c=await s.assertAccountingRetained();assert.equal(c.held,true);assert.equal((await s.capture(second.applied.creditOperationId)).held,true);assert.equal((await s.capture(third.applied.creditOperationId)).held,true);const proof=await s.providerRows();assert.equal(proof.audit.length,1);assert.equal(proof.outbox.length,1);const receipt=JSON.parse(proof.audit[0].payload_json);assert.equal(receipt.lastNativeStateRetained,true);assert.equal(receipt.provider.status,"failed");assert.equal(receipt.provider.evidence.inputSha256,c.bundleSha256);assert.equal(receipt.nativeState,c.latestObservation.nativeState);checks.push({id:"SEQUENTIAL_FAILURE",passed:true,detail:"Earlier refund late failure after partial/partial/full completion preserves accounting and holds all related completions"});
 }
 {
  const s=await instance("PENDING_RECOVERY");s.control.fail=true;await assert.rejects(s.observe(),{code:"REFUND_PROVIDER_OBSERVATION_UNKNOWN"});const leased=await s.capture();assert.equal(leased.pending,true);assert.equal(leased.held,true);await assert.rejects(s.observe(),{code:"REFUND_OPERATION_IN_PROGRESS"});assert.equal(s.control.reads,1);s.control.now+=120001;assert.equal((await s.capture()).pending,true);assert.equal(s.control.reads,1);s.control.fail=false;const result=await s.observe();assert.equal(result.pending,false);assert.equal(result.retryAvailable,false);assert.equal(s.control.reads,2);assert.deepEqual(s.control.inputs[0],s.control.inputs[1]);assert.equal((await s.parent()).version,s.baseline.parent.version+3);assert.deepEqual(await s.order(),s.baseline.order);await s.assertAccountingRetained();checks.push({id:"PENDING_RECOVERY",passed:true,detail:"Unknown read retains hold, active retry makes no read, explicit expired recovery observes same exact saved refund"});
 }
 {
  const s=await instance("DISPUTE_HOLD");s.control.disputed=true;await s.observe();const c=await s.assertAccountingRetained();assert.equal(c.settlement.disputed,true);assert.equal(c.held,true);assert.equal(c.orderVersion,Number(s.baseline.order.version)+1);const receipt=await s.raw.prepare("SELECT * FROM merchandise_order_events WHERE order_id=? AND order_version=?").bind(f.order.orderId,c.orderVersion).first();assert.ok(receipt);assert.equal(receipt.receipt_sha256,await f.deps.sha256Hex(receipt.payload_json));assert.equal(JSON.parse(JSON.parse(receipt.payload_json).settlement).disputed,true);s.control.disputed=false;await s.observe();const later=await s.capture();assert.equal(later.settlement.disputed,true);assert.equal(later.orderVersion,c.orderVersion);checks.push({id:"DISPUTE_HOLD",passed:true,detail:"Observed dispute creates exact order receipt without monetary changes; later false flag does not clear hold"});
 }
 {
  const s=await instance("MISSING_COMPLETION");await s.raw.prepare("DELETE FROM outbox_events WHERE id=?").bind(f.applied.creditOperationId+":accounting").run();await assert.rejects(s.observe());assert.equal(s.control.reads,0);assert.deepEqual(await s.parent(),s.baseline.parent);assert.deepEqual(await s.order(),s.baseline.order);checks.push({id:"MISSING_COMPLETION",passed:true,detail:"Missing independent completion receipt blocks lease and provider observation"});
 }
 await mkdir(resolve(output,".."),{recursive:true});const report={status:"passed",runtime:"Installed Miniflare/workerd local D1",source,passed:checks.length,checks,provider:"synthetic facts; no provider network",native:"synthetic lifecycle fixture; no native effects",productionAccess:false};await writeFile(output,JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report));
}catch(error){await mkdir(resolve(output,".."),{recursive:true});await writeFile(output,JSON.stringify({status:"failed",source,passed:checks.length,checks,error:{name:error?.name,code:error?.code,message:String(error?.message??error).slice(0,1000)},provider:"synthetic",productionAccess:false},null,2)+"\n");throw error;}
finally{mock.restoreAll();for(const fn of cleanups.reverse())await fn();await mf.dispose();}
