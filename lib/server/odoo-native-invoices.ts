import { sha256Hex } from "./crypto";
import { CommerceError } from "../domain/commerce-policy";
import { getCustomerContext } from "./customer-context";
import { createCommittedCreatorInvoiceSource, creatorInvoiceSourceHash, type CreatorInvoiceSource } from "./odoo-creator-invoice-source";
import type { NativeInvoiceObservation } from "./odoo-native-invoice-reader";
type Database=D1Database|D1DatabaseSession;
export const NATIVE_CREATOR_INVOICE_TOPIC="tngo.odoo.creator.native-invoice.inactive";
type Receipt={schemaVersion:1;source:CreatorInvoiceSource;native:NativeInvoiceObservation};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const hash=(value:unknown)=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const iso=(value:unknown)=>typeof value==="string"&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
function validateNative(v:NativeInvoiceObservation){
 if(!v||Object.keys(v).sort().join(" ")!=="currency mappingSha256 nativeInvoiceId number observedAt paymentState reconciliation refundedMinor residualMinor sourceSha256 sourceUpdatedAt state totalMinor"
  ||!Number.isSafeInteger(v.nativeInvoiceId)||v.nativeInvoiceId<1||v.currency!=="USD"||v.totalMinor!==10000
  ||!Number.isSafeInteger(v.residualMinor)||v.residualMinor<0||v.residualMinor>v.totalMinor
  ||!Number.isSafeInteger(v.refundedMinor)||v.refundedMinor<0||v.refundedMinor>v.totalMinor
  ||!hash(v.mappingSha256)||!hash(v.sourceSha256)||!iso(v.sourceUpdatedAt)||!iso(v.observedAt)
  ||!["draft","posted","cancel"].includes(v.state)||!["matched","pending","held"].includes(v.reconciliation)
  ||typeof v.paymentState!=="string"||v.paymentState.length>40
  ||!(v.number===null||typeof v.number==="string"&&v.number.length<=200))
  throw new CommerceError("NATIVE_INVOICE_EVIDENCE_INVALID",503);
}
async function receiptId(value:Receipt){
 return "creator_native_invoice_"+await sha256Hex(JSON.stringify([value.source.invoiceId,value.source.sourceSha256,
  value.native.nativeInvoiceId,value.native.sourceSha256,value.native.mappingSha256]));
}
export async function getCommittedNativeCreatorInvoiceReceipt(db:Database,invoiceId:string){
 const rows=await db.prepare(`SELECT a.id,a.payload_json AS payload,o.payload_json AS outbox
  FROM audit_events a LEFT JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id
   AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.topic=?
  WHERE a.organization_id='org_tngo' AND a.entity_type='creator_native_invoice'
   AND a.entity_id=? AND a.action='creator.native_invoice.observed'
  ORDER BY json_extract(a.payload_json,'$.native.sourceUpdatedAt') DESC,
   json_extract(a.payload_json,'$.native.observedAt') DESC,a.id DESC LIMIT 1`).bind(NATIVE_CREATOR_INVOICE_TOPIC,invoiceId).first<{id:string;payload:string;outbox:string|null}>();
 if(!rows)return null;
 if(rows.payload!==rows.outbox||rows.payload.length>32768)throw new CommerceError("NATIVE_INVOICE_RECEIPT_UNAVAILABLE",503);
 const value:Receipt=JSON.parse(rows.payload);validateNative(value.native);
 if(value.schemaVersion!==1||value.source.invoiceId!==invoiceId||await creatorInvoiceSourceHash(value.source)!==value.source.sourceSha256||await receiptId(value)!==rows.id)
  throw new CommerceError("NATIVE_INVOICE_RECEIPT_UNAVAILABLE",503);
 return value;
}
/** Read-only native observation is persisted with existing atomic audit/outbox; no new table, native invoice writer or posting. */
export async function observeNativeCreatorInvoice(db:Database,reader:{get(source:CreatorInvoiceSource):Promise<NativeInvoiceObservation|null>},invoiceId:string){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const sources=createCommittedCreatorInvoiceSource({db}),source=await sources.get(invoiceId);
 if(!source)throw new CommerceError("CREATOR_INVOICE_NOT_FOUND",404);
 const native=await reader.get(source);if(!native)return {status:"not_mapped" as const,replayed:false};
 validateNative(native);
 if(Date.parse(native.observedAt)>Date.now()+300000||Date.parse(native.sourceUpdatedAt)>Date.parse(native.observedAt)+300000)
  throw new CommerceError("NATIVE_INVOICE_TIME_INVALID",503);
 if(native.reconciliation==="matched"&&(source.disputed||source.paidMinor!==10000||native.state!=="posted"||!(native.paymentState==="paid"||native.paymentState==="in_payment"||source.refundedMinor===10000&&native.paymentState==="reversed")||native.residualMinor!==0||native.refundedMinor!==source.refundedMinor))throw new CommerceError("NATIVE_INVOICE_EVIDENCE_INVALID",503);
 const prior=await getCommittedNativeCreatorInvoiceReceipt(db,invoiceId);
 if(prior&&(prior.source.accountUserId!==source.accountUserId||prior.native.nativeInvoiceId!==native.nativeInvoiceId
  ||prior.source.subscriptionId!==source.subscriptionId||native.sourceUpdatedAt<prior.native.sourceUpdatedAt
  ||(native.sourceUpdatedAt===prior.native.sourceUpdatedAt&&native.sourceSha256!==prior.native.sourceSha256)))
  throw new CommerceError("NATIVE_INVOICE_RECONCILIATION_REQUIRED",409);
 if(!same(await sources.get(invoiceId),source))throw new CommerceError("CREATOR_SOURCE_CHANGED",409);
 const value:Receipt={schemaVersion:1,source,native},id=await receiptId(value);
 const priorId=prior?await receiptId(prior):null;
 if(priorId===id)return {status:"observed" as const,replayed:true};
 const payload=JSON.stringify(value),guard=`EXISTS(SELECT 1 FROM creator_subscription_invoices i JOIN creator_subscriptions s
  ON s.id=i.subscription_id WHERE i.id=? AND i.version=? AND i.source_sha256=? AND s.account_user_id=?)`;
 const args=[invoiceId,source.sourceVersion,source.providerSha256,source.accountUserId];
 const atomicPrior=`NOT EXISTS(SELECT 1 FROM audit_events a WHERE a.organization_id='org_tngo'
 AND a.entity_type='creator_native_invoice' AND a.entity_id=? AND
 (json_extract(a.payload_json,'$.native.nativeInvoiceId')<>? OR json_extract(a.payload_json,'$.native.sourceUpdatedAt')>?
 OR (json_extract(a.payload_json,'$.native.sourceUpdatedAt')=? AND json_extract(a.payload_json,'$.native.sourceSha256')<>?)))`;
 const priorArgs=[invoiceId,native.nativeInvoiceId,native.sourceUpdatedAt,native.sourceUpdatedAt,native.sourceSha256];
 try{
  await db.batch([
   db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
    SELECT ?,'org_tngo','odoo-native-reader@tngo.internal','creator.native_invoice.observed','creator_native_invoice',?,?,?
    WHERE `+guard+" AND "+atomicPrior).bind(id,invoiceId,id,payload,...args,...priorArgs),
   db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
    SELECT ?,'org_tngo',?,'creator_native_invoice',?,?,? WHERE EXISTS(SELECT 1 FROM audit_events WHERE id=? AND payload_json=?)`)
    .bind(id,NATIVE_CREATOR_INVOICE_TOPIC,invoiceId,payload,native.observedAt,id,payload),
   db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON a.id=o.id
     AND a.organization_id=o.organization_id AND a.payload_json=o.payload_json AND o.topic=?
     WHERE a.id=? AND a.payload_json=?) THEN 1 ELSE json_extract('native invoice receipt incomplete','$') END`)
    .bind(NATIVE_CREATOR_INVOICE_TOPIC,id,payload),
  ]);
 }catch{
  const saved=await getCommittedNativeCreatorInvoiceReceipt(db,invoiceId);
  if(!saved||await receiptId(saved)!==id||saved.source.sourceSha256!==source.sourceSha256)throw new CommerceError("NATIVE_INVOICE_SAVE_UNAVAILABLE",503);
  return {status:"observed" as const,replayed:true};
 }
 return {status:"observed" as const,replayed:false};
}
export async function getCustomerNativeInvoiceHistory(db:Database,accountUserId:string){
 if(typeof window!=="undefined"||getCustomerContext()?.user?.accountUserId!==accountUserId||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(accountUserId))
  throw new CommerceError("ACCOUNT_REQUIRED",401);
 const rows=await db.prepare(`SELECT i.id FROM creator_subscription_invoices i JOIN creator_subscriptions s ON s.id=i.subscription_id
  WHERE s.account_user_id=? AND s.organization_id='org_tngo' AND i.organization_id=s.organization_id
   AND i.company_id=1 AND i.website_id=1 AND i.mode='test' ORDER BY i.period_end DESC,i.id DESC LIMIT 51`)
  .bind(accountUserId).all<{id:string}>();
 const sourceReader=createCommittedCreatorInvoiceSource({db}),records=[];
 for(const row of (rows.results??[]).slice(0,50)){
  const source=await sourceReader.get(row.id);if(!source||source.accountUserId!==accountUserId)throw new CommerceError("CREATOR_SOURCE_CHANGED",409);
  const value=await getCommittedNativeCreatorInvoiceReceipt(db,row.id);
  if(!value){records.push({invoiceId:row.id,status:"not_linked" as const,native:null});continue;}
  if(value.source.accountUserId!==accountUserId||value.source.subscriptionId!==source.subscriptionId)
   throw new CommerceError("NATIVE_INVOICE_SCOPE_CHANGED",409);
  records.push({invoiceId:row.id,status:value.source.sourceSha256===source.sourceSha256?"observed" as const:"source_changed" as const,
   native:{number:value.native.number,state:value.native.state,paymentState:value.native.paymentState,
    totalMinor:value.native.totalMinor,residualMinor:value.native.residualMinor,refundedMinor:value.native.refundedMinor,
    currency:"USD" as const,observedAt:value.native.observedAt,
    reconciliation:value.source.sourceSha256===source.sourceSha256?value.native.reconciliation:"pending" as const}});
 }
 return {authority:"odoo" as const,mode:"test" as const,records,hasMore:(rows.results??[]).length>50};
}
export type CustomerNativeInvoiceHistory=Awaited<ReturnType<typeof getCustomerNativeInvoiceHistory>>;
