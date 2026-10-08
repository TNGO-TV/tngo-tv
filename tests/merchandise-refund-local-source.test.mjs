import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {reviewedPaymentFixture} from "./support/merchandise-reviewed-payment-fixture.mjs";
async function fixture(t){
 const f=await reviewedPaymentFixture(t),{createMerchandiseRefundLocalSource}=await load("lib/server/merchandise-refund-local-source.ts",f.deps),service=createMerchandiseRefundLocalSource({db:f.db});
 const runtime=await f.make(),processed=await f.processed(runtime);f.review.paid=true;await f.request(runtime,"refresh",processed.operation);
 const version=f.paidState().version,capture=()=>f.asOwner(()=>service.capture(f.account,f.order.orderId,version));
 return {...f,service,version,capture};
}
test("owner captures exact paid order and retained processed payment without quoted-source access",async t=>{
 const f=await fixture(t),s=await f.capture();
 assert.deepEqual(s.paidJournal,{transactionId:701,paymentIntentId:"pi_journalfixture",preparationSha256:s.snapshot.preparation.requestSha256});
 assert.equal(s.settlement.paid,true);assert.equal(s.snapshot.order.version,f.version);assert.match(s.sourceSha256,/^[a-f0-9]{64}$/);
 await f.asOwner(()=>s.assertCurrent());
 await assert.rejects(f.asUser(()=>f.service.capture(f.account,f.order.orderId,f.version)),{code:"MERCHANDISE_MAPPING_OWNER_REQUIRED"});
 await assert.rejects(f.asOwner(()=>f.service.capture("clerk:user_foreign",f.order.orderId,f.version)));
});
test("missing payment audit pair and corrupted paid receipt cannot become refund authority",async t=>{
 for(const kind of ["payment","order"]){
  const f=await fixture(t);
  if(kind==="payment")f.raw.prepare("DELETE FROM outbox_events WHERE aggregate_type='merchandise_payment_operation'").run();
  else f.raw.prepare("UPDATE merchandise_order_events SET receipt_sha256=? WHERE order_id=? AND order_version=?").run("0".repeat(64),f.order.orderId,f.version);
  await assert.rejects(f.capture(),{code:"REFUND_LOCAL_RECEIPT_INVALID"});
 }
});
test("paid source capture rejects a stale order revision and different reviewed economic binding",async t=>{
 const f=await fixture(t);await assert.rejects(f.asOwner(()=>f.service.capture(f.account,f.order.orderId,f.version-1)),{code:"REFUND_PAID_ORDER_REQUIRED"});
 await f.replaceMapping();await assert.rejects(f.capture(),{code:"REFUND_ECONOMIC_SOURCE_CHANGED"});
});
for(const change of ["order","payment","mapping","owner"])test("retained "+change+" change blocks refund source use and atomic caller writes",async t=>{
 const f=await fixture(t),s=await f.capture();
 if(change==="order")f.raw.prepare("UPDATE merchandise_orders SET operation_token='concurrent-source' WHERE id=?").run(f.order.orderId);
 else if(change==="payment")f.raw.prepare("DELETE FROM outbox_events WHERE aggregate_type='merchandise_payment_operation'").run();
 else if(change==="mapping")await f.revokeMapping();
 else f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();
 await assert.rejects(f.asOwner(()=>s.assertCurrent()));
 await assert.rejects(f.db.batch([...s.guardStatements,f.db.prepare("UPDATE merchandise_orders SET operation_token='unsafe-refund-source' WHERE id=?").bind(f.order.orderId)]));
 assert.notEqual(f.raw.prepare("SELECT operation_token FROM merchandise_orders WHERE id=?").get(f.order.orderId).operation_token,"unsafe-refund-source");
});

for(const patch of [{paymentTransactionId:999},{disputed:true},{invoiceIds:[901,902]},{grossMinor:1}])test("receipt-valid but economically inconsistent paid evidence rejects "+Object.keys(patch)[0],async t=>{
 const f=await fixture(t),row=f.raw.prepare("SELECT * FROM merchandise_orders WHERE id=?").get(f.order.orderId);
 const settlement=JSON.stringify({...JSON.parse(row.settlement_json),...patch}),payload=JSON.stringify({status:row.status,native:row.native_json,checkout:null,settlement});
 f.raw.prepare("UPDATE merchandise_orders SET settlement_json=? WHERE id=?").run(settlement,f.order.orderId);
 f.raw.prepare("UPDATE merchandise_order_events SET payload_json=?,receipt_sha256=? WHERE order_id=? AND order_version=?").run(payload,await f.deps.sha256Hex(payload),f.order.orderId,f.version);
 await assert.rejects(f.capture(),{code:"REFUND_PAID_ORDER_REQUIRED"});
});
