import { sha256Hex } from "./crypto";
import {advertisingRequestAuthority,queueAdvertisingRequest,projectAdvertisingRequests} from "./advertising-accounting-requests";
import {parseAdvertisingBridgeSource} from "../domain/advertising-accounting-bridge";
type WriteActor=CustomerUser|{requestId:string};
import { CommerceError } from "../domain/commerce-policy";
import { advertisingAccount, advertisingAllocation, advertisingHash, advertisingId, advertisingPositive,
 type AdvertisingReviewedSource, type AdvertisingNativeObservation } from "../domain/advertising-accounting";
import { validatePartnerMessageInput } from "../domain/partner-messages";
import { ownerPartnerMessageSelect, type OwnerPartnerMessageRow } from "./partner-messages";
import { ownerIdentityAllowed } from "./customer-context";
import type { CustomerUser } from "../auth/customer";
import type { createOdooAdvertisingReader } from "./odoo-advertising-reader";
type Database=D1Database|D1DatabaseSession;
type NativeReader=ReturnType<typeof createOdooAdvertisingReader>;
type ContractRow={id:string;message_id:string;message_version:number;content_sha256:string;content_json:string;
 sponsor_account_user_id:string;sponsor_channel_id:string;native_order_id:number;reference:string;
 mapping_json:string;mapping_sha256:string;gross_minor:number;currency:string;created_at:string};
type ObservationRow={id:string;sequence:number;source_sha256:string;source_updated_at:string;paid_minor:number;refunded_minor:number;
 observation_json:string;allocation_json:string};
export const ADVERTISING_ACCOUNTING_TOPIC="tngo.odoo.advertising.accounting.inactive";
const ownerSql="EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))";
export const sponsorSql=`EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id
 WHERE c.id=? AND c.organization_id='org_tngo' AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active'
 AND m.account_user_id=? AND m.status='active' AND m.role='brand_admin')`;
export const reviewSql=`EXISTS(SELECT 1 FROM partner_messages p JOIN audit_events a ON a.entity_id=p.id AND a.organization_id=p.organization_id
 JOIN outbox_events o ON o.aggregate_id=p.id AND o.organization_id=p.organization_id AND o.topic='homepage.partner_message.changed'
 WHERE p.id=? AND p.organization_id='org_tngo' AND p.version=? AND p.status IN ('active','scheduled') AND p.deleted_at IS NULL
 AND a.entity_type='partner_message' AND a.action IN ('partner_message.created','partner_message.updated','partner_message.activated','partner_message.scheduled')
 AND json_extract(a.payload_json,'$.publicationReview.version')=p.version
 AND json_extract(a.payload_json,'$.publicationReview.contentSha256')=?
 AND json_extract(a.payload_json,'$.publicationReview.rightsConfirmed')=1 AND json_extract(a.payload_json,'$.publicationReview.disclosureConfirmed')=1
 AND json_extract(o.payload_json,'$.version')=p.version)`;
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
export async function owner(db:Database,user:WriteActor):Promise<string>{
 if("requestId" in user)return (await advertisingRequestAuthority(db,user.requestId)).request.requestedByEmail;
 if(typeof window!=="undefined"||!advertisingAccount(user?.accountUserId)||!ownerIdentityAllowed(user.email,user.accountUserId)
  ||!await db.prepare("SELECT 1 AS allowed WHERE "+ownerSql).bind(user.email).first())fail("ADVERTISING_OWNER_REQUIRED",403);
 return user.email;
}
const stable=(v:unknown)=>JSON.stringify(v);
const contractSource=(c:ContractRow):AdvertisingReviewedSource=>({schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",
 messageId:c.message_id,messageVersion:c.message_version,contentSha256:c.content_sha256,contentJson:c.content_json,
 sponsorAccountUserId:c.sponsor_account_user_id,sponsorChannelId:c.sponsor_channel_id,reference:c.reference});
async function loadContract(db:Database,id:string){return db.prepare("SELECT * FROM advertising_accounting_contracts WHERE id=? AND organization_id='org_tngo'").bind(id).first<ContractRow>();}
async function latest(db:Database,id:string){return db.prepare("SELECT * FROM advertising_accounting_observations WHERE contract_id=? ORDER BY sequence DESC LIMIT 1").bind(id).first<ObservationRow>();}
async function source(db:Database,messageId:string,version:number,hash:string,account:string,channel:string):Promise<AdvertisingReviewedSource>{
 if(!advertisingId(messageId)||!advertisingPositive(version)||!advertisingHash(hash)||!advertisingAccount(account)||!advertisingId(channel))fail("ADVERTISING_LINK_INVALID",400);
 const record=await db.prepare(ownerPartnerMessageSelect+" WHERE pm.id=? AND pm.organization_id='org_tngo' LIMIT 1").bind(messageId).first<OwnerPartnerMessageRow>();
 if(!record||record.version!==version||!["active","scheduled"].includes(record.status))fail("ADVERTISING_REVIEW_CHANGED");
 const validated=validatePartnerMessageInput(record);
 if(!validated.value)fail("ADVERTISING_REVIEW_SOURCE_INVALID");
 const contentJson=stable(validated.value),contentSha256=await sha256Hex(contentJson);
 if(contentSha256!==hash||!await db.prepare("SELECT 1 AS allowed WHERE "+reviewSql).bind(messageId,version,hash).first())fail("ADVERTISING_REVIEW_REQUIRED");
 if(!await db.prepare("SELECT 1 AS allowed WHERE "+sponsorSql).bind(channel,account).first())fail("ADVERTISING_SPONSOR_UNAVAILABLE",403);
 return {schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",messageId,messageVersion:version,contentSha256,contentJson,
  sponsorAccountUserId:account,sponsorChannelId:channel,
  reference:"tngo:advertising:test:"+await sha256Hex(stable([messageId,version,hash,account,channel]))};
}
async function assertContractReceipt(db:Database,c:ContractRow){
 const record=await db.prepare(`SELECT a.payload_json AS payload FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json AND o.organization_id=a.organization_id
 WHERE a.id=? AND a.entity_id=? AND a.action='advertising.contract.linked' AND a.organization_id='org_tngo' AND o.topic=?`)
 .bind(c.id,c.id,ADVERTISING_ACCOUNTING_TOPIC).first<{payload:string}>();
 if(!record||await sha256Hex(c.content_json)!==c.content_sha256||await sha256Hex(c.mapping_json)!==c.mapping_sha256)fail("ADVERTISING_CONTRACT_EVIDENCE_UNAVAILABLE",503);
 const saved=JSON.parse(record.payload);
 if(saved.contractId!==c.id||saved.nativeOrderId!==c.native_order_id||saved.mappingSha256!==c.mapping_sha256
  ||saved.grossMinor!==c.gross_minor||saved.currency!==c.currency||stable(saved.source)!==stable(contractSource(c)))fail("ADVERTISING_CONTRACT_EVIDENCE_UNAVAILABLE",503);
}
async function observe(db:Database,reader:NativeReader,user:WriteActor,c:ContractRow){
 const actorEmail=await owner(db,user);await assertContractReceipt(db,c);
 const before=await latest(db,c.id);
 if("requestId" in user&&(await advertisingRequestAuthority(db,user.requestId)).request.expectedFinancialSequence!==(before?.sequence??0))fail("ADVERTISING_OBSERVATION_CHANGED");
 const result=await reader.get(contractSource(c),c.native_order_id),o=result.observation;
 await owner(db,user);
 if(o.grossMinor!==c.gross_minor||o.currency!==c.currency||o.mappingSha256!==c.mapping_sha256||stable(result.mapping)!==c.mapping_json)
  fail("ADVERTISING_MAPPING_OR_AMOUNT_CHANGED");
 if(before&&(o.paidMinor<before.paid_minor||o.refundedMinor<before.refunded_minor||o.sourceUpdatedAt<before.source_updated_at))fail("ADVERTISING_STALE_OBSERVATION");
 // Provider state may legitimately return to an older snapshot (for example a dispute clears).
 // Only the current snapshot is a retry; an older repeated hash receives a new immutable sequence.
 if(before?.source_sha256===o.sourceSha256){await owner(db,user);await assertObservationReceipt(db,before.id);return {contractId:c.id,observationId:before.id,replayed:true};}
 const sequence=(before?.sequence??0)+1,id="ad_observation_"+await sha256Hex(stable([c.id,sequence,o.sourceSha256]));
 const allocation=advertisingAllocation(o),payload=stable({schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",
  contractId:c.id,observationId:id,sequence,source:contractSource(c),observation:o,allocation,accountingAuthority:"odoo",remotePosting:"not_requested"});
 const now=new Date().toISOString();
 const guard=ownerSql+" AND (SELECT coalesce(max(sequence),0) FROM advertising_accounting_observations WHERE contract_id=?)=?";
 try {
  await db.batch([
   db.prepare(`INSERT INTO advertising_accounting_observations
    (id,contract_id,source_sha256,mapping_sha256,source_updated_at,observed_at,sequence,gross_minor,paid_minor,refunded_minor,disputed,payment_state,observation_json,allocation_json)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE `+guard)
    .bind(id,c.id,o.sourceSha256,o.mappingSha256,o.sourceUpdatedAt,o.observedAt,sequence,o.grossMinor,o.paidMinor,o.refundedMinor,o.disputed?1:0,o.paymentState,stable(o),stable(allocation),actorEmail,c.id,sequence-1),
   db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
    SELECT ?,'org_tngo',?,'advertising.accounting.observed','advertising_contract',?,?,?,? WHERE changes()=1`).bind(id,actorEmail,c.id,id,payload,now),
   db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
    SELECT ?,'org_tngo',?,'advertising_contract',?,?,?,? WHERE changes()=1`).bind(id,ADVERTISING_ACCOUNTING_TOPIC,c.id,payload,now,now),
   completeReceipt(db,id,c.id,"advertising.accounting.observed",payload),
  ]);
 }catch{
  await owner(db,user);
  const recovered=await db.prepare("SELECT id FROM advertising_accounting_observations WHERE id=? AND contract_id=?").bind(id,c.id).first<{id:string}>();
  if(recovered){await assertObservationReceipt(db,id);return {contractId:c.id,observationId:id,replayed:true};}
  if((await latest(db,c.id))?.sequence!==before?.sequence)fail("ADVERTISING_OBSERVATION_CHANGED");
  fail("ADVERTISING_OBSERVATION_UNAVAILABLE",503);
 }
 return {contractId:c.id,observationId:id,replayed:false};
}
function completeReceipt(db:Database,id:string,contract:string,action:string,payload:string){
 return db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.payload_json=a.payload_json
 WHERE a.id=? AND a.entity_id=? AND a.action=? AND a.organization_id='org_tngo' AND o.topic=? AND a.payload_json=?)
 THEN 1 ELSE json_extract('incomplete advertising receipt','$') END AS complete`).bind(id,contract,action,ADVERTISING_ACCOUNTING_TOPIC,payload);
}
async function assertObservationReceipt(db:Database,id:string){
 const r=await db.prepare(`SELECT ao.observation_json AS observation,ao.allocation_json AS allocation,a.payload_json AS payload
 FROM advertising_accounting_observations ao JOIN audit_events a ON a.id=ao.id AND a.entity_id=ao.contract_id AND a.action='advertising.accounting.observed'
 JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json AND o.organization_id=a.organization_id
 WHERE ao.id=? AND a.organization_id='org_tngo' AND o.topic=?`).bind(id,ADVERTISING_ACCOUNTING_TOPIC).first<{observation:string;allocation:string;payload:string}>();
 if(!r)fail("ADVERTISING_OBSERVATION_EVIDENCE_UNAVAILABLE",503);
 const payload=JSON.parse(r.payload),o=JSON.parse(r.observation) as AdvertisingNativeObservation;
 if(stable(payload.observation)!==r.observation||stable(payload.allocation)!==r.allocation||stable(advertisingAllocation(o))!==r.allocation)
  fail("ADVERTISING_OBSERVATION_EVIDENCE_UNAVAILABLE",503);
}
export function createAdvertisingAccountingService(options:{db:Database;nativeReader?:NativeReader;queueEnabled?:boolean}){
 const db=options.db;
 return {
  async prepare(user:CustomerUser,input:unknown){
   await owner(db,user);
   if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).sort().join(" ")!=="contentSha256 messageId messageVersion sponsorAccountUserId sponsorChannelId")fail("ADVERTISING_LINK_INVALID",400);
   const v=input as Record<string,unknown>;
   const reviewed=await source(db,String(v.messageId),Number(v.messageVersion),String(v.contentSha256),String(v.sponsorAccountUserId),String(v.sponsorChannelId));
   await owner(db,user);
   return {reference:reviewed.reference,messageId:reviewed.messageId,messageVersion:reviewed.messageVersion,contentSha256:reviewed.contentSha256};
  },
  async link(user:WriteActor,input:unknown){
   const actorEmail=await owner(db,user);
   if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).sort().join(" ")!=="contentSha256 messageId messageVersion nativeOrderId sponsorAccountUserId sponsorChannelId")fail("ADVERTISING_LINK_INVALID",400);
   const v=input as Record<string,unknown>;
   if(!advertisingPositive(v.nativeOrderId))fail("ADVERTISING_LINK_INVALID",400);
   const s=await source(db,String(v.messageId),Number(v.messageVersion),String(v.contentSha256),String(v.sponsorAccountUserId),String(v.sponsorChannelId));
   const id="ad_contract_"+await sha256Hex(stable([s.messageId,s.messageVersion]));
   if(!options.nativeReader){
    if(!options.queueEnabled||"requestId" in user)fail("ADVERTISING_NATIVE_READER_UNAVAILABLE",503);
    const old=await loadContract(db,id);if(old){await assertContractReceipt(db,old);if(stable(contractSource(old))!==stable(s)||old.native_order_id!==v.nativeOrderId)fail("ADVERTISING_LINK_CONFLICT");}
    const seq=(await latest(db,id))?.sequence??0;
    return queueAdvertisingRequest(db,user,{action:"link",source:s,nativeOrderId:v.nativeOrderId as number,contractId:id,expectedFinancialSequence:seq},
     {sql:sponsorSql+" AND "+reviewSql+" AND (SELECT coalesce(max(sequence),0) FROM advertising_accounting_observations WHERE contract_id=?)=?",
      values:[s.sponsorChannelId,s.sponsorAccountUserId,s.messageId,s.messageVersion,s.contentSha256,id,seq]});
   }
   const result=await options.nativeReader.get(s,v.nativeOrderId as number),o=result.observation,m=result.mapping;
   let c=await loadContract(db,id);
   if(c){
    if(stable(contractSource(c))!==stable(s)||c.native_order_id!==v.nativeOrderId||c.mapping_json!==stable(m)||c.gross_minor!==o.grossMinor||c.currency!==o.currency)fail("ADVERTISING_LINK_CONFLICT");
   }else{
    const now=new Date().toISOString(),mappingJson=stable(m),mappingSha256=await sha256Hex(mappingJson);
    const payload=stable({schemaVersion:1,contractId:id,source:s,nativeOrderId:v.nativeOrderId,mappingSha256,grossMinor:o.grossMinor,currency:o.currency,accountingAuthority:"odoo",remotePosting:"not_requested"});
    const guard=ownerSql+" AND "+sponsorSql+" AND "+reviewSql;
    try{
     await db.batch([
      db.prepare(`INSERT INTO advertising_accounting_contracts
       (id,message_id,message_version,content_sha256,content_json,sponsor_account_user_id,sponsor_channel_id,native_order_id,reference,mapping_json,mapping_sha256,gross_minor,currency,created_by,created_at)
       SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE `+guard)
       .bind(id,s.messageId,s.messageVersion,s.contentSha256,s.contentJson,s.sponsorAccountUserId,s.sponsorChannelId,v.nativeOrderId,s.reference,mappingJson,mappingSha256,o.grossMinor,o.currency,actorEmail,now,
        actorEmail,s.sponsorChannelId,s.sponsorAccountUserId,s.messageId,s.messageVersion,s.contentSha256),
      db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
       SELECT ?,'org_tngo',?,'advertising.contract.linked','advertising_contract',?,?,?,? WHERE changes()=1`).bind(id,actorEmail,id,id,payload,now),
      db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
       SELECT ?,'org_tngo',?,'advertising_contract',?,?,?,? WHERE changes()=1`).bind(id,ADVERTISING_ACCOUNTING_TOPIC,id,payload,now,now),
      completeReceipt(db,id,id,"advertising.contract.linked",payload),
     ]);
    }catch{
     await owner(db,user);
     c=await loadContract(db,id);
     if(!c){
      await source(db,s.messageId,s.messageVersion,s.contentSha256,s.sponsorAccountUserId,s.sponsorChannelId);
      const order=await db.prepare("SELECT id FROM advertising_accounting_contracts WHERE native_order_id=?").bind(v.nativeOrderId).first();
      if(order)fail("ADVERTISING_NATIVE_ORDER_ALREADY_LINKED");
      fail("ADVERTISING_LINK_UNAVAILABLE",503);
     }
     if(stable(contractSource(c))!==stable(s)||c.native_order_id!==v.nativeOrderId||c.mapping_sha256!==mappingSha256)fail("ADVERTISING_LINK_CONFLICT");
    }
    c??=await loadContract(db,id);
   }
   if(!c)fail("ADVERTISING_LINK_UNAVAILABLE",503);
   return observe(db,options.nativeReader,user,c);
  },
  async reconcile(user:WriteActor,contractId:string){
   await owner(db,user);if(!advertisingId(contractId))fail("ADVERTISING_CONTRACT_NOT_FOUND",404);
   const c=await loadContract(db,contractId);if(!c)fail("ADVERTISING_CONTRACT_NOT_FOUND",404);
   if(!options.nativeReader){
    if(!options.queueEnabled||"requestId" in user)fail("ADVERTISING_NATIVE_READER_UNAVAILABLE",503);
    await assertContractReceipt(db,c);const seq=(await latest(db,c.id))?.sequence??0;
    return queueAdvertisingRequest(db,user,{action:"reconcile",source:contractSource(c),nativeOrderId:c.native_order_id,contractId:c.id,expectedFinancialSequence:seq},
     {sql:"(SELECT coalesce(max(sequence),0) FROM advertising_accounting_observations WHERE contract_id=?)=?",values:[c.id,seq]});
   }
   return observe(db,options.nativeReader,user,c);
  },
  async requestSource(requestId:string){
   const {request:r,sha256}=await advertisingRequestAuthority(db,requestId);
   if(r.contractId!=="ad_contract_"+await sha256Hex(stable([r.source.messageId,r.source.messageVersion])))fail("ADVERTISING_REQUEST_EVIDENCE_UNAVAILABLE",503);
   const c=await loadContract(db,r.contractId);
   if(r.action==="link"){
    const current=await source(db,r.source.messageId,r.source.messageVersion,r.source.contentSha256,r.source.sponsorAccountUserId,r.source.sponsorChannelId);
    if(stable(current)!==stable(r.source))fail("ADVERTISING_REVIEW_CHANGED");
   }else if(!c)fail("ADVERTISING_CONTRACT_NOT_FOUND",404);
   if(c){await assertContractReceipt(db,c);if(stable(contractSource(c))!==stable(r.source)||c.native_order_id!==r.nativeOrderId)fail("ADVERTISING_LINK_CONFLICT");}
   const current=await latest(db,r.contractId);if(current)await assertObservationReceipt(db,current.id);
   if((current?.sequence??0)!==r.expectedFinancialSequence)fail("ADVERTISING_OBSERVATION_CHANGED");
   await advertisingRequestAuthority(db,requestId);
   return parseAdvertisingBridgeSource({schemaVersion:1,requestId,requestSha256:sha256,action:r.action,contractId:r.contractId,nativeOrderId:r.nativeOrderId,
    expectedFinancialSequence:r.expectedFinancialSequence,source:r.source});
  },
  async executeRequest(requestId:string){
   const r=await this.requestSource(requestId),actor={requestId};
   return r.action==="link"?this.link(actor,{messageId:r.source.messageId,messageVersion:r.source.messageVersion,contentSha256:r.source.contentSha256,
    sponsorAccountUserId:r.source.sponsorAccountUserId,sponsorChannelId:r.source.sponsorChannelId,nativeOrderId:r.nativeOrderId})
    :this.reconcile(actor,r.contractId);
  },
  async ownerDashboard(user:CustomerUser){
   await owner(db,user);
   const contracts=await db.prepare("SELECT * FROM advertising_accounting_contracts WHERE organization_id='org_tngo' ORDER BY created_at DESC,id LIMIT 51").all<ContractRow>();
   const records=[];for(const c of (contracts.results??[]).slice(0,50))records.push(await project(db,c));
   const candidates=await db.prepare(ownerPartnerMessageSelect+" WHERE pm.organization_id='org_tngo' AND pm.status IN ('active','scheduled') ORDER BY pm.updated_at DESC,pm.id LIMIT 51").all<OwnerPartnerMessageRow>();
   const reviewed=[];
   for(const r of (candidates.results??[]).slice(0,50)){
    const valid=validatePartnerMessageInput(r);if(!valid.value)continue;
    const hash=await sha256Hex(stable(valid.value));
    if(await db.prepare("SELECT 1 AS allowed WHERE "+reviewSql).bind(r.id,r.version,hash).first())
     reviewed.push({messageId:r.id,messageVersion:r.version,contentSha256:hash,headline:r.headline});
   }
   const sponsors=await db.prepare(`SELECT c.id AS channelId,c.name AS channelName,m.account_user_id AS accountUserId,m.user_email AS email
    FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
    JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id
    WHERE c.organization_id='org_tngo' AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active'
    AND m.status='active' AND m.role='brand_admin' ORDER BY c.name,m.user_email LIMIT 101`).all<{channelId:string;channelName:string;accountUserId:string;email:string}>();
   await owner(db,user);
   return {records,reviewed,sponsors:(sponsors.results??[]).slice(0,100),moreSponsors:(sponsors.results??[]).length>100,hasMore:(contracts.results??[]).length>50,canReconcile:Boolean(options.nativeReader||options.queueEnabled),requests:await projectAdvertisingRequests(db,user.email),mode:"test" as const,accountingAuthority:"odoo" as const};
  },
  async sponsorDashboard(user:CustomerUser){
   if(!advertisingAccount(user?.accountUserId)||user.provider!=="clerk")fail("ADVERTISING_ACCOUNT_REQUIRED",401);
   const contracts=await db.prepare("SELECT * FROM advertising_accounting_contracts WHERE organization_id='org_tngo' AND sponsor_account_user_id=? ORDER BY created_at DESC,id LIMIT 51")
    .bind(user.accountUserId).all<ContractRow>();
   const records=[];for(const c of (contracts.results??[]).slice(0,50))records.push(await project(db,c));
   return {records,hasMore:(contracts.results??[]).length>50,mode:"test" as const,accountingAuthority:"odoo" as const};
  },
 };
}
async function project(db:Database,c:ContractRow){
 await assertContractReceipt(db,c);
 const observation=await latest(db,c.id);
 if(observation)await assertObservationReceipt(db,observation.id);
 const content=JSON.parse(c.content_json),o=observation?JSON.parse(observation.observation_json) as AdvertisingNativeObservation:null;
 const current=await db.prepare("SELECT version,status FROM partner_messages WHERE id=? AND organization_id='org_tngo'").bind(c.message_id).first<{version:number;status:string}>();
 return {contractId:c.id,messageId:c.message_id,messageVersion:c.message_version,headline:String(content.headline),contentSha256:c.content_sha256,
  currency:c.currency,grossMinor:c.gross_minor,paymentState:o?.paymentState??"unobserved",paidMinor:o?.paidMinor??0,refundedMinor:o?.refundedMinor??0,
  settlement:observation?JSON.parse(observation.allocation_json).settlement:"pending",
  platformMinor:observation?JSON.parse(observation.allocation_json).platformMinor:null,participantMinor:observation?JSON.parse(observation.allocation_json).participantMinor:null,
  observedAt:o?.observedAt??null,nativeInvoiceId:o?.nativeInvoiceId??null,
  currentReviewedRevision:current?.version===c.message_version&&["active","scheduled"].includes(current.status),
  remotePosting:"not_requested" as const};
}
export type AdvertisingAccountingDashboard=Awaited<ReturnType<ReturnType<typeof createAdvertisingAccountingService>["ownerDashboard"]>>;
