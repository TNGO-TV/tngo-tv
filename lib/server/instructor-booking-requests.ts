import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOfferingMapping,parseBookingOperationRequest,type BookingOperationRequest,type NativeBookingOperationReceipt} from "../domain/booking-operations";
import {getCustomerContext} from "./customer-context";
import {createInstructorBookingOperations,bookingOperationIdentity,instructorBookingAccountScope,type NativeBookingExecutor} from "./instructor-booking-operations";
import {createOdooAppointmentReader,type AppointmentReader,type NativeBookingObservation} from "./odoo-appointment-reader";
import type {AppointmentOfferingMapping,createOdooAppointmentAvailability} from "./odoo-appointment-availability";
import {getCommittedInstructorBooking,observeInstructorBooking} from "./instructor-bookings";
type Database=D1Database|D1DatabaseSession;
type Customer={accountUserId:string;email:string};
type Availability=ReturnType<typeof createOdooAppointmentAvailability>;
type Instructor={id:string;slug:string;channelVersion:number;workspaceVersion:number;profileVersion:number};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ref=(v:unknown)=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
const instant=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const requestId=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{16,100}$/.test(v);
const same=(a:unknown,b:unknown)=>JSON.stringify(a,(_k,v)=>object(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v)===JSON.stringify(b,(_k,v)=>object(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
function account(user:Customer){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const current=getCustomerContext()?.user;
 if(!current||current.accountUserId!==user.accountUserId||current.email!==user.email)fail("ACCOUNT_REQUIRED",401);
 return current.accountUserId;
}
/** Public inputs contain local slugs/booking IDs, time and account scope only.
 * All native identities and source hashes are derived on the authenticated server. */
export function createInstructorBookingRequests(options:{
 db:Database;read:AppointmentReader;availability:Availability;
 mappings:{get(accountUserId:string,instructorChannelId:string):Promise<AppointmentOfferingMapping|null>;readiness?(accountUserId:string,instructorChannelId:string):Promise<{reserve:boolean;cancel:boolean}>};
 execution?:{kind:"protected_vps"};
 native?:NativeBookingExecutor;now?:()=>number;
}){
 const {db}=options,now=options.now??Date.now;
 const queued=options.execution?.kind==="protected_vps";
 if(options.execution&&(!queued||options.native||typeof options.mappings.readiness!=="function"))fail("BOOKING_EXECUTION_CONFIGURATION_INVALID",500);
 const instructor=(id:string,bySlug=false)=>db.prepare(`
  SELECT c.id,c.slug,c.version AS channelVersion,w.version AS workspaceVersion,p.version AS profileVersion
  FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
  JOIN academy_instructor_profiles p ON p.channel_id=c.id AND p.organization_id=c.organization_id
  WHERE c.organization_id='org_tngo' AND ${bySlug?"c.slug":"c.id"}=? AND c.channel_type='instructor'
   AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active'
   AND w.template_key='standard_channel_v1' AND p.verification_status='verified' AND p.status='active' LIMIT 1
 `).bind(id).first<Instructor>();
 async function mapping(accountUserId:string,channel:string){
  const value=await options.mappings.get(accountUserId,channel);if(!value)fail("APPOINTMENT_OFFERING_UNAVAILABLE",404);
  const m=parseBookingOfferingMapping(value);
  if(m.customerAccountUserId!==accountUserId||m.instructorChannelId!==channel)fail("BOOKING_ACCOUNT_CHANGED");
  return m;
 }
 async function authority(request:BookingOperationRequest){
  const user=getCustomerContext()?.user;if(!user||account(user)!==request.accountUserId)fail("ACCOUNT_REQUIRED",401);
  if(!same(await mapping(request.accountUserId,request.mapping.instructorChannelId),request.mapping)
   ||request.accountScope!==await instructorBookingAccountScope(request.accountUserId,request.mapping.instructorChannelId,request.mapping.mappingRevision))fail("BOOKING_AUTHORITY_CHANGED");
  if(request.kind==="reserve"&&!await instructor(request.mapping.instructorChannelId))fail("INSTRUCTOR_NOT_FOUND",404);
  if(queued){const readiness=await options.mappings.readiness!(request.accountUserId,request.mapping.instructorChannelId);
   if(readiness[request.kind]!==true)fail("BOOKING_OFFERING_NOT_READY");}
  account(user);
 }
 function source(m:AppointmentOfferingMapping,id:number){
  return createOdooAppointmentReader({read:options.read,now,mappings:{get:async eventId=>{
   if(eventId!==id||!same(await mapping(m.customerAccountUserId,m.instructorChannelId),m))fail("BOOKING_AUTHORITY_CHANGED");
   return {...m,eventId};
  }}});
 }
 async function observe(request:BookingOperationRequest,receipt:NativeBookingOperationReceipt){
  await authority(request);
  const result=await observeInstructorBooking(db,source(request.mapping,receipt.nativeEventId),receipt.nativeEventId);
  await authority(request);
  return {bookingId:result.id};
 }
 const journal=createInstructorBookingOperations({db,native:options.native,requireReviewedMapping:queued,now,assertCurrentAuthority:authority,observeReceipt:observe});
 async function existing(user:Customer,input:Record<string,unknown>,kind:"reserve"|"cancel"){
  const row=await db.prepare("SELECT id,request_json AS request FROM instructor_booking_operations WHERE organization_id='org_tngo' AND account_user_id=? AND request_key=?")
   .bind(user.accountUserId,input.requestId).first<{id:string;request:string}>();
  if(!row)return null;
  let request:BookingOperationRequest;
  try{request=parseBookingOperationRequest(JSON.parse(row.request));}catch{fail("BOOKING_OPERATION_CORRUPT",503);}
  if(request.kind!==kind||request.accountScope!==input.accountScope)fail("BOOKING_OPERATION_CONFLICT");
  if(kind==="cancel"){
   if(request.bookingId!==input.bookingId)fail("BOOKING_OPERATION_CONFLICT");
  }else{
   const channel=await db.prepare("SELECT slug FROM channels WHERE id=? AND organization_id='org_tngo'")
    .bind(request.mapping.instructorChannelId).first<{slug:string}>();
   if(!channel||channel.slug!==input.instructorSlug||request.startsAt!==input.startsAt||request.endsAt!==input.endsAt||request.capacity!==input.capacity)fail("BOOKING_OPERATION_CONFLICT");
  }
  account(user);return journal.get(user,row.id,input.accountScope as string);
 }
 async function capacity(m:AppointmentOfferingMapping,eventId:number){
  const context={allowed_company_ids:[1] as [1],website_id:1 as const,active_test:false as const};
  const event=await options.read({model:"calendar.event",method:"read",args:{ids:[eventId],fields:["id","booking_line_ids"],context}});
  if(!Array.isArray(event)||event.length!==1||!object(event[0])||event[0].id!==eventId||!Array.isArray(event[0].booking_line_ids)
   ||event[0].booking_line_ids.length!==1||!positive(event[0].booking_line_ids[0]))fail("BOOKING_CANCELLATION_SCOPE_CHANGED");
  const lineId=event[0].booking_line_ids[0],fields=["id","calendar_event_id","appointment_type_id","appointment_user_id","appointment_resource_id","capacity_reserved"];
  const query={model:"appointment.booking.line" as const,method:"read" as const,args:{ids:[lineId],fields,context}};
  const rows=await options.read(query);
  if(!Array.isArray(rows)||rows.length!==1||!object(rows[0]))fail("BOOKING_CANCELLATION_SCOPE_CHANGED");
  const row=rows[0];
  if(row.id!==lineId||ref(row.calendar_event_id)!==eventId||ref(row.appointment_type_id)!==m.appointmentTypeId
   ||ref(m.scheduleBasedOn==="users"?row.appointment_user_id:row.appointment_resource_id)!==m.assignmentId
   ||(m.scheduleBasedOn==="users"?row.appointment_resource_id:row.appointment_user_id)!==false
   ||!positive(row.capacity_reserved)||row.capacity_reserved>100||m.scheduleBasedOn==="users"&&row.capacity_reserved!==1)fail("BOOKING_CANCELLATION_SCOPE_CHANGED");
  const freshRows=await options.read(query);
  const freshEvent=await options.read({model:"calendar.event",method:"read",args:{ids:[eventId],fields:["id","booking_line_ids"],context}});
  if(!same(rows,freshRows)||!same(event,freshEvent))fail("BOOKING_CANCELLATION_SCOPE_CHANGED");
  return row.capacity_reserved;
 }
 function matches(value:NativeBookingObservation,m:AppointmentOfferingMapping,prior:NativeBookingObservation){
  return value.nativeEventId===prior.nativeEventId&&value.nativeTypeId===m.appointmentTypeId&&value.nativePartnerId===m.customerPartnerId
   &&value.customerAccountUserId===m.customerAccountUserId&&value.instructorChannelId===m.instructorChannelId&&value.mappingRevision===m.mappingRevision
   &&value.scheduleBasedOn===m.scheduleBasedOn&&value.assignmentId===m.assignmentId&&value.startsAt===prior.startsAt&&value.endsAt===prior.endsAt
   &&["request","booked","cancelled"].includes(value.status);
 }
 return {
  async prepareReservation(user:Customer,input:unknown){
   const subject=account(user);
   if(!object(input)||Object.keys(input).sort().join(" ")!=="accountScope capacity endsAt instructorSlug query requestId startsAt"
    ||!requestId(input.requestId)||!digest(input.accountScope)||typeof input.instructorSlug!=="string"
    ||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.instructorSlug)||input.instructorSlug.length>160
    ||!instant(input.startsAt)||!instant(input.endsAt)||input.endsAt<=input.startsAt
    ||!positive(input.capacity)||input.capacity>100||!object(input.query)||Object.keys(input.query).sort().join(" ")!=="endUtc startUtc timezone"
    ||!instant(input.query.startUtc)||!instant(input.query.endUtc)||typeof input.query.timezone!=="string")fail("BOOKING_SELECTION_INVALID",400);
   const selected=structuredClone(input),query=selected.query as Record<string,string>;
   const previous=await existing(user,selected,"reserve");if(previous)return previous;
   if(Date.parse(selected.startsAt as string)<=now())fail("BOOKING_SLOT_EXPIRED");
   const before=await instructor(selected.instructorSlug as string,true);if(!before)fail("INSTRUCTOR_NOT_FOUND",404);
   const m=await mapping(subject,before.id);
   if(selected.accountScope!==await instructorBookingAccountScope(subject,m.instructorChannelId,m.mappingRevision))fail("BOOKING_ACCOUNT_CHANGED");
   const observed=await options.availability.get(subject,{...query,instructorChannelId:m.instructorChannelId,capacity:selected.capacity});
   if(observed.schemaVersion!==1||observed.organizationId!=="org_tngo"||observed.companyId!==1||observed.websiteId!==1
    ||observed.instructorChannelId!==m.instructorChannelId||observed.accountScope!==selected.accountScope
    ||observed.startUtc!==query.startUtc||observed.endUtc!==query.endUtc||observed.capacity!==selected.capacity
    ||!digest(observed.sourceSha256)||!instant(observed.observedAt)||Date.parse(observed.observedAt)<now()-60000||Date.parse(observed.observedAt)>now()+5000
    ||!Array.isArray(observed.slots)||!observed.slots.some(slot=>slot.startsAt===selected.startsAt&&slot.endsAt===selected.endsAt&&slot.capacity===selected.capacity))
    fail("BOOKING_SLOT_CHANGED");
   account(user);
   if(!same(before,await instructor(before.id))||!same(m,await mapping(subject,before.id)))fail("BOOKING_AUTHORITY_CHANGED");
   const request=parseBookingOperationRequest({schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",
    operationKey:await bookingOperationIdentity(subject,selected.requestId as string),kind:"reserve",accountUserId:subject,accountScope:selected.accountScope,
    requestId:selected.requestId,mapping:m,startsAt:selected.startsAt,endsAt:selected.endsAt,capacity:selected.capacity,
    bookingId:null,nativeEventId:null,nativeSourceSha256:null,nativeRevision:null,availabilitySourceSha256:observed.sourceSha256});
   return journal.prepare(user,request);
  },
  async prepareCancellation(user:Customer,input:unknown){
   const subject=account(user);
   if(!object(input)||Object.keys(input).sort().join(" ")!=="accountScope bookingId requestId"||!requestId(input.requestId)
    ||!digest(input.accountScope)||typeof input.bookingId!=="string"||!/^instructor_[a-f0-9]{64}$/.test(input.bookingId))fail("BOOKING_SELECTION_INVALID",400);
   const selected=structuredClone(input);
   const previous=await existing(user,selected,"cancel");if(previous)return previous;
   const current=await getCommittedInstructorBooking(db,selected.bookingId as string);
   if(!current||current.source.customerAccountUserId!==subject)fail("BOOKING_NOT_FOUND",404);
   const prior=current.source,m=await mapping(subject,prior.instructorChannelId);
   if(selected.accountScope!==await instructorBookingAccountScope(subject,m.instructorChannelId,m.mappingRevision))fail("BOOKING_ACCOUNT_CHANGED");
   const reader=source(m,prior.nativeEventId),fresh=await reader.get(prior.nativeEventId);
   if(!fresh||!matches(fresh,m,prior))fail("BOOKING_CANCELLATION_SCOPE_CHANGED");
   const quantity=await capacity(m,prior.nativeEventId),again=await reader.get(prior.nativeEventId);
   if(!again||again.sourceSha256!==fresh.sourceSha256||again.sourceUpdatedAt!==fresh.sourceUpdatedAt)fail("BOOKING_CANCELLATION_SCOPE_CHANGED");
   account(user);
   // Persist only the fresh verified native observation, then bind the journal to it.
   await observeInstructorBooking(db,{get:async id=>id===prior.nativeEventId?again:null},prior.nativeEventId);
   account(user);
   const request=parseBookingOperationRequest({schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",
    operationKey:await bookingOperationIdentity(subject,selected.requestId as string),kind:"cancel",accountUserId:subject,accountScope:selected.accountScope,
    requestId:selected.requestId,mapping:m,startsAt:again.startsAt,endsAt:again.endsAt,capacity:quantity,
    bookingId:selected.bookingId,nativeEventId:again.nativeEventId,nativeSourceSha256:again.sourceSha256,nativeRevision:again.sourceUpdatedAt,
    availabilitySourceSha256:null});
   return journal.prepare(user,request);
  },
  advance:journal.advance,
  get:journal.get,
 };
}
