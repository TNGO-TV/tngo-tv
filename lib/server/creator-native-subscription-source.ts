import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
type Database=D1Database|D1DatabaseSession;
export type CreatorRecurringSource={schemaVersion:1;organizationId:"org_tngo";companyId:1;websiteId:1;mode:"test";subscriptionId:string;accountUserId:string;
 currency:"USD";priceMinor:10000;interval:"month";sourceVersion:number;status:string;cancelAtPeriodEnd:boolean;periodStart:number;periodEnd:number;providerReceiptSha256:string;sourceSha256:string};
export const creatorRecurringSourceHash=(v:Omit<CreatorRecurringSource,"sourceSha256">)=>sha256Hex(creatorPostingCanonical(v));
/** A provider-verified current subscription and matching immutable audit/outbox receipt,
 * never browser metadata or the mere presence of a subscription row. */
export function createCommittedCreatorRecurringSource({db}:{db:Database}){
 async function getWithReceipt(subscriptionId:string):Promise<{source:CreatorRecurringSource;receiptPayload:string}|null>{
  if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
  if(typeof subscriptionId!=="string"||!/^creator_sub_[a-f0-9]{64}$/.test(subscriptionId))throw new CommerceError("CREATOR_RECURRING_ID_INVALID",400);
  const row=await db.prepare(`SELECT * FROM creator_subscriptions WHERE id=? AND organization_id='org_tngo'
   AND company_id=1 AND website_id=1 AND mode='test' AND provider='stripe' AND plan_id='creator-usd100-monthly-v1'
   AND currency='USD' AND price_minor=10000 AND interval='month'`).bind(subscriptionId).first<Record<string,unknown>>();
  if(!row)return null;
  if(!row.stripe_subscription_id||!row.stripe_customer_id)return null;
  const proof=await db.prepare(`SELECT a.payload_json AS payload,e.observed_sha256 AS hash
   FROM creator_subscription_events e JOIN audit_events a ON a.organization_id=e.organization_id AND a.entity_id=e.subscription_id
    AND a.entity_type='creator_subscription' AND a.action='creator.subscription.observed'
   JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id
    AND o.aggregate_type=a.entity_type AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.billing.inactive'
   WHERE e.organization_id='org_tngo' AND e.subscription_id=? AND e.mode='test' AND e.outcome='applied'
    AND json_extract(a.payload_json,'$.eventId')=e.event_id AND json_extract(a.payload_json,'$.subscriptionId')=e.subscription_id
    AND json_extract(a.payload_json,'$.subscription.providerId')=? AND json_extract(a.payload_json,'$.subscription.customerId')=?
    AND json_extract(a.payload_json,'$.subscription.status')=? AND json_extract(a.payload_json,'$.subscription.cancelAtPeriodEnd')=?
    AND json_extract(a.payload_json,'$.subscription.periodStart')=? AND json_extract(a.payload_json,'$.subscription.periodEnd')=?
    AND e.provider_created=? ORDER BY e.created_at DESC,e.event_id DESC LIMIT 1`)
   .bind(subscriptionId,row.stripe_subscription_id,row.stripe_customer_id,row.status,row.cancel_at_period_end,row.current_period_start,row.current_period_end,row.last_event_created)
   .first<{payload:string;hash:string}>();
  if(!proof||proof.payload.length>65536||await sha256Hex(proof.payload)!==proof.hash)throw new CommerceError("CREATOR_RECURRING_SOURCE_UNAVAILABLE",503);
  const evidence=JSON.parse(proof.payload);
  if(evidence.schemaVersion!==1||evidence.organizationId!=="org_tngo"||evidence.companyId!==1||evidence.websiteId!==1||evidence.mode!=="test"
   ||typeof row.account_user_id!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(row.account_user_id)
   ||!Number.isSafeInteger(row.version)||Number(row.version)<1||!Number.isSafeInteger(row.current_period_start)||Number(row.current_period_start)<1
   ||!Number.isSafeInteger(row.current_period_end)||Number(row.current_period_end)<=Number(row.current_period_start))throw new CommerceError("CREATOR_RECURRING_SOURCE_UNAVAILABLE",503);
  const source={schemaVersion:1 as const,organizationId:"org_tngo" as const,companyId:1 as const,websiteId:1 as const,mode:"test" as const,
   subscriptionId,accountUserId:row.account_user_id,currency:"USD" as const,priceMinor:10000 as const,interval:"month" as const,sourceVersion:Number(row.version),
   status:String(row.status),cancelAtPeriodEnd:row.cancel_at_period_end===1,periodStart:Number(row.current_period_start),periodEnd:Number(row.current_period_end),providerReceiptSha256:proof.hash};
  return {source:{...source,sourceSha256:await creatorRecurringSourceHash(source)},receiptPayload:proof.payload};
 }
 return {getWithReceipt,async get(subscriptionId:string):Promise<CreatorRecurringSource|null>{return (await getWithReceipt(subscriptionId))?.source??null;}};
}
