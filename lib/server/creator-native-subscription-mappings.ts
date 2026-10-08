import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createCommittedCreatorRecurringSource,type CreatorRecurringSource} from "./creator-native-subscription-source";
import type {CreatorRecurringMapping} from "./creator-native-subscription-reader";
type Database=D1Database|D1DatabaseSession;
export const CREATOR_RECURRING_MAPPING_TOPIC="tngo.odoo.creator.recurring-mapping.inactive";
const ENTITY="creator_recurring_mapping",ACTION="creator.recurring.mapping";
const stable=creatorPostingCanonical;
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const subId=(v:unknown):v is string=>typeof v==="string"&&/^creator_sub_[a-f0-9]{64}$/.test(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
export type CreatorRecurringMappingReceipt={schemaVersion:1;subscriptionId:string;revision:number;status:"active"|"revoked";mapping:CreatorRecurringMapping;
 source:CreatorRecurringSource;actorEmail:string;actorAccountUserId:string;requestId:string;reason:string;previousSha256:string|null;createdAt:string};
type Entry={id:string;actor:string;action:string;hash:string;payload:string;outbox:string|null};
const HISTORY=`SELECT a.id,a.actor_email AS actor,a.action,a.request_id AS hash,a.payload_json AS payload,o.payload_json AS outbox
 FROM audit_events a LEFT JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type
 AND o.aggregate_id=a.entity_id AND o.topic='${CREATOR_RECURRING_MAPPING_TOPIC}'
 WHERE a.organization_id='org_tngo' AND a.entity_type='${ENTITY}' AND a.entity_id=?
 ORDER BY json_extract(a.payload_json,'$.revision'),a.id LIMIT 1001`;
const SNAPSHOT=`SELECT json_group_array(json_object('id',id,'actor',actor,'action',action,'hash',hash,'paired',CASE WHEN payload=outbox THEN 1 ELSE 0 END)) AS snapshot FROM (${HISTORY})`;
const OWNER="EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))";
function mappingValue(v:unknown,source:CreatorRecurringSource,revision:number):CreatorRecurringMapping{
 if(!exact(v,"schemaVersion organizationId companyId websiteId mode subscriptionId accountUserId nativeOrderId partnerId productId currencyId pricelistId planId revision"))fail("CREATOR_MAPPING_INVALID",400);
 const m=v as CreatorRecurringMapping;
 if(m.schemaVersion!==1||m.organizationId!=="org_tngo"||m.companyId!==1||m.websiteId!==1||m.mode!=="test"||m.subscriptionId!==source.subscriptionId
 ||m.accountUserId!==source.accountUserId||m.revision!==revision||![m.nativeOrderId,m.partnerId,m.productId,m.currencyId,m.pricelistId,m.planId,m.revision].every(positive))fail("CREATOR_MAPPING_INVALID",400);
 return structuredClone(m);
}
/** Immutable revisions in paired append-only audit/outbox receipts. No native writes or access grants. */
export function createCreatorRecurringMappings({db}:{db:Database}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const sources=createCommittedCreatorRecurringSource({db});
 async function snapshot(subscriptionId:string){
  if(!subId(subscriptionId))fail("CREATOR_MAPPING_INVALID",400);
  try{const result=await db.prepare(SNAPSHOT).bind(subscriptionId).first<{snapshot:string}>();
   if(!result||result.snapshot.length>1048576)fail("CREATOR_MAPPING_RECEIPT_INVALID",503);return result.snapshot;
  }catch{fail("CREATOR_MAPPING_RECEIPT_INVALID",503);}
 }
 async function state(subscriptionId:string){
  const rows=(await db.prepare(HISTORY).bind(subscriptionId).all<Entry>()).results??[];
  const signature=JSON.stringify(rows.map(row=>({id:row.id,actor:row.actor,action:row.action,hash:row.hash,paired:row.payload===row.outbox?1:0})));
  if(!Array.isArray(rows)||rows.length>1000)fail("CREATOR_MAPPING_RECEIPT_INVALID",503);
  const entries:CreatorRecurringMappingReceipt[]=[],requests=new Set<string>();let previous:string|null=null;
  for(const row of rows){
   if(typeof row.payload!=="string"||row.payload!==row.outbox||row.payload.length>16384||row.action!==ACTION||!digest(row.hash)||await sha256Hex(row.payload)!==row.hash)fail("CREATOR_MAPPING_RECEIPT_INVALID",503);
   let value:CreatorRecurringMappingReceipt;try{value=JSON.parse(row.payload);}catch{fail("CREATOR_MAPPING_RECEIPT_INVALID",503);}
   if(!exact(value,"schemaVersion subscriptionId revision status mapping source actorEmail actorAccountUserId requestId reason previousSha256 createdAt")
    ||value.schemaVersion!==1||value.subscriptionId!==subscriptionId||value.revision!==entries.length+1||!["active","revoked"].includes(value.status)
    ||value.previousSha256!==previous||value.actorEmail!==row.actor||typeof value.actorAccountUserId!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(value.actorAccountUserId)
    ||typeof value.requestId!=="string"||requests.has(value.requestId)||row.id!=="creator_recurring_mapping_"+await sha256Hex(subscriptionId)+":"+value.revision
    ||stable(value)!==row.payload||!object(value.source)||value.source.subscriptionId!==subscriptionId)fail("CREATOR_MAPPING_RECEIPT_INVALID",503);
   mappingValue(value.mapping,value.source,value.revision);entries.push(value);requests.add(value.requestId);previous=row.hash;
  }
  if(await snapshot(subscriptionId)!==signature)fail("CREATOR_MAPPING_CHANGED");
  const last=rows.at(-1),captured=JSON.stringify({signature,lastId:last?.id??null,lastPayload:last?.payload??null});
  return {snapshot:captured,entries,current:entries.at(-1)??null,hash:previous};
 }
 function identity(){
  const c=getCustomerContext();if(!c?.user||!c.canUseOwnerMembership||c.user.provider!=="clerk"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(c.user.accountUserId)||typeof c.user.email!=="string"||c.user.email.length>254||c.user.email!==c.user.email.trim().toLowerCase()||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(c.user.email))fail("CREATOR_MAPPING_OWNER_REQUIRED",403);
  return {email:c.user.email,accountUserId:c.user.accountUserId};
 }
 async function owner(){const actor=identity();if(!await db.prepare("SELECT 1 AS ok WHERE "+OWNER).bind(actor.email).first())fail("CREATOR_MAPPING_OWNER_REQUIRED",403);return actor;}
 function unchanged(actor:ReturnType<typeof identity>){if(stable(identity())!==stable(actor))fail("CREATOR_MAPPING_OWNER_CHANGED",403);}
 async function current(subscriptionId:string){
  const before=await state(subscriptionId);if(!before.current||before.current.status!=="active")return null;
  const source=await sources.get(subscriptionId);
  if(!source||stable(source)!==stable(before.current.source))fail("CREATOR_MAPPING_SOURCE_CHANGED");
  if((await state(subscriptionId)).snapshot!==before.snapshot)fail("CREATOR_MAPPING_CHANGED");
  return {...before,source,receipt:before.current};
 }
 const guard=(subscriptionId:string,captured:string)=>{
  const {signature,lastId,lastPayload}=JSON.parse(captured) as {signature:string;lastId:string|null;lastPayload:string|null};
  return db.prepare(`SELECT CASE WHEN (${SNAPSHOT})=? AND (? IS NULL OR EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o
   ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.topic=? AND o.payload_json=a.payload_json
   WHERE a.id=? AND a.payload_json=?)) THEN 1 ELSE json_extract('recurring mapping changed','$') END`)
   .bind(subscriptionId,signature,lastId,CREATOR_RECURRING_MAPPING_TOPIC,lastId,lastPayload);
 };
 async function write(operation:"provision"|"revoke",input:unknown){
  try{input=structuredClone(input);}catch{fail("CREATOR_MAPPING_INVALID",400);}
  const actor=await owner();
  if(!exact(input,operation==="provision"?"subscriptionId expectedRevision sourceSha256 requestId reason mapping":"subscriptionId expectedRevision requestId reason")
   ||!subId(input.subscriptionId)||!Number.isSafeInteger(input.expectedRevision)||Number(input.expectedRevision)<0
   ||typeof input.requestId!=="string"||!/^[a-zA-Z0-9_-]{12,128}$/.test(input.requestId)||typeof input.reason!=="string"||input.reason.trim().length<8||input.reason.trim().length>400||/[\x00-\x1f\x7f]/.test(input.reason))fail("CREATOR_MAPPING_INVALID",400);
  const captured=structuredClone(input),subscriptionId=String(captured.subscriptionId),before=await state(subscriptionId),expected=Number(captured.expectedRevision),revision=expected+1;
  const committed=operation==="provision"?await sources.getWithReceipt(subscriptionId):null;
  const source=committed?.source??before.current?.source;
  if(!source||operation==="provision"&&(!committed||!digest(captured.sourceSha256)||source.sourceSha256!==captured.sourceSha256))fail("CREATOR_MAPPING_SOURCE_CHANGED");
  const mapping=operation==="provision"?mappingValue(captured.mapping,source,revision):before.current?{...before.current.mapping,revision}:null;
  if(!mapping)fail("CREATOR_MAPPING_REQUIRED",404);
  if(before.current&&mapping.nativeOrderId!==before.current.mapping.nativeOrderId)fail("CREATOR_MAPPING_ORDER_CONFLICT");
  const existing=before.entries.find(v=>v.requestId===captured.requestId);
  const status=operation==="provision"?"active":"revoked";
  if(existing){
   if(existing!==before.current||existing.revision!==revision||existing.status!==status||existing.actorEmail!==actor.email||existing.actorAccountUserId!==actor.accountUserId
    ||existing.reason!==captured.reason||stable(existing.mapping)!==stable(mapping)||operation==="provision"&&stable(existing.source)!==stable(source))fail("CREATOR_MAPPING_REQUEST_CONFLICT");
   unchanged(actor);
   try{await db.batch([guard(subscriptionId,before.snapshot),db.prepare(`SELECT CASE WHEN ${OWNER} THEN 1 ELSE json_extract('owner revoked','$') END`).bind(actor.email)]);}catch{fail("CREATOR_MAPPING_CHANGED");}
   if(operation==="provision"&&stable(await sources.get(subscriptionId))!==stable(source))fail("CREATOR_MAPPING_SOURCE_CHANGED");
   unchanged(actor);if((await state(subscriptionId)).snapshot!==before.snapshot)fail("CREATOR_MAPPING_CHANGED");return {revision,status,replayed:true};
  }
  if(before.entries.length>=(operation==="provision"?999:1000))fail("CREATOR_MAPPING_HISTORY_FULL");
  if((before.current?.revision??0)!==expected||operation==="revoke"&&before.current?.status!=="active")fail("CREATOR_MAPPING_CHANGED");
  const value:CreatorRecurringMappingReceipt={schemaVersion:1,subscriptionId,revision,status,mapping,source,actorEmail:actor.email,actorAccountUserId:actor.accountUserId,
   requestId:String(captured.requestId),reason:String(captured.reason),previousSha256:before.hash,createdAt:new Date().toISOString()};
  const payload=stable(value);if(payload.length>16384)fail("CREATOR_MAPPING_INVALID",400);
  const hash=await sha256Hex(payload),id="creator_recurring_mapping_"+await sha256Hex(subscriptionId)+":"+revision;
  const statements:D1PreparedStatement[]=[guard(subscriptionId,before.snapshot),db.prepare(`SELECT CASE WHEN ${OWNER} THEN 1 ELSE json_extract('owner revoked','$') END`).bind(actor.email)];
  if(committed)statements.push(db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM creator_subscriptions s
   WHERE s.id=? AND s.version=? AND s.organization_id='org_tngo' AND s.company_id=1 AND s.website_id=1 AND s.mode='test' AND s.provider='stripe'
    AND s.plan_id='creator-usd100-monthly-v1' AND s.account_user_id=? AND s.status=? AND s.cancel_at_period_end=? AND s.current_period_start=? AND s.current_period_end=?
    AND s.currency='USD' AND s.price_minor=10000 AND s.interval='month'
    AND s.stripe_subscription_id=json_extract(?,'$.subscription.providerId') AND s.stripe_customer_id=json_extract(?,'$.subscription.customerId')
    AND EXISTS(SELECT 1 FROM creator_subscription_events e JOIN audit_events a ON a.organization_id=e.organization_id AND a.entity_id=e.subscription_id
     AND a.entity_type='creator_subscription' AND a.action='creator.subscription.observed' JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id
     AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.billing.inactive'
     WHERE e.subscription_id=s.id AND e.organization_id='org_tngo' AND e.mode='test' AND e.outcome='applied' AND e.provider_created=s.last_event_created
      AND e.observed_sha256=? AND a.payload_json=? AND json_extract(a.payload_json,'$.eventId')=e.event_id))
   THEN 1 ELSE json_extract('provider source changed','$') END`).bind(subscriptionId,source.sourceVersion,source.accountUserId,source.status,source.cancelAtPeriodEnd?1:0,source.periodStart,source.periodEnd,
    committed.receiptPayload,committed.receiptPayload,source.providerReceiptSha256,committed.receiptPayload));
  if(operation==="provision")statements.push(db.prepare(`SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM audit_events
   WHERE organization_id='org_tngo' AND entity_type='${ENTITY}' AND entity_id<>? AND json_extract(payload_json,'$.mapping.nativeOrderId')=?)
   THEN 1 ELSE json_extract('native recurring order already bound','$') END`).bind(subscriptionId,mapping.nativeOrderId));
  statements.push(db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,'${ACTION}','${ENTITY}',?,?,?)`).bind(id,actor.email,subscriptionId,hash,payload),
   db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_tngo',?,'${ENTITY}',?,?,?)`).bind(id,CREATOR_RECURRING_MAPPING_TOPIC,subscriptionId,payload,value.createdAt),
   db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id
    AND o.topic=? AND o.payload_json=a.payload_json WHERE a.id=? AND a.payload_json=?) THEN 1 ELSE json_extract('mapping receipt incomplete','$') END`).bind(CREATOR_RECURRING_MAPPING_TOPIC,id,payload));
  unchanged(actor);let replayed=false;
  try{await db.batch(statements);}catch{replayed=true;}
  const saved=await state(subscriptionId);unchanged(actor);await owner();
  if(!saved.current||stable({...saved.current,createdAt:value.createdAt})!==payload)fail("CREATOR_MAPPING_SAVE_CONFLICT");
  if(operation==="provision"&&stable(await sources.get(subscriptionId))!==stable(source))fail("CREATOR_MAPPING_SOURCE_CHANGED");
  return {revision,status,replayed};
 }
 return {ownerGuard:(email:string)=>db.prepare(`SELECT CASE WHEN ${OWNER} THEN 1 ELSE json_extract('owner revoked','$') END`).bind(email),provision:(input:unknown)=>write("provision",input),revoke:(input:unknown)=>write("revoke",input),current,guard,owner,
  async get(subscriptionId:string){return (await current(subscriptionId))?.receipt.mapping??null;},
  async inspect(subscriptionId:string){const actor=await owner(),result=await state(subscriptionId);await owner();unchanged(actor);return result.current;}};
}
