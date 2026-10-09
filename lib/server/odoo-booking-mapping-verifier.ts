import {FRESH_BOOKING_COPY} from "./odoo-booking-fresh-copy-profile";
import {PRIVATE_COPY_RESERVATION_SHA256,PRIVATE_COPY_CANCELLATION_SHA256} from "./odoo-booking-private-copy-profile";
import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOfferingMapping} from "../domain/booking-operations";
import {bookingMappingCanonical,bookingMappingSha256,bookingPolicySupportsReserve,parseBookingOfferingPolicy,parseBookingMappingEvidence,parsePrivateCopyBookingMappingEvidence,privateCopyBookingPolicySupportsReserve} from "../domain/booking-mappings";
import {createOdooBookingJson2,createOdooBookingCopyJson2,createOdooBookingFreshCopyJson2} from "./odoo-booking-json2";
import {ONLINE_BOOKING_RESERVATION_SOURCE_SHA256} from "./odoo-online-booking-reservation";
import {ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256} from "./odoo-online-booking-cancellation";
import {sha256Hex} from "./crypto";
type Options=Parameters<typeof createOdooBookingJson2>[0]&{now?:()=>number};
type Row=Record<string,unknown>;
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ref=(v:unknown)=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
const READ_CONTEXT={allowed_company_ids:[1] as [1],website_id:1 as const,active_test:false as const};
const ACTION_CONTEXT={...READ_CONTEXT,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true,mail_notify_force_send:false,calendar_no_mail:true};
function fail():never{throw new CommerceError("NATIVE_BOOKING_MAPPING_UNVERIFIED",409);}
function ids(v:unknown):number[]{if(!Array.isArray(v)||v.length>1000||v.some(n=>!positive(n))||new Set(v).size!==v.length)fail();return v as number[];}
/** Read-only verification of an owner-reviewed mapping and the exact installed
 * native action identities. It never creates a contact, offering, action or grant. */
export function createOdooBookingMappingVerifier(options:Options){return createMappingVerifier(options,createOdooBookingJson2);}
export function createOdooBookingCopyMappingVerifier(options:Options,freshCopy=false){return createMappingVerifier(options,freshCopy?createOdooBookingFreshCopyJson2:createOdooBookingCopyJson2,true,freshCopy);}
function createMappingVerifier(options:Options,createTransport:typeof createOdooBookingJson2,privateCopy=false,freshCopy=false){
 const {now=Date.now,...transportOptions}=options;
 if(typeof now!=="function")fail();
 const fixed={reservation:transportOptions.reservation===undefined?undefined:structuredClone(transportOptions.reservation),
  cancellation:transportOptions.cancellation===undefined?undefined:structuredClone(transportOptions.cancellation)};
 const {read,rpc}=createTransport({...transportOptions,...fixed});
 async function one(model:Parameters<typeof read>[0]["model"],id:number,fields:string[]){
  const rows=await read({model,method:"read",args:{ids:[id],fields,context:structuredClone(READ_CONTEXT)}});
  if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].id!==id)fail();return rows[0] as Row;
 }
 async function action(kind:"reservation"|"cancellation"){
  const d=fixed[kind];if(!d)return null;
  const moduleName=kind==="reservation"?"appointment":"calendar",modelName=kind==="reservation"?"appointment.type":"calendar.event",
   actionName=kind==="reservation"?"reserve_test_booking":"cancel_test_booking",
   modelXml=kind==="reservation"?"model_appointment_type":"model_calendar_event",
   hash=privateCopy?(kind==="reservation"?(freshCopy?FRESH_BOOKING_COPY.reservationSha256:PRIVATE_COPY_RESERVATION_SHA256):(freshCopy?FRESH_BOOKING_COPY.cancellationSha256:PRIVATE_COPY_CANCELLATION_SHA256)):(kind==="reservation"?ONLINE_BOOKING_RESERVATION_SOURCE_SHA256:ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256);
  for(const [moduleValue,name,model,id] of [
   [freshCopy?FRESH_BOOKING_COPY.module:"tngo_booking_operations_online",actionName,"ir.actions.server",d.actionId],
   ["base","group_system","res.groups",d.administratorGroupId],[moduleName,modelXml,"ir.model",d.modelId]]){
   const found=await rpc("ir.model.data","search_read",{domain:[["module","=",moduleValue],["name","=",name],["model","=",model]],
    fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(ACTION_CONTEXT)});
   if(!Array.isArray(found)||found.length!==1||!object(found[0])||found[0].res_id!==id||found[0].model!==model)fail();
  }
  const actions=await rpc("ir.actions.server","read",{ids:[d.actionId],fields:["model_id","state","group_ids","code","website_published","binding_model_id","write_date"],context:structuredClone(ACTION_CONTEXT)});
  const models=await rpc("ir.model","read",{ids:[d.modelId],fields:["model"],context:structuredClone(ACTION_CONTEXT)});
  if(!Array.isArray(actions)||actions.length!==1||!object(actions[0])||!Array.isArray(models)||models.length!==1||!object(models[0]))fail();
  const a=actions[0];
  if(a.id!==d.actionId||models[0].id!==d.modelId||models[0].model!==modelName||ref(a.model_id)!==d.modelId||a.state!=="code"
   ||bookingMappingCanonical(a.group_ids)!==bookingMappingCanonical([d.administratorGroupId])||a.website_published!==false||a.binding_model_id!==false
   ||typeof a.write_date!=="string"||typeof a.code!=="string"||await sha256Hex(a.code.trim())!==hash)fail();
  return {descriptor:d,codeSha256:hash,writeDate:a.write_date};
 }
 return {async verify(input:unknown){
  const mapping=parseBookingOfferingMapping(input);
  if(privateCopy&&(mapping.appointmentTypeId!==(freshCopy?FRESH_BOOKING_COPY.typeId:1)||mapping.assignmentId!==(freshCopy?FRESH_BOOKING_COPY.resourceId:1)||mapping.customerPartnerId!==(freshCopy?FRESH_BOOKING_COPY.customerId:61)||mapping.scheduleBasedOn!=="resources"))fail();
  async function snapshot(){
   const website=await one("website",1,["id","company_id"]);
   const offering=await one("appointment.type",mapping.appointmentTypeId,["id","active","website_id","website_published","schedule_based_on",
    "staff_user_ids","resource_ids","manage_capacity","has_payment_step","question_ids","max_bookings","appointment_duration","min_schedule_hours","max_schedule_days","write_date",...(privateCopy?["appointment_tz"]:[])]);
   const assignment=await one(mapping.scheduleBasedOn==="users"?"res.users":"appointment.resource",mapping.assignmentId,
    ["id","active","company_id",...(mapping.scheduleBasedOn==="resources"?["capacity","shareable"]:[])]);
   const partner=await one("res.partner",mapping.customerPartnerId,["id","active","company_id"]);
   if(privateCopy&&offering.appointment_tz!==(freshCopy?FRESH_BOOKING_COPY.timezone:"UTC"))fail();
   if(ref(website.company_id)!==1||ref(offering.website_id)!==1||offering.schedule_based_on!==mapping.scheduleBasedOn
    ||typeof offering.active!=="boolean"||typeof offering.website_published!=="boolean"
    ||assignment.active!==true||ref(assignment.company_id)!==1||partner.active!==true||partner.company_id!==false&&ref(partner.company_id)!==1
    ||typeof offering.write_date!=="string")fail();
   const assigned=ids(mapping.scheduleBasedOn==="users"?offering.staff_user_ids:offering.resource_ids);
   if(!assigned.includes(mapping.assignmentId))fail();
   const policy=parseBookingOfferingPolicy({scheduleBasedOn:mapping.scheduleBasedOn,offeringActive:offering.active,websitePublished:offering.website_published,
    assignmentIds:assigned,manageCapacity:offering.manage_capacity,hasPaymentStep:offering.has_payment_step,questionCount:ids(offering.question_ids).length,
    maxBookings:offering.max_bookings,durationMinutes:typeof offering.appointment_duration==="number"?offering.appointment_duration*60:null,
    minScheduleHours:offering.min_schedule_hours,maxScheduleDays:offering.max_schedule_days,
    assignmentCapacity:mapping.scheduleBasedOn==="users"?1:assignment.capacity,shareable:mapping.scheduleBasedOn==="users"?false:assignment.shareable});
   return {website,offering,assignment,partner,policy,reservation:await action("reservation"),cancellation:await action("cancellation")};
  }
  const before=await snapshot(),after=await snapshot();
  if(bookingMappingCanonical(before)!==bookingMappingCanonical(after))fail();
  return (privateCopy?(v:unknown)=>parsePrivateCopyBookingMappingEvidence(v,freshCopy):parseBookingMappingEvidence)({schemaVersion:1,mappingSha256:await bookingMappingSha256(mapping),observedAt:new Date(now()).toISOString(),
   nativeSourceSha256:await sha256Hex(bookingMappingCanonical({mapping,native:after})),policy:after.policy,
   reservationActionSha256:after.reservation?.codeSha256??null,cancellationActionSha256:after.cancellation?.codeSha256??null,
   reserveSupported:!!after.reservation&&(privateCopy?privateCopyBookingPolicySupportsReserve(after.policy,freshCopy):bookingPolicySupportsReserve(after.policy)),cancelSupported:!!after.cancellation&&after.policy.offeringActive});
 }};
}
