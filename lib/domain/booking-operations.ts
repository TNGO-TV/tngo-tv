import {CommerceError} from "./commerce-policy";
import type {AppointmentOfferingMapping} from "../server/odoo-appointment-availability";
export type BookingOperationKind="reserve"|"cancel";
export type BookingOperationRequest={
 schemaVersion:1;organizationId:"org_tngo";companyId:1;websiteId:1;mode:"test";
 operationKey:string;kind:BookingOperationKind;accountUserId:string;accountScope:string;requestId:string;
 mapping:AppointmentOfferingMapping;startsAt:string;endsAt:string;capacity:number;
 bookingId:string|null;nativeEventId:number|null;nativeSourceSha256:string|null;nativeRevision:string|null;
 availabilitySourceSha256:string|null;
};
export type NativeBookingOperationReceipt={
 schemaVersion:1;operationKey:string;requestSha256:string;kind:BookingOperationKind;nativeEventId:number;
 status:"request"|"booked"|"cancelled";mode:"test";
};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const time=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function fail():never{throw new CommerceError("BOOKING_OPERATION_INVALID",400);}
export function parseBookingOfferingMapping(v:unknown):AppointmentOfferingMapping{
 if(!object(v)||Object.keys(v).sort().join(" ")!=="appointmentTypeId assignmentId companyId customerAccountUserId customerPartnerId instructorChannelId mappingRevision organizationId scheduleBasedOn schemaVersion websiteId"
  ||v.schemaVersion!==1||v.organizationId!=="org_tngo"||v.companyId!==1||v.websiteId!==1
  ||![v.appointmentTypeId,v.assignmentId,v.customerPartnerId,v.mappingRevision].every(positive)
  ||typeof v.customerAccountUserId!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(v.customerAccountUserId)
  ||typeof v.instructorChannelId!=="string"||!/^[A-Za-z0-9_-]{1,200}$/.test(v.instructorChannelId)
  ||!["users","resources"].includes(String(v.scheduleBasedOn)))fail();
 return structuredClone(v) as AppointmentOfferingMapping;
}
export function parseBookingOperationRequest(v:unknown):BookingOperationRequest{
 if(!object(v)||Object.keys(v).sort().join(" ")!=="accountScope accountUserId availabilitySourceSha256 bookingId capacity companyId endsAt kind mapping mode nativeEventId nativeRevision nativeSourceSha256 operationKey organizationId requestId schemaVersion startsAt websiteId"
  ||v.schemaVersion!==1||v.organizationId!=="org_tngo"||v.companyId!==1||v.websiteId!==1||v.mode!=="test"
  ||!["reserve","cancel"].includes(String(v.kind))||!digest(v.accountScope)
  ||typeof v.operationKey!=="string"||!/^tngo:booking:operation:[a-f0-9]{64}$/.test(v.operationKey)
  ||typeof v.requestId!=="string"||!/^[A-Za-z0-9_-]{16,100}$/.test(v.requestId)
  ||!time(v.startsAt)||!time(v.endsAt)||v.endsAt<=v.startsAt||Date.parse(v.endsAt)-Date.parse(v.startsAt)>7*86400000
  ||!positive(v.capacity)||v.capacity>100)fail();
 const mapping=parseBookingOfferingMapping(v.mapping);
 if(v.accountUserId!==mapping.customerAccountUserId||mapping.scheduleBasedOn==="users"&&v.capacity!==1)fail();
 if(v.kind==="reserve"){
  if(v.bookingId!==null||v.nativeEventId!==null||v.nativeRevision!==null||v.nativeSourceSha256!==null||!digest(v.availabilitySourceSha256))fail();
 }else if(typeof v.bookingId!=="string"||!/^instructor_[a-f0-9]{64}$/.test(v.bookingId)||!positive(v.nativeEventId)
  ||!time(v.nativeRevision)||!digest(v.nativeSourceSha256)||v.availabilitySourceSha256!==null)fail();
 return {...structuredClone(v),mapping} as BookingOperationRequest;
}
export function parseNativeBookingOperationReceipt(v:unknown,request:BookingOperationRequest,requestSha256:string):NativeBookingOperationReceipt{
 if(!object(v)||Object.keys(v).sort().join(" ")!=="kind mode nativeEventId operationKey requestSha256 schemaVersion status"
  ||v.schemaVersion!==1||v.operationKey!==request.operationKey||v.requestSha256!==requestSha256||!digest(requestSha256)
  ||v.kind!==request.kind||v.mode!=="test"||!positive(v.nativeEventId)
  ||request.kind==="reserve"&&!["request","booked"].includes(String(v.status))
  ||request.kind==="cancel"&&(v.status!=="cancelled"||v.nativeEventId!==request.nativeEventId))fail();
 return structuredClone(v) as NativeBookingOperationReceipt;
}
