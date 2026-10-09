import {FRESH_BOOKING_COPY} from "./odoo-booking-fresh-copy-profile";
import { CommerceError } from "../domain/commerce-policy";
import { sha256Hex } from "./crypto";
import type { AppointmentReader } from "./odoo-appointment-reader";
export type AppointmentOfferingMapping = {
 schemaVersion:1;organizationId:"org_tngo";companyId:1;websiteId:1;appointmentTypeId:number;
 customerPartnerId:number;customerAccountUserId:string;instructorChannelId:string;
 scheduleBasedOn:"users"|"resources";assignmentId:number;mappingRevision:number;
};
export type NativeAvailabilityQuery = {typeId:number;assignmentId:number;scheduleBasedOn:"users"|"resources";capacity:number;month:number;year:number};
export type NativeAvailabilityRead = (query:NativeAvailabilityQuery)=>Promise<unknown>;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ref=(v:unknown)=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
function fail(code:string):never{throw new CommerceError(code,409);}
const keys=(v:Record<string,unknown>,expected:string)=>Object.keys(v).sort().join(" ")===expected;
function canonicalTime(v:unknown){if(typeof v!=="string")fail("APPOINTMENT_WINDOW_INVALID");
 const n=Date.parse(v);if(!Number.isFinite(n)||new Date(n).toISOString()!==v)fail("APPOINTMENT_WINDOW_INVALID");return n;}
function nativeTime(v:unknown){if(typeof v!=="string"||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v))fail("NATIVE_AVAILABILITY_INVALID");
 const n=Date.parse(v.replace(" ","T")+"Z");if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,19)!==v.replace(" ","T"))fail("NATIVE_AVAILABILITY_INVALID");return n;}
function relation(v:unknown){if(!Array.isArray(v)||v.length>1000||v.some(x=>!positive(x))||new Set(v).size!==v.length)fail("NATIVE_AVAILABILITY_INVALID");return v as number[];}
const TYPE_FIELDS=["id","active","website_id","website_published","schedule_based_on","staff_user_ids","resource_ids","manage_capacity","has_payment_step","write_date"];
type AvailabilityOptions={
 read:AppointmentReader;availability:NativeAvailabilityRead;
 mappings:{get(accountUserId:string,instructorChannelId:string):Promise<AppointmentOfferingMapping|null>};now?:()=>number;
};
export function createOdooAppointmentAvailability(options:AvailabilityOptions){return createAvailability(options,false);}
export function createOdooPrivateCopyAppointmentAvailability(options:AvailabilityOptions,freshCopy=false){return createAvailability(options,true,freshCopy);}
function createAvailability(options:AvailabilityOptions,privateCopy:boolean,freshCopy=false){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!options||typeof options.read!=="function"||typeof options.availability!=="function"||typeof options.mappings?.get!=="function")fail("APPOINTMENT_AVAILABILITY_UNAVAILABLE");
 const now=options.now??Date.now,context={allowed_company_ids:[1] as [1],website_id:1 as const,active_test:false as const};
 async function one(model:Parameters<AppointmentReader>[0]["model"],id:number,fields:string[]){
  const rows=await options.read({model,method:"read",args:{ids:[id],fields,context}});
  if(!Array.isArray(rows)||rows.length!==1||!obj(rows[0])||rows[0].id!==id||fields.some(f=>!Object.hasOwn(rows[0],f)))fail("NATIVE_AVAILABILITY_INVALID");
  return structuredClone(rows[0]);
 }
 async function authority(m:AppointmentOfferingMapping){
  if(privateCopy&&(m.appointmentTypeId!==(freshCopy?FRESH_BOOKING_COPY.typeId:1)||m.assignmentId!==(freshCopy?FRESH_BOOKING_COPY.resourceId:1)||m.customerPartnerId!==(freshCopy?FRESH_BOOKING_COPY.customerId:61)||m.scheduleBasedOn!=="resources"))fail("PRIVATE_COPY_FIXTURE_CHANGED");
  const website=await one("website",1,["id","company_id"]);
  const type=await one("appointment.type",m.appointmentTypeId,[...TYPE_FIELDS,...(privateCopy?["appointment_tz"]:[])]);
  const assignment=await one(m.scheduleBasedOn==="users"?"res.users":"appointment.resource",m.assignmentId,
   ["id","active","company_id",...(m.scheduleBasedOn==="resources"?["capacity"]:[])]);
  const customer=await one("res.partner",m.customerPartnerId,["id","active","company_id"]);
  if(privateCopy&&type.appointment_tz!==(freshCopy?FRESH_BOOKING_COPY.timezone:"UTC"))fail("PRIVATE_COPY_TIMEZONE_CHANGED");
  if(ref(website.company_id)!==1||type.active!==true||type.website_published!==(privateCopy?false:true)||ref(type.website_id)!==1
   ||type.schedule_based_on!==m.scheduleBasedOn||typeof type.manage_capacity!=="boolean"||typeof type.has_payment_step!=="boolean"
   ||!relation(m.scheduleBasedOn==="users"?type.staff_user_ids:type.resource_ids).includes(m.assignmentId)
   ||assignment.active!==true||ref(assignment.company_id)!==1||customer.active!==true
   ||customer.company_id!==false&&ref(customer.company_id)!==1)fail("NATIVE_AVAILABILITY_SCOPE_CHANGED");
  nativeTime(type.write_date);
  if(m.scheduleBasedOn==="resources"&&(!positive(assignment.capacity)||assignment.capacity>10000))fail("NATIVE_AVAILABILITY_INVALID");
  return {website,type,assignment,customer};
 }
 async function get(account:string,value:unknown){
  if(!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(account))throw new CommerceError("ACCOUNT_REQUIRED",401);
  if(!obj(value)||!keys(value,"capacity endUtc instructorChannelId startUtc timezone")
   ||typeof value.instructorChannelId!=="string"||!/^[A-Za-z0-9_-]{1,200}$/.test(value.instructorChannelId)
   ||!positive(value.capacity)||value.capacity>100||typeof value.timezone!=="string"||value.timezone.length>100
   ||!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,3}$/.test(value.timezone))fail("APPOINTMENT_QUERY_INVALID");
  let timezone:string;try{timezone=new Intl.DateTimeFormat("en",{timeZone:value.timezone}).resolvedOptions().timeZone;}catch{fail("APPOINTMENT_QUERY_INVALID");}
  const start=canonicalTime(value.startUtc),end=canonicalTime(value.endUtc),stamp=now();
  if(start<stamp||start>stamp+366*86400000||end<=start||end-start>31*86400000)fail("APPOINTMENT_WINDOW_INVALID");
  const raw=await options.mappings.get(account,value.instructorChannelId);
  if(!raw)throw new CommerceError("APPOINTMENT_OFFERING_UNAVAILABLE",404);
  const m=structuredClone(raw);
  if(!obj(m)||!keys(m,"appointmentTypeId assignmentId companyId customerAccountUserId customerPartnerId instructorChannelId mappingRevision organizationId scheduleBasedOn schemaVersion websiteId")
   ||m.schemaVersion!==1||m.organizationId!=="org_tngo"||m.companyId!==1||m.websiteId!==1
   ||m.customerAccountUserId!==account||m.instructorChannelId!==value.instructorChannelId
   ||![m.appointmentTypeId,m.customerPartnerId,m.assignmentId,m.mappingRevision].every(positive)||!["users","resources"].includes(m.scheduleBasedOn))
   fail("NATIVE_AVAILABILITY_MAPPING_INVALID");
  const before=await authority(m),capacity=value.capacity;
  if((m.scheduleBasedOn==="users"||before.type.manage_capacity===false)&&capacity!==1
   ||m.scheduleBasedOn==="resources"&&capacity>Number(before.assignment.capacity))fail("APPOINTMENT_CAPACITY_UNAVAILABLE");
  const cursor=new Date(start);cursor.setUTCDate(1);cursor.setUTCHours(0,0,0,0);
  const slots=new Map<string,{startsAt:string;endsAt:string;capacity:number}>();let scanned=0;
  for(let monthCount=0;cursor.getTime()<end;monthCount++,cursor.setUTCMonth(cursor.getUTCMonth()+1)){
   if(monthCount>=3)fail("APPOINTMENT_WINDOW_INVALID");
   const result=await options.availability({typeId:m.appointmentTypeId,assignmentId:m.assignmentId,scheduleBasedOn:m.scheduleBasedOn,
    capacity,month:cursor.getUTCMonth()+1,year:cursor.getUTCFullYear()});
   if(!obj(result))fail("NATIVE_AVAILABILITY_INVALID");
   if(!Object.keys(result).length)continue; // Native client explicitly treats {} as no eligible entity.
   if(!Array.isArray(result.slots)||result.slots.length>13)fail("NATIVE_AVAILABILITY_INVALID");
   for(const month of result.slots){
    if(!obj(month)||!Array.isArray(month.weeks)||month.weeks.length>6)fail("NATIVE_AVAILABILITY_INVALID");
    for(const week of month.weeks){
     if(!Array.isArray(week)||week.length>7)fail("NATIVE_AVAILABILITY_INVALID");
     for(const day of week){
      if(!obj(day)||!Array.isArray(day.slots)||day.slots.length>200)fail("NATIVE_AVAILABILITY_INVALID");
      for(const slot of day.slots){
       if(++scanned>5000||!obj(slot)||typeof slot.url_parameters!=="string"||slot.url_parameters.length>2048)fail("NATIVE_AVAILABILITY_INVALID");
       const entities=slot[m.scheduleBasedOn==="users"?"available_staff_users":"available_resources"];
       if(!Array.isArray(entities)||entities.length>100||entities.some(e=>!obj(e)||!positive(e.id))||new Set(entities.map(e=>e.id)).size!==entities.length)fail("NATIVE_AVAILABILITY_INVALID");
       const entity=entities.find(e=>e.id===m.assignmentId);if(!entity)continue;
       if(m.scheduleBasedOn==="resources"&&(!positive(entity.capacity)||entity.capacity<capacity))continue;
       const params=new URLSearchParams(slot.url_parameters);
       for(const key of params.keys())if(params.getAll(key).length!==1||!["date_time","duration","timezone","staff_user_id","available_resource_ids","resource_selected_id","asked_capacity","allday","use_any_entity"].includes(key))fail("NATIVE_AVAILABILITY_INVALID");
       if(params.has("timezone")&&params.get("timezone")!=="UTC"||params.has("allday")&&params.get("allday")!=="0"
        ||params.has("asked_capacity")&&params.get("asked_capacity")!==String(capacity)
        ||params.has("staff_user_id")&&(m.scheduleBasedOn!=="users"||params.get("staff_user_id")!==String(m.assignmentId))
        ||params.has("resource_selected_id")&&(m.scheduleBasedOn!=="resources"||params.get("resource_selected_id")!==String(m.assignmentId))
        ||params.has("use_any_entity")&&params.get("use_any_entity")!=="0")fail("NATIVE_AVAILABILITY_INVALID");
       if(params.has("available_resource_ids")){
        let ids:unknown;try{ids=JSON.parse(params.get("available_resource_ids")!);}catch{fail("NATIVE_AVAILABILITY_INVALID");}
        const selected=relation(ids);
        if(m.scheduleBasedOn!=="resources"||!selected.includes(m.assignmentId)||selected.some(id=>!relation(before.type.resource_ids).includes(id)))fail("NATIVE_AVAILABILITY_SCOPE_CHANGED");
       }
       const from=nativeTime(params.get("date_time")),duration=params.get("duration");
       if(!duration||! /^\d+(?:\.\d{1,16})?$/.test(duration))fail("NATIVE_AVAILABILITY_INVALID");
       const milliseconds=Number(duration)*3600000,rounded=Math.round(milliseconds);
       if(!Number.isSafeInteger(rounded)||rounded<1000||rounded>7*86400000||Math.abs(rounded-milliseconds)>0.001)fail("NATIVE_AVAILABILITY_INVALID");
       const to=from+rounded;
       if(from<start||to>end||from<now())continue;
       // URLs and native names/tokens are not returned; this is an observation, not a booking capability.
       const key=from+":"+to;slots.set(key,{startsAt:new Date(from).toISOString(),endsAt:new Date(to).toISOString(),capacity});
      }
     }
    }
   }
  }
  const after=await authority(m),fresh=await options.mappings.get(account,value.instructorChannelId);
  if(JSON.stringify(before)!==JSON.stringify(after)||JSON.stringify(m)!==JSON.stringify(fresh))fail("NATIVE_AVAILABILITY_SOURCE_CHANGED");
  const values=[...slots.values()].sort((a,b)=>a.startsAt.localeCompare(b.startsAt)||a.endsAt.localeCompare(b.endsAt));
  const observedAt=new Date(now()).toISOString();
  const sourceSha256=await sha256Hex(JSON.stringify({mapping:m,authority:after,values,startUtc:value.startUtc,endUtc:value.endUtc}));
  return {schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,instructorChannelId:m.instructorChannelId,
   accountScope:await sha256Hex(JSON.stringify(["tngo-appointment-availability-v1",account,m.instructorChannelId,m.mappingRevision])),
   startUtc:value.startUtc,endUtc:value.endUtc,timezone,capacity,slots:values,observedAt,sourceSha256,
   status:values.length?"available":"none",reservation:"native_atomic_contract_unverified",
   payment:after.type.has_payment_step?"unverified":"not_required",currency:null,grossMinor:null,dataChargeMinor:null};
 }
 return {get};
}
