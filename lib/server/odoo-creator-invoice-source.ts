import { sha256Hex } from "./crypto";
import { CommerceError } from "../domain/commerce-policy";
type Database = D1Database | D1DatabaseSession;
export type CreatorInvoiceSource = {
 schemaVersion:1; organizationId:"org_tngo"; companyId:1; websiteId:1; mode:"test"; currency:"USD";
 invoiceId:string; subscriptionId:string; accountUserId:string; sourceVersion:number; sourceSha256:string;
 providerSha256:string; periodStart:number; periodEnd:number; totalMinor:10000; paidMinor:number; refundedMinor:number;
 disputed:boolean; status:string;
};
const invoiceIdValid=(id:unknown):id is string=>typeof id==="string"&&/^in_[A-Za-z0-9_]{1,180}$/.test(id);
export function creatorInvoiceSourceHash(value:Omit<CreatorInvoiceSource,"sourceSha256">|CreatorInvoiceSource){
 return sha256Hex(JSON.stringify({schemaVersion:value.schemaVersion,organizationId:value.organizationId,companyId:value.companyId,
 websiteId:value.websiteId,mode:value.mode,currency:value.currency,invoiceId:value.invoiceId,subscriptionId:value.subscriptionId,
 accountUserId:value.accountUserId,sourceVersion:value.sourceVersion,providerSha256:value.providerSha256,periodStart:value.periodStart,
 periodEnd:value.periodEnd,totalMinor:value.totalMinor,paidMinor:value.paidMinor,refundedMinor:value.refundedMinor,
 disputed:value.disputed,status:value.status}));
}
/** A current invoice row alone is insufficient: retain the exact committed provider event and paired receipts. */
export function createCommittedCreatorInvoiceSource({db}:{db:Database}){
 return {async get(invoiceId:string):Promise<CreatorInvoiceSource|null>{
  if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
  if(!invoiceIdValid(invoiceId))throw new CommerceError("INVALID_INVOICE_ID");
  const row=await db.prepare(`SELECT i.*,s.account_user_id,s.stripe_subscription_id,s.stripe_customer_id
   FROM creator_subscription_invoices i JOIN creator_subscriptions s ON s.id=i.subscription_id
   WHERE i.id=? AND i.organization_id='org_tngo' AND i.company_id=1 AND i.website_id=1 AND i.mode='test'
   AND i.currency='USD' AND i.total_minor=10000 AND s.organization_id=i.organization_id AND s.company_id=i.company_id
   AND s.website_id=i.website_id AND s.mode=i.mode AND s.currency=i.currency AND s.price_minor=10000
   AND s.provider='stripe' AND s.plan_id='creator-usd100-monthly-v1'`).bind(invoiceId).first<Record<string,unknown>>();
  if(!row)return null;
  const proof=await db.prepare(`SELECT a.payload_json AS payload,e.observed_sha256 AS hash FROM creator_subscription_events e
   JOIN audit_events a ON a.organization_id=e.organization_id AND a.entity_id=e.subscription_id
    AND a.entity_type='creator_subscription' AND a.action='creator.subscription.observed'
   JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id
    AND o.aggregate_type='creator_subscription' AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.billing.inactive'
   WHERE e.subscription_id=? AND e.organization_id='org_tngo' AND e.mode='test'
    AND json_extract(a.payload_json,'$.eventId')=e.event_id
    AND json_extract(a.payload_json,'$.invoice.id')=? AND json_extract(a.payload_json,'$.invoice.sourceSha256')=?
   ORDER BY e.created_at DESC,e.event_id DESC LIMIT 1`).bind(row.subscription_id,invoiceId,row.source_sha256).first<{payload:string;hash:string}>();
  if(!proof||proof.payload.length>65536||await sha256Hex(proof.payload)!==proof.hash)throw new CommerceError("CREATOR_SOURCE_RECEIPT_UNAVAILABLE",503);
  const p=JSON.parse(proof.payload),i=p.invoice,s=p.subscription;
  if(p.schemaVersion!==1||p.organizationId!=="org_tngo"||p.companyId!==1||p.websiteId!==1||p.mode!=="test"
   ||p.subscriptionId!==row.subscription_id||s?.providerId!==row.stripe_subscription_id||s.customerId!==row.stripe_customer_id
   ||i?.id!==invoiceId||i.status!==row.status||i.paidMinor!==row.paid_minor||i.refundedMinor!==row.refunded_minor
   ||i.disputed!==(row.disputed===1)||i.periodStart!==row.period_start||i.periodEnd!==row.period_end
   ||i.paymentIntentId!==row.stripe_payment_intent_id||i.chargeId!==row.stripe_charge_id||i.sourceSha256!==row.source_sha256
   ||typeof row.account_user_id!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(row.account_user_id))
   throw new CommerceError("CREATOR_SOURCE_RECEIPT_UNAVAILABLE",503);
  const fields={schemaVersion:1 as const,organizationId:"org_tngo" as const,companyId:1 as const,websiteId:1 as const,
   mode:"test" as const,currency:"USD" as const,invoiceId,subscriptionId:String(row.subscription_id),accountUserId:row.account_user_id,
   sourceVersion:Number(row.version),providerSha256:String(row.source_sha256),periodStart:Number(row.period_start),
   periodEnd:Number(row.period_end),totalMinor:10000 as const,paidMinor:Number(row.paid_minor),refundedMinor:Number(row.refunded_minor),
   disputed:row.disputed===1,status:String(row.status)};
  return {...fields,sourceSha256:await creatorInvoiceSourceHash(fields)};
 }};
}
