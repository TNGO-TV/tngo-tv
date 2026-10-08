import {CommerceError} from "./commerce-policy";
import type {BookingPaymentMapping,BookingPaymentObservation} from "./booking-payments";
import type {NativeBookingObservation} from "../server/odoo-appointment-reader";
export const BOOKING_PAYMENT_BRIDGE_MAX_BYTES=32768;
export type BookingPaymentBridgeSource={schemaVersion:1;bookingId:string;bookingVersion:number;bookingSourceSha256:string;expectedFinancialSequence:number;source:NativeBookingObservation};
export type BookingPaymentProofRefs={paymentIntentId:string;refundIds:string[]};
export type BookingPaymentBridgeProof=Omit<BookingPaymentBridgeSource,"source">&{operation:"payment-proof";mapping:BookingPaymentMapping;providerProofRefs:BookingPaymentProofRefs};
export type BookingPaymentBridgeObservation=Omit<BookingPaymentBridgeSource,"source">&{operation:"observe";mapping:BookingPaymentMapping;observation:BookingPaymentObservation;providerProofRefs:BookingPaymentProofRefs|null};
export type BookingPaymentBridgeReceipt={accepted:true;bookingId:string;observationId:string;replayed:boolean};
export const bookingBridgeId=(v:unknown):v is string=>typeof v==="string"&&/^instructor_[a-f0-9]{64}$/.test(v);
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const natural=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
const hash=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const iso=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const account=(v:unknown)=>typeof v==="string"&&/^clerk:user_[A-Za-z0-9]{1,180}$/.test(v);
const channel=(v:unknown)=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,200}$/.test(v);
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys;
function invalid():never{throw new CommerceError("BOOKING_BRIDGE_INVALID_REQUEST",400);}
export function parseBookingPaymentMapping(v:unknown):BookingPaymentMapping{
 if(!exact(v,"accountUserId bookingId companyId currency currencyId instructorChannelId mode nativeBookingId nativeEventId organizationId productId revision schemaVersion stripeCustomerId websiteId")
  ||v.schemaVersion!==1||v.organizationId!=="org_tngo"||v.companyId!==1||v.websiteId!==1||v.mode!=="test"||!bookingBridgeId(v.bookingId)
  ||!account(v.accountUserId)||!channel(v.instructorChannelId)||![v.nativeBookingId,v.nativeEventId,v.productId,v.currencyId,v.revision].every(positive)
  ||typeof v.currency!=="string"||!/^[A-Z]{3}$/.test(v.currency)||typeof v.stripeCustomerId!=="string"||!/^cus_[A-Za-z0-9]{1,180}$/.test(v.stripeCustomerId))invalid();
 return structuredClone(v) as BookingPaymentMapping;
}
export function parseBookingPaymentObservation(v:unknown):BookingPaymentObservation{
 if(!exact(v,"currency disputed grossMinor mappingSha256 nativeBookingId nativeCreditNoteIds nativeEventId nativeInvoiceId nativeOrderId nativeOrderLineId nativePaymentId observedAt paidMinor paymentState refundedMinor sourceSha256 sourceUpdatedAt")
  ||![v.nativeBookingId,v.nativeEventId,v.nativeInvoiceId,v.nativeOrderId,v.nativeOrderLineId,v.grossMinor].every(positive)
  ||v.nativePaymentId!==null&&!positive(v.nativePaymentId)||!Array.isArray(v.nativeCreditNoteIds)||v.nativeCreditNoteIds.length>100
  ||v.nativeCreditNoteIds.some(id=>!positive(id))||new Set(v.nativeCreditNoteIds).size!==v.nativeCreditNoteIds.length
  ||!natural(v.paidMinor)||!natural(v.refundedMinor)||![0,v.grossMinor].includes(v.paidMinor)||v.refundedMinor>v.paidMinor
  ||typeof v.disputed!=="boolean"||v.disputed&&v.paidMinor===0||typeof v.currency!=="string"||!/^[A-Z]{3}$/.test(v.currency)
  ||!hash(v.mappingSha256)||!hash(v.sourceSha256)||!iso(v.sourceUpdatedAt)||!iso(v.observedAt)
  ||String(v.sourceUpdatedAt)>String(v.observedAt)||Date.parse(String(v.observedAt))>Date.now()+300000
  ||v.paymentState!==(v.disputed?"disputed":v.paidMinor===0?"pending":v.refundedMinor===v.grossMinor?"refunded":Number(v.refundedMinor)>0?"partially_refunded":"paid"))invalid();
 return structuredClone(v) as BookingPaymentObservation;
}
export function parseBookingPaymentBridgeSource(v:unknown):BookingPaymentBridgeSource{
 if(!exact(v,"bookingId bookingSourceSha256 bookingVersion expectedFinancialSequence schemaVersion source")||v.schemaVersion!==1||!bookingBridgeId(v.bookingId)
  ||!positive(v.bookingVersion)||!hash(v.bookingSourceSha256)||!natural(v.expectedFinancialSequence)||v.expectedFinancialSequence>=Number.MAX_SAFE_INTEGER)invalid();
 const s=v.source;
 if(!exact(s,"assignmentId companyId customerAccountUserId endsAt grossMinor instructorChannelId mappingRevision nativeCurrency nativeEventId nativePartnerId nativeTypeId observedAt organizationId payment scheduleBasedOn schemaVersion sourceSha256 sourceUpdatedAt startsAt status websiteId")
  ||s.schemaVersion!==1||s.organizationId!=="org_tngo"||s.companyId!==1||s.websiteId!==1||s.payment!=="unverified"
  ||s.nativeCurrency!==null||s.grossMinor!==null||!account(s.customerAccountUserId)||!channel(s.instructorChannelId)
  ||![s.nativeEventId,s.nativePartnerId,s.nativeTypeId,s.assignmentId,s.mappingRevision].every(positive)
  ||!["users","resources"].includes(String(s.scheduleBasedOn))||!["request","booked","attended","no_show","cancelled"].includes(String(s.status))
  ||![s.startsAt,s.endsAt,s.sourceUpdatedAt,s.observedAt].every(iso)||String(s.startsAt)>=String(s.endsAt)
  ||s.sourceSha256!==v.bookingSourceSha256)invalid();
 return structuredClone(v) as BookingPaymentBridgeSource;
}
export function parseBookingPaymentProofRefs(v:unknown):BookingPaymentProofRefs{
 if(!exact(v,"paymentIntentId refundIds")||typeof v.paymentIntentId!=="string"||!/^pi_[A-Za-z0-9]{1,180}$/.test(v.paymentIntentId)
  ||!Array.isArray(v.refundIds)||v.refundIds.length>100||v.refundIds.some(id=>typeof id!=="string"||!/^re_[A-Za-z0-9]{1,180}$/.test(id))
  ||new Set(v.refundIds).size!==v.refundIds.length)invalid();
 return structuredClone(v) as BookingPaymentProofRefs;
}
export function parseBookingPaymentBridgeRequest(v:unknown):{operation:"read";bookingId:string}|BookingPaymentBridgeObservation|BookingPaymentBridgeProof{
 if(exact(v,"bookingId operation")&&v.operation==="read"&&bookingBridgeId(v.bookingId))return {operation:"read",bookingId:v.bookingId};
 if(!exact(v,"bookingId bookingSourceSha256 bookingVersion expectedFinancialSequence mapping observation operation providerProofRefs schemaVersion")
  &&!exact(v,"bookingId bookingSourceSha256 bookingVersion expectedFinancialSequence mapping operation providerProofRefs schemaVersion"))invalid();
 if(!["observe","payment-proof"].includes(String(v.operation))||v.schemaVersion!==1||!bookingBridgeId(v.bookingId)||!positive(v.bookingVersion)||!hash(v.bookingSourceSha256)
  ||!natural(v.expectedFinancialSequence)||v.expectedFinancialSequence>=Number.MAX_SAFE_INTEGER)invalid();
 const mapping=parseBookingPaymentMapping(v.mapping);
 if(mapping.bookingId!==v.bookingId)invalid();
 if(v.operation==="payment-proof"){
  if(Object.hasOwn(v,"observation")||parseBookingPaymentProofRefs(v.providerProofRefs).refundIds.length>20)invalid();
  return {...v,mapping,providerProofRefs:parseBookingPaymentProofRefs(v.providerProofRefs)} as BookingPaymentBridgeProof;
 }
 const observation=parseBookingPaymentObservation(v.observation),providerProofRefs=v.providerProofRefs===null?null:parseBookingPaymentProofRefs(v.providerProofRefs);
 if(mapping.nativeEventId!==observation.nativeEventId||mapping.nativeBookingId!==observation.nativeBookingId||mapping.currency!==observation.currency
  ||(observation.paidMinor>0)!==Boolean(providerProofRefs))invalid();
 return {...v,mapping,observation,providerProofRefs} as BookingPaymentBridgeObservation;
}
