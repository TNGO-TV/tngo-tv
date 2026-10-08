import {CommerceError} from "../domain/commerce-policy";
import {parseBookingPaymentBridgeRequest,parseBookingPaymentBridgeSource,type BookingPaymentBridgeObservation,type BookingPaymentBridgeReceipt} from "../domain/booking-payment-bridge";
import {getCommittedInstructorBooking} from "./instructor-bookings";
import {observeInstructorBookingPayment} from "./instructor-booking-payments";
import {loadBookingPaymentContract,latestBookingPaymentObservation,assertBookingPaymentContractReceipt,assertBookingPaymentObservationReceipt,type BookingPaymentObservationRow} from "./instructor-booking-payment-evidence";
import {bindBookingPaymentMapping,readBookingPaymentProof} from "./booking-payment-proof";
import {retrieveStripeTestObject} from "./stripe-academy";
import {sha256Hex} from "./crypto";
type Database=D1Database|D1DatabaseSession;
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const stable=(v:unknown)=>JSON.stringify(v);
/** Authenticated bridge only: HTTP root composes dedicated commerce authorization before this service.
 * VPS verifies native/provider evidence. This endpoint checks exact shape, account/source and sequence; it never has the native key. */
export function createBookingPaymentBridgeService({db,stripeRead=retrieveStripeTestObject}:{db:Database;stripeRead?:(path:string)=>Promise<unknown>}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 async function recovered(input:BookingPaymentBridgeObservation):Promise<BookingPaymentBridgeReceipt|null>{
  const c=await loadBookingPaymentContract(db,input.bookingId);if(!c)return null;
  await assertBookingPaymentContractReceipt(db,c);
  if(c.mapping_json!==stable(input.mapping)||c.mapping_sha256!==input.observation.mappingSha256)fail("BOOKING_PAYMENT_CONTRACT_CHANGED");
  // Receipt recovery is historical acknowledgement, never a rollback of the latest payment state.
  const rows=await db.prepare("SELECT * FROM instructor_booking_payment_observations WHERE contract_id=? AND sequence IN (?,?) ORDER BY sequence DESC")
   .bind(c.id,input.expectedFinancialSequence,input.expectedFinancialSequence+1).all<BookingPaymentObservationRow>();
  for(const r of rows.results??[]){
   if(r.booking_version!==input.bookingVersion||r.booking_source_sha256!==input.bookingSourceSha256||r.native_source_sha256!==input.observation.sourceSha256)continue;
   const o=await assertBookingPaymentObservationReceipt(db,c,r);
   const {observedAt:_previous,...previous}=o,{observedAt:_incoming,...incoming}=input.observation;void _previous;void _incoming;
   if(stable(previous)!==stable(incoming))fail("BOOKING_PAYMENT_RECEIPT_CONFLICT");
   return {accepted:true,bookingId:input.bookingId,observationId:r.id,replayed:true};
  }
  return null;
 }
 return {async handle(body:unknown):Promise<object>{
  const input=parseBookingPaymentBridgeRequest(body);
  if(input.operation==="observe"){
   if(await sha256Hex(stable(input.mapping))!==input.observation.mappingSha256)fail("BOOKING_BRIDGE_INVALID_REQUEST",400);
   const replay=await recovered(input);if(replay)return replay;
  }
  const b=await getCommittedInstructorBooking(db,input.bookingId);if(!b)fail("BOOKING_NOT_FOUND",404);
  if(b.source.payment!=="unverified")fail("BOOKING_PAYMENT_NOT_REQUIRED");
  const c=await loadBookingPaymentContract(db,b.id);if(c)await assertBookingPaymentContractReceipt(db,c);
  const latest=c?await latestBookingPaymentObservation(db,c.id):null;if(latest)await assertBookingPaymentObservationReceipt(db,c!,latest);
  const snapshot=parseBookingPaymentBridgeSource({schemaVersion:1,bookingId:b.id,bookingVersion:b.version,bookingSourceSha256:b.source.sourceSha256,expectedFinancialSequence:latest?.sequence??0,source:b.source});
  if(input.operation==="read")return snapshot;
  if(c&&c.mapping_json!==stable(input.mapping))fail("BOOKING_PAYMENT_CONTRACT_CHANGED");
  if(input.bookingVersion!==b.version||input.bookingSourceSha256!==b.source.sourceSha256)fail("BOOKING_PAYMENT_SOURCE_CHANGED");
  if(input.expectedFinancialSequence!==snapshot.expectedFinancialSequence)fail("BOOKING_PAYMENT_SEQUENCE_CHANGED");
  if(input.mapping.accountUserId!==b.source.customerAccountUserId||input.mapping.instructorChannelId!==b.source.instructorChannelId
   ||input.mapping.nativeEventId!==b.source.nativeEventId)fail("BOOKING_PAYMENT_MAPPING_INVALID");
  await bindBookingPaymentMapping(db,b,input.mapping);
  if(input.operation==="payment-proof"||input.providerProofRefs){
   const proof=await readBookingPaymentProof(stripeRead,input.mapping,input.providerProofRefs!);
   const current=await getCommittedInstructorBooking(db,b.id),currentContract=await loadBookingPaymentContract(db,b.id);
   const currentFinancial=currentContract?await latestBookingPaymentObservation(db,currentContract.id):null;
   if(!current||current.version!==b.version||current.source.sourceSha256!==b.source.sourceSha256)fail("BOOKING_PAYMENT_SOURCE_CHANGED");
   if((currentFinancial?.sequence??0)!==input.expectedFinancialSequence)fail("BOOKING_PAYMENT_SEQUENCE_CHANGED");
   await bindBookingPaymentMapping(db,current,input.mapping);
   if(input.operation==="payment-proof")return proof;
   const refunded=proof.refunds.reduce((sum,r)=>sum+Number(r.amount),0);
   if(input.observation.grossMinor!==proof.intent.amount||input.observation.paidMinor!==proof.intent.amount_received
    ||input.observation.refundedMinor!==proof.charge.amount_refunded||refunded!==proof.charge.amount_refunded||input.observation.disputed!==proof.charge.disputed)
    fail("BOOKING_PAYMENT_PROOF_MISMATCH");
  }
  if(Date.parse(input.observation.observedAt)<Date.now()-900000||latest&&input.observation.observedAt<latest.observed_at)fail("BOOKING_PAYMENT_OBSERVATION_EXPIRED");
  const result=await observeInstructorBookingPayment(db,{get:async(id,source)=>{
   if(id!==input.bookingId||source.sourceSha256!==input.bookingSourceSha256)fail("BOOKING_PAYMENT_SOURCE_CHANGED");
   return {mapping:input.mapping,observation:input.observation};
  }},input.bookingId,{bookingVersion:input.bookingVersion,bookingSourceSha256:input.bookingSourceSha256,financialSequence:input.expectedFinancialSequence});
  return {accepted:true,bookingId:input.bookingId,observationId:result.observationId,replayed:result.replayed} satisfies BookingPaymentBridgeReceipt;
 }};
}
