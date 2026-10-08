import {CommerceError} from "../domain/commerce-policy";
import {parseCreatorSettlementBridgeInput,parseCreatorSettlementDescriptor,parseCreatorSettlementSnapshot,createCreatorSettlementRequest,validateCreatorSettlementResult,creatorSettlementDescriptorHash,type CreatorSettlementDescriptor,type CreatorSettlementSnapshot} from "../domain/creator-settlement-bridge";
import {exactCreatorObject} from "../domain/creator-posting-bridge";
import {createCommittedCreatorInvoiceSource,type CreatorInvoiceSource} from "./odoo-creator-invoice-source";
import {creatorPostingCanonical,readCreatorPostingReceipt,createPostedCreatorInvoiceMappings} from "./creator-native-posting";
import {sha256Hex} from "./crypto";
type Database=D1Database|D1DatabaseSession;
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
const TOPIC="tngo.odoo.creator.native-settlement.inactive";
type Kind="requested"|"confirmed";
type Row={id:string;payload:string;outbox:string|null};
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const receiptId=(invoiceId:string,kind:Kind,hash:string)=>sha256Hex(invoiceId).then(id=>"creator_native_settlement_"+kind+"_"+id+"_"+hash);
export function createCreatorSettlementBridgeService({db}:{db:Database}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const sources=createCommittedCreatorInvoiceSource({db});
 async function source(invoiceId:string){const s=await sources.get(invoiceId);if(!s)fail("CREATOR_INVOICE_NOT_FOUND",404);return s;}
 async function posting(invoiceId:string){
  const request=await readCreatorPostingReceipt(db,invoiceId,"requested"),descriptor=await readCreatorPostingReceipt(db,invoiceId,"descriptor"),confirmed=await readCreatorPostingReceipt(db,invoiceId,"confirmed");
  if(!request||!descriptor||!confirmed)fail("CREATOR_SETTLEMENT_POSTING_REQUIRED",409);
  if((!exactCreatorObject(confirmed,"request result")&&!exactCreatorObject(confirmed,"native request result"))||!same(confirmed.request,request))fail("CREATOR_SETTLEMENT_POSTING_CHANGED");
  return {value:{request,result:confirmed.result,descriptor},guards:[{kind:"requested",value:request},{kind:"descriptor",value:descriptor},{kind:"confirmed",value:confirmed}]};
 }
 async function read(invoiceId:string,kind:Kind,hash?:string){
  const id=hash?await receiptId(invoiceId,kind,hash):null;
  const row=await db.prepare(`SELECT a.id,a.payload_json AS payload,o.payload_json AS outbox FROM audit_events a
   LEFT JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type
    AND o.aggregate_id=a.entity_id AND o.topic=?
   WHERE a.organization_id='org_tngo' AND a.entity_type='creator_native_settlement' AND a.entity_id=? AND a.action=?
    AND (? IS NULL OR a.id=?) ORDER BY json_extract(a.payload_json,'$.request.source.sourceVersion') DESC,a.id DESC LIMIT 1`)
   .bind(TOPIC,invoiceId,"creator.native_invoice.settlement_"+kind,id,id).first<Row>();
  if(!row)return null;
  if(row.payload!==row.outbox||row.payload.length>32768)fail("CREATOR_SETTLEMENT_RECEIPT_UNAVAILABLE",503);
  try{return JSON.parse(row.payload) as Record<string,unknown>;}catch{fail("CREATOR_SETTLEMENT_RECEIPT_UNAVAILABLE",503);}
 }
 async function save(invoiceId:string,kind:Kind,hash:string,value:unknown,current:CreatorInvoiceSource,expectedPosting:unknown){
  const p=await posting(invoiceId);if(!same(p.value,expectedPosting))fail("CREATOR_SETTLEMENT_POSTING_CHANGED");
  const id=await receiptId(invoiceId,kind,hash),payload=JSON.stringify(value);
  if(payload.length>32768||!same(await source(invoiceId),current))fail("CREATOR_SETTLEMENT_SOURCE_CHANGED");
  const proof=await db.prepare(`SELECT a.id,a.payload_json AS payload,e.event_id AS eventId,e.observed_sha256 AS hash
   FROM creator_subscription_events e JOIN audit_events a ON a.organization_id=e.organization_id AND a.entity_id=e.subscription_id
    AND a.entity_type='creator_subscription' AND a.action='creator.subscription.observed'
   JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id
    AND o.aggregate_type=a.entity_type AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.billing.inactive'
   WHERE e.subscription_id=? AND e.organization_id='org_tngo' AND e.mode='test'
    AND json_extract(a.payload_json,'$.eventId')=e.event_id AND json_extract(a.payload_json,'$.invoice.id')=?
    AND json_extract(a.payload_json,'$.invoice.sourceSha256')=? ORDER BY e.created_at DESC,e.event_id DESC LIMIT 1`)
   .bind(current.subscriptionId,invoiceId,current.providerSha256).first<{id:string;payload:string;eventId:string;hash:string}>();
  if(!proof||await sha256Hex(proof.payload)!==proof.hash)fail("CREATOR_SETTLEMENT_SOURCE_CHANGED");
  const guards=p.guards.map(()=>`AND EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id
    AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id AND o.aggregate_type=a.entity_type
    AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.native-posting.inactive'
    WHERE a.organization_id='org_tngo' AND a.entity_type='creator_native_posting' AND a.entity_id=? AND a.action=? AND a.payload_json=?)`).join(" ");
  const requestProof=kind==="confirmed"?await read(invoiceId,"requested",hash):null;
  if(kind==="confirmed"&&!requestProof)fail("CREATOR_SETTLEMENT_NOT_PREPARED",404);
  const operationGuard=kind==="confirmed"?`AND EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id
   AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.native-settlement.inactive' AND o.organization_id=a.organization_id
   AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id WHERE a.id=? AND a.payload_json=?)`:
   `AND NOT EXISTS(SELECT 1 FROM audit_events a WHERE a.organization_id='org_tngo' AND a.entity_type='creator_native_settlement'
    AND a.entity_id=? AND a.action='creator.native_invoice.settlement_requested' AND
    (json_extract(a.payload_json,'$.request.source.sourceVersion')>=? OR NOT EXISTS(
     SELECT 1 FROM audit_events c JOIN outbox_events o ON o.id=c.id AND o.payload_json=c.payload_json
      AND o.organization_id=c.organization_id AND o.topic='tngo.odoo.creator.native-settlement.inactive'
     WHERE c.organization_id=a.organization_id AND c.entity_type=a.entity_type AND c.entity_id=a.entity_id
      AND c.action='creator.native_invoice.settlement_confirmed'
      AND json_extract(c.payload_json,'$.request.requestSha256')=json_extract(a.payload_json,'$.request.requestSha256'))))`;
  const operationArgs=kind==="confirmed"?[await receiptId(invoiceId,"requested",hash),JSON.stringify(requestProof)]:[invoiceId,current.sourceVersion];
  try{await db.batch([
   db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
    SELECT ?,'org_tngo','odoo-creator-settlement@tngo.internal',?,'creator_native_settlement',?,?,?
    WHERE EXISTS(SELECT 1 FROM creator_subscription_invoices i JOIN creator_subscriptions s ON s.id=i.subscription_id
     WHERE i.id=? AND i.subscription_id=? AND i.version=? AND i.source_sha256=? AND i.organization_id='org_tngo'
      AND i.company_id=1 AND i.website_id=1 AND i.mode='test' AND i.currency='USD' AND i.total_minor=10000
      AND i.paid_minor=? AND i.refunded_minor=? AND i.disputed=? AND i.status=?
      AND i.period_start=? AND i.period_end=? AND s.account_user_id=? AND s.organization_id='org_tngo'
      AND s.company_id=1 AND s.website_id=1 AND s.mode='test' AND s.currency='USD' AND s.price_minor=10000)
    AND EXISTS(SELECT 1 FROM creator_subscription_events e JOIN audit_events a ON a.entity_id=e.subscription_id
     AND a.organization_id=e.organization_id AND a.entity_type='creator_subscription' AND a.action='creator.subscription.observed'
     JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id
      AND o.aggregate_type=a.entity_type AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.billing.inactive'
     WHERE e.event_id=? AND e.observed_sha256=? AND a.id=? AND a.payload_json=?) `+guards+operationGuard)
    .bind(id,"creator.native_invoice.settlement_"+kind,invoiceId,id,payload,invoiceId,current.subscriptionId,current.sourceVersion,current.providerSha256,
     current.paidMinor,current.refundedMinor,current.disputed?1:0,current.status,current.periodStart,current.periodEnd,current.accountUserId,
     proof.eventId,proof.hash,proof.id,proof.payload,...p.guards.flatMap(g=>[invoiceId,"creator.native_invoice.posting_"+g.kind,JSON.stringify(g.value)]),...operationArgs),
   db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
    SELECT ?,'org_tngo',?,'creator_native_settlement',?,?,? WHERE changes()=1
     AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND payload_json=?)`).bind(id,TOPIC,invoiceId,payload,new Date().toISOString(),id,payload),
   db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json
    AND o.organization_id=a.organization_id AND o.topic=? WHERE a.id=? AND a.payload_json=?) THEN 1
    ELSE json_extract('creator settlement receipt incomplete','$') END`).bind(TOPIC,id,payload),
  ]);}catch{if(!same(await read(invoiceId,kind,hash),value))fail("CREATOR_SETTLEMENT_SAVE_UNAVAILABLE",503);}
 }
 async function snapshot(invoiceId:string,hash?:string):Promise<CreatorSettlementSnapshot>{
  const current=await source(invoiceId),raw=await read(invoiceId,"requested",hash);
  if(!raw)fail("CREATOR_SETTLEMENT_NOT_PREPARED",404);
  if(!exactCreatorObject(raw,"descriptor posting request"))fail("CREATOR_SETTLEMENT_RECEIPT_UNAVAILABLE",503);
  const p=await posting(invoiceId);
  if(!same(raw.posting,p.value))fail("CREATOR_SETTLEMENT_POSTING_CHANGED");
  const preliminary=await parseCreatorSettlementSnapshot({schemaVersion:1,invoiceId,...raw,currentSourceSha256:current.sourceSha256,disposition:"lookup_only",confirmation:null});
  const r=preliminary.request;
  if(current.accountUserId!==r.source.accountUserId||current.subscriptionId!==r.source.subscriptionId
   ||current.periodStart!==r.source.periodStart||current.periodEnd!==r.source.periodEnd||current.sourceVersion<r.source.sourceVersion
   ||current.refundedMinor<r.source.refundedMinor)fail("CREATOR_SETTLEMENT_SOURCE_CHANGED");
  const confirmed=await read(invoiceId,"confirmed",r.requestSha256);
  if(confirmed&&(!exactCreatorObject(confirmed,"native request result")||!same(confirmed.request,r)||!exactCreatorObject(confirmed.native,"descriptorSha256 evidenceSha256 observedAt")
   ||confirmed.native.descriptorSha256!==await creatorSettlementDescriptorHash(preliminary.descriptor)))fail("CREATOR_SETTLEMENT_RECEIPT_UNAVAILABLE",503);
  if(!same(await source(invoiceId),current))fail("CREATOR_SETTLEMENT_SOURCE_CHANGED");
  return parseCreatorSettlementSnapshot({...preliminary,disposition:same(current,r.source)?"settle_or_recover":"lookup_only",confirmation:confirmed?.result??null});
 }
 async function prepare(invoiceId:string,descriptor:CreatorSettlementDescriptor){
  const current=await source(invoiceId),prior=await read(invoiceId,"requested");
  if(prior){
   const state=await snapshot(invoiceId);
   if(!same(state.descriptor,descriptor))fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
   // Recover an ambiguous older native operation before issuing any new amount.
   if(!state.confirmation||state.request.source.sourceSha256===current.sourceSha256)return state;
  }
  const p=await posting(invoiceId);
  const postingResult=p.value.result as {nativeInvoiceId:number},postingRequest=p.value.request as {requestSha256:string};
  const request=await createCreatorSettlementRequest(current,postingRequest.requestSha256,postingResult.nativeInvoiceId,descriptor.config);
  await parseCreatorSettlementSnapshot({schemaVersion:1,invoiceId,descriptor,posting:p.value,request,currentSourceSha256:current.sourceSha256,disposition:"settle_or_recover",confirmation:null});
  await save(invoiceId,"requested",request.requestSha256,{descriptor,posting:p.value,request},current,p.value);
  return snapshot(invoiceId,request.requestSha256);
 }
 return {async mapping(invoiceId:string){
  parseCreatorSettlementBridgeInput({operation:"read",invoiceId});
  const base=await createPostedCreatorInvoiceMappings(db).get(invoiceId);if(!base)return null;
  const receipt=await read(invoiceId,"confirmed");if(!receipt)return base;
  const request=receipt.request as {requestSha256?:string};
  if(!request||typeof request.requestSha256!=="string")fail("CREATOR_SETTLEMENT_RECEIPT_UNAVAILABLE",503);
  const state=await snapshot(invoiceId,request.requestSha256);
  if(!state.confirmation||state.confirmation.nativeInvoiceId!==base.nativeInvoiceId)fail("CREATOR_SETTLEMENT_RECEIPT_UNAVAILABLE",503);
  return {...base,revision:state.request.source.sourceVersion,creditNoteIds:[...state.confirmation.creditNoteIds]};
 },async handle(body:unknown):Promise<object>{
  const i=parseCreatorSettlementBridgeInput(body);
  if(i.operation==="prepare")return prepare(i.invoiceId,parseCreatorSettlementDescriptor(i.descriptor));
  const state=await snapshot(i.invoiceId,i.requestSha256);
  if(i.operation==="read")return state;
  if(i.descriptorSha256!==await creatorSettlementDescriptorHash(state.descriptor))fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
  const result=validateCreatorSettlementResult(i.result,state.request),prior=await read(i.invoiceId,"confirmed",i.requestSha256);
  const native={descriptorSha256:i.descriptorSha256,evidenceSha256:i.nativeEvidenceSha256,observedAt:i.observedAt};
  if(prior){
   if(!same(prior.result,result)||!same(prior.request,state.request))fail("CREATOR_SETTLEMENT_RECEIPT_UNAVAILABLE",503);
   if(!same(prior.native,native)&&Math.abs(Date.now()-Date.parse(i.observedAt))>900000)fail("CREATOR_SETTLEMENT_OBSERVATION_EXPIRED");
  }else{
   if(Math.abs(Date.now()-Date.parse(i.observedAt))>900000)fail("CREATOR_SETTLEMENT_OBSERVATION_EXPIRED");
   const current=await source(i.invoiceId);
   if(current.sourceSha256!==state.currentSourceSha256)fail("CREATOR_SETTLEMENT_SOURCE_CHANGED");
   await save(i.invoiceId,"confirmed",i.requestSha256,{request:state.request,result,native},current,state.posting);
  }
  const after=await snapshot(i.invoiceId,i.requestSha256);
  return {accepted:true,invoiceId:i.invoiceId,requestSha256:i.requestSha256,replayed:!!prior,status:after.disposition==="settle_or_recover"?"settled":"source_changed",result};
 }};
}

/** Existing reader composition can consume this mapping without accepting caller credit IDs. */
export function createSettledCreatorInvoiceMappings(db:Database){const service=createCreatorSettlementBridgeService({db});return {get:service.mapping};}
