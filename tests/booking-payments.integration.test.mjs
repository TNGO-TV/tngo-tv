import assert from "node:assert/strict";
import test from "node:test";
import {bookingPaymentFixture} from "./support/booking-payment-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
const zero={contracts:0,observations:0,audits:0,outbox:0};
test("actual installed native chain records payment and integer18% gross allocation through closed transport",async t=>{
 const f=await bookingPaymentFixture(t);assert.equal((await f.state()).bookings[0].paymentStatus,"unverified");
 const result=await f.reconcile(),p=await f.financial();
 assert.equal(result.replayed,false);assert.equal(p.paymentState,"paid");assert.equal(p.grossMinor,12345);
 assert.equal(p.allocation.platformMinor,2222);assert.equal(p.allocation.participantMinor,10123);assert.equal(p.allocation.monthlyFeeMinor,0);
 assert.deepEqual(p.allocation.dataPricing,{status:"unpriced",tariffId:null,amountMinor:null});assert.equal(p.allocation.settlement,"unreleased");
 assert.equal(JSON.stringify(p).includes("DO_NOT_PERSIST"),false);assert.equal(JSON.stringify(p).includes("nativeInvoiceId"),false);
 assert.deepEqual(f.counts(),{contracts:1,observations:1,audits:2,outbox:2});
 for(const request of f.calls)assert.ok(["read","search_read"].includes(request.method));
});
test("exact retry and lost acknowledgement persist one paired observation",async t=>{
 const f=await bookingPaymentFixture(t);f.control.failAfterCommit=true;
 assert.equal((await f.reconcile()).replayed,true);assert.equal((await f.reconcile()).replayed,true);
 assert.deepEqual(f.counts(),{contracts:1,observations:1,audits:2,outbox:2});
});
test("atomic batches rollback partial evidence and permit recovery",async t=>{
 const f=await bookingPaymentFixture(t);f.control.skipOutbox=true;
 await assert.rejects(f.reconcile(),/BOOKING_PAYMENT_COMMIT_UNAVAILABLE/);assert.deepEqual(f.counts(),zero);
 f.control.skipOutbox=false;await f.reconcile();assert.equal((await f.financial()).paymentState,"paid");
});
test("concurrent identical reconciliations converge to a single payment observation",async t=>{
 const f=await bookingPaymentFixture(t),results=await Promise.all([f.reconcile(),f.reconcile()]);
 assert.equal(results.filter(r=>!r.replayed).length,1);assert.deepEqual(f.counts(),{contracts:1,observations:1,audits:2,outbox:2});
});
test("current-booking CAS rejects changed state during commit without financial events",async t=>{
 const f=await bookingPaymentFixture(t);
 // Do not recurse into the fixture's serialized batch; simulate a concurrent already committed version directly.
 f.control.beforeBatch=()=>f.raw.prepare("UPDATE instructor_booking_records SET version=version+1 WHERE id=?").run(f.bookingId);
 await assert.rejects(f.reconcile(),/BOOKING_PAYMENT_SOURCE_CHANGED/);assert.deepEqual(f.counts(),zero);
});
test("refund partitions conserve the same gross allocation as a single full refund",async t=>{
 const f=await bookingPaymentFixture(t);await f.reconcile();
 for(const [minor,id]of [[1,502],[99,503],[12245,504]]){f.refund(minor,id);await f.reconcile();const p=await f.financial();
  assert.equal(p.allocation.platformMinor+p.allocation.participantMinor,p.grossMinor-p.refundedMinor);}
 const p=await f.financial();assert.equal(p.paymentState,"refunded");assert.equal(p.allocation.platformMinor,0);assert.equal(p.allocation.participantMinor,0);
 assert.equal(p.allocation.settlement,"refunded");assert.equal(f.counts().observations,4);
});
test("dispute clear and reopen append observations even when old snapshot recurs",async t=>{
 const f=await bookingPaymentFixture(t);await f.reconcile();f.charge.disputed=true;await f.reconcile();
 assert.equal((await f.financial()).allocation.settlement,"held");
 f.charge.disputed=false;await f.reconcile();assert.equal((await f.financial()).allocation.settlement,"unreleased");
 f.charge.disputed=true;await f.reconcile();assert.equal(f.counts().observations,4);
 assert.equal((await f.financial()).paymentState,"disputed");
});
test("booking cancellation retains paid revenue and unpriced immutable data without inferring refund",async t=>{
 const f=await bookingPaymentFixture(t);await f.reconcile();await f.usage(await f.measurement(f.bookingId));
 f.status("cancelled");await f.observe();await f.reconcile();const b=(await f.state()).bookings[0];
 assert.equal(b.status,"cancelled");assert.equal(b.paymentStatus,"paid");assert.equal(b.payment.refundedMinor,0);assert.equal(b.grossMinor,12345);
 assert.equal(b.measuredBytes,123456);assert.equal(b.dataPricing.amountMinor,null);assert.equal(f.counts().observations,2);
});
test("native state without independent payment proof remains pending",async t=>{
 const f=await bookingPaymentFixture(t);f.native.get("payment.transaction:701").state="pending";
 f.native.get("account.move:501").payment_state="not_paid";f.native.get("account.move:501").amount_residual="123.45";
 await f.reconcile();assert.equal((await f.financial()).paymentState,"pending");assert.equal((await f.financial()).paidMinor,0);assert.equal(f.stripeCalls.length,0);
 f.native.get("payment.transaction:701").state="done";f.native.get("account.move:501").payment_state="paid";f.native.get("account.move:501").amount_residual=0;
 await f.reconcile();assert.equal((await f.financial()).paymentState,"paid");
});
test("verified native ZAR remains ZAR in financial projection and stored allocation",async t=>{
 const f=await bookingPaymentFixture(t);f.paymentMapping.currency="ZAR";f.native.get("res.currency:2").name="ZAR";f.intent.currency="zar";f.charge.currency="zar";
 await f.reconcile();assert.equal((await f.financial()).allocation.currency,"ZAR");
});
test("existing native commerce composition runs the concrete closed payment reader and ledger",async t=>{
 const f=await bookingPaymentFixture(t),appointment=await load("lib/server/odoo-appointment-reader.ts",f.deps);
 const composer=await load("lib/server/odoo-native-commerce.ts",{...f.deps,...appointment});
 const api=composer.createTngoNativeCommerceInterface({db:f.db,appointments:{read:async r=>r.args.ids.map(id=>structuredClone(f.native.get(r.model+":"+id))).filter(Boolean),mappings:{get:async()=>f.mapping}},bookingPayments:f.paymentOptions});
 assert.equal(api.capabilities.bookingPaymentObservation,"configured");await api.bookings.observePayment(f.bookingId);
 assert.equal((await f.financial()).paymentState,"paid");assert.equal(api.capabilities.remoteCancellation,"not_enabled");
 assert.equal(api.capabilities.dataTariff,null);
});
test("customer isolation and current instructor revocation protect financial projections",async t=>{
 const f=await bookingPaymentFixture(t);await f.reconcile();
 const other=await f.as({...f.customer,accountUserId:"clerk:user_other"},()=>f.service.getCustomerBookings(f.db,{...f.customer,accountUserId:"clerk:user_other"}));
 assert.deepEqual(other.bookings,[]);
 const mine=await f.asUser(()=>f.service.getInstructorBookings(f.db,f.user));assert.equal(mine.bookings[0].payment.paidMinor,12345);
 f.raw.prepare("UPDATE channel_memberships SET status='revoked',revoked_by='owner@fixture.test',revoked_at=CURRENT_TIMESTAMP,revocation_reason='Fixture' WHERE channel_id=?").run(f.channelId);
 assert.deepEqual((await f.asUser(()=>f.service.getInstructorBookings(f.db,f.user))).bookings,[]);
});
for(const [name,mutate] of [
 ["mapping account",f=>f.paymentMapping.accountUserId="clerk:user_other"],
 ["mapping instructor",f=>f.paymentMapping.instructorChannelId="foreign"],
 ["mapping site",f=>f.paymentMapping.websiteId=2],
 ["native calendar booking event",f=>f.native.get("calendar.booking:71").calendar_event_id=[999,"Foreign"]],
 ["native calendar booking customer",f=>f.native.get("calendar.booking:71").partner_id=[999,"Foreign"]],
 ["native event mixed sale lines",f=>f.native.get("calendar.event:51").sale_order_line_ids=[201,999]],
 ["order line mixed native bookings",f=>f.native.get("sale.order.line:201").calendar_booking_ids=[71,999]],
 ["appointment product",f=>f.native.get("appointment.type:31").product_id=[999,"Foreign"]],
 ["order tenant",f=>f.native.get("sale.order:101").company_id=[2,"Foreign"]],
 ["order site",f=>f.native.get("sale.order:101").website_id=[2,"Foreign"]],
 ["invoice booking link",f=>f.native.get("calendar.booking:71").account_move_id=[999,"Foreign"]],
 ["invoice account",f=>f.native.get("account.move:501").partner_id=[999,"Foreign"]],
 ["invoice line sale relation",f=>f.native.get("account.move.line:601").sale_line_ids=[999]],
 ["payment order relation",f=>f.native.get("payment.transaction:701").sale_order_ids=[101,999]],
 ["Stripe live mode",f=>f.intent.livemode=true],
 ["Stripe customer",f=>f.charge.customer="cus_other"],
 ["Stripe native reference",f=>f.intent.description="Other order"],
 ["incomplete native search",f=>f.paymentControl.extraSearch=true],
 ["unverified provider",f=>f.native.get("payment.provider:801").code="custom"],
 ["unposted invoice",f=>f.native.get("account.move:501").state="draft"],
 ["noncanonical money",f=>f.native.get("sale.order:101").amount_total="123.456"],
 ]){
 test("rejects "+name+" without persisting financial evidence",async t=>{
  const f=await bookingPaymentFixture(t);mutate(f);await assert.rejects(f.reconcile());assert.deepEqual(f.counts(),zero);
 });
}
test("native cancellation does not prove refund while exact full refund permits a canceled order",async t=>{
 const f=await bookingPaymentFixture(t);f.native.get("sale.order:101").state="cancel";
 await assert.rejects(f.reconcile(),/BOOKING_NATIVE_PAYMENT_INVOICE_PENDING/);f.refund(12345);await f.reconcile();
 assert.equal((await f.financial()).paymentState,"refunded");
});
for(const relation of [[999],[101,999]])test("rejects explicit contradictory native refund order "+JSON.stringify(relation),async t=>{
 const f=await bookingPaymentFixture(t);f.refund(100);f.native.get("payment.transaction:802").sale_order_ids=relation;
 await assert.rejects(f.reconcile(),/BOOKING_NATIVE_REFUND_UNVERIFIED|BOOKING_NATIVE_PAYMENT_SCOPE_CHANGED/);assert.deepEqual(f.counts(),zero);
});
test("accepts exact child refund and rejects positive native refund amounts",async t=>{
 const f=await bookingPaymentFixture(t);f.refund(100);f.native.get("payment.transaction:802").sale_order_ids=[101];
 await f.reconcile();assert.equal((await f.financial()).refundedMinor,100);
 f.native.get("payment.transaction:802").amount="1.00";await assert.rejects(f.reconcile(),/BOOKING_NATIVE_REFUND_UNVERIFIED/);
 assert.equal(f.counts().observations,1);
});
test("native and Stripe refunds must reconcile exactly without monetary regression",async t=>{
 const f=await bookingPaymentFixture(t);await f.reconcile();f.refund(100);await f.reconcile();
 f.native.delete("payment.transaction:802");f.native.delete("account.move:502");f.charge.amount_refunded=0;
 await assert.rejects(f.reconcile(),/BOOKING_PAYMENT_STALE_OBSERVATION/);assert.equal((await f.financial()).refundedMinor,100);
});
test("native data retargeted during Stripe proof fails closed",async t=>{
 const f=await bookingPaymentFixture(t);f.paymentControl.onStripeRead=()=>{f.native.get("sale.order.line:201").calendar_booking_ids=[999];};
 await assert.rejects(f.reconcile(),/BOOKING_NATIVE_SOURCE_CHANGED/);assert.deepEqual(f.counts(),zero);
});
test("mapping revision changed during evidence retrieval fails closed",async t=>{
 const f=await bookingPaymentFixture(t);f.paymentControl.onStripeRead=()=>{f.paymentControl.mapping={...f.paymentMapping,revision:2};};
 await assert.rejects(f.reconcile(),/BOOKING_PAYMENT_SOURCE_CHANGED/);assert.deepEqual(f.counts(),zero);
});
test("missing paired financial receipt hides records until evidence is restored",async t=>{
 const f=await bookingPaymentFixture(t);const result=await f.reconcile();
 f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(result.observationId);
 await assert.rejects(f.state(),/Unexpected|503/);
 await assert.rejects(f.reconcile(),/BOOKING_PAYMENT_EVIDENCE_UNAVAILABLE/);
});

for(const [field,value] of [["charge","ch_other"],["payment_intent","pi_other"],["status","pending"],["amount",101],["currency","zar"]]){
 test("individual Stripe refund "+field+" must match the native child and exact original charge",async t=>{
  const f=await bookingPaymentFixture(t);f.refund(100);f.stripe.get("/v1/refunds/re_booking502")[field]=value;
  await assert.rejects(f.reconcile(),/BOOKING_STRIPE_REFUND_UNVERIFIED/);assert.deepEqual(f.counts(),zero);
 });
}
test("financial identity and observations remain immutable at the database boundary",async t=>{
 const f=await bookingPaymentFixture(t);await f.reconcile();
 for(const sql of ["UPDATE instructor_booking_payment_contracts SET currency='ZAR'","DELETE FROM instructor_booking_payment_contracts",
  "UPDATE instructor_booking_payment_observations SET paid_minor=0","DELETE FROM instructor_booking_payment_observations"])
  assert.throws(()=>f.raw.exec(sql),/immutable|retained/);
});

test("native payment transport rejects arbitrary writes, fields and cross-company scopes before credentials",async t=>{
 const f=await bookingPaymentFixture(t);let keys=0,calls=0;
 const read=f.deps.createBookingPaymentTransport({getApiKey:async()=>{keys++;return "fixture_key";},fetch:async()=>{calls++;throw Error("Unexpected native call");}});
 const base={model:"calendar.booking",method:"read",args:{ids:[71],fields:["id","order_line_id"],context:{allowed_company_ids:[1],website_id:1,active_test:false}}};
 for(const input of [{...base,method:"create"},{...base,model:"ir.config_parameter"},{...base,args:{...base.args,fields:["id","booking_token"]}},
  {...base,args:{...base.args,context:{...base.args.context,allowed_company_ids:[2]}}},{...base,method:"search_read",args:{fields:["id"],domain:[],limit:101,order:"id asc",context:base.args.context}}])
  await assert.rejects(read(input),/BOOKING_PAYMENT_NATIVE_READ_NOT_ALLOWED/);
 assert.equal(keys,0);assert.equal(calls,0);
});
test("closed transport rejects a response with unrequested native fields",async t=>{
 const f=await bookingPaymentFixture(t),read=f.deps.createBookingPaymentTransport({getApiKey:async()=>"fixture",fetch:async()=>Response.json([{id:71,order_line_id:[201,"Line"],booking_token:"SHOULD_NOT_REACH_READER"}])});
 await assert.rejects(read({model:"calendar.booking",method:"read",args:{ids:[71],fields:["id","order_line_id"],context:{allowed_company_ids:[1],website_id:1,active_test:false}}}),/BOOKING_PAYMENT_NATIVE_RESPONSE_INVALID/);
});
test("future appointment schedule can carry payment proof without treating future schedule as a future observation",async t=>{
 const f=await bookingPaymentFixture(t);
 const nativeDate=ms=>new Date(ms).toISOString().slice(0,19).replace("T"," ");
 const start=nativeDate(Date.now()+86400000),stop=nativeDate(Date.now()+90000000);
 Object.assign(f.native.get("calendar.event:51"),{start,stop});Object.assign(f.native.get("calendar.booking:71"),{start,stop});
 const source=await f.source.get(51),result=await f.paymentReader.get(f.bookingId,source);
 assert.equal(result.observation.paymentState,"paid");
});
