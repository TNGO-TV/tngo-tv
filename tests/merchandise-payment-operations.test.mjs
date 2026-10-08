import test from "node:test";
import assert from "node:assert/strict";
import {paymentOperationFixture} from "./support/merchandise-payment-operation-fixture.mjs";
test("accepted local evidence precedes native prepare, claim and processing; secrets stay transient",async t=>{
 const f=await paymentOperationFixture(t);let op=await f.begin();assert.equal(op.phase,"accepted");assert.equal(f.control.prepareCalls,0);assert.equal(f.control.builds,1);
 assert.deepEqual(await f.begin(),op);assert.equal(f.control.builds,1);
 op=await f.advance(op);assert.equal(op.phase,"native_prepared");op=await f.advance(op);assert.equal(op.phase,"claimed");op=await f.advance(op);assert.equal(op.phase,"processed");assert.match(op.payment.clientSecret,/^pi_.*_secret_/);
 assert.doesNotMatch(f.durable(),/clientSecret|_secret_|returnUrl/);assert.equal(f.control.nativeTransactions,1);assert.equal(f.control.intents,1);
 const replay=await f.advance(await f.get(op.operationId));assert.equal(replay.payment.clientSecret,op.payment.clientSecret);assert.equal(f.control.intents,1);assert.doesNotMatch(JSON.stringify(await f.get(op.operationId)),/secret|pi_journalfixture/);
});
for(const lost of ["prepare","claim","process"])test("lost "+lost+" reply recovers original request without duplicate native effects",async t=>{
 const f=await paymentOperationFixture(t);let op=await f.begin();if(lost!=="prepare")op=await f.advance(op);if(lost==="process")op=await f.advance(op);
 f.control.lose=lost;await assert.rejects(f.advance(op),{code:"PAYMENT_NATIVE_OUTCOME_UNKNOWN"});
 op=await f.get(op.operationId);assert.equal(op.pending,true);await assert.rejects(f.advance(op),{code:"PAYMENT_OPERATION_IN_PROGRESS"});
 f.control.now+=120001;op=await f.advance(op);
 while(op.phase!=="processed")op=await f.advance(op);
 assert.equal(f.control.nativeTransactions,1);assert.equal(f.control.intents,1);assert.equal(f.control.builds,1);assert.doesNotMatch(f.durable(),/clientSecret|_secret_/);
});
test("different Clerk account and absent context cannot operate or recover another payment",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();await assert.rejects(f.service.advance(f.account,op.operationId,op.version));
 await assert.rejects(f.deps.withCustomerContext({user:{...f.user,accountUserId:"clerk:user_other"},clerkSessionPresent:true},()=>f.service.advance(f.account,op.operationId,op.version)));
 assert.equal(f.control.prepareCalls,0);
});
test("order or applied delivery changes before journal creation leave no native effects",async t=>{
 for(const mutate of [f=>f.raw.prepare("UPDATE merchandise_orders SET version=version+1 WHERE id=?").run(f.order.orderId),f=>f.raw.prepare("UPDATE merchandise_shipping SET operation_token='changed' WHERE order_id=?").run(f.order.orderId)]){
  const f=await paymentOperationFixture(t);f.control.beforeBatch=()=>mutate(f);await assert.rejects(f.begin());assert.equal(f.control.prepareCalls,0);assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n,0);
 }
});
test("missing outbox rolls back journal and lost local acknowledgement reads exact persisted receipt",async t=>{
 const f=await paymentOperationFixture(t);f.control.skipOutbox=true;await assert.rejects(f.begin());assert.equal(f.control.prepareCalls,0);assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n,0);
 f.control.skipOutbox=false;f.control.failAfterCommit=true;const op=await f.begin();assert.equal(op.phase,"accepted");assert.equal(f.control.prepareCalls,0);
 f.control.failAfterCommit=true;assert.equal((await f.advance(op)).phase,"native_prepared");assert.equal(f.control.nativeTransactions,1);
});
test("concurrent attempts share one native attempt and cannot accept stale operation version",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();const results=await Promise.allSettled([f.advance(op),f.advance(op)]);
 assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal(f.control.prepareCalls,1);assert.equal(f.control.nativeTransactions,1);
 await assert.rejects(f.advance(op));
});
test("binding change after provider processing suppresses secret and never persists it",async t=>{
 const f=await paymentOperationFixture(t);let op=await f.begin();op=await f.advance(op);op=await f.advance(op);
 f.control.hook=phase=>{if(phase==="process")f.control.binding={...f.binding,revision:2};};
 await assert.rejects(f.advance(op),{code:"PAYMENT_CUSTOMER_BINDING_CHANGED"});assert.equal(f.control.intents,1);assert.doesNotMatch(f.durable(),/clientSecret|_secret_/);
});
test("changed source after native prepare holds immutable unknown operation instead of recomputing",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();f.control.hook=()=>f.raw.prepare("UPDATE merchandise_orders SET version=version+1 WHERE id=?").run(f.order.orderId);
 await assert.rejects(f.advance(op));assert.equal(f.control.nativeTransactions,1);f.control.now+=120001;
 await assert.rejects(f.advance(await f.get(op.operationId)));assert.equal(f.control.prepareCalls,1);assert.equal(f.control.builds,1);
});
test("malformed or additional native processing data is never serialized to receipts",async t=>{
 const f=await paymentOperationFixture(t);let op=await f.begin();op=await f.advance(op);op=await f.advance(op);const original=f.adapters.process;
 f.adapters.process=async input=>({...await original(input),extra:"sk_test_forbidden_payload"});await assert.rejects(f.advance(op),{code:"PAYMENT_NATIVE_RESULT_UNVERIFIED"});assert.doesNotMatch(f.durable(),/clientSecret|_secret_|sk_test_forbidden_payload/);
});

test("database rejects partial leases, identity changes, phase skips and deletion",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();
 for(const sql of ["lease_until=123", "lease_token='11111111-1111-1111-1111-111111111111'", "binding_json='{}'", "phase='claimed',native_transaction_id=701"]){
  assert.throws(()=>f.raw.prepare("UPDATE merchandise_payment_operations SET version=version+1,"+sql+" WHERE id=?").run(op.operationId));
 }
 assert.throws(()=>f.raw.prepare("DELETE FROM merchandise_payment_operations WHERE id=?").run(op.operationId));
 assert.deepEqual(await f.get(op.operationId),op);
});
test("expired lease takeover recovers the same native operation while stale worker cannot finish",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();let release,started;
 const ready=new Promise(resolve=>{started=resolve;}),hold=new Promise(resolve=>{release=resolve;});
 f.control.hook=async phase=>{if(phase==="prepare"&&f.control.prepareCalls===1){started();await hold;}};
 const old=f.advance(op);await ready;const leased=await f.get(op.operationId);f.control.now+=120001;
 const recovered=await f.advance(leased);assert.equal(recovered.phase,"native_prepared");release();await assert.rejects(old);
 assert.equal(f.control.nativeTransactions,1);assert.deepEqual(await f.get(op.operationId),recovered);
});
test("receipt mismatch blocks reads and native retries",async t=>{
 const f=await paymentOperationFixture(t),op=await f.begin();
 // Outbox is mutable delivery state; corruption of its immutable payload must fail closed.
 f.raw.prepare("UPDATE outbox_events SET payload_json='{}' WHERE aggregate_type='merchandise_payment_operation'").run();
 await assert.rejects(f.get(op.operationId),{code:"PAYMENT_OPERATION_RECEIPT_INVALID"});await assert.rejects(f.advance(op));assert.equal(f.control.prepareCalls,0);
});
test("source change during final receipt write prevents secret release",async t=>{
 const f=await paymentOperationFixture(t);let op=await f.begin();op=await f.advance(op);op=await f.advance(op);
 f.control.hook=phase=>{if(phase==="process")f.control.beforeBatch=()=>f.raw.prepare("UPDATE merchandise_shipping SET operation_token='changed' WHERE order_id=?").run(f.order.orderId);};
 await assert.rejects(f.advance(op));assert.equal(f.control.intents,1);assert.doesNotMatch(f.durable(),/clientSecret|_secret_/);assert.equal((await f.get(op.operationId)).phase,"claimed");
});

test("completion lookup is scoped, current, versioned and available only after persisted processing",async t=>{
 const f=await paymentOperationFixture(t);let op=await f.begin();
 const complete=value=>f.asUser(()=>f.service.completion(f.account,value.operationId,value.version));
 await assert.rejects(complete(op),{code:"PAYMENT_PROCESSING_REQUIRED"});
 op=await f.advance(op);op=await f.advance(op);op=await f.advance(op);
 const value=await complete(op);const source=await f.deps.createMerchandisePaymentSource(f.db).get(f.account,f.order.orderId);assert.deepEqual(await f.deps.merchandisePaymentDeliveryConfirmation(source),value.processing.preparation.expected.deliveryConfirmation);assert.equal(await f.deps.merchandisePaymentDeliveryConfirmation({...source,shipping:null,shippingReceipt:null}),null);assert.deepEqual(Object.keys(value).sort(),["paymentIntentId","processing"]);assert.equal(value.paymentIntentId,"pi_journalfixture");assert.equal(value.processing.transactionId,701);
 assert.doesNotMatch(JSON.stringify(value),/clientSecret|_secret_/);await assert.rejects(f.service.completion(f.account,op.operationId,op.version),{code:"PAYMENT_ACCOUNT_REQUIRED"});
 await assert.rejects(complete({...op,version:op.version-1}),{code:"PAYMENT_OPERATION_CHANGED"});
 f.control.binding={...f.binding,revision:2};await assert.rejects(complete(op),{code:"PAYMENT_CUSTOMER_BINDING_CHANGED"});f.control.binding={...f.binding};
 f.control.beforeBatch=()=>f.raw.prepare("UPDATE merchandise_shipping SET operation_token='changed' WHERE order_id=?").run(f.order.orderId);
 await assert.rejects(complete(op));
});

test("completion transition guards reject operation or source changes in the caller atomic batch",async t=>{
 for(const change of ["operation","source"]){
  const f=await paymentOperationFixture(t);let op=await f.begin();op=await f.advance(op);op=await f.advance(op);op=await f.advance(op);
  const guards=await f.asUser(()=>f.service.completionGuards(f.account,op.operationId,op.version));assert.equal(guards.sourceOrderVersion,f.order.version);
  if(change==="operation")await f.advance(op);
  else f.raw.prepare("UPDATE merchandise_shipping SET operation_token='changed' WHERE order_id=?").run(f.order.orderId);
  await assert.rejects(f.db.batch([...guards.statements,f.db.prepare("UPDATE merchandise_orders SET status='paid' WHERE id=?").bind(f.order.orderId)]));
  assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders WHERE id=?").get(f.order.orderId).status,"quoted");
 }
});
