import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
const stable=creatorPostingCanonical;
type Database=D1Database|D1DatabaseSession;
const UUID="7b5caf59-f1b2-4360-ad45-d40e02741794",TOPIC="tngo.odoo.creator.copy-native-ownership.inactive";
const OWNER="EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))";
type Binding={schemaVersion:1;databaseUuid:string;accountUserId:string;partnerId:64;nativeOrderId:26;revision:number;status:"active"|"revoked";actorAccountUserId:string;actorEmail:string;requestId:string;reason:string;previousSha256:string|null;createdAt:string};
const account=(v:unknown):v is string=>typeof v==="string"&&/^clerk:user_[A-Za-z0-9]{1,180}$/.test(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
/** App-only reviewed ownership for this native unpaid fixture. No Stripe dependency,
 * native mutation or account/access creation. Storage must already be UUID-bound. */
export function createCreatorTestCopyNativeOwnership({db}:{db:Database}){
 const history=`SELECT a.id,a.payload_json AS payload,a.request_id AS hash,a.actor_email AS actor,o.payload_json AS paired FROM audit_events a LEFT JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.topic='${TOPIC}' WHERE a.organization_id='org_tngo' AND a.entity_type='creator_copy_native_ownership' AND a.entity_id='${UUID}' ORDER BY json_extract(a.payload_json,'$.revision')`;
 async function state(){
  const rows=(await db.prepare(history).all<{id:string;payload:string;hash:string;actor:string;paired:string|null}>()).results??[];
  if(rows.length>100)fail("CREATOR_COPY_OWNERSHIP_INVALID");let previous:string|null=null,firstAccount:string|null=null;const entries:Binding[]=[];
  for(const row of rows){
   if(row.payload!==row.paired||row.payload.length>8192||await sha256Hex(row.payload)!==row.hash)fail("CREATOR_COPY_OWNERSHIP_INVALID");
   const v:Binding=JSON.parse(row.payload);
   if(v.schemaVersion!==1||v.databaseUuid!==UUID||v.partnerId!==64||v.nativeOrderId!==26||!account(v.accountUserId)||!account(v.actorAccountUserId)||v.actorEmail!==row.actor
    ||v.revision!==entries.length+1||v.previousSha256!==previous||!["active","revoked"].includes(v.status)||stable(v)!==row.payload
    ||row.id!=="creator_copy_owner_"+UUID+":"+v.revision||firstAccount!==null&&v.accountUserId!==firstAccount)fail("CREATOR_COPY_OWNERSHIP_INVALID");
   firstAccount=v.accountUserId;previous=row.hash;entries.push(v);
  }
  return {entries,current:entries.at(-1)??null,hash:previous,latest:rows.at(-1)??null,count:rows.length};
 }
 function guard(s:Awaited<ReturnType<typeof state>>){return db.prepare(`SELECT CASE WHEN (SELECT count(*) FROM audit_events WHERE organization_id='org_tngo' AND entity_type='creator_copy_native_ownership' AND entity_id=?)=? AND (? IS NULL OR EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.payload_json=a.payload_json AND o.topic=? WHERE a.id=? AND a.payload_json=?)) THEN 1 ELSE json_extract('copy ownership changed','$') END`).bind(UUID,s.count,s.latest?.id??null,TOPIC,s.latest?.id??null,s.latest?.payload??null);}
 async function capture(accountUserId:string){
  const s=await state();if(!s.current||s.current.status!=="active"||s.current.accountUserId!==accountUserId)fail("CREATOR_COPY_OWNERSHIP_REQUIRED",403);
  return {binding:structuredClone(s.current),receiptSha256:s.hash!,guardStatement:guard(s),assertCurrent:async()=>{try{await db.batch([guard(s)]);}catch{fail("CREATOR_COPY_OWNERSHIP_CHANGED");}}};
 }
 async function write(input:{accountUserId:string;expectedRevision:number;requestId:string;reason:string},status:"active"|"revoked"){
  const c=getCustomerContext(),actor=c?.user;
  if(typeof window!=="undefined"||!c?.clerkSessionPresent||!c.canUseOwnerMembership||actor?.provider!=="clerk"||!account(actor.accountUserId)||!actor.email)fail("CREATOR_COPY_OWNER_REQUIRED",403);
  const identity=stable(actor),email=actor.email;
  if(!account(input.accountUserId)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||!/^[A-Za-z0-9_-]{12,128}$/.test(input.requestId)||typeof input.reason!=="string"||input.reason.trim().length<8||input.reason.length>400)fail("CREATOR_COPY_OWNERSHIP_INPUT_INVALID",400);
  if(!await db.prepare("SELECT 1 AS ok WHERE "+OWNER).bind(email).first())fail("CREATOR_COPY_OWNER_REQUIRED",403);
  const before=await state();if(before.current&&before.current.accountUserId!==input.accountUserId)fail("CREATOR_COPY_ACCOUNT_REBIND_FORBIDDEN");
  if(before.entries.some(v=>v.requestId===input.requestId)){const v=before.current;if(v?.requestId===input.requestId&&v.accountUserId===input.accountUserId&&v.status===status&&v.reason===input.reason&&v.revision===input.expectedRevision+1&&v.actorAccountUserId===actor.accountUserId)return {revision:v.revision,status,replayed:true};fail("CREATOR_COPY_OWNERSHIP_REQUEST_CONFLICT");}
  if(before.count!==input.expectedRevision||before.count>=100||status==="revoked"&&before.current?.status!=="active")fail("CREATOR_COPY_OWNERSHIP_CHANGED");
  const value:Binding={schemaVersion:1,databaseUuid:UUID,accountUserId:input.accountUserId,partnerId:64,nativeOrderId:26,revision:before.count+1,status,actorAccountUserId:actor.accountUserId,actorEmail:email,requestId:input.requestId,reason:input.reason,previousSha256:before.hash,createdAt:new Date().toISOString()};
  const payload=stable(value),hash=await sha256Hex(payload),id="creator_copy_owner_"+UUID+":"+value.revision;
  const checkActor=()=>{const current=getCustomerContext();if(!current?.clerkSessionPresent||!current.canUseOwnerMembership||stable(current.user)!==identity)fail("CREATOR_COPY_OWNER_CHANGED",403);};checkActor();
  await db.batch([guard(before),db.prepare(`SELECT CASE WHEN ${OWNER} THEN 1 ELSE json_extract('copy owner revoked','$') END`).bind(email),
   db.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,'creator.copy.native_ownership.reviewed','creator_copy_native_ownership',?,?,?)").bind(id,email,UUID,hash,payload),
   db.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_tngo',?,'creator_copy_native_ownership',?,?,?)").bind(id,TOPIC,UUID,payload,value.createdAt),
   db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json WHERE a.id=? AND a.payload_json=?) THEN 1 ELSE json_extract('copy ownership receipt missing','$') END").bind(id,payload)]);
  checkActor();return {revision:value.revision,status,replayed:false};
 }
 return {hasBinding:async()=>Boolean((await state()).current),capture,provision:(input:Parameters<typeof write>[0])=>write(input,"active"),revoke:(input:Parameters<typeof write>[0])=>write(input,"revoked")};
}
