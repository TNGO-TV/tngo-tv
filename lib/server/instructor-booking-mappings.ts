import {FRESH_BOOKING_COPY} from "./odoo-booking-fresh-copy-profile";
import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOfferingMapping,type BookingOperationRequest} from "../domain/booking-operations";
import {BOOKING_MAPPING_EVIDENCE_TTL_MS,bookingMappingCanonical,bookingMappingSha256,bookingMappingEvidenceSha256,parseBookingMappingEvidence,parsePrivateCopyBookingMappingEvidence,type BookingMappingEvidence} from "../domain/booking-mappings";
import {getCustomerContext} from "./customer-context";
import {sha256Hex} from "./crypto";
type Database=D1Database|D1DatabaseSession;
type Row={id:string;organization_id:"org_tngo";company_id:1;website_id:1;mode:"test";account_user_id:string;account_email:string;instructor_channel_id:string;native_partner_id:number;
 mapping_revision:number;mapping_json:string;mapping_sha256:string;status:"pending"|"verified"|"revoked";native_evidence_json:string|null;
 native_evidence_sha256:string|null;verified_at:string|null;version:number;reviewed_by:string;review_reason:string;created_at:string;updated_at:string};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const TOPIC="tngo.odoo.instructor.booking.mapping.inactive";
const ownerGuard="EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))";
const channelGuard=`EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 JOIN academy_instructor_profiles p ON p.channel_id=c.id AND p.organization_id=c.organization_id
 WHERE c.id=instructor_booking_mappings.instructor_channel_id AND c.organization_id='org_tngo' AND c.channel_type='instructor'
 AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active' AND w.template_key='standard_channel_v1'
 AND p.verification_status='verified' AND p.status='active')`;
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
function email(v:unknown):v is string{return typeof v==="string"&&v===v.trim().toLowerCase()&&v.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(v);}
function version(v:unknown):v is number{return Number.isSafeInteger(v)&&Number(v)>=0;}
const idFor=(account:string,channel:string)=>sha256Hex(JSON.stringify(["tngo-booking-mapping-v1",account,channel])).then(v=>"booking_mapping_"+v);
/** Exact reviewed account/Instructor bindings. Native customer contacts and offering
 * records remain Odoo-owned. Protected bridge verification does not create them. */
type MappingOptions={db:Database;now?:()=>number};
export function createInstructorBookingMappings(options:MappingOptions){return createMappings(options,false);}
export function createPrivateCopyInstructorBookingMappings(options:MappingOptions,freshCopy=false){return createMappings(options,true,freshCopy);}
function createMappings({db,now=Date.now}:MappingOptions,privateCopy:boolean,freshCopy=false){
 const parseEvidence=privateCopy?(v:unknown)=>parsePrivateCopyBookingMappingEvidence(v,freshCopy):parseBookingMappingEvidence;
 const evidenceHash=privateCopy?async(value:unknown)=>sha256Hex(bookingMappingCanonical(parseEvidence(value))):bookingMappingEvidenceSha256;
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const read=(id:string)=>db.prepare("SELECT * FROM instructor_booking_mappings WHERE id=? AND organization_id='org_tngo'").bind(id).first<Row>();
 async function validate(row:Row){
  let mapping:BookingOperationRequest["mapping"],evidence:BookingMappingEvidence|null=null;
  try{mapping=parseBookingOfferingMapping(JSON.parse(row.mapping_json));if(row.native_evidence_json)evidence=parseEvidence(JSON.parse(row.native_evidence_json));}
  catch{fail("BOOKING_MAPPING_CORRUPT",503);}
  if(privateCopy&&(mapping.appointmentTypeId!==(freshCopy?FRESH_BOOKING_COPY.typeId:1)||mapping.assignmentId!==(freshCopy?FRESH_BOOKING_COPY.resourceId:1)||mapping.customerPartnerId!==(freshCopy?FRESH_BOOKING_COPY.customerId:61)||mapping.scheduleBasedOn!=="resources"))fail("PRIVATE_COPY_FIXTURE_CHANGED");
  if(mapping.customerAccountUserId!==row.account_user_id||mapping.instructorChannelId!==row.instructor_channel_id
   ||mapping.customerPartnerId!==row.native_partner_id||mapping.mappingRevision!==row.mapping_revision
   ||await bookingMappingSha256(mapping)!==row.mapping_sha256||row.id!==await idFor(row.account_user_id,row.instructor_channel_id)
   ||!email(row.account_email)||evidence&&(await evidenceHash(evidence)!==row.native_evidence_sha256
    ||evidence.mappingSha256!==row.mapping_sha256||evidence.observedAt!==row.verified_at
    ||evidence.policy.scheduleBasedOn!==mapping.scheduleBasedOn||!evidence.policy.assignmentIds.includes(mapping.assignmentId)))
   fail("BOOKING_MAPPING_CORRUPT",503);
  if(row.status==="verified"&&!evidence||row.status!=="verified"&&evidence)fail("BOOKING_MAPPING_CORRUPT",503);
  const payload=bookingMappingCanonical(row);
  const audit=await db.prepare(`SELECT a.id FROM audit_events a JOIN outbox_events o ON a.id=o.id AND a.organization_id=o.organization_id
   AND a.payload_json=o.payload_json AND a.entity_id=o.aggregate_id WHERE a.organization_id='org_tngo'
   AND a.entity_type='instructor_booking_mapping' AND a.action='instructor.booking.mapping'
   AND o.aggregate_type='instructor_booking_mapping' AND o.topic=? AND a.entity_id=? AND a.payload_json=? LIMIT 1`)
   .bind(TOPIC,row.id,payload).first();
  if(!audit)fail("BOOKING_MAPPING_RECEIPT_MISSING",503);
  return {mapping,evidence};
 }
 async function write(before:Row|null,next:Row,actor:string|null){
  const auditId="booking_mapping_event_"+crypto.randomUUID(),payload=bookingMappingCanonical(next);
  const columns=Object.keys(next),values=Object.values(next),expected=before?.version??0;
  let change:D1PreparedStatement;
  if(!before){
   change=db.prepare(`INSERT INTO instructor_booking_mappings(${columns.join(",")}) SELECT ${columns.map(()=>"?").join(",")}
    WHERE ${ownerGuard} ON CONFLICT(id) DO NOTHING`).bind(...values,actor);
  }else{
   const set=columns.filter(k=>k!=="id");
   change=db.prepare(`UPDATE instructor_booking_mappings SET ${set.map(k=>k+"=?").join(",")}
    WHERE id=? AND version=? AND mapping_sha256=? AND (${next.status==="pending"?channelGuard:"1=1"})${actor?" AND "+ownerGuard:""}`)
    .bind(...set.map(k=>next[k as keyof Row]),next.id,expected,before.mapping_sha256,...(actor?[actor]:[]));
  }
  const gate="id=? AND version=? AND mapping_sha256=? AND status=? AND updated_at=?";
  const args=[next.id,next.version,next.mapping_sha256,next.status,next.updated_at];
  const audit=db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
   SELECT ?,'org_tngo',?,'instructor.booking.mapping','instructor_booking_mapping',?,?,?
   WHERE changes()=1 AND EXISTS(SELECT 1 FROM instructor_booking_mappings WHERE ${gate})`)
   .bind(auditId,actor??"native-appointment-bridge",next.id,auditId,payload,...args);
  const outbox=db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
   SELECT ?,'org_tngo',?,'instructor_booking_mapping',?,?,? WHERE EXISTS(SELECT 1 FROM audit_events WHERE id=? AND payload_json=?)
   AND EXISTS(SELECT 1 FROM instructor_booking_mappings WHERE ${gate})`).bind(auditId,TOPIC,next.id,payload,next.updated_at,auditId,payload,...args);
  const sentinel=db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM instructor_booking_mappings WHERE ${gate})
   AND EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON a.id=o.id AND a.payload_json=o.payload_json
    WHERE a.id=? AND a.payload_json=? AND o.topic=?) THEN 1 ELSE json_extract('missing booking mapping receipt','$') END`)
   .bind(...args,auditId,payload,TOPIC);
  async function saved(){
   const row=await read(next.id);if(!row||bookingMappingCanonical(row)!==payload)fail("BOOKING_MAPPING_CHANGED");
   const exact=await db.prepare("SELECT id FROM audit_events WHERE id=? AND payload_json=?").bind(auditId,payload).first();
   if(!exact)fail("BOOKING_MAPPING_CHANGED");
   await validate(row);return row;
  }
  try{await db.batch([change,audit,outbox,sentinel]);}catch{return saved();}
  return saved();
 }
 function stamp(before:Row|null){return new Date(Math.max(now(),before?Date.parse(before.updated_at):0)).toISOString();}
 async function reviewed(actor:string,input:unknown){
  if(!email(actor)||!object(input)||Object.keys(input).sort().join(" ")!=="accountEmail expectedVersion mapping reason"
   ||!email(input.accountEmail)||!version(input.expectedVersion)||typeof input.reason!=="string"
   ||input.reason.trim().length<8||input.reason.trim().length>400||/[\x00-\x1f\x7f]/.test(input.reason))fail("BOOKING_MAPPING_INVALID",400);
  if(!await db.prepare("SELECT id FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner') LIMIT 1").bind(actor).first())fail("BOOKING_MAPPING_OWNER_REQUIRED",403);
  const requested=parseBookingOfferingMapping(input.mapping),id=await idFor(requested.customerAccountUserId,requested.instructorChannelId),before=await read(id);
  if(before)await validate(before);
  if((before?.version??0)!==input.expectedVersion)fail("BOOKING_MAPPING_CHANGED");
  if(requested.mappingRevision!==(before?.mapping_revision??0)+1)fail("BOOKING_MAPPING_REVISION_INVALID");
  const at=stamp(before),next:Row={id,organization_id:"org_tngo",company_id:1,website_id:1,mode:"test",account_user_id:requested.customerAccountUserId,account_email:input.accountEmail,
   instructor_channel_id:requested.instructorChannelId,native_partner_id:requested.customerPartnerId,mapping_revision:requested.mappingRevision,
   mapping_json:bookingMappingCanonical(requested),mapping_sha256:await bookingMappingSha256(requested),status:"pending",
   native_evidence_json:null,native_evidence_sha256:null,verified_at:null,version:(before?.version??0)+1,
   reviewed_by:actor,review_reason:input.reason.trim(),created_at:before?.created_at??at,updated_at:at};
  return write(before,next,actor);
 }
 async function revoke(actor:string,id:string,expectedVersion:number,reason:string){
  if(!email(actor)||!version(expectedVersion)||typeof reason!=="string"||reason.trim().length<8||reason.trim().length>400||/[\x00-\x1f\x7f]/.test(reason))fail("BOOKING_MAPPING_INVALID",400);
  if(!await db.prepare("SELECT id FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner') LIMIT 1").bind(actor).first())fail("BOOKING_MAPPING_OWNER_REQUIRED",403);
  const before=await read(id);if(!before)fail("BOOKING_MAPPING_NOT_FOUND",404);
  const {mapping}=await validate(before);
  if(before.version!==expectedVersion)fail("BOOKING_MAPPING_CHANGED");
  const nextMapping={...mapping,mappingRevision:before.mapping_revision+1};
  return write(before,{...before,mapping_revision:nextMapping.mappingRevision,mapping_json:bookingMappingCanonical(nextMapping),
   mapping_sha256:await bookingMappingSha256(nextMapping),status:"revoked",native_evidence_json:null,native_evidence_sha256:null,verified_at:null,
   version:before.version+1,reviewed_by:actor,review_reason:reason.trim(),updated_at:stamp(before)},actor);
 }
 async function verify(id:string,expectedVersion:number,input:unknown){
  if(!version(expectedVersion))fail("BOOKING_MAPPING_INVALID",400);
  const before=await read(id);if(!before)fail("BOOKING_MAPPING_NOT_FOUND",404);
  const {mapping}=await validate(before),proof=parseEvidence(input);
  if(before.version!==expectedVersion||before.status==="revoked"||proof.mappingSha256!==before.mapping_sha256
   ||proof.policy.scheduleBasedOn!==mapping.scheduleBasedOn||!proof.policy.assignmentIds.includes(mapping.assignmentId))fail("BOOKING_MAPPING_CHANGED");
  if(Date.parse(proof.observedAt)<now()-60000||Date.parse(proof.observedAt)>now()+5000)fail("BOOKING_MAPPING_EVIDENCE_EXPIRED");
  return write(before,{...before,status:"verified",native_evidence_json:bookingMappingCanonical(proof),
   native_evidence_sha256:await evidenceHash(proof),verified_at:proof.observedAt,version:before.version+1,updated_at:stamp(before)},null);
 }
 async function binding(account:string,channel:string){
  const row=await read(await idFor(account,channel));if(!row)return null;
  const value=await validate(row);
  if(bookingMappingCanonical(await read(row.id))!==bookingMappingCanonical(row))fail("BOOKING_MAPPING_CHANGED");
  return {row,...value};
 }
 function current(value:Awaited<ReturnType<typeof binding>>){
  return !!value&&value.row.status==="verified"&&!!value.evidence
   &&Date.parse(value.evidence.observedAt)>=now()-BOOKING_MAPPING_EVIDENCE_TTL_MS&&Date.parse(value.evidence.observedAt)<=now()+5000;
 }
 return {
  reviewed,revoke,verify,
  /** Protected internal bridge only; route capability is checked before calling this. */
  async snapshot(id:string){const row=await read(id);if(!row)fail("BOOKING_MAPPING_NOT_FOUND",404);return {row,...await validate(row)};},
  /** Normal application readers require the current authenticated account/email. */
  async get(account:string,channel:string){
   const user=getCustomerContext()?.user;if(!user||user.accountUserId!==account)fail("ACCOUNT_REQUIRED",401);
   const result=await binding(account,channel);
   if(!result)return null;
   const fresh=getCustomerContext()?.user;if(!fresh||fresh.accountUserId!==account||fresh.email!==user.email)fail("ACCOUNT_REQUIRED",401);
   if(result.row.account_email!==fresh.email)fail("BOOKING_ACCOUNT_CHANGED");
   return current(result)?result.mapping:null;
  },
  async readiness(account:string,channel:string){
   const user=getCustomerContext()?.user;if(!user||user.accountUserId!==account)fail("ACCOUNT_REQUIRED",401);
   const result=await binding(account,channel);
   if(getCustomerContext()?.user?.accountUserId!==account||getCustomerContext()?.user?.email!==user.email)fail("ACCOUNT_REQUIRED",401);
   if(!result||result.row.account_email!==user.email||!current(result))return {reserve:false,cancel:false};
   const active=await db.prepare(`SELECT id FROM instructor_booking_mappings WHERE id=? AND ${channelGuard}`).bind(result.row.id).first();
   if(bookingMappingCanonical(await read(result.row.id))!==bookingMappingCanonical(result.row))fail("BOOKING_MAPPING_CHANGED");
   if(getCustomerContext()?.user?.accountUserId!==account||getCustomerContext()?.user?.email!==user.email)fail("ACCOUNT_REQUIRED",401);
   return {reserve:!!active&&result.evidence!.reserveSupported,cancel:result.evidence!.cancelSupported};
  }
 };
}
