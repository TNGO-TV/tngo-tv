import {CommerceError} from "../domain/commerce-policy";
import {bookingPaymentAllocation,type BookingPaymentObservation} from "../domain/booking-payments";
import {sha256Hex} from "./crypto";
type Database=D1Database|D1DatabaseSession;
export const BOOKING_PAYMENT_TOPIC="tngo.odoo.instructor.payment.inactive";
export type BookingPaymentContractRow={id:string;booking_id:string;organization_id:string;company_id:number;website_id:number;mode:string;
 customer_account_user_id:string;instructor_channel_id:string;native_event_id:number;native_booking_id:number;native_order_id:number;
 native_order_line_id:number;native_invoice_id:number;mapping_json:string;mapping_sha256:string;gross_minor:number;currency:string;created_at:string};
export type BookingPaymentObservationRow={id:string;contract_id:string;sequence:number;booking_version:number;booking_source_sha256:string;
 native_source_sha256:string;source_updated_at:string;observed_at:string;gross_minor:number;paid_minor:number;refunded_minor:number;disputed:number;
 payment_state:string;observation_json:string;allocation_json:string};
const stable=(v:unknown)=>JSON.stringify(v);
function fail():never{throw new CommerceError("BOOKING_PAYMENT_EVIDENCE_UNAVAILABLE",503);}
export const loadBookingPaymentContract=(db:Database,id:string)=>db.prepare("SELECT * FROM instructor_booking_payment_contracts WHERE booking_id=? AND organization_id='org_tngo'").bind(id).first<BookingPaymentContractRow>();
export const latestBookingPaymentObservation=(db:Database,id:string)=>db.prepare("SELECT * FROM instructor_booking_payment_observations WHERE contract_id=? ORDER BY sequence DESC LIMIT 1").bind(id).first<BookingPaymentObservationRow>();
export const bookingPaymentContractPayload=(c:BookingPaymentContractRow)=>({schemaVersion:1,contractId:c.id,bookingId:c.booking_id,
 organizationId:c.organization_id,companyId:c.company_id,websiteId:c.website_id,mode:c.mode,
 accountUserId:c.customer_account_user_id,instructorChannelId:c.instructor_channel_id,nativeEventId:c.native_event_id,nativeBookingId:c.native_booking_id,
 nativeOrderId:c.native_order_id,nativeOrderLineId:c.native_order_line_id,nativeInvoiceId:c.native_invoice_id,
 mappingSha256:c.mapping_sha256,grossMinor:c.gross_minor,currency:c.currency,accountingAuthority:"odoo",remotePosting:"not_requested"});
async function receipt(db:Database,id:string,contractId:string,action:string){
 const r=await db.prepare(`SELECT a.payload_json AS payload FROM audit_events a JOIN outbox_events o
 ON o.id=a.id AND o.organization_id=a.organization_id AND o.payload_json=a.payload_json AND o.aggregate_id=a.entity_id
 WHERE a.id=? AND a.entity_id=? AND a.organization_id='org_tngo' AND a.action=? AND a.entity_type='instructor_booking_payment'
 AND o.topic=? AND o.aggregate_type='instructor_booking_payment'`).bind(id,contractId,action,BOOKING_PAYMENT_TOPIC).first<{payload:string}>();
 if(!r)fail();return r.payload;
}
export async function assertBookingPaymentContractReceipt(db:Database,c:BookingPaymentContractRow){
 if(c.organization_id!=="org_tngo"||c.company_id!==1||c.website_id!==1||c.mode!=="test"||await sha256Hex(c.mapping_json)!==c.mapping_sha256
  ||await receipt(db,c.id,c.id,"instructor.payment.linked")!==stable(bookingPaymentContractPayload(c)))fail();
 const m=JSON.parse(c.mapping_json);
 if(m.bookingId!==c.booking_id||m.accountUserId!==c.customer_account_user_id||m.instructorChannelId!==c.instructor_channel_id
  ||m.nativeEventId!==c.native_event_id||m.nativeBookingId!==c.native_booking_id||m.currency!==c.currency)fail();
}
export async function assertBookingPaymentObservationReceipt(db:Database,c:BookingPaymentContractRow,r:BookingPaymentObservationRow){
 const o=JSON.parse(r.observation_json) as BookingPaymentObservation;
 const payload={schemaVersion:1,contractId:c.id,observationId:r.id,sequence:r.sequence,bookingVersion:r.booking_version,bookingSourceSha256:r.booking_source_sha256,
  observation:o,allocation:bookingPaymentAllocation(o),accountingAuthority:"odoo",remotePosting:"not_requested"};
 if(r.contract_id!==c.id||o.nativeEventId!==c.native_event_id||o.nativeBookingId!==c.native_booking_id||o.nativeOrderId!==c.native_order_id
  ||o.nativeOrderLineId!==c.native_order_line_id||o.nativeInvoiceId!==c.native_invoice_id||o.mappingSha256!==c.mapping_sha256||o.currency!==c.currency
  ||o.grossMinor!==c.gross_minor||o.grossMinor!==r.gross_minor||o.paidMinor!==r.paid_minor||o.refundedMinor!==r.refunded_minor
  ||o.disputed!==(r.disputed===1)||o.paymentState!==r.payment_state||o.sourceSha256!==r.native_source_sha256
  ||o.sourceUpdatedAt!==r.source_updated_at||o.observedAt!==r.observed_at
  ||stable(bookingPaymentAllocation(o))!==r.allocation_json||await receipt(db,r.id,c.id,"instructor.payment.observed")!==stable(payload))fail();
 return o;
}
/** Called only after account or current instructor authority selected the booking. Native IDs stay server-side. */
export async function getBookingPaymentProjection(db:Database,bookingId:string){
 const c=await loadBookingPaymentContract(db,bookingId);if(!c)return null;
 await assertBookingPaymentContractReceipt(db,c);
 const r=await latestBookingPaymentObservation(db,c.id);if(!r)fail();
 const o=await assertBookingPaymentObservationReceipt(db,c,r),allocation=bookingPaymentAllocation(o);
 return {mode:"test" as const,paymentState:o.paymentState,currency:o.currency,grossMinor:o.grossMinor,paidMinor:o.paidMinor,refundedMinor:o.refundedMinor,
  disputed:o.disputed,observedAt:o.observedAt,allocation,accountingAuthority:"odoo" as const,remotePosting:"not_requested" as const};
}
