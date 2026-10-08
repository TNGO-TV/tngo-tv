import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {validateMerchandisePaymentBinding,type MerchandisePaymentBinding} from "./merchandise-payment-operation-source";
type Database=D1Database|D1DatabaseSession;
export const MERCHANDISE_ACCOUNT_MAPPING_TOPIC="tngo.odoo.merchandise.account-mapping.inactive";
const ENTITY="merchandise_account_mapping",ACTION="merchandise.account.mapping";
const stable=creatorPostingCanonical;
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const accountId=(v:unknown):v is string=>typeof v==="string"&&/^clerk:user_[A-Za-z0-9]{1,180}$/.test(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
export type ApprovedMerchandiseAccount={binding:MerchandisePaymentBinding;pricelistId:number};
export type MerchandiseAccountMappingReceipt={schemaVersion:1;organizationId:"org_tngo";accountUserId:string;revision:number;status:"active"|"revoked";approvedAccount:ApprovedMerchandiseAccount;
 actorEmail:string;actorAccountUserId:string;requestId:string;reason:string;previousSha256:string|null;createdAt:string};
type Entry={id:string;actor:string;action:string;hash:string;payload:string;outbox:string|null};
const HISTORY=`SELECT a.id,a.actor_email AS actor,a.action,a.request_id AS hash,a.payload_json AS payload,o.payload_json AS outbox
 FROM audit_events a LEFT JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type
 AND o.aggregate_id=a.entity_id AND o.topic='${MERCHANDISE_ACCOUNT_MAPPING_TOPIC}'
 WHERE a.organization_id='org_tngo' AND a.entity_type='${ENTITY}' AND a.entity_id=?
 ORDER BY json_extract(a.payload_json,'$.revision'),a.id LIMIT 1001`;
const SNAPSHOT=`SELECT json_group_array(json_object('id',id,'actor',actor,'action',action,'hash',hash,'paired',CASE WHEN payload=outbox THEN 1 ELSE 0 END)) AS snapshot FROM (${HISTORY})`;
const OWNER="EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))";
function approvedValue(v:unknown,account:string,revision:number):ApprovedMerchandiseAccount{
 if(!exact(v,"binding pricelistId")||!positive(v.pricelistId))fail("MERCHANDISE_MAPPING_INVALID",400);
 const binding=validateMerchandisePaymentBinding(v.binding,account);
 if(binding.revision!==revision)fail("MERCHANDISE_MAPPING_INVALID",400);
 return {binding,pricelistId:v.pricelistId};
}
/** Immutable revisions in paired append-only audit/outbox receipts. No native writes or access grants. */
export function createMerchandiseAccountMappings({db}:{db:Database}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 async function snapshot(accountUserId:string){
  if(!accountId(accountUserId))fail("MERCHANDISE_MAPPING_INVALID",400);
  try{const result=await db.prepare(SNAPSHOT).bind(accountUserId).first<{snapshot:string}>();
   if(!result||result.snapshot.length>1048576)fail("MERCHANDISE_MAPPING_RECEIPT_INVALID",503);return result.snapshot;
  }catch{fail("MERCHANDISE_MAPPING_RECEIPT_INVALID",503);}
 }
 async function state(accountUserId:string){
  if(!accountId(accountUserId))fail("MERCHANDISE_MAPPING_INVALID",400);
  const rows=(await db.prepare(HISTORY).bind(accountUserId).all<Entry>()).results??[];
  const signature=JSON.stringify(rows.map(row=>({id:row.id,actor:row.actor,action:row.action,hash:row.hash,paired:row.payload===row.outbox?1:0})));
  if(!Array.isArray(rows)||rows.length>1000)fail("MERCHANDISE_MAPPING_RECEIPT_INVALID",503);
  const entries:MerchandiseAccountMappingReceipt[]=[],requests=new Set<string>();let previous:string|null=null;
  for(const row of rows){
   if(typeof row.payload!=="string"||row.payload!==row.outbox||row.payload.length>16384||row.action!==ACTION||!digest(row.hash)||await sha256Hex(row.payload)!==row.hash)fail("MERCHANDISE_MAPPING_RECEIPT_INVALID",503);
   let value:MerchandiseAccountMappingReceipt;try{value=JSON.parse(row.payload);}catch{fail("MERCHANDISE_MAPPING_RECEIPT_INVALID",503);}
   if(!exact(value,"schemaVersion organizationId accountUserId revision status approvedAccount actorEmail actorAccountUserId requestId reason previousSha256 createdAt")
    ||value.schemaVersion!==1||value.organizationId!=="org_tngo"||value.accountUserId!==accountUserId||value.revision!==entries.length+1||!["active","revoked"].includes(value.status)
    ||value.previousSha256!==previous||value.actorEmail!==row.actor||typeof value.actorAccountUserId!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(value.actorAccountUserId)
    ||typeof value.requestId!=="string"||requests.has(value.requestId)||row.id!=="merchandise_account_mapping_"+await sha256Hex(accountUserId)+":"+value.revision
    ||stable(value)!==row.payload||typeof value.reason!=="string"||value.reason.trim().length<8||value.reason.length>400||/[\x00-\x1f\x7f]/.test(value.reason)
    ||!/^[a-zA-Z0-9_-]{12,128}$/.test(value.requestId)||typeof value.createdAt!=="string"||!Number.isFinite(Date.parse(value.createdAt)))fail("MERCHANDISE_MAPPING_RECEIPT_INVALID",503);
   approvedValue(value.approvedAccount,accountUserId,value.revision);entries.push(value);requests.add(value.requestId);previous=row.hash;
  }
  if(await snapshot(accountUserId)!==signature)fail("MERCHANDISE_MAPPING_CHANGED");
  const last=rows.at(-1),captured=JSON.stringify({signature,lastId:last?.id??null,lastPayload:last?.payload??null});
  return {snapshot:captured,entries,current:entries.at(-1)??null,hash:previous};
 }
 function identity(){
  const c=getCustomerContext();if(!c?.clerkSessionPresent||!c.user||!c.canUseOwnerMembership||c.user.provider!=="clerk"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(c.user.accountUserId)||typeof c.user.email!=="string"||c.user.email.length>254||c.user.email!==c.user.email.trim().toLowerCase()||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(c.user.email))fail("MERCHANDISE_MAPPING_OWNER_REQUIRED",403);
  return {email:c.user.email,accountUserId:c.user.accountUserId};
 }
 async function owner(){const actor=identity();if(!await db.prepare("SELECT 1 AS ok WHERE "+OWNER).bind(actor.email).first())fail("MERCHANDISE_MAPPING_OWNER_REQUIRED",403);return actor;}
 function unchanged(actor:ReturnType<typeof identity>){if(stable(identity())!==stable(actor))fail("MERCHANDISE_MAPPING_OWNER_CHANGED",403);}
 const guard=(accountUserId:string,captured:string)=>{
  const {signature,lastId,lastPayload}=JSON.parse(captured) as {signature:string;lastId:string|null;lastPayload:string|null};
  return db.prepare(`SELECT CASE WHEN (${SNAPSHOT})=? AND (? IS NULL OR EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o
   ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.topic=? AND o.payload_json=a.payload_json
   WHERE a.id=? AND a.payload_json=?)) THEN 1 ELSE json_extract('merchandise account mapping changed','$') END`)
   .bind(accountUserId,signature,lastId,MERCHANDISE_ACCOUNT_MAPPING_TOPIC,lastId,lastPayload);
 };
 async function write(operation:"provision"|"revoke",input:unknown){
  try{input=structuredClone(input);}catch{fail("MERCHANDISE_MAPPING_INVALID",400);}
  const actor=await owner();
  if(!exact(input,operation==="provision"?"accountUserId expectedRevision requestId reason approvedAccount":"accountUserId expectedRevision requestId reason")
   ||!accountId(input.accountUserId)||!Number.isSafeInteger(input.expectedRevision)||Number(input.expectedRevision)<0
   ||typeof input.requestId!=="string"||!/^[a-zA-Z0-9_-]{12,128}$/.test(input.requestId)||typeof input.reason!=="string"||input.reason.trim().length<8||input.reason.length>400||/[\x00-\x1f\x7f]/.test(input.reason))fail("MERCHANDISE_MAPPING_INVALID",400);
  const captured=structuredClone(input),accountUserId=String(captured.accountUserId),before=await state(accountUserId),expected=Number(captured.expectedRevision),revision=expected+1;
  const approvedAccount=operation==="provision"?approvedValue(captured.approvedAccount,accountUserId,revision):before.current?{...before.current.approvedAccount,binding:{...before.current.approvedAccount.binding,revision}}:null;
  if(!approvedAccount)fail("MERCHANDISE_MAPPING_REQUIRED",404);
  const existing=before.entries.find(v=>v.requestId===captured.requestId);
  const status=operation==="provision"?"active":"revoked";
  if(existing){
   if(existing!==before.current||existing.revision!==revision||existing.status!==status||existing.actorEmail!==actor.email||existing.actorAccountUserId!==actor.accountUserId
    ||existing.reason!==captured.reason||stable(existing.approvedAccount)!==stable(approvedAccount))fail("MERCHANDISE_MAPPING_REQUEST_CONFLICT");
   unchanged(actor);
   try{await db.batch([guard(accountUserId,before.snapshot),db.prepare(`SELECT CASE WHEN ${OWNER} THEN 1 ELSE json_extract('owner revoked','$') END`).bind(actor.email)]);}catch{fail("MERCHANDISE_MAPPING_CHANGED");}
   unchanged(actor);if((await state(accountUserId)).snapshot!==before.snapshot)fail("MERCHANDISE_MAPPING_CHANGED");return {revision,status,replayed:true};
  }
  if(before.entries.length>=(operation==="provision"?999:1000))fail("MERCHANDISE_MAPPING_HISTORY_FULL");
  if((before.current?.revision??0)!==expected||operation==="revoke"&&before.current?.status!=="active")fail("MERCHANDISE_MAPPING_CHANGED");
  const value:MerchandiseAccountMappingReceipt={schemaVersion:1,organizationId:"org_tngo",accountUserId,revision,status,approvedAccount,actorEmail:actor.email,actorAccountUserId:actor.accountUserId,
   requestId:String(captured.requestId),reason:String(captured.reason),previousSha256:before.hash,createdAt:new Date().toISOString()};
  const payload=stable(value);if(payload.length>16384)fail("MERCHANDISE_MAPPING_INVALID",400);
  const hash=await sha256Hex(payload),id="merchandise_account_mapping_"+await sha256Hex(accountUserId)+":"+revision;
  const statements:D1PreparedStatement[]=[guard(accountUserId,before.snapshot),db.prepare(`SELECT CASE WHEN ${OWNER} THEN 1 ELSE json_extract('owner revoked','$') END`).bind(actor.email)];
  if(operation==="provision")statements.push(db.prepare(`SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM audit_events
   WHERE organization_id='org_tngo' AND entity_type='${ENTITY}' AND entity_id<>?
    AND (json_extract(payload_json,'$.approvedAccount.binding.partnerId') IN (?,?)
     OR json_extract(payload_json,'$.approvedAccount.binding.shippingPartnerId') IN (?,?)
     OR json_extract(payload_json,'$.approvedAccount.binding.stripeCustomerId')=?))
   THEN 1 ELSE json_extract('native customer already bound','$') END`).bind(accountUserId,approvedAccount.binding.partnerId,approvedAccount.binding.shippingPartnerId,approvedAccount.binding.partnerId,approvedAccount.binding.shippingPartnerId,approvedAccount.binding.stripeCustomerId));
  statements.push(db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,'${ACTION}','${ENTITY}',?,?,?)`).bind(id,actor.email,accountUserId,hash,payload),
   db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_tngo',?,'${ENTITY}',?,?,?)`).bind(id,MERCHANDISE_ACCOUNT_MAPPING_TOPIC,accountUserId,payload,value.createdAt),
   db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id
    AND o.topic=? AND o.payload_json=a.payload_json WHERE a.id=? AND a.payload_json=?) THEN 1 ELSE json_extract('mapping receipt incomplete','$') END`).bind(MERCHANDISE_ACCOUNT_MAPPING_TOPIC,id,payload));
  unchanged(actor);let replayed=false;
  try{await db.batch(statements);}catch{replayed=true;}
  const saved=await state(accountUserId);unchanged(actor);await owner();
  if(!saved.current||stable({...saved.current,createdAt:value.createdAt})!==payload)fail("MERCHANDISE_MAPPING_SAVE_CONFLICT");
  return {revision,status,replayed};
 }
 function customer(account:string){const c=getCustomerContext();if(!accountId(account)||!c?.clerkSessionPresent||c.user?.provider!=="clerk"||c.user.accountUserId!==account)fail("MERCHANDISE_MAPPING_ACCOUNT_REQUIRED",403);return stable(c.user);}
 async function customerState(accountUserId:string){
  const actor=customer(accountUserId),before=await state(accountUserId);
  try{await db.batch([guard(accountUserId,before.snapshot)]);}catch{fail("MERCHANDISE_MAPPING_CHANGED");}
  if(customer(accountUserId)!==actor||(await state(accountUserId)).snapshot!==before.snapshot)fail("MERCHANDISE_MAPPING_CHANGED");
  if(customer(accountUserId)!==actor)fail("MERCHANDISE_MAPPING_ACCOUNT_REQUIRED",403);
  return before;
 }
 return {provision:(input:unknown)=>write("provision",input),revoke:(input:unknown)=>write("revoke",input),
  async approvedAccount(accountUserId:string){const before=await customerState(accountUserId);return before.current?.status==="active"?structuredClone(before.current.approvedAccount):null;},
  /** Private server composition: execute this statement in the same transaction as the protected write. Construct this registry with raw DB, not a wrapper that calls capture. */
  async capture(accountUserId:string){const before=await customerState(accountUserId);if(before.current?.status!=="active")fail("MERCHANDISE_MAPPING_REQUIRED");
   return {approvedAccount:structuredClone(before.current.approvedAccount),guardStatement:guard(accountUserId,before.snapshot)};
  },
  /** Private owner composition; target customer is never impersonated. Keep these
   * guards in each effect's atomic batch and assertCurrent around external calls. */
  async captureForOwner(accountUserId:string){
   const actor=await owner(),before=await state(accountUserId);unchanged(actor);
   const guardStatements=[guard(accountUserId,before.snapshot),db.prepare("SELECT CASE WHEN "+OWNER+" THEN 1 ELSE json_extract('owner revoked','$') END").bind(actor.email)];
   async function assertCurrent(){
    unchanged(actor);
    try{await db.batch(guardStatements);}catch{fail("MERCHANDISE_MAPPING_CHANGED");}
    unchanged(actor);await owner();unchanged(actor);
   }
   await assertCurrent();
   if(before.current?.status!=="active")fail("MERCHANDISE_MAPPING_REQUIRED");
   return {approvedAccount:structuredClone(before.current.approvedAccount),actor:Object.freeze({...actor}),guardStatements,assertCurrent};
  },
  async inspect(accountUserId:string){const actor=await owner(),result=await state(accountUserId);unchanged(actor);
   try{await db.batch([guard(accountUserId,result.snapshot),db.prepare(`SELECT CASE WHEN ${OWNER} THEN 1 ELSE json_extract('owner revoked','$') END`).bind(actor.email)]);}catch{fail("MERCHANDISE_MAPPING_CHANGED");}
   await owner();unchanged(actor);return result.current;
  }};
}
