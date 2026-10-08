import assert from "node:assert/strict";
import {bookingPaymentFixture} from "/srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008/tests/support/booking-payment-fixture.mjs";
const results=[],zero={contracts:0,observations:0,audits:0,outbox:0};
async function run(name,fn){const clean=[];const f=await bookingPaymentFixture({after:cb=>clean.push(cb),mock:{method(object,key,value){const previous=object[key];object[key]=value;clean.push(()=>{object[key]=previous;});}}});try{await fn(f);results.push({name,passed:true});}finally{for(const cb of clean)await cb();}}
for(const [name,change] of [
 ["refund attributed to foreign parent",f=>{f.refund(100);f.native.get("payment.transaction:802").source_transaction_id=[999,"Foreign"];}],
 ["duplicate explicit refund order",f=>{f.refund(100);f.native.get("payment.transaction:802").sale_order_ids=[101,101];}],
 ["credit in another website",f=>{f.refund(100);f.native.get("account.move:502").website_id=[2,"Foreign"];}],
 ["credit against another invoice",f=>{f.refund(100);f.native.get("account.move:502").reversed_entry_id=[999,"Foreign"];}],
 ["refund same provider reference counted twice",f=>{f.refund(100,502);f.refund(100,503);f.native.get("payment.transaction:803").provider_reference="re_booking502";}],
 ["native refund with foreign currency",f=>{f.refund(100);f.native.get("payment.transaction:802").currency_id=[999,"Foreign"];}],
 ["native refund with foreign provider",f=>{f.refund(100);f.native.get("payment.transaction:802").provider_id=[999,"Foreign"];}],
 ["Stripe refund proof retargeted during reread",f=>{f.refund(100);let n=0;f.paymentControl.onStripeRead=path=>{if(path==="/v1/refunds/re_booking502"&&++n===2)f.stripe.get(path).charge="ch_foreign";};}],
]){
 await run(name,async f=>{change(f);await assert.rejects(f.reconcile());assert.deepEqual(f.counts(),zero);});
}
function interceptFirst(f,hook){const prepare=f.db.prepare;let triggered=false;function wrap(s){return new Proxy(s,{get(t,key){if(key==="bind")return(...args)=>wrap(t.bind(...args));if(key==="first")return async(...args)=>{const value=await t.first(...args);if(!triggered&&t.sql.includes("FROM instructor_booking_payment_observations")){triggered=true;await hook();}return value;};return Reflect.get(t,key);}});}f.db.prepare=sql=>wrap(prepare(sql));return()=>{f.db.prepare=prepare;assert.equal(triggered,true);};}
await run("Instructor revoked during financial projection loses all returned private records",async f=>{
 await f.reconcile();const restore=interceptFirst(f,()=>f.raw.prepare("UPDATE channel_memberships SET status='revoked',revoked_by='owner@fixture.test',revoked_at=CURRENT_TIMESTAMP,revocation_reason='Fixture' WHERE channel_id=?").run(f.channelId));
 const result=await f.asUser(()=>f.service.getInstructorBookings(f.db,f.user));restore();assert.deepEqual(result.bookings,[]);
});
await run("Actual request account changes during financial projection and cannot receive old records",async f=>{
 await f.reconcile();const restore=interceptFirst(f,()=>{f.deps.getCustomerContext().user={...f.customer,accountUserId:"clerk:user_foreign"};});
 await assert.rejects(f.asCustomer(()=>f.service.getCustomerBookings(f.db,f.customer)),e=>e.code==="ACCOUNT_REQUIRED");restore();
});
await run("Paired native booking receipt removed during payment proof prevents all financial commits",async f=>{
 let changed=false;f.paymentControl.onStripeRead=()=>{if(!changed){changed=true;f.raw.prepare("DELETE FROM outbox_events WHERE topic=?").run(f.service.BOOKING_TOPIC);}};
 await assert.rejects(f.reconcile(),e=>e.code==="BOOKING_RECEIPT_MISSING");assert.deepEqual(f.counts(),zero);
});
await run("Account-supplied mapping replacement during final native reread fails before persistence",async f=>{
 let n=0;f.paymentControl.onRead=r=>{if(r.model==="calendar.booking"&&++n===2)f.paymentControl.mapping={...f.paymentMapping,accountUserId:"clerk:user_foreign"};};
 await assert.rejects(f.reconcile(),e=>e.code==="BOOKING_PAYMENT_SOURCE_CHANGED");assert.deepEqual(f.counts(),zero);
});
console.log(JSON.stringify({scope:"Actual bounded native reader, service/receipt writer, account projection and migrated SQLite. Native/Stripe/verified identity ingress synthetic; no live native or payment calls.",results},null,2));
