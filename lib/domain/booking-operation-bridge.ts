import {CommerceError} from "./commerce-policy";
import {parseBookingOperationRequest,type BookingOperationRequest} from "./booking-operations";
import type {NativeBookingObservation} from "../server/odoo-appointment-reader";
export type BookingOperationClaim={schemaVersion:1;operationId:string;version:number;claimToken:string;requestSha256:string;request:BookingOperationRequest};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>object(v)&&Object.keys(v).sort().join(" ")===keys;
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const hash=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const iso=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export const bookingOperationBridgeId=(v:unknown):v is string=>typeof v==="string"&&/^booking_op_[a-f0-9]{64}$/.test(v);
export function bookingBridgeInvalid():never{throw new CommerceError("BOOKING_OPERATION_BRIDGE_INVALID",400);}
export function parseBookingOperationClaim(v:unknown):BookingOperationClaim{
 if(!exact(v,"claimToken operationId request requestSha256 schemaVersion version")||v.schemaVersion!==1||!bookingOperationBridgeId(v.operationId)
  ||!positive(v.version)||!hash(v.requestSha256)||typeof v.claimToken!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v.claimToken))bookingBridgeInvalid();
 const request=parseBookingOperationRequest(v.request);
 if(v.operationId!=="booking_op_"+request.operationKey.split(":").at(-1))bookingBridgeInvalid();
 return {...structuredClone(v),request} as BookingOperationClaim;
}
export function parseBookingOperationObservation(v:unknown):NativeBookingObservation{
 if(!exact(v,"assignmentId companyId customerAccountUserId endsAt grossMinor instructorChannelId mappingRevision nativeCurrency nativeEventId nativePartnerId nativeTypeId observedAt organizationId payment scheduleBasedOn schemaVersion sourceSha256 sourceUpdatedAt startsAt status websiteId")
  ||v.schemaVersion!==1||v.organizationId!=="org_tngo"||v.companyId!==1||v.websiteId!==1||v.nativeCurrency!==null||v.grossMinor!==null
  ||![v.nativeEventId,v.nativeTypeId,v.nativePartnerId,v.assignmentId,v.mappingRevision].every(positive)
  ||typeof v.customerAccountUserId!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(v.customerAccountUserId)
  ||typeof v.instructorChannelId!=="string"||!/^[A-Za-z0-9_-]{1,200}$/.test(v.instructorChannelId)
  ||!["users","resources"].includes(String(v.scheduleBasedOn))||!["request","booked","attended","no_show","cancelled"].includes(String(v.status))
  ||!["not_required","unverified"].includes(String(v.payment))||![v.startsAt,v.endsAt,v.sourceUpdatedAt,v.observedAt].every(iso)
  ||String(v.startsAt)>=String(v.endsAt)||String(v.sourceUpdatedAt)>String(v.observedAt)||!hash(v.sourceSha256))bookingBridgeInvalid();
 return structuredClone(v) as NativeBookingObservation;
}
