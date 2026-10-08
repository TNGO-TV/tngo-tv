import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {createCommittedCreatorInvoiceSource,creatorInvoiceSourceHash,type CreatorInvoiceSource} from "./odoo-creator-invoice-source";
import {nativeCreatorInvoiceReference,type CreatorInvoiceMapping} from "./odoo-native-invoice-reader";
type Database=D1Database|D1DatabaseSession;
export type CreatorNativePostingConfig={schemaVersion:1;revision:number;enabled:true;mode:"test";companyId:1;websiteId:1;
 currencyId:number;productId:number;journalId:number;incomeAccountId:number;receivableAccountId:number;taxIds:[]};
export type CreatorNativeCustomer={name:string;email:string;expectedPartnerId:number|null};
export type CreatorNativePostingRequest={schemaVersion:1;source:CreatorInvoiceSource;customer:CreatorNativeCustomer;
 config:CreatorNativePostingConfig;reference:string;requestSha256:string};
export type CreatorNativePostingResult={schemaVersion:1;mode:"test";invoiceId:string;accountUserId:string;
 nativeInvoiceId:number;partnerId:number;productId:number;currencyId:number;requestSha256:string;posted:true};
export const CREATOR_NATIVE_POSTING_TOPIC="tngo.odoo.creator.native-posting.inactive";
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys;
const positive=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>0;
export function creatorPostingCanonical(value:unknown):string{
 const normalize=(v:unknown):unknown=>Array.isArray(v)?v.map(normalize):v&&typeof v==="object"
  ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,item])=>[key,normalize(item)])):v;
 return JSON.stringify(normalize(value));
}
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
const validId=(v:unknown):v is string=>typeof v==="string"&&/^in_[A-Za-z0-9_]{1,180}$/.test(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
export async function validateCreatorNativePostingRequest(value:unknown):Promise<CreatorNativePostingRequest>{
 if(!exact(value,"config customer reference requestSha256 schemaVersion source")||value.schemaVersion!==1)fail("CREATOR_POSTING_REQUEST_INVALID");
 const v=value as unknown as CreatorNativePostingRequest,s=v.source,c=v.config,p=v.customer;
 if(!exact(s,"accountUserId companyId currency disputed invoiceId mode organizationId paidMinor periodEnd periodStart providerSha256 refundedMinor schemaVersion sourceSha256 sourceVersion status subscriptionId totalMinor websiteId")
  ||s.schemaVersion!==1||s.organizationId!=="org_tngo"||s.companyId!==1||s.websiteId!==1||s.mode!=="test"||s.currency!=="USD"
  ||s.totalMinor!==10000||s.paidMinor!==10000||s.refundedMinor!==0||s.disputed!==false||s.status!=="paid"
  ||!validId(s.invoiceId)||typeof s.accountUserId!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(s.accountUserId)
  ||typeof s.subscriptionId!=="string"||!/^[A-Za-z0-9_-]{1,190}$/.test(s.subscriptionId)||!positive(s.sourceVersion)
  ||!positive(s.periodStart)||!positive(s.periodEnd)||s.periodEnd<=s.periodStart||s.periodEnd-s.periodStart>32*86400
  ||! /^[a-f0-9]{64}$/.test(s.providerSha256)||await creatorInvoiceSourceHash(s)!==s.sourceSha256)fail("CREATOR_POSTING_SOURCE_INVALID");
 if(!exact(c,"companyId currencyId enabled incomeAccountId journalId mode productId receivableAccountId revision schemaVersion taxIds websiteId")
  ||c.schemaVersion!==1||c.enabled!==true||c.mode!=="test"||c.companyId!==1||c.websiteId!==1
  ||![c.revision,c.currencyId,c.productId,c.journalId,c.incomeAccountId,c.receivableAccountId].every(positive)
  ||!Array.isArray(c.taxIds)||c.taxIds.length!==0)fail("CREATOR_POSTING_CONFIG_INVALID");
 if(!exact(p,"email expectedPartnerId name")||typeof p.name!=="string"||p.name.length<1||p.name.length>200||/[\r\n\x00]/.test(p.name)
  ||typeof p.email!=="string"||p.email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)
  ||!(p.expectedPartnerId===null||positive(p.expectedPartnerId)))fail("CREATOR_POSTING_CUSTOMER_INVALID");
 if(v.reference!==await nativeCreatorInvoiceReference(s.invoiceId))fail("CREATOR_POSTING_REFERENCE_INVALID");
 const {requestSha256,...content}=v;
 if(typeof requestSha256!=="string"||requestSha256!==await sha256Hex(creatorPostingCanonical(content))||JSON.stringify(v).length>16000)fail("CREATOR_POSTING_REQUEST_INVALID");
 return structuredClone(v);
}
export async function createCreatorNativePostingRequest(source:CreatorInvoiceSource,customer:CreatorNativeCustomer,config:CreatorNativePostingConfig){
 const content={schemaVersion:1 as const,source,customer,config,reference:await nativeCreatorInvoiceReference(source.invoiceId)};
 return validateCreatorNativePostingRequest({...content,requestSha256:await sha256Hex(creatorPostingCanonical(content))});
}
export function validateCreatorNativePostingResult(value:unknown,request:CreatorNativePostingRequest):CreatorNativePostingResult{
 if(!exact(value,"accountUserId currencyId invoiceId mode nativeInvoiceId partnerId posted productId requestSha256 schemaVersion")
  ||value.schemaVersion!==1||value.mode!=="test"||value.posted!==true||value.invoiceId!==request.source.invoiceId
  ||value.accountUserId!==request.source.accountUserId||value.requestSha256!==request.requestSha256
  ||value.productId!==request.config.productId||value.currencyId!==request.config.currencyId
  ||!positive(value.nativeInvoiceId)||!positive(value.partnerId)
  ||request.customer.expectedPartnerId!==null&&value.partnerId!==request.customer.expectedPartnerId)fail("CREATOR_POSTING_RESULT_INVALID",503);
 return value as unknown as CreatorNativePostingResult;
}
function validConfirmation(value:unknown):value is Record<string,unknown>{
 if(exact(value,"request result"))return true;
 if(!exact(value,"native request result")||!exact(value.native,"descriptorSha256 evidenceSha256 observedAt"))return false;
 const n=value.native;
 return typeof n.descriptorSha256==="string"&&/^[a-f0-9]{64}$/.test(n.descriptorSha256)
  &&typeof n.evidenceSha256==="string"&&/^[a-f0-9]{64}$/.test(n.evidenceSha256)
  &&typeof n.observedAt==="string"&&Number.isFinite(Date.parse(n.observedAt))&&new Date(n.observedAt).toISOString()===n.observedAt;
}
const operationId=(invoiceId:string,kind:string)=>sha256Hex(invoiceId).then(hash=>"creator_native_posting_"+kind+"_"+hash);
export async function readCreatorPostingReceipt(db:Database,invoiceId:string,kind:"requested"|"confirmed"|"descriptor"){
 const id=await operationId(invoiceId,kind),row=await db.prepare(`SELECT a.payload_json AS payload,o.payload_json AS outbox
  FROM audit_events a LEFT JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id
   AND o.aggregate_id=a.entity_id AND o.aggregate_type=a.entity_type AND o.topic=?
  WHERE a.id=? AND a.organization_id='org_tngo' AND a.entity_type='creator_native_posting' AND a.entity_id=? AND a.action=?`)
  .bind(CREATOR_NATIVE_POSTING_TOPIC,id,invoiceId,"creator.native_invoice.posting_"+kind).first<{payload:string;outbox:string|null}>();
 if(!row)return null;
 if(row.payload!==row.outbox||row.payload.length>32768)fail("CREATOR_POSTING_RECEIPT_UNAVAILABLE",503);
 try{return JSON.parse(row.payload) as unknown;}catch{fail("CREATOR_POSTING_RECEIPT_UNAVAILABLE",503);}
}
export async function saveCreatorPostingReceipt(db:Database,invoiceId:string,kind:"requested"|"confirmed"|"descriptor",value:unknown,source:CreatorInvoiceSource){
 const id=await operationId(invoiceId,kind),payload=JSON.stringify(value);
 if(!same(await createCommittedCreatorInvoiceSource({db}).get(invoiceId),source))fail("CREATOR_POSTING_SOURCE_CHANGED");
 const proof=await db.prepare(`SELECT a.id,a.payload_json AS payload,e.event_id AS eventId,e.observed_sha256 AS hash
  FROM creator_subscription_events e JOIN audit_events a ON a.organization_id=e.organization_id
   AND a.entity_type='creator_subscription' AND a.entity_id=e.subscription_id AND a.action='creator.subscription.observed'
  JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id
   AND o.aggregate_type=a.entity_type AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.billing.inactive'
  WHERE e.subscription_id=? AND e.organization_id='org_tngo' AND e.mode='test'
   AND json_extract(a.payload_json,'$.eventId')=e.event_id AND json_extract(a.payload_json,'$.invoice.id')=?
   AND json_extract(a.payload_json,'$.invoice.sourceSha256')=? ORDER BY e.created_at DESC,e.event_id DESC LIMIT 1`)
  .bind(source.subscriptionId,invoiceId,source.providerSha256).first<{id:string;payload:string;eventId:string;hash:string}>();
 if(!proof||await sha256Hex(proof.payload)!==proof.hash)fail("CREATOR_POSTING_SOURCE_CHANGED");

 try{await db.batch([
  db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
   SELECT ?,'org_tngo','odoo-creator-posting@tngo.internal',?,'creator_native_posting',?,?,?
   WHERE EXISTS(SELECT 1 FROM creator_subscription_invoices i JOIN creator_subscriptions s ON s.id=i.subscription_id
    WHERE i.id=? AND i.version=? AND i.source_sha256=? AND s.account_user_id=? AND s.organization_id='org_tngo')
   AND EXISTS(SELECT 1 FROM creator_subscription_events e JOIN audit_events a ON a.entity_id=e.subscription_id
    AND a.organization_id=e.organization_id AND a.entity_type='creator_subscription' AND a.action='creator.subscription.observed'
    JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id
    AND o.aggregate_type=a.entity_type AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.billing.inactive'
    WHERE e.event_id=? AND e.observed_sha256=? AND a.id=? AND a.payload_json=?)`)
   .bind(id,"creator.native_invoice.posting_"+kind,invoiceId,id,payload,invoiceId,source.sourceVersion,source.providerSha256,source.accountUserId,proof.eventId,proof.hash,proof.id,proof.payload),
  db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
   SELECT ?,'org_tngo',?,'creator_native_posting',?,?,? WHERE changes()=1
   AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND payload_json=?)`)
   .bind(id,CREATOR_NATIVE_POSTING_TOPIC,invoiceId,payload,new Date().toISOString(),id,payload),
  db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json
   AND o.organization_id=a.organization_id AND o.topic=? WHERE a.id=? AND a.payload_json=?) THEN 1
   ELSE json_extract('creator posting receipt incomplete','$') END`).bind(CREATOR_NATIVE_POSTING_TOPIC,id,payload),
 ]);}catch{
  if(!same(await readCreatorPostingReceipt(db,invoiceId,kind),value))fail("CREATOR_POSTING_SAVE_UNAVAILABLE",503);
 }
}
/** Fixed trusted backend composition; never accepts browser customer/config/provider objects. */
export function createCreatorNativePostingService(options:{db:Database;
 customer:(accountUserId:string)=>Promise<CreatorNativeCustomer|null>;
 configuration:()=>Promise<CreatorNativePostingConfig|null>;
 transport:{lookup(request:CreatorNativePostingRequest):Promise<CreatorNativePostingResult|null>;post(request:CreatorNativePostingRequest):Promise<CreatorNativePostingResult>};
}){
 const sources=createCommittedCreatorInvoiceSource({db:options.db});
 const getSource=async(invoiceId:string)=>{if(typeof window!=="undefined")fail("SERVER_ONLY",403);if(!validId(invoiceId))fail("INVALID_INVOICE_ID",400);
  const source=await sources.get(invoiceId);if(!source)fail("CREATOR_INVOICE_NOT_FOUND",404);return source;};
 async function request(invoiceId:string){
  const source=await getSource(invoiceId),prior=await readCreatorPostingReceipt(options.db,invoiceId,"requested");
  if(prior){const current=await validateCreatorNativePostingRequest(prior);
   if(current.source.accountUserId!==source.accountUserId||current.source.subscriptionId!==source.subscriptionId)fail("CREATOR_POSTING_SCOPE_CHANGED");
   return current;}
  const customer=await options.customer(source.accountUserId),config=await options.configuration();
  if(!customer||!config)fail("CREATOR_POSTING_NOT_CONFIGURED",503);
  const prepared=await createCreatorNativePostingRequest(source,customer,config);
  if(!same(await getSource(invoiceId),source))fail("CREATOR_POSTING_SOURCE_CHANGED");
  await saveCreatorPostingReceipt(options.db,invoiceId,"requested",prepared,source);
  return prepared;
 }
 return {prepare:request,async execute(invoiceId:string){
  const prepared=await request(invoiceId),current=await getSource(invoiceId);
  const existing=await options.transport.lookup(prepared);
  const confirmed=await readCreatorPostingReceipt(options.db,invoiceId,"confirmed");
  if(confirmed){
   if(!validConfirmation(confirmed)||!same(confirmed.request,prepared))fail("CREATOR_POSTING_RECEIPT_UNAVAILABLE",503);
   const result=validateCreatorNativePostingResult(confirmed.result,prepared);
   if(!existing||!same(validateCreatorNativePostingResult(existing,prepared),result))fail("CREATOR_POSTING_NATIVE_CHANGED");
   return {status:same(current,prepared.source)?"posted" as const:"source_changed" as const,replayed:true,result};
  }
  if(!same(current,prepared.source)&&!existing)fail("CREATOR_POSTING_SOURCE_CHANGED");
  let result:CreatorNativePostingResult;
  if(existing)result=validateCreatorNativePostingResult(existing,prepared);
  else{
   if(!same(await options.customer(current.accountUserId),prepared.customer)||!same(await options.configuration(),prepared.config)
    ||!same(await getSource(invoiceId),current))fail("CREATOR_POSTING_SOURCE_CHANGED");
   // The native action itself owns rollback and duplicate prevention. A lost
   // response is never inferred as failure or replaced with a fresh operation.
   result=validateCreatorNativePostingResult(await options.transport.post(prepared),prepared);
  }
  const after=await getSource(invoiceId);
  if(after.accountUserId!==prepared.source.accountUserId||after.subscriptionId!==prepared.source.subscriptionId)fail("CREATOR_POSTING_SCOPE_CHANGED");
  if(!same(await options.transport.lookup(prepared),result))fail("CREATOR_POSTING_NATIVE_CHANGED");
  await saveCreatorPostingReceipt(options.db,invoiceId,"confirmed",{request:prepared,result},after);
  return {status:same(after,prepared.source)?"posted" as const:"source_changed" as const,replayed:!!existing,result};
 }};
}
/** New native mappings derive only from paired durable posting receipts, never the caller. */
export function createPostedCreatorInvoiceMappings(db:Database){
 return {async get(invoiceId:string):Promise<CreatorInvoiceMapping|null>{
  if(!validId(invoiceId))fail("INVALID_INVOICE_ID",400);
  const receipt=await readCreatorPostingReceipt(db,invoiceId,"confirmed");if(!receipt)return null;
  if(!validConfirmation(receipt))fail("CREATOR_POSTING_RECEIPT_UNAVAILABLE",503);
  const request=await validateCreatorNativePostingRequest(receipt.request),result=validateCreatorNativePostingResult(receipt.result,request);
  const source=await createCommittedCreatorInvoiceSource({db}).get(invoiceId);
  if(!source||source.accountUserId!==request.source.accountUserId||source.subscriptionId!==request.source.subscriptionId)fail("CREATOR_POSTING_SCOPE_CHANGED");
  if(!same(await readCreatorPostingReceipt(db,invoiceId,"requested"),request))fail("CREATOR_POSTING_RECEIPT_UNAVAILABLE",503);
  return {schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",currency:"USD",
   invoiceId,accountUserId:source.accountUserId,subscriptionId:source.subscriptionId,nativeInvoiceId:result.nativeInvoiceId,
   partnerId:result.partnerId,productId:result.productId,currencyId:result.currencyId,revision:1,creditNoteIds:[]};
 }};
}
