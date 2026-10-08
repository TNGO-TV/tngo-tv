import {CommerceError} from "../domain/commerce-policy";
import {BOOKING_MAPPING_EVIDENCE_TTL_MS,bookingMappingCanonical} from "../domain/booking-mappings";
import {bookingOperationBridgeId,bookingBridgeInvalid,parseBookingOperationClaim,parseBookingOperationObservation} from "../domain/booking-operation-bridge";
import type {BookingOperationRequest,NativeBookingOperationReceipt} from "../domain/booking-operations";
import {createInstructorBookingMappings} from "./instructor-booking-mappings";
import {createInstructorBookingOperations} from "./instructor-booking-operations";
import {nativeBookingSourceSha256,observeInstructorBooking} from "./instructor-bookings";
type Database=D1Database|D1DatabaseSession;
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys;
const mappingId=(v:unknown):v is string=>typeof v==="string"&&/^booking_mapping_[a-f0-9]{64}$/.test(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
/** Dedicated protected commerce endpoint only; no Clerk impersonation and no native key in the Worker. */
export function createBookingOperationBridgeService({db,now=Date.now}:{db:Database;now?:()=>number}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const mappings=createInstructorBookingMappings({db,now});
 async function authority(request:BookingOperationRequest){
  const row=await db.prepare("SELECT id FROM instructor_booking_mappings WHERE organization_id='org_tngo' AND account_user_id=? AND instructor_channel_id=?")
   .bind(request.accountUserId,request.mapping.instructorChannelId).first<{id:string}>();
  if(!row)fail("BOOKING_AUTHORITY_CHANGED");
  const value=await mappings.snapshot(row.id),e=value.evidence;
  if(value.row.status!=="verified"||!e||bookingMappingCanonical(value.mapping)!==bookingMappingCanonical(request.mapping)
   ||Date.parse(e.observedAt)<now()-BOOKING_MAPPING_EVIDENCE_TTL_MS||Date.parse(e.observedAt)>now()+5000
   ||!(request.kind==="reserve"?e.reserveSupported:e.cancelSupported))fail("BOOKING_AUTHORITY_CHANGED");
  if(request.kind==="reserve"){
   const instructor=await db.prepare(`SELECT c.id FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
    JOIN academy_instructor_profiles p ON p.channel_id=c.id AND p.organization_id=c.organization_id
    WHERE c.id=? AND c.organization_id='org_tngo' AND c.channel_type='instructor' AND c.verification_status='verified' AND c.publishing_status='active'
    AND w.status='active' AND w.template_key='standard_channel_v1' AND p.status='active' AND p.verification_status='verified'`).bind(request.mapping.instructorChannelId).first();
   if(!instructor)fail("BOOKING_AUTHORITY_CHANGED");
  }
  const fresh=await mappings.snapshot(row.id);
  if(fresh.row.version!==value.row.version||fresh.row.mapping_sha256!==value.row.mapping_sha256)fail("BOOKING_AUTHORITY_CHANGED");
 }
 return {async handle(input:unknown):Promise<object>{
  if(exact(input,"mappingId operation")&&input.operation==="mapping-read"&&mappingId(input.mappingId)){
   const value=await mappings.snapshot(input.mappingId);
   return {schemaVersion:1,mappingId:value.row.id,version:value.row.version,mapping:value.mapping,status:value.row.status};
  }
  if(exact(input,"expectedVersion mappingId operation proof")&&input.operation==="mapping-verify"&&mappingId(input.mappingId)){
   const value=await mappings.verify(input.mappingId,input.expectedVersion as number,input.proof);
   return {accepted:true,mappingId:value.id,version:value.version,mappingRevision:value.mapping_revision};
  }
  const pull=exact(input,"operation operationId")&&input.operation==="pull"&&bookingOperationBridgeId(input.operationId);
  const confirm=exact(input,"claim observation operation receipt")&&input.operation==="confirm";
  if(!pull&&!confirm)bookingBridgeInvalid();
  const body=input as Record<string,unknown>;
  const observation=confirm?parseBookingOperationObservation(body.observation):null;
  const journal=createInstructorBookingOperations({db,now,requireReviewedMapping:true,assertCurrentAuthority:authority,
   observeReceipt:async(request:BookingOperationRequest,receipt:NativeBookingOperationReceipt)=>{
    const o=observation,m=request.mapping;
    if(!o||o.nativeEventId!==receipt.nativeEventId||o.nativeTypeId!==m.appointmentTypeId||o.nativePartnerId!==m.customerPartnerId
     ||o.customerAccountUserId!==request.accountUserId||o.instructorChannelId!==m.instructorChannelId||o.mappingRevision!==m.mappingRevision
     ||o.scheduleBasedOn!==m.scheduleBasedOn||o.assignmentId!==m.assignmentId||o.startsAt!==request.startsAt||o.endsAt!==request.endsAt
     ||request.kind==="cancel"&&o.status!=="cancelled"||request.kind==="reserve"&&!["request","booked"].includes(o.status)
     ||Date.parse(o.observedAt)<now()-60000||Date.parse(o.observedAt)>now()+5000
     ||await nativeBookingSourceSha256(o)!==o.sourceSha256)fail("BOOKING_OBSERVATION_INVALID");
    await authority(request);
    const result=await observeInstructorBooking(db,{get:async id=>id===o.nativeEventId?o:null},o.nativeEventId);
    await authority(request);return {bookingId:result.id};
   }});
  if(pull)return journal.bridge.pull(body.operationId as string);
  return journal.bridge.confirm(parseBookingOperationClaim(body.claim),body.receipt);
 }};
}
