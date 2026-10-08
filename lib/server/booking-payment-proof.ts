import {CommerceError} from "../domain/commerce-policy";
import type {BookingPaymentMapping} from "../domain/booking-payments";
import type {BookingPaymentProofRefs} from "../domain/booking-payment-bridge";
import {sha256Hex} from "./crypto";
import type {getCommittedInstructorBooking} from "./instructor-bookings";
type Database=D1Database|D1DatabaseSession;
type Row=Record<string,unknown>;
const stable=(v:unknown)=>JSON.stringify(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const MAP_TOPIC="tngo.odoo.instructor.payment.mapping.inactive";
async function mappingReceipt(db:Database,id:string,json:string){
 const r=await db.prepare(`SELECT a.payload_json AS payload FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json
 AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id WHERE a.id=? AND a.action='instructor.payment.mapping.bound'
 AND a.organization_id='org_tngo' AND a.entity_type='instructor_booking' AND o.topic=? AND o.aggregate_type='instructor_booking'`)
 .bind(id,MAP_TOPIC).first<{payload:string}>();
 if(!r)return false;
 if(r.payload!==json)fail("BOOKING_PAYMENT_MAPPING_ALREADY_BOUND");return true;
}
/** Scope comes from the authenticated VPS bridge's protected explicit mapping, not customer input. */
export async function bindBookingPaymentMapping(db:Database,b:NonNullable<Awaited<ReturnType<typeof getCommittedInstructorBooking>>>,mapping:BookingPaymentMapping){
 if(mapping.bookingId!==b.id||mapping.accountUserId!==b.source.customerAccountUserId||mapping.instructorChannelId!==b.source.instructorChannelId
  ||mapping.nativeEventId!==b.source.nativeEventId)fail("BOOKING_PAYMENT_MAPPING_INVALID");
 const id="booking_payment_mapping_"+await sha256Hex(b.id),json=stable({schemaVersion:1,bookingId:b.id,mapping,mappingSha256:await sha256Hex(stable(mapping))});
 if(await mappingReceipt(db,id,json))return;
 try{
  await db.batch([
   db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
    SELECT ?,'org_tngo','protected-commerce-bridge','instructor.payment.mapping.bound','instructor_booking',?,?,?
    WHERE EXISTS(SELECT 1 FROM instructor_booking_records WHERE id=? AND version=? AND source_sha256=?)`)
    .bind(id,b.id,id,json,b.id,b.version,b.source.sourceSha256),
   db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
    SELECT ?,'org_tngo',?,'instructor_booking',?,?,? WHERE changes()=1`).bind(id,MAP_TOPIC,b.id,json,new Date().toISOString()),
   db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json
    WHERE a.id=? AND a.payload_json=? AND o.topic=?) THEN 1 ELSE json_extract('incomplete booking mapping receipt','$') END`).bind(id,json,MAP_TOPIC),
  ]);
 }catch{if(await mappingReceipt(db,id,json))return;fail("BOOKING_PAYMENT_MAPPING_UNAVAILABLE",503);}
}
const row=(v:unknown):Row=>{if(!v||typeof v!=="object"||Array.isArray(v))fail("BOOKING_PAYMENT_PROOF_UNAVAILABLE",503);return v as Row;};
const positive=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>0;
const money=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
/** Fixed Worker-side Stripe test reads; callers cannot supply paths or receive provider bodies/secrets. */
export async function readBookingPaymentProof(read:(path:string)=>Promise<unknown>,mapping:Pick<BookingPaymentMapping,"currency"|"stripeCustomerId">,refs:BookingPaymentProofRefs){
 const get=async(path:string)=>{try{return row(await read(path));}catch(e){if(e instanceof CommerceError)throw e;fail("BOOKING_PAYMENT_PROOF_UNAVAILABLE",503);}};
 const i=await get("/v1/payment_intents/"+refs.paymentIntentId);
 if(i.id!==refs.paymentIntentId||i.object!=="payment_intent"||i.livemode!==false||i.customer!==mapping.stripeCustomerId
  ||i.currency!==mapping.currency.toLowerCase()||!positive(i.amount)||i.amount_received!==i.amount||i.status!=="succeeded"
  ||typeof i.latest_charge!=="string"||!/^ch_[A-Za-z0-9]{1,180}$/.test(i.latest_charge)||typeof i.description!=="string"||i.description.length<1||i.description.length>255)
  fail("BOOKING_STRIPE_PAYMENT_UNVERIFIED");
 const c=await get("/v1/charges/"+i.latest_charge);
 if(c.id!==i.latest_charge||c.object!=="charge"||c.livemode!==false||c.customer!==mapping.stripeCustomerId||c.payment_intent!==i.id
  ||c.currency!==i.currency||c.amount!==i.amount||c.paid!==true||c.captured!==true||c.status!=="succeeded"
  ||!money(c.amount_refunded)||Number(c.amount_refunded)>Number(c.amount)||typeof c.disputed!=="boolean")fail("BOOKING_STRIPE_PAYMENT_UNVERIFIED");
 const refunds:Row[]=[];
 for(const id of refs.refundIds){
  const r=await get("/v1/refunds/"+id);
  if(r.id!==id||r.object!=="refund"||r.payment_intent!==i.id||r.charge!==c.id||r.currency!==i.currency||!positive(r.amount)||r.status!=="succeeded")
   fail("BOOKING_STRIPE_REFUND_UNVERIFIED");
  refunds.push({id:r.id,object:r.object,payment_intent:r.payment_intent,charge:r.charge,amount:r.amount,currency:r.currency,status:r.status});
 }
 return {
  intent:{id:i.id,object:i.object,livemode:i.livemode,customer:i.customer,currency:i.currency,amount:i.amount,amount_received:i.amount_received,status:i.status,latest_charge:i.latest_charge,description:i.description},
  charge:{id:c.id,object:c.object,livemode:c.livemode,customer:c.customer,payment_intent:c.payment_intent,currency:c.currency,amount:c.amount,paid:c.paid,captured:c.captured,status:c.status,amount_refunded:c.amount_refunded,disputed:c.disputed},
  refunds
 };
}
