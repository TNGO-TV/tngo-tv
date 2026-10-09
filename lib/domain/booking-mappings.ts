import {FRESH_BOOKING_COPY} from "../server/odoo-booking-fresh-copy-profile";
import {PRIVATE_COPY_RESERVATION_SHA256,PRIVATE_COPY_CANCELLATION_SHA256} from "../server/odoo-booking-private-copy-profile";
import {CommerceError} from "./commerce-policy";
import {parseBookingOfferingMapping} from "./booking-operations";
import {sha256Hex} from "../server/crypto";
import {ONLINE_BOOKING_RESERVATION_SOURCE_SHA256} from "../server/odoo-online-booking-reservation";
import {ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256} from "../server/odoo-online-booking-cancellation";
export const BOOKING_MAPPING_EVIDENCE_TTL_MS=10*60*1000;
export const bookingMappingCanonical=(v:unknown):string=>JSON.stringify(v,(_k,item)=>object(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
export type BookingOfferingPolicy={offeringActive:boolean;websitePublished:boolean;scheduleBasedOn:"users"|"resources";assignmentIds:number[];manageCapacity:boolean;hasPaymentStep:boolean;
 questionCount:number;maxBookings:number;durationMinutes:number;minScheduleHours:number;maxScheduleDays:number;assignmentCapacity:number;shareable:boolean};
export type BookingMappingEvidence={schemaVersion:1;mappingSha256:string;observedAt:string;nativeSourceSha256:string;
 policy:BookingOfferingPolicy;reservationActionSha256:string|null;cancellationActionSha256:string|null;reserveSupported:boolean;cancelSupported:boolean};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string)=>object(v)&&Object.keys(v).sort().join(" ")===keys;
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const instant=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const nonnegative=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
function fail():never{throw new CommerceError("BOOKING_MAPPING_INVALID",400);}
export function parseBookingOfferingPolicy(v:unknown):BookingOfferingPolicy{
 if(!exact(v,"assignmentCapacity assignmentIds durationMinutes hasPaymentStep manageCapacity maxBookings maxScheduleDays minScheduleHours offeringActive questionCount scheduleBasedOn shareable websitePublished"))fail();
 const p=v as Record<string,unknown>;
 if(typeof p.offeringActive!=="boolean"||typeof p.websitePublished!=="boolean"||!["users","resources"].includes(String(p.scheduleBasedOn))||!Array.isArray(p.assignmentIds)||p.assignmentIds.length<1||p.assignmentIds.length>1000
  ||p.assignmentIds.some(id=>!positive(id))||new Set(p.assignmentIds).size!==p.assignmentIds.length
  ||typeof p.manageCapacity!=="boolean"||typeof p.hasPaymentStep!=="boolean"||typeof p.shareable!=="boolean"
  ||!Number.isSafeInteger(p.questionCount)||Number(p.questionCount)<0||!Number.isSafeInteger(p.maxBookings)||Number(p.maxBookings)<0
  ||!nonnegative(p.durationMinutes)||p.durationMinutes<=0||p.durationMinutes>10080
  ||!nonnegative(p.minScheduleHours)||!nonnegative(p.maxScheduleDays)||!positive(p.assignmentCapacity)||p.assignmentCapacity>10000
  ||p.scheduleBasedOn==="users"&&(p.assignmentCapacity!==1||p.shareable!==false))fail();
 return structuredClone(v) as BookingOfferingPolicy;
}
export function bookingPolicySupportsReserve(value:BookingOfferingPolicy){
 const p=parseBookingOfferingPolicy(value);
 return p.offeringActive&&p.websitePublished&&p.assignmentIds.length===1&&!p.hasPaymentStep&&p.questionCount===0&&p.maxBookings===0;
}
export function privateCopyBookingPolicySupportsReserve(value:BookingOfferingPolicy,freshCopy=false){
 const p=parseBookingOfferingPolicy(value);return p.offeringActive&&!p.websitePublished&&p.scheduleBasedOn==="resources"&&p.assignmentIds.length===1&&p.assignmentIds[0]===(freshCopy?FRESH_BOOKING_COPY.resourceId:1)&&!p.hasPaymentStep&&p.questionCount===0&&p.maxBookings===1&&!p.manageCapacity&&p.assignmentCapacity===1&&!p.shareable;
}
export function parseBookingMappingEvidence(v:unknown):BookingMappingEvidence{return parseEvidence(v,false);}
export function parsePrivateCopyBookingMappingEvidence(v:unknown,freshCopy=false):BookingMappingEvidence{return parseEvidence(v,true,freshCopy);}
function parseEvidence(v:unknown,privateCopy:boolean,freshCopy=false):BookingMappingEvidence{
 if(!exact(v,"cancelSupported cancellationActionSha256 mappingSha256 nativeSourceSha256 observedAt policy reservationActionSha256 reserveSupported schemaVersion"))fail();
 const e=v as Record<string,unknown>,policy=parseBookingOfferingPolicy(e.policy);
 if(e.schemaVersion!==1||!digest(e.mappingSha256)||!digest(e.nativeSourceSha256)||!instant(e.observedAt)
  ||e.reservationActionSha256!==null&&e.reservationActionSha256!==(privateCopy?(freshCopy?FRESH_BOOKING_COPY.reservationSha256:PRIVATE_COPY_RESERVATION_SHA256):ONLINE_BOOKING_RESERVATION_SOURCE_SHA256)
  ||e.cancellationActionSha256!==null&&e.cancellationActionSha256!==(privateCopy?(freshCopy?FRESH_BOOKING_COPY.cancellationSha256:PRIVATE_COPY_CANCELLATION_SHA256):ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256)
  ||e.reserveSupported!==(e.reservationActionSha256!==null&&(privateCopy?privateCopyBookingPolicySupportsReserve(policy,freshCopy):bookingPolicySupportsReserve(policy)))
  ||e.cancelSupported!==(e.cancellationActionSha256!==null&&policy.offeringActive))fail();
 return {...structuredClone(e),policy} as BookingMappingEvidence;
}
export async function bookingMappingSha256(value:unknown){return sha256Hex(bookingMappingCanonical(parseBookingOfferingMapping(value)));}
export async function bookingMappingEvidenceSha256(value:unknown){return sha256Hex(bookingMappingCanonical(parseBookingMappingEvidence(value)));}
