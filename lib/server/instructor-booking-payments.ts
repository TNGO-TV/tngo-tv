import {CommerceError} from "../domain/commerce-policy";
import {bookingPaymentAllocation} from "../domain/booking-payments";
import {sha256Hex} from "./crypto";
import {getCommittedInstructorBooking} from "./instructor-bookings";
import {BOOKING_PAYMENT_TOPIC,loadBookingPaymentContract,latestBookingPaymentObservation,bookingPaymentContractPayload,
 assertBookingPaymentContractReceipt,assertBookingPaymentObservationReceipt,type BookingPaymentContractRow} from "./instructor-booking-payment-evidence";
import type {createBookingPaymentReader} from "./odoo-booking-payment-reader";
type Database=D1Database|D1DatabaseSession;
const stable=(v:unknown)=>JSON.stringify(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const hash=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const time=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function receiptStatements(db:Database,id:string,contractId:string,action:string,payload:string,now:string){
 return [
 db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
 SELECT ?,'org_tngo','native-booking-payment-bridge',?,'instructor_booking_payment',?,?,?,? WHERE changes()=1`).bind(id,action,contractId,id,payload,now),
 db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
 SELECT ?,'org_tngo',?,'instructor_booking_payment',?,?,?,? WHERE changes()=1`).bind(id,BOOKING_PAYMENT_TOPIC,contractId,payload,now,now),
 db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.payload_json=a.payload_json
 WHERE a.id=? AND a.entity_id=? AND a.action=? AND a.organization_id='org_tngo' AND a.payload_json=? AND o.topic=?)
 THEN 1 ELSE json_extract('incomplete booking payment receipt','$') END AS complete`).bind(id,contractId,action,payload,BOOKING_PAYMENT_TOPIC)];
}
/** A trusted native commerce operation, never a client supplied payment/mapping assertion. */
export async function observeInstructorBookingPayment(db:Database,reader:ReturnType<typeof createBookingPaymentReader>,bookingId:string,expected?:{bookingVersion:number;bookingSourceSha256:string;financialSequence:number}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const b=await getCommittedInstructorBooking(db,bookingId);if(!b)fail("BOOKING_NOT_FOUND",404);
 if(expected&&(b.version!==expected.bookingVersion||b.source.sourceSha256!==expected.bookingSourceSha256))fail("BOOKING_PAYMENT_SOURCE_CHANGED");
 const beforeContract=await loadBookingPaymentContract(db,bookingId);
 if(beforeContract)await assertBookingPaymentContractReceipt(db,beforeContract);
 const prior=beforeContract?await latestBookingPaymentObservation(db,beforeContract.id):null;
 if(prior)await assertBookingPaymentObservationReceipt(db,beforeContract!,prior);
 if(expected&&(prior?.sequence??0)!==expected.financialSequence)fail("BOOKING_PAYMENT_SEQUENCE_CHANGED");
 const {mapping:m,observation:o}=await reader.get(bookingId,b.source);
 if(m.bookingId!==bookingId||m.accountUserId!==b.source.customerAccountUserId||m.instructorChannelId!==b.source.instructorChannelId
  ||m.nativeEventId!==b.source.nativeEventId||m.mode!=="test"||m.organizationId!=="org_tngo"||m.companyId!==1||m.websiteId!==1
  ||o.nativeEventId!==b.source.nativeEventId||o.nativeBookingId!==m.nativeBookingId||o.mappingSha256!==await sha256Hex(stable(m))
  ||![o.nativeBookingId,o.nativeEventId,o.nativeOrderId,o.nativeOrderLineId,o.nativeInvoiceId,o.grossMinor].every(v=>Number.isSafeInteger(v)&&v>0)
  ||!Number.isSafeInteger(o.paidMinor)||![0,o.grossMinor].includes(o.paidMinor)||!Number.isSafeInteger(o.refundedMinor)||o.refundedMinor<0||o.refundedMinor>o.paidMinor
  ||typeof o.disputed!=="boolean"||!hash(o.sourceSha256)||!hash(o.mappingSha256)||!time(o.sourceUpdatedAt)||!time(o.observedAt)
  ||Date.parse(o.observedAt)>Date.now()+300000||o.sourceUpdatedAt>o.observedAt||! /^[A-Z]{3}$/.test(o.currency)||o.currency!==m.currency
  ||o.paymentState!==(o.disputed?"disputed":o.paidMinor===0?"pending":o.refundedMinor===o.grossMinor?"refunded":o.refundedMinor>0?"partially_refunded":"paid"))
  fail("BOOKING_PAYMENT_OBSERVATION_INVALID",503);
 const current=await getCommittedInstructorBooking(db,bookingId);
 if(!current||current.version!==b.version||current.source.sourceSha256!==b.source.sourceSha256)fail("BOOKING_PAYMENT_SOURCE_CHANGED");
 const contractId="booking_payment_"+await sha256Hex(bookingId),now=new Date().toISOString();
 const c:BookingPaymentContractRow={id:contractId,booking_id:bookingId,organization_id:"org_tngo",company_id:1,website_id:1,mode:"test",
  customer_account_user_id:b.source.customerAccountUserId,instructor_channel_id:b.source.instructorChannelId,native_event_id:o.nativeEventId,
  native_booking_id:o.nativeBookingId,native_order_id:o.nativeOrderId,native_order_line_id:o.nativeOrderLineId,native_invoice_id:o.nativeInvoiceId,
  mapping_json:stable(m),mapping_sha256:o.mappingSha256,gross_minor:o.grossMinor,currency:o.currency,created_at:beforeContract?.created_at??now};
 if(beforeContract&&(stable(bookingPaymentContractPayload(c))!==stable(bookingPaymentContractPayload(beforeContract))||beforeContract.mapping_json!==c.mapping_json))
  fail("BOOKING_PAYMENT_CONTRACT_CHANGED");
 if(prior&&(o.paidMinor<prior.paid_minor||o.refundedMinor<prior.refunded_minor||o.sourceUpdatedAt<prior.source_updated_at))fail("BOOKING_PAYMENT_STALE_OBSERVATION");
 if(prior?.native_source_sha256===o.sourceSha256&&prior.booking_version===b.version&&prior.booking_source_sha256===b.source.sourceSha256)
  return {bookingId,contractId,observationId:prior.id,replayed:true};
 const sequence=(prior?.sequence??0)+1,id="booking_payment_observation_"+await sha256Hex(stable([contractId,sequence,b.version,b.source.sourceSha256,o.sourceSha256]));
 const allocation=bookingPaymentAllocation(o),payload=stable({schemaVersion:1,contractId,observationId:id,sequence,bookingVersion:b.version,
  bookingSourceSha256:b.source.sourceSha256,observation:o,allocation,accountingAuthority:"odoo",remotePosting:"not_requested"});
 const currentGuard="EXISTS(SELECT 1 FROM instructor_booking_records WHERE id=? AND version=? AND source_sha256=?)";
 const statements:D1PreparedStatement[]=[];
 if(!beforeContract){
  statements.push(db.prepare(`INSERT INTO instructor_booking_payment_contracts
   (id,booking_id,organization_id,company_id,website_id,mode,customer_account_user_id,instructor_channel_id,native_event_id,native_booking_id,
    native_order_id,native_order_line_id,native_invoice_id,mapping_json,mapping_sha256,gross_minor,currency,created_at)
   SELECT ?,?,'org_tngo',1,1,'test',?,?,?,?,?,?,?,?,?,?,?,? WHERE `+currentGuard)
   .bind(c.id,c.booking_id,c.customer_account_user_id,c.instructor_channel_id,c.native_event_id,c.native_booking_id,c.native_order_id,c.native_order_line_id,
    c.native_invoice_id,c.mapping_json,c.mapping_sha256,c.gross_minor,c.currency,c.created_at,bookingId,b.version,b.source.sourceSha256));
  statements.push(...receiptStatements(db,contractId,contractId,"instructor.payment.linked",stable(bookingPaymentContractPayload(c)),now));
 }
 statements.push(db.prepare(`INSERT INTO instructor_booking_payment_observations
  (id,contract_id,sequence,booking_version,booking_source_sha256,native_source_sha256,source_updated_at,observed_at,gross_minor,paid_minor,refunded_minor,disputed,payment_state,observation_json,allocation_json)
  SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE `+currentGuard+
  " AND (SELECT coalesce(max(sequence),0) FROM instructor_booking_payment_observations WHERE contract_id=?)=?")
  .bind(id,c.id,sequence,b.version,b.source.sourceSha256,o.sourceSha256,o.sourceUpdatedAt,o.observedAt,o.grossMinor,o.paidMinor,o.refundedMinor,o.disputed?1:0,o.paymentState,stable(o),stable(allocation),
   bookingId,b.version,b.source.sourceSha256,c.id,sequence-1));
 statements.push(...receiptStatements(db,id,c.id,"instructor.payment.observed",payload,now));
 try{await db.batch(statements);}catch{
  const recovered=await loadBookingPaymentContract(db,bookingId),latest=recovered?await latestBookingPaymentObservation(db,recovered.id):null;
  if(recovered&&latest?.id===id){
   await assertBookingPaymentContractReceipt(db,recovered);await assertBookingPaymentObservationReceipt(db,recovered,latest);
   return {bookingId,contractId,observationId:id,replayed:true};
  }
  const fresh=await getCommittedInstructorBooking(db,bookingId);
  if(fresh?.version!==b.version||fresh?.source.sourceSha256!==b.source.sourceSha256||latest?.sequence!==prior?.sequence)fail("BOOKING_PAYMENT_SOURCE_CHANGED");
  fail("BOOKING_PAYMENT_COMMIT_UNAVAILABLE",503);
 }
 return {bookingId,contractId,observationId:id,replayed:false};
}
