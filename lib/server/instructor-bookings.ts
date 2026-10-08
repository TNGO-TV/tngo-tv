import { CommerceError, PLATFORM_RATE_BASIS_POINTS } from "../domain/commerce-policy";
import {getBookingPaymentProjection} from "./instructor-booking-payment-evidence";
import { sha256Hex } from "./crypto";
import { getCustomerContext } from "./customer-context";
import type { NativeBookingObservation } from "./odoo-appointment-reader";
type Database=D1Database|D1DatabaseSession;
type Customer={accountUserId:string;email:string};
type Row={id:string;customer_account_user_id:string;instructor_channel_id:string;status:string;was_confirmed:number;
 source_sha256:string;source_json:string;source_updated_at:string;version:number;starts_at:string;ends_at:string;observed_at:string;payment_status:string};
export const BOOKING_TOPIC="tngo.odoo.instructor.booking.inactive";
const timestamp=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const channelGuard=`EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.id=? AND c.organization_id='org_tngo' AND c.channel_type='instructor' AND c.verification_status='verified'
 AND c.publishing_status='active' AND w.status='active')`;
function serverOnly(){if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);}
function customer(user:Customer){
 serverOnly();const verified=getCustomerContext()?.user;
 if(!verified||verified.accountUserId!==user.accountUserId||verified.email!==user.email
  ||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(user.accountUserId))throw new CommerceError("ACCOUNT_REQUIRED",401);
}
const readBooking=(db:Database,id:string)=>db.prepare("SELECT * FROM instructor_booking_records WHERE id=? AND organization_id='org_tngo'").bind(id).first<Row>();
const eventId=async(kind:string,identity:unknown)=>"instructor_"+await sha256Hex(JSON.stringify([kind,identity]));
async function hasReceipt(db:Database,id:string,payload?:string){
 const row=await db.prepare(`SELECT o.payload_json AS payload FROM outbox_events o JOIN audit_events a
 ON a.id=o.id AND a.organization_id=o.organization_id AND a.payload_json=o.payload_json AND a.entity_id=o.aggregate_id
 WHERE o.id=? AND o.organization_id='org_tngo' AND o.topic=? AND o.aggregate_type='instructor_booking'
 AND a.entity_type='instructor_booking' AND a.action='instructor.booking.evidence'`).bind(id,BOOKING_TOPIC).first<{payload:string}>();
 if(!row)return false;
 if(payload&&row.payload!==payload)throw new CommerceError("BOOKING_RECEIPT_CONFLICT",409);
 return true;
}
async function commit(db:Database,id:string,payload:object,statements:D1PreparedStatement[],guard:string,args:unknown[]){
 const json=JSON.stringify(payload);
 try{
  await db.batch([...statements,
   db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
    SELECT ?,'org_tngo','native-appointment-bridge','instructor.booking.evidence','instructor_booking',?,?,? WHERE ${guard}`)
    .bind(id,id,id,json,...args),
   db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
    SELECT ?,'org_tngo',?,'instructor_booking',?,?,? WHERE ${guard}
    AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND payload_json=?)`)
    .bind(id,BOOKING_TOPIC,id,json,new Date().toISOString(),...args,id,json),
   db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON a.id=o.id AND a.payload_json=o.payload_json
    WHERE a.id=? AND o.topic=? AND a.payload_json=?) THEN 1 ELSE json_extract('incomplete native booking receipt','$') END`)
    .bind(id,BOOKING_TOPIC,json)]);
 }catch{
  if(await hasReceipt(db,id,json))return;
  throw new CommerceError("BOOKING_EVIDENCE_UNAVAILABLE",503);
 }
}
const observationPayload=(id:string,source:NativeBookingObservation)=>({kind:"native_booking_observation",bookingId:id,source,accountingAuthority:"odoo",remotePosting:"not_requested"});
async function observationReceipt(db:Database,row:Row){
 let source:NativeBookingObservation;
 try{source=JSON.parse(row.source_json) as NativeBookingObservation;}catch{return false;}
 if(await nativeBookingSourceSha256(source)!==row.source_sha256)return false;
 return hasReceipt(db,await eventId("native-observation",[row.id,row.source_sha256]),JSON.stringify(observationPayload(row.id,source)));
}
/** Paired current native observation required before financial evidence can be attached. */
export async function getCommittedInstructorBooking(db:Database,id:string){
 serverOnly();
 if(typeof id!=="string"||!/^instructor_[a-f0-9]{64}$/.test(id))throw new CommerceError("BOOKING_NOT_FOUND",404);
 const row=await readBooking(db,id);if(!row)return null;
 if(!await observationReceipt(db,row))throw new CommerceError("BOOKING_RECEIPT_MISSING",503);
 return {id:row.id,version:row.version,source:JSON.parse(row.source_json) as NativeBookingObservation};
}
export async function nativeBookingSourceSha256(value:NativeBookingObservation){
 const {sourceSha256: _sha,observedAt: _at,...body}=value;
 void _sha;void _at;return sha256Hex(JSON.stringify(body));
}
/** Trusted reader composition only; no public route accepts native records/mappings. */
export async function observeInstructorBooking(db:Database,source:{get(eventId:number):Promise<NativeBookingObservation|null>},nativeId:number){
 serverOnly();const record=await source.get(nativeId);
 if(!record)throw new CommerceError("BOOKING_SOURCE_UNAVAILABLE",409);
 if(record.schemaVersion!==1||record.organizationId!=="org_tngo"||record.companyId!==1||record.websiteId!==1
  ||record.nativeEventId!==nativeId||!digest(record.sourceSha256)||await nativeBookingSourceSha256(record)!==record.sourceSha256
  ||![record.startsAt,record.endsAt,record.sourceUpdatedAt,record.observedAt].every(timestamp)
  ||record.payment!=="not_required"&&record.payment!=="unverified"||record.nativeCurrency!==null||record.grossMinor!==null)
  throw new CommerceError("BOOKING_SOURCE_INVALID",503);
 const id=await eventId("native-event",nativeId),previous=await readBooking(db,id);
 const receiptId=await eventId("native-observation",[id,record.sourceSha256]);
 if(previous?.source_sha256===record.sourceSha256){
  if(!await observationReceipt(db,previous))throw new CommerceError("BOOKING_RECEIPT_MISSING",503);
  return {id,replayed:true};
 }
 if(previous&&record.sourceUpdatedAt<=previous.source_updated_at)throw new CommerceError("BOOKING_SOURCE_CHANGED",409);
 const version=(previous?.version??0)+1,confirmed=previous?.was_confirmed===1||["booked","attended","no_show"].includes(record.status)?1:0;
 const encoded=JSON.stringify(record);
 const mutation=previous?db.prepare(`UPDATE instructor_booking_records SET status=?,was_confirmed=?,source_updated_at=?,source_sha256=?,
 observed_at=?,payment_status=?,source_json=?,version=version+1 WHERE id=? AND version=? AND (?='cancelled' OR ${channelGuard})
 AND native_event_id=? AND native_type_id=? AND native_partner_id=? AND customer_account_user_id=? AND instructor_channel_id=?
 AND mapping_revision=? AND schedule_based_on=? AND assignment_id=? AND starts_at=? AND ends_at=?`)
 .bind(record.status,confirmed,record.sourceUpdatedAt,record.sourceSha256,record.observedAt,record.payment,encoded,id,previous.version,record.status,
 record.instructorChannelId,record.nativeEventId,record.nativeTypeId,record.nativePartnerId,record.customerAccountUserId,record.instructorChannelId,
 record.mappingRevision,record.scheduleBasedOn,record.assignmentId,record.startsAt,record.endsAt)
 :db.prepare(`INSERT INTO instructor_booking_records(id,native_event_id,native_type_id,native_partner_id,customer_account_user_id,
 instructor_channel_id,mapping_revision,schedule_based_on,assignment_id,status,was_confirmed,starts_at,ends_at,source_updated_at,
 source_sha256,observed_at,payment_status,source_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
 .bind(id,record.nativeEventId,record.nativeTypeId,record.nativePartnerId,record.customerAccountUserId,record.instructorChannelId,
 record.mappingRevision,record.scheduleBasedOn,record.assignmentId,record.status,confirmed,record.startsAt,record.endsAt,record.sourceUpdatedAt,
 record.sourceSha256,record.observedAt,record.payment,encoded);
 try{
  await commit(db,receiptId,observationPayload(id,record),
   [mutation],"EXISTS(SELECT 1 FROM instructor_booking_records WHERE id=? AND version=? AND source_sha256=?)",[id,version,record.sourceSha256]);
 }catch(error){
  const latest=await readBooking(db,id);
  if(latest?.source_sha256===record.sourceSha256&&await observationReceipt(db,latest))return {id,replayed:true};
  throw error;
 }
 return {id,replayed:false};
}
export type BookingMeasurement={
 provider:"cloudflare_stream"|"cloudflare_r2"|"mux";measurementId:string;sourceVersion:number;bookingId:string;
 quantityBytes:number;periodStart:string;periodEnd:string;observedAt:string;sourceSha256:string;
};
const usagePayload=(measurement:BookingMeasurement)=>({kind:"measured_booking_data",measurement,pricingStatus:"unpriced",tariffId:null,amountMinor:null,remotePosting:"not_requested"});
export async function bookingMeasurementSha256(value:BookingMeasurement){
 const {sourceSha256:_sha,...body}=value;void _sha;return sha256Hex(JSON.stringify(body));
}
/** Quantities come from a configured provider reader, never customer telemetry. */
export async function observeInstructorBookingUsage(db:Database,reader:{get(id:string):Promise<BookingMeasurement|null>},measurementId:string){
 serverOnly();const m=await reader.get(measurementId);
 if(!m||m.measurementId!==measurementId||!["cloudflare_stream","cloudflare_r2","mux"].includes(m.provider)
  ||!/^[A-Za-z0-9_.:-]{1,200}$/.test(m.measurementId)||!Number.isSafeInteger(m.sourceVersion)||m.sourceVersion<1
  ||!Number.isSafeInteger(m.quantityBytes)||m.quantityBytes<0||![m.periodStart,m.periodEnd,m.observedAt].every(timestamp)
  ||m.periodStart>=m.periodEnd||m.periodEnd>m.observedAt||Date.parse(m.observedAt)>Date.now()+300000
  ||!digest(m.sourceSha256)||await bookingMeasurementSha256(m)!==m.sourceSha256)
  throw new CommerceError("BOOKING_MEASUREMENT_INVALID",503);
 const id=await eventId("measurement",[m.provider,m.measurementId,m.sourceVersion]);
 const prior=await db.prepare("SELECT source_sha256 AS sha FROM instructor_booking_usage WHERE id=?").bind(id).first<{sha:string}>();
 if(prior){
  if(prior.sha!==m.sourceSha256)throw new CommerceError("BOOKING_MEASUREMENT_CONFLICT",409);
  if(!await hasReceipt(db,id,JSON.stringify(usagePayload(m))))throw new CommerceError("BOOKING_RECEIPT_MISSING",503);
  return {id,replayed:true};
 }
 await commit(db,id,usagePayload(m),
 [db.prepare(`INSERT INTO instructor_booking_usage(id,booking_id,provider,measurement_id,source_version,quantity_bytes,period_start,period_end,observed_at,source_sha256)
 VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(id,m.bookingId,m.provider,m.measurementId,m.sourceVersion,m.quantityBytes,m.periodStart,m.periodEnd,m.observedAt,m.sourceSha256)],
 "EXISTS(SELECT 1 FROM instructor_booking_usage WHERE id=? AND source_sha256=?)",[id,m.sourceSha256]);
 return {id,replayed:false};
}
async function project(db:Database,rows:Row[]){
 const bookings=[];
 for(const row of rows.slice(0,50)){
  const usage=await db.prepare(`SELECT u.quantity_bytes AS bytes FROM instructor_booking_usage u WHERE u.booking_id=?
   AND NOT EXISTS(SELECT 1 FROM instructor_booking_usage n WHERE n.provider=u.provider AND n.measurement_id=u.measurement_id AND n.source_version>u.source_version)`)
   .bind(row.id).all<{bytes:number}>();
  let bytes=BigInt(0);for(const measurement of usage.results??[])bytes+=BigInt(measurement.bytes);
  if(bytes>BigInt(Number.MAX_SAFE_INTEGER))throw new CommerceError("BOOKING_USAGE_RANGE",503);
  const cancellation=await db.prepare("SELECT requested_at AS at FROM instructor_booking_cancellations WHERE booking_id=?").bind(row.id).first<{at:string}>();
  const payment=await getBookingPaymentProjection(db,row.id);
  bookings.push({id:row.id,status:row.status,startsAt:row.starts_at,endsAt:row.ends_at,observedAt:row.observed_at,
   cancellation:row.status==="cancelled"?"confirmed":cancellation?"pending_native":"not_requested",
   cancellationRequestedAt:cancellation?.at??null,canRequestCancellation:["request","booked"].includes(row.status)&&!cancellation,
   measuredBytes:(usage.results??[]).length?Number(bytes):null,measurementCount:(usage.results??[]).length,dataPricing:{status:"unpriced",tariffId:null,amountMinor:null},
   monthlyFeeMinor:0,platformRateBasisPoints:PLATFORM_RATE_BASIS_POINTS,paymentStatus:payment?.paymentState??row.payment_status,payment,grossMinor:payment?.grossMinor??null,allocation:payment?.allocation??null});
 }
 return {bookings,hasMore:rows.length>50,reservation:"not_connected",dataTariff:null,accountingAuthority:"odoo"};
}
export async function getCustomerBookings(db:Database,user:Customer){
 customer(user);
 const rows=await db.prepare("SELECT * FROM instructor_booking_records WHERE organization_id='org_tngo' AND customer_account_user_id=? ORDER BY starts_at DESC,id LIMIT 51")
 .bind(user.accountUserId).all<Row>();
 const result=await project(db,rows.results??[]);customer(user);return result;
}
export async function getInstructorBookings(db:Database,user:Customer){
 customer(user);
 const selected=db.prepare(`SELECT b.* FROM instructor_booking_records b WHERE b.organization_id='org_tngo' AND EXISTS(
 SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id WHERE c.id=b.instructor_channel_id
 AND c.channel_type='instructor' AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active'
 AND m.account_user_id=? AND m.user_email=? AND m.status='active' AND m.role IN ('brand_admin','brand_editor'))
 ORDER BY b.starts_at DESC,b.id LIMIT 51`).bind(user.accountUserId,user.email);
 const rows=await selected.all<Row>(),result=await project(db,rows.results??[]);
 customer(user);
 const allowed=await selected.all<Row>(),ids=new Set((allowed.results??[]).map(row=>row.id));
 return {...result,bookings:result.bookings.filter(booking=>ids.has(booking.id)),hasMore:(allowed.results??[]).length>50};
}
export type CustomerBookings=Awaited<ReturnType<typeof getCustomerBookings>>;
/** A durable cancellation REQUEST only. Confirmation requires a later native observation. */
export async function requestBookingCancellation(db:Database,user:Customer,bookingId:string){
 customer(user);
 if(typeof bookingId!=="string"||!/^instructor_[a-f0-9]{64}$/.test(bookingId))throw new CommerceError("BOOKING_NOT_FOUND",404);
 const booking=await readBooking(db,bookingId);
 if(!booking||booking.customer_account_user_id!==user.accountUserId)throw new CommerceError("BOOKING_NOT_FOUND",404);
 if(booking.status==="cancelled")return {status:"confirmed",replayed:true};
 if(!["request","booked"].includes(booking.status))throw new CommerceError("BOOKING_CANCELLATION_UNAVAILABLE",409);
 const id=await eventId("cancellation",bookingId);
 const requestSha=await sha256Hex(JSON.stringify([bookingId,user.accountUserId,"request_cancellation"]));
 const payload=(at:string)=>({kind:"booking_cancellation_request",bookingId,accountUserId:user.accountUserId,requestedAt:at,requestSha256:requestSha,remoteConfirmation:"not_requested"});
 const reconcile=async()=>{
  const existing=await db.prepare("SELECT requested_at AS at,request_sha256 AS sha,account_user_id AS account FROM instructor_booking_cancellations WHERE booking_id=?")
   .bind(bookingId).first<{at:string;sha:string;account:string}>();
  if(!existing)return false;
  if(existing.sha!==requestSha||existing.account!==user.accountUserId||!await hasReceipt(db,id,JSON.stringify(payload(existing.at))))
   throw new CommerceError("BOOKING_RECEIPT_MISSING",503);
  return true;
 };
 if(await reconcile())return {status:"pending_native",replayed:true};
 const at=new Date().toISOString();
 try{
  await commit(db,id,payload(at),
   [db.prepare("INSERT INTO instructor_booking_cancellations(booking_id,account_user_id,requested_at,request_sha256) VALUES(?,?,?,?)")
    .bind(bookingId,user.accountUserId,at,requestSha)],
   "EXISTS(SELECT 1 FROM instructor_booking_cancellations WHERE booking_id=? AND account_user_id=?)",[bookingId,user.accountUserId]);
 }catch(error){if(await reconcile())return {status:"pending_native",replayed:true};throw error;}
 return {status:"pending_native",replayed:false};
}
