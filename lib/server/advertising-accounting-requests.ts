import {CommerceError} from "../domain/commerce-policy";
import {advertisingAccount,advertisingHash,type AdvertisingReviewedSource} from "../domain/advertising-accounting";
import {advertisingRequestId,parseAdvertisingBridgeSource,type AdvertisingBridgeSource,type AdvertisingBridgeReceipt} from "../domain/advertising-accounting-bridge";
import {sha256Hex} from "./crypto";
type Database=D1Database|D1DatabaseSession;
export const ADVERTISING_REQUEST_TOPIC="tngo.odoo.advertising.request.inactive";
export const ADVERTISING_OWNER_SQL="EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))";
export type AdvertisingRequest=Omit<AdvertisingBridgeSource,"requestSha256">&{requestKey:string;generation:number;requestedByEmail:string;requestedByAccount:string;requestedAt:string};
const stable=(v:unknown)=>JSON.stringify(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
function pair(db:Database,id:string,action:string,payload:string){
 return db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id
 WHERE a.id=? AND a.organization_id='org_tngo' AND a.action=? AND a.payload_json=? AND o.topic=?)
 THEN 1 ELSE json_extract('incomplete advertising request receipt','$') END`).bind(id,action,payload,ADVERTISING_REQUEST_TOPIC);
}
export async function loadAdvertisingRequest(db:Database,id:string):Promise<{request:AdvertisingRequest;sha256:string}>{
 if(!advertisingRequestId(id))fail("ADVERTISING_REQUEST_NOT_FOUND",404);
 const row=await db.prepare(`SELECT a.payload_json AS payload,a.actor_email AS actor FROM audit_events a JOIN outbox_events o
 ON o.id=a.id AND o.payload_json=a.payload_json AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id
 WHERE a.id=? AND a.organization_id='org_tngo' AND a.action='advertising.accounting.requested' AND a.entity_type='advertising_accounting_request'
 AND o.topic=? AND o.aggregate_type='advertising_accounting_request'`).bind(id,ADVERTISING_REQUEST_TOPIC).first<{payload:string;actor:string}>();
 if(!row)fail("ADVERTISING_REQUEST_EVIDENCE_UNAVAILABLE",503);
 let r:AdvertisingRequest;try{r=JSON.parse(row.payload);}catch{fail("ADVERTISING_REQUEST_EVIDENCE_UNAVAILABLE",503);}
 if(!r!||Object.keys(r).sort().join(" ")!=="action contractId expectedFinancialSequence generation nativeOrderId requestId requestKey requestedAt requestedByAccount requestedByEmail schemaVersion source"
  ||r.requestId!==id||r.requestedByEmail!==row.actor||!advertisingAccount(r.requestedByAccount)||!advertisingHash(r.requestKey)
  ||!Number.isSafeInteger(r.generation)||r.generation<1||typeof r.requestedAt!=="string"||!Number.isFinite(Date.parse(r.requestedAt))
  ||new Date(r.requestedAt).toISOString()!==r.requestedAt)fail("ADVERTISING_REQUEST_EVIDENCE_UNAVAILABLE",503);
 const {requestKey,generation,requestedByEmail,requestedByAccount,requestedAt,...snapshot}=r;
 void requestedByEmail;void requestedByAccount;void requestedAt;
 const hash=await sha256Hex(row.payload);parseAdvertisingBridgeSource({...snapshot,requestSha256:hash});
 if(id!=="ad_request_"+await sha256Hex(stable([requestKey,generation])))fail("ADVERTISING_REQUEST_EVIDENCE_UNAVAILABLE",503);
 return {request:r,sha256:hash};
}
export async function advertisingRequestAuthority(db:Database,id:string){
 const result=await loadAdvertisingRequest(db,id);
 if(!await db.prepare("SELECT 1 AS allowed WHERE "+ADVERTISING_OWNER_SQL).bind(result.request.requestedByEmail).first())fail("ADVERTISING_OWNER_REQUIRED",403);
 return result;
}
export async function loadAdvertisingRequestReceipt(db:Database,id:string):Promise<AdvertisingBridgeReceipt|null>{
 const row=await db.prepare(`SELECT a.payload_json AS payload FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id
 WHERE a.id=? AND a.action='advertising.accounting.request.completed' AND a.organization_id='org_tngo' AND a.entity_type='advertising_accounting_request'
 AND o.topic=? AND o.aggregate_type='advertising_accounting_request'`).bind(id+":receipt",ADVERTISING_REQUEST_TOPIC).first<{payload:string}>();
 if(!row)return null;
 let p;try{p=JSON.parse(row.payload);}catch{fail("ADVERTISING_REQUEST_EVIDENCE_UNAVAILABLE",503);}
 const original=await loadAdvertisingRequest(db,id);
 if(!p||Object.keys(p).sort().join(" ")!=="observationId requestId requestSha256"||p.requestId!==id||p.requestSha256!==original.sha256
  ||typeof p.observationId!=="string"||!/^ad_observation_[a-f0-9]{64}$/.test(p.observationId))fail("ADVERTISING_REQUEST_EVIDENCE_UNAVAILABLE",503);
 const evidence=await db.prepare(`SELECT 1 AS found FROM advertising_accounting_observations n JOIN audit_events a ON a.id=n.id AND a.entity_id=n.contract_id
 JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json AND o.organization_id=a.organization_id
 WHERE n.id=? AND n.contract_id=? AND a.organization_id='org_tngo' AND a.action='advertising.accounting.observed' AND o.topic='tngo.odoo.advertising.accounting.inactive'`)
 .bind(p.observationId,original.request.contractId).first();
 if(!evidence)fail("ADVERTISING_REQUEST_EVIDENCE_UNAVAILABLE",503);
 return {accepted:true,requestId:id,contractId:original.request.contractId,observationId:p.observationId,replayed:true};
}
export async function queueAdvertisingRequest(db:Database,actor:{email:string;accountUserId:string},input:{action:"link"|"reconcile";source:AdvertisingReviewedSource;nativeOrderId:number;contractId:string;expectedFinancialSequence:number},guard:{sql:string;values:(string|number)[]}){
 const requestKey=await sha256Hex(stable([input,actor.accountUserId]));
 const previous=await db.prepare(`SELECT id FROM audit_events WHERE organization_id='org_tngo' AND action='advertising.accounting.requested'
 AND json_extract(payload_json,'$.requestKey')=? ORDER BY CAST(json_extract(payload_json,'$.generation') AS INTEGER) DESC LIMIT 1`).bind(requestKey).first<{id:string}>();
 const old=previous?await advertisingRequestAuthority(db,previous.id):null;
 if(old&&!await loadAdvertisingRequestReceipt(db,old.request.requestId))return {requestId:old.request.requestId,status:"pending" as const,replayed:true};
 const generation=(old?.request.generation??0)+1,id="ad_request_"+await sha256Hex(stable([requestKey,generation]));
 const request:AdvertisingRequest={schemaVersion:1,requestId:id,requestKey,generation,...input,requestedByEmail:actor.email,requestedByAccount:actor.accountUserId,requestedAt:new Date().toISOString()};
 const payload=stable(request);
 try{
  await db.batch([
   db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
    SELECT ?,'org_tngo',?,'advertising.accounting.requested','advertising_accounting_request',?,?,? WHERE `+ADVERTISING_OWNER_SQL+" AND "+guard.sql)
    .bind(id,actor.email,id,id,payload,actor.email,...guard.values),
   db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
    SELECT ?,'org_tngo',?,'advertising_accounting_request',?,?,? WHERE changes()=1`).bind(id,ADVERTISING_REQUEST_TOPIC,id,payload,request.requestedAt),
   pair(db,id,"advertising.accounting.requested",payload),
  ]);
 }catch{
  const recovered=await advertisingRequestAuthority(db,id).catch(()=>null);
  if(!recovered||recovered.request.requestKey!==requestKey)fail("ADVERTISING_REQUEST_UNAVAILABLE",503);
  return {requestId:id,status:"pending" as const,replayed:true};
 }
 return {requestId:id,status:"pending" as const,replayed:false};
}
export async function completeAdvertisingRequest(db:Database,id:string,observationId:string){
 const before=await loadAdvertisingRequestReceipt(db,id);if(before)return before;
 const {request,sha256}=await advertisingRequestAuthority(db,id),receiptId=id+":receipt",payload=stable({requestId:id,requestSha256:sha256,observationId});
 try{await db.batch([
  db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
   SELECT ?,'org_tngo',?,'advertising.accounting.request.completed','advertising_accounting_request',?,?,? WHERE `+ADVERTISING_OWNER_SQL+`
   AND EXISTS(SELECT 1 FROM advertising_accounting_observations WHERE id=? AND contract_id=?)`)
   .bind(receiptId,request.requestedByEmail,id,id,payload,request.requestedByEmail,observationId,request.contractId),
  db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
   SELECT ?,'org_tngo',?,'advertising_accounting_request',?,?,? WHERE changes()=1`).bind(receiptId,ADVERTISING_REQUEST_TOPIC,id,payload,new Date().toISOString()),
  pair(db,receiptId,"advertising.accounting.request.completed",payload),
 ]);}catch{const recovered=await loadAdvertisingRequestReceipt(db,id);if(recovered)return recovered;fail("ADVERTISING_REQUEST_RECEIPT_UNAVAILABLE",503);}
 return {...(await loadAdvertisingRequestReceipt(db,id))!,replayed:false};
}
export async function projectAdvertisingRequests(db:Database,email:string){
 const rows=await db.prepare(`SELECT id FROM audit_events WHERE organization_id='org_tngo' AND action='advertising.accounting.requested' AND actor_email=? ORDER BY created_at DESC,id DESC LIMIT 51`).bind(email).all<{id:string}>();
 const records=[];
 for(const row of (rows.results??[]).slice(0,50)){
  const {request}=await loadAdvertisingRequest(db,row.id),receipt=await loadAdvertisingRequestReceipt(db,row.id);
  records.push({requestId:row.id,contractId:request.contractId,action:request.action,headline:String(JSON.parse(request.source.contentJson).headline),messageVersion:request.source.messageVersion,
   requestedAt:request.requestedAt,status:receipt?"completed" as const:"pending" as const,observationId:receipt?.observationId??null});
 }
 return {records,hasMore:(rows.results??[]).length>50};
}
