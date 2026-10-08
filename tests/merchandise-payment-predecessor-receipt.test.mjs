import test from "node:test";
import assert from "node:assert/strict";
import {paymentOperationFixture} from "./support/merchandise-payment-operation-fixture.mjs";
const remove=(f,op)=>f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(op.operationId+":"+op.version);
test("removing predecessor receipt just before lease prevents native dispatch",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();
 f.control.beforeBatch=()=>remove(f,op);
 const result=await Promise.allSettled([f.advance(op)]);
 assert.equal(f.control.prepareCalls,0,"native prepare must not run without predecessor receipt");
 assert.equal(result[0].status,"rejected");
 assert.equal(f.raw.prepare("SELECT version FROM merchandise_payment_operations WHERE id=?").get(op.operationId).version,op.version);
});
test("removing leased receipt before effect dispatch prevents native preparation",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();
 const binding=f.adapters.binding;let reads=0;
 f.adapters.binding=async(...args)=>{
  const value=await binding(...args);
  if(++reads===2)f.control.beforeBatch=()=>remove(f,{...op,version:op.version+1});
  return value;
 };
 await assert.rejects(f.advance(op));assert.equal(f.control.prepareCalls,0);
});
test("removing leased receipt before native result save preserves uncertain lease",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();
 f.control.hook=()=>{f.control.beforeBatch=()=>remove(f,{...op,version:op.version+1});};
 await assert.rejects(f.advance(op));assert.equal(f.control.prepareCalls,1);
 const row=f.raw.prepare("SELECT * FROM merchandise_payment_operations WHERE id=?").get(op.operationId);
 assert.equal(row.version,op.version+1);assert.equal(row.phase,"accepted");assert.ok(row.lease_token);
});
test("replay and completion cannot cross a missing predecessor receipt",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();f.control.beforeBatch=()=>remove(f,op);
 await assert.rejects(f.begin());assert.equal(f.control.prepareCalls,0);
 const g=await paymentOperationFixture(t);let processed=await g.begin();while(processed.phase!=="processed")processed=await g.advance(processed);
 g.control.beforeBatch=()=>remove(g,processed);
 await assert.rejects(g.asUser(()=>g.service.completion(g.account,processed.operationId,processed.version)));
});
test("receipt removal after completion capture rolls back the caller paid transition",async t=>{
 const f=await paymentOperationFixture(t);let op=await f.begin();while(op.phase!=="processed")op=await f.advance(op);
 const guards=await f.asUser(()=>f.service.completionGuards(f.account,op.operationId,op.version));
 remove(f,op);
 await assert.rejects(f.db.batch([...guards.statements,f.db.prepare("UPDATE merchandise_orders SET status='paid' WHERE id=?").bind(f.order.orderId)]));
 assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders WHERE id=?").get(f.order.orderId).status,"quoted");
});
