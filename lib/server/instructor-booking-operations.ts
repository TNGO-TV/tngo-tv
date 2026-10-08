import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOperationRequest,parseNativeBookingOperationReceipt,type BookingOperationRequest,type NativeBookingOperationReceipt} from "../domain/booking-operations";
import {parseBookingOperationClaim,type BookingOperationClaim} from "../domain/booking-operation-bridge";
import {getCustomerContext} from "./customer-context";
import {sha256Hex} from "./crypto";
import {getCommittedInstructorBooking} from "./instructor-bookings";
type Database=D1Database|D1DatabaseSession;
type Customer={accountUserId:string;email:string};
type Row={id:string;account_user_id:string;instructor_channel_id:string;request_key:string;operation_kind:"reserve"|"cancel";booking_id:string|null;
 request_sha256:string;request_json:string;status:"prepared"|"executing"|"outcome_unknown"|"confirmed"|"rejected";claim_token:string|null;
 outcome_json:string|null;error_code:string|null;version:number;created_at:string;updated_at:string};
export type NativeBookingExecutor={
 /** Public composition enables only explicitly installed fixed native actions. */
 supportedKinds?:readonly ("reserve"|"cancel")[];
 /** A lookup must verify the exact stored native request/receipt; null is not proof of failed execution. */
 lookup(request:BookingOperationRequest,requestSha256:string):Promise<NativeBookingOperationReceipt|null>;
 /** Only a configured fixed native action with atomic exact-operation replay may implement this. */
 execute(request:BookingOperationRequest,requestSha256:string):Promise<NativeBookingOperationReceipt>;
 /** Explicit exact-key native transaction recovery. Only the pinned idempotent action
  * adapter may implement this; a missing receipt alone never authorizes execute(). */
 recoverClaimed?(request:BookingOperationRequest,requestSha256:string):Promise<NativeBookingOperationReceipt>;
};
const TOPIC="tngo.odoo.instructor.booking.operation.inactive";
const channelGuard=`EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.id=instructor_booking_operations.instructor_channel_id AND c.organization_id='org_tngo'
 AND c.channel_type='instructor' AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active')`;
function customer(user:Customer){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const actual=getCustomerContext()?.user;
 if(!actual||actual.accountUserId!==user.accountUserId||actual.email!==user.email||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(user.accountUserId))throw new CommerceError("ACCOUNT_REQUIRED",401);
}
export async function bookingOperationIdentity(account:string,requestId:string){return "tngo:booking:operation:"+await sha256Hex(JSON.stringify(["tngo-native-booking-operation-v1",account,requestId]));}
export async function instructorBookingAccountScope(account:string,channel:string,mappingRevision:number){return sha256Hex(JSON.stringify(["tngo-appointment-availability-v1",account,channel,mappingRevision]));}
/** Native actions and their trusted source verifier are composed on the server.
 * This journal never treats transport acknowledgement as current booking/payment evidence. */
export function createInstructorBookingOperations(options:{
 db:Database;native?:NativeBookingExecutor;requireReviewedMapping?:boolean;
 assertCurrentAuthority:(request:BookingOperationRequest)=>Promise<void>;
 observeReceipt:(request:BookingOperationRequest,receipt:NativeBookingOperationReceipt)=>Promise<{bookingId:string}>;
 now?:()=>number;
}){
 const {db}=options,now=options.now??Date.now;
 const read=(id:string)=>db.prepare("SELECT * FROM instructor_booking_operations WHERE id=? AND organization_id='org_tngo'").bind(id).first<Row>();
 const readKey=(account:string,key:string)=>db.prepare("SELECT * FROM instructor_booking_operations WHERE account_user_id=? AND request_key=?").bind(account,key).first<Row>();
 async function request(row:Row){
  let value:unknown;try{value=JSON.parse(row.request_json);}catch{throw new CommerceError("BOOKING_OPERATION_CORRUPT",503);}
  const r=parseBookingOperationRequest(value);
  if(await sha256Hex(JSON.stringify(r))!==row.request_sha256||r.accountUserId!==row.account_user_id||r.mapping.instructorChannelId!==row.instructor_channel_id
   ||r.kind!==row.operation_kind||r.requestId!==row.request_key||r.bookingId!==row.booking_id)throw new CommerceError("BOOKING_OPERATION_CORRUPT",503);
  return r;
 }
 async function project(row:Row){
  let bookingId=row.booking_id;
  let bookingStatus:NonNullable<Awaited<ReturnType<typeof getCommittedInstructorBooking>>>["source"]["status"]|null=null;
  if(row.status==="confirmed"){
   try{const value=JSON.parse(row.outcome_json!);if(typeof value.bookingId!=="string"||!/^instructor_[a-f0-9]{64}$/.test(value.bookingId))throw Error();bookingId=value.bookingId;}
   catch{throw new CommerceError("BOOKING_OPERATION_CORRUPT",503);}
   const current=await getCommittedInstructorBooking(db,bookingId!);
   if(!current||current.source.customerAccountUserId!==row.account_user_id||current.source.instructorChannelId!==row.instructor_channel_id)
    throw new CommerceError("BOOKING_OBSERVATION_INVALID",503);
   bookingStatus=current.source.status;
  }
  return {id:row.id,kind:row.operation_kind,status:row.status,version:row.version,bookingId,bookingStatus,errorCode:row.error_code,canReconcile:["executing","outcome_unknown"].includes(row.status)};
 }
 async function access(user:Customer,row:Row|null,scope:string,trusted=false){
  if(!trusted)customer(user);if(!row||row.account_user_id!==user.accountUserId)throw new CommerceError("BOOKING_OPERATION_NOT_FOUND",404);
  const r=await request(row);
  if(scope!==r.accountScope||scope!==await instructorBookingAccountScope(user.accountUserId,r.mapping.instructorChannelId,r.mapping.mappingRevision))throw new CommerceError("BOOKING_ACCOUNT_CHANGED",409);
  if(row.status!=="prepared"){
   const evidence=JSON.stringify({operationId:row.id,requestSha256:row.request_sha256,version:row.version,status:row.status,claim:row.claim_token,
    outcome:row.outcome_json?JSON.parse(row.outcome_json):null,error:row.error_code,at:row.updated_at,remoteNotification:"not_requested"});
   const found=await db.prepare(`SELECT a.id FROM audit_events a JOIN outbox_events o ON a.id=o.id AND a.payload_json=o.payload_json
    AND a.organization_id=o.organization_id AND a.entity_id=o.aggregate_id WHERE a.organization_id='org_tngo'
    AND a.entity_type='instructor_booking_operation' AND a.action='instructor.booking.operation'
    AND o.topic=? AND o.aggregate_type='instructor_booking_operation' AND a.entity_id=? AND a.payload_json=? LIMIT 1`)
    .bind(TOPIC,row.id,evidence).first();
   if(!found)throw new CommerceError("BOOKING_OPERATION_RECEIPT_MISSING",503);
  }
  if(!trusted)customer(user);return r;
 }
 async function hasAudit(id:string,payload:string){
  const value=await db.prepare(`SELECT a.payload_json AS payload FROM audit_events a JOIN outbox_events o ON a.id=o.id
   AND a.organization_id=o.organization_id AND a.payload_json=o.payload_json AND a.entity_id=o.aggregate_id
   WHERE a.id=? AND a.organization_id='org_tngo' AND a.entity_type='instructor_booking_operation'
   AND a.action='instructor.booking.operation' AND o.topic=? AND o.aggregate_type='instructor_booking_operation'`).bind(id,TOPIC).first<{payload:string}>();
  return value?.payload===payload;
 }
 async function mutate(row:Row,next:{status:Row["status"];claim:string;outcome?:object;error?:string|null}){
  const trusted=options.requireReviewedMapping?await request(row):null;
  const mappingJson=trusted?JSON.stringify(Object.fromEntries(Object.entries(trusted.mapping).sort(([a],[b])=>a.localeCompare(b)))):null;
  const mappingGuard=trusted?` AND EXISTS(SELECT 1 FROM instructor_booking_mappings m
   WHERE m.account_user_id=instructor_booking_operations.account_user_id AND m.instructor_channel_id=instructor_booking_operations.instructor_channel_id
   AND m.organization_id='org_tngo' AND m.status='verified' AND m.mapping_json=? AND m.verified_at>=? AND m.verified_at<=?
   AND json_extract(m.native_evidence_json,CASE WHEN instructor_booking_operations.operation_kind='reserve' THEN '$.reserveSupported' ELSE '$.cancelSupported' END)=1)
   AND (operation_kind='cancel' OR EXISTS(SELECT 1 FROM academy_instructor_profiles p
    WHERE p.organization_id='org_tngo' AND p.channel_id=instructor_booking_operations.instructor_channel_id AND p.status='active' AND p.verification_status='verified'))`:"";
  const mappingArgs=trusted?[mappingJson,new Date(now()-600000).toISOString(),new Date(now()+5000).toISOString()]:[];
  const auditId="booking_operation_event_"+crypto.randomUUID();
  const at=new Date(Math.max(now(),Date.parse(row.updated_at))).toISOString();
  const payload=JSON.stringify({operationId:row.id,requestSha256:row.request_sha256,version:row.version+1,status:next.status,claim:next.claim,
   outcome:next.outcome??null,error:next.error??null,at,remoteNotification:"not_requested"});
  const gate="id=? AND version=? AND status=? AND claim_token=?";
  const args=[row.id,row.version+1,next.status,next.claim];
  try{
   await db.batch([
    db.prepare(`UPDATE instructor_booking_operations SET status=?,claim_token=?,outcome_json=?,error_code=?,version=version+1,updated_at=?
     WHERE id=? AND version=? AND status=? AND claim_token IS ? AND (operation_kind='cancel' OR ${channelGuard})${mappingGuard}`)
     .bind(next.status,next.claim,next.outcome?JSON.stringify(next.outcome):null,next.error??null,at,row.id,row.version,row.status,row.claim_token,...mappingArgs),
    db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
     SELECT ?,'org_tngo','native-appointment-bridge','instructor.booking.operation','instructor_booking_operation',?,?,?
     WHERE changes()=1 AND EXISTS(SELECT 1 FROM instructor_booking_operations WHERE ${gate})`).bind(auditId,row.id,auditId,payload,...args),
    db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
     SELECT ?,'org_tngo',?,'instructor_booking_operation',?,?,? WHERE EXISTS(SELECT 1 FROM instructor_booking_operations WHERE ${gate})
     AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND payload_json=?)`).bind(auditId,TOPIC,row.id,payload,at,...args,auditId,payload),
    db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM instructor_booking_operations WHERE ${gate})
     AND EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON a.id=o.id AND a.payload_json=o.payload_json
     WHERE a.id=? AND a.entity_id=? AND a.payload_json=? AND o.topic=?) THEN 1 ELSE json_extract('missing booking operation receipt','$') END`)
     .bind(...args,auditId,row.id,payload,TOPIC)
   ]);
  }catch{
   const saved=await read(row.id);
   if(!saved||saved.version!==row.version+1||saved.status!==next.status||saved.claim_token!==next.claim||saved.outcome_json!==(next.outcome?JSON.stringify(next.outcome):null)
    ||saved.error_code!==(next.error??null)||saved.updated_at!==at||!await hasAudit(auditId,payload))throw new CommerceError("BOOKING_OPERATION_CHANGED",409);
   return saved;
  }
  const saved=await read(row.id);
  if(!saved||saved.version!==row.version+1||saved.status!==next.status||saved.claim_token!==next.claim||saved.outcome_json!==(next.outcome?JSON.stringify(next.outcome):null)
    ||saved.error_code!==(next.error??null)||saved.updated_at!==at||!await hasAudit(auditId,payload))throw new CommerceError("BOOKING_OPERATION_CHANGED",409);
  return saved;
 }
 async function prepare(user:Customer,input:unknown){
  customer(user);const r=parseBookingOperationRequest(input);
  if(r.accountUserId!==user.accountUserId||r.operationKey!==await bookingOperationIdentity(user.accountUserId,r.requestId)
   ||r.accountScope!==await instructorBookingAccountScope(user.accountUserId,r.mapping.instructorChannelId,r.mapping.mappingRevision))throw new CommerceError("BOOKING_ACCOUNT_CHANGED",409);
  const encoded=JSON.stringify(r),sha=await sha256Hex(encoded),id="booking_op_"+r.operationKey.split(":").at(-1);
  const previous=await readKey(user.accountUserId,r.requestId);
  if(previous){if(previous.request_sha256!==sha||previous.request_json!==encoded)throw new CommerceError("BOOKING_OPERATION_CONFLICT",409);await access(user,previous,r.accountScope);return project(previous);}
  if(r.kind==="reserve"&&Date.parse(r.startsAt)<=now())throw new CommerceError("BOOKING_SLOT_EXPIRED",409);
  if(r.kind==="cancel"){
   const current=await getCommittedInstructorBooking(db,r.bookingId!),source=current?.source,m=r.mapping;
   if(!source||source.customerAccountUserId!==user.accountUserId||source.nativeEventId!==r.nativeEventId
    ||source.nativeTypeId!==m.appointmentTypeId||source.nativePartnerId!==m.customerPartnerId
    ||source.instructorChannelId!==m.instructorChannelId||source.mappingRevision!==m.mappingRevision
    ||source.scheduleBasedOn!==m.scheduleBasedOn||source.assignmentId!==m.assignmentId
    ||source.startsAt!==r.startsAt||source.endsAt!==r.endsAt||source.sourceSha256!==r.nativeSourceSha256
    ||source.sourceUpdatedAt!==r.nativeRevision||!["request","booked","cancelled"].includes(source.status))
    throw new CommerceError("BOOKING_CANCELLATION_SCOPE_CHANGED",409);
  }
  await options.assertCurrentAuthority(structuredClone(r));customer(user);
  const at=new Date(now()).toISOString();
  try{await db.prepare(`INSERT INTO instructor_booking_operations(id,account_user_id,instructor_channel_id,request_key,operation_kind,booking_id,
    request_sha256,request_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .bind(id,user.accountUserId,r.mapping.instructorChannelId,r.requestId,r.kind,r.bookingId,sha,encoded,at,at).run();}
  catch{
   const saved=await readKey(user.accountUserId,r.requestId);
   if(!saved||saved.id!==id||saved.request_sha256!==sha||saved.request_json!==encoded)throw new CommerceError("BOOKING_OPERATION_UNAVAILABLE",503);
  }
  const saved=await read(id);await access(user,saved,r.accountScope);return project(saved!);
 }
 async function get(user:Customer,id:string,scope:string){const row=await read(id);await access(user,row,scope);return project(row!);}
 async function advance(user:Customer,id:string,scope:string){
  let row=await read(id);const r=await access(user,row,scope);row=row!;
  if(["confirmed","rejected"].includes(row.status)||!options.native)return project(row);
  await options.assertCurrentAuthority(structuredClone(r));customer(user);
  let receipt:NativeBookingOperationReceipt|null=null;
  if(row.status!=="prepared"){
   try{const found=await options.native.lookup(structuredClone(r),row.request_sha256);if(found)receipt=parseNativeBookingOperationReceipt(found,r,row.request_sha256);}
   catch{throw new CommerceError("BOOKING_RECONCILIATION_UNAVAILABLE",503);}
   await options.assertCurrentAuthority(structuredClone(r));customer(user);
   if(!receipt){
    // Legacy executors remain lookup-only. A configured native recovery method must
    // enforce exact-key transactional replay, including concurrent original calls.
    const recover=options.native.recoverClaimed;
    if(!recover)return project(row);
    const elapsed=now()-Date.parse(row.updated_at);
    if(!Number.isFinite(elapsed)||elapsed<0)throw new CommerceError("BOOKING_OPERATION_CORRUPT",503);
    // Avoid racing an active request or recovery. After a crash, the same immutable
    // claim/hash is recovered; the new version/audit receipt serializes local attempts.
    if((row.status==="executing"||row.error_code==="NATIVE_BOOKING_RECOVERY_PENDING")&&elapsed<30000)return project(row);
    await options.assertCurrentAuthority(structuredClone(r));customer(user);
    row=await mutate(row,{status:"outcome_unknown",claim:row.claim_token!,error:"NATIVE_BOOKING_RECOVERY_PENDING"});
    await options.assertCurrentAuthority(structuredClone(r));customer(user);
    try{receipt=parseNativeBookingOperationReceipt(await recover(structuredClone(r),row.request_sha256),r,row.request_sha256);}
    catch{
     customer(user);
     return project(await mutate(row,{status:"outcome_unknown",claim:row.claim_token!,error:"NATIVE_BOOKING_OUTCOME_UNKNOWN"}));
    }
   }
  }else{
   row=await mutate(row,{status:"executing",claim:crypto.randomUUID()});
   await options.assertCurrentAuthority(structuredClone(r));customer(user);
   try{receipt=parseNativeBookingOperationReceipt(await options.native.execute(structuredClone(r),row.request_sha256),r,row.request_sha256);}
   catch{
    customer(user);
    return project(await mutate(row,{status:"outcome_unknown",claim:row.claim_token!,error:"NATIVE_BOOKING_OUTCOME_UNKNOWN"}));
   }
  }
  return complete(row,r,receipt!,()=>customer(user));
 }
 async function complete(row:Row,r:BookingOperationRequest,receipt:NativeBookingOperationReceipt,assertContext:()=>void){
  assertContext();
  await options.assertCurrentAuthority(structuredClone(r));
  const observed=await options.observeReceipt(structuredClone(r),receipt);
  if(typeof observed?.bookingId!=="string"||!/^instructor_[a-f0-9]{64}$/.test(observed.bookingId)||r.kind==="cancel"&&observed.bookingId!==r.bookingId)
   throw new CommerceError("BOOKING_OBSERVATION_INVALID",503);
  const committed=await getCommittedInstructorBooking(db,observed.bookingId);
  const source=committed?.source,m=r.mapping;
  if(!source||source.nativeEventId!==receipt.nativeEventId||source.nativeTypeId!==m.appointmentTypeId
   ||source.nativePartnerId!==m.customerPartnerId||source.customerAccountUserId!==r.accountUserId
   ||source.instructorChannelId!==m.instructorChannelId||source.mappingRevision!==m.mappingRevision
   ||source.scheduleBasedOn!==m.scheduleBasedOn||source.assignmentId!==m.assignmentId
   ||source.startsAt!==r.startsAt||source.endsAt!==r.endsAt
   ||r.kind==="cancel"&&source.status!=="cancelled")throw new CommerceError("BOOKING_OBSERVATION_INVALID",503);
  await options.assertCurrentAuthority(structuredClone(r));
  assertContext();
  row=await mutate(row,{status:"confirmed",claim:row.claim_token!,outcome:{receipt,bookingId:observed.bookingId}});
  return project(row);
 }
 async function bridgeRow(id:string){
  const row=await read(id);if(!row)throw new CommerceError("BOOKING_OPERATION_NOT_FOUND",404);
  const r=await request(row);
  await access({accountUserId:row.account_user_id,email:""},row,r.accountScope,true);
  if(r.operationKey!==await bookingOperationIdentity(r.accountUserId,r.requestId))throw new CommerceError("BOOKING_OPERATION_CORRUPT",503);
  await options.assertCurrentAuthority(structuredClone(r));
  return {row,r};
 }
 const envelope=(row:Row,r:BookingOperationRequest):BookingOperationClaim=>({schemaVersion:1,operationId:row.id,version:row.version,claimToken:row.claim_token!,requestSha256:row.request_sha256,request:r});
 /** Protected server composition only. These hooks never create customer context or accept a client-selected account. */
 const bridge={
  async pull(id:string){
   const loaded=await bridgeRow(id),r=loaded.r;let row=loaded.row;
   if(row.status==="confirmed"||row.status==="rejected")return {state:"complete" as const,operation:await project(row)};
   if(row.status!=="prepared"){
    const elapsed=now()-Date.parse(row.updated_at);
    if(!Number.isFinite(elapsed)||elapsed<0)throw new CommerceError("BOOKING_OPERATION_CORRUPT",503);
    if(elapsed<30000)return {state:"busy" as const,retryAfterMs:30000-elapsed};
   }
   row=await mutate(row,{status:row.status==="prepared"?"executing":"outcome_unknown",claim:row.claim_token??crypto.randomUUID(),
    ...(row.status==="prepared"?{}:{error:"NATIVE_BOOKING_RECOVERY_PENDING"})});
   await options.assertCurrentAuthority(structuredClone(r));
   return {state:"claimed" as const,claim:parseBookingOperationClaim(envelope(row,r))};
  },
  async confirm(input:unknown,value:unknown){
   const claim=parseBookingOperationClaim(input),{row,r}=await bridgeRow(claim.operationId);
   if(row.claim_token!==claim.claimToken||row.request_sha256!==claim.requestSha256||row.request_json!==JSON.stringify(claim.request))
    throw new CommerceError("BOOKING_OPERATION_CHANGED",409);
   const receipt=parseNativeBookingOperationReceipt(value,r,row.request_sha256);
   if(row.status==="confirmed"){
    const outcome=JSON.parse(row.outcome_json!);
    if(row.version!==claim.version+1||JSON.stringify(outcome.receipt)!==JSON.stringify(receipt))throw new CommerceError("BOOKING_OPERATION_CHANGED",409);
    return {accepted:true,replayed:true,operation:await project(row)};
   }
   if(!["executing","outcome_unknown"].includes(row.status)||row.version!==claim.version)throw new CommerceError("BOOKING_OPERATION_CHANGED",409);
   return {accepted:true,replayed:false,operation:await complete(row,r,receipt,()=>{})};
  }
 };
 return {prepare,get,advance,bridge};
}
