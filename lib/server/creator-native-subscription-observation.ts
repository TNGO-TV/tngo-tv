import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createCommittedCreatorRecurringSource} from "./creator-native-subscription-source";
import {createNativeCreatorSubscriptionReader} from "./creator-native-subscription-reader";
type Database=D1Database|D1DatabaseSession;
type Reader=ReturnType<typeof createNativeCreatorSubscriptionReader>;
export const CREATOR_RECURRING_OBSERVATION_TOPIC="tngo.odoo.creator.native-subscription.inactive";
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
/** Persist native observation only after current committed provider/source CAS.
 * Native metadata is never a membership, publication, entitlement or billing grant. */
export async function observeNativeCreatorSubscription(db:Database,reader:Reader,subscriptionId:string){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const sources=createCommittedCreatorRecurringSource({db}),committed=await sources.getWithReceipt(subscriptionId);
 if(!committed)fail("CREATOR_RECURRING_SOURCE_REQUIRED",404);
 const {source,receiptPayload}=committed;
 const native=await reader.get(source);if(!native)return {status:"not_mapped" as const,replayed:false};
 if(!Number.isSafeInteger(native.nativeOrderId)||native.nativeOrderId<1||native.currency!=="USD"||native.priceMinor!==10000||native.interval!=="month"
  ||native.sourceSha256!==source.sourceSha256||![native.mappingSha256,native.nativeEvidenceSha256].every(digest)
  ||!["draft_only","requires_lifecycle_reconciliation"].includes(native.disposition)
  ||typeof native.observedAt!=="string"||!Number.isFinite(Date.parse(native.observedAt))||new Date(native.observedAt).toISOString()!==native.observedAt
  ||Math.abs(Date.now()-Date.parse(native.observedAt))>900000)fail("CREATOR_RECURRING_OBSERVATION_INVALID",503);
 if(!same(await sources.get(subscriptionId),source))fail("CREATOR_RECURRING_SOURCE_CHANGED");
 const id="creator_native_subscription_"+await sha256Hex(creatorPostingCanonical([subscriptionId,source.sourceSha256,native.nativeOrderId,native.mappingSha256,native.nativeEvidenceSha256]));
 async function saved(){
  const row=await db.prepare(`SELECT a.payload_json AS payload,o.payload_json AS outbox FROM audit_events a
   LEFT JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type
    AND o.aggregate_id=a.entity_id AND o.topic=? WHERE a.id=? AND a.organization_id='org_tngo'
    AND a.entity_type='creator_native_subscription' AND a.entity_id=? AND a.action='creator.native_subscription.observed'`)
   .bind(CREATOR_RECURRING_OBSERVATION_TOPIC,id,subscriptionId).first<{payload:string;outbox:string|null}>();
  if(!row)return null;
  if(row.payload!==row.outbox||new TextEncoder().encode(row.payload).length>32768)fail("CREATOR_RECURRING_RECEIPT_UNAVAILABLE",503);
  try{return JSON.parse(row.payload) as {source:unknown;native:typeof native};}catch{fail("CREATOR_RECURRING_RECEIPT_UNAVAILABLE",503);}
 }
 function validatePrior(prior:Awaited<ReturnType<typeof saved>>){
  if(!prior||!same(prior.source,source)||!same({...prior.native,observedAt:native!.observedAt},native))fail("CREATOR_RECURRING_RECEIPT_UNAVAILABLE",503);
 }
 const prior=await saved();if(prior){validatePrior(prior);return {status:"observed" as const,replayed:true,disposition:native.disposition};}
 const payload=JSON.stringify({schemaVersion:1,source,native});if(new TextEncoder().encode(payload).length>32768)fail("CREATOR_RECURRING_OBSERVATION_INVALID",503);
 try{await db.batch([
  db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
   SELECT ?,'org_tngo','odoo-creator-subscription@tngo.internal','creator.native_subscription.observed','creator_native_subscription',?,?,?
   WHERE EXISTS(SELECT 1 FROM creator_subscriptions s WHERE s.id=? AND s.version=? AND s.account_user_id=?
    AND s.organization_id='org_tngo' AND s.company_id=1 AND s.website_id=1 AND s.mode='test' AND s.currency='USD'
    AND s.price_minor=10000 AND s.interval='month' AND s.provider='stripe' AND s.plan_id='creator-usd100-monthly-v1'
    AND s.stripe_subscription_id=json_extract(?,'$.subscription.providerId') AND s.stripe_customer_id=json_extract(?,'$.subscription.customerId') AND s.status=? AND s.cancel_at_period_end=? AND s.current_period_start=? AND s.current_period_end=?)
   AND EXISTS(SELECT 1 FROM creator_subscription_events e JOIN audit_events a ON a.organization_id=e.organization_id AND a.entity_id=e.subscription_id
    AND a.entity_type='creator_subscription' AND a.action='creator.subscription.observed'
    JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id
     AND o.payload_json=a.payload_json AND o.topic='tngo.odoo.creator.billing.inactive'
    WHERE e.organization_id='org_tngo' AND e.subscription_id=? AND e.observed_sha256=? AND e.outcome='applied' AND e.mode='test' AND a.payload_json=? AND json_extract(a.payload_json,'$.eventId')=e.event_id
    AND e.provider_created=(SELECT last_event_created FROM creator_subscriptions WHERE id=?))
   AND NOT EXISTS(SELECT 1 FROM audit_events p WHERE p.organization_id='org_tngo' AND p.entity_type='creator_native_subscription'
    AND p.entity_id=? AND p.action='creator.native_subscription.observed' AND
    (json_extract(p.payload_json,'$.source.sourceVersion')>? OR json_extract(p.payload_json,'$.native.nativeOrderId')<>?))`)
   .bind(id,subscriptionId,id,payload,subscriptionId,source.sourceVersion,source.accountUserId,receiptPayload,receiptPayload,source.status,source.cancelAtPeriodEnd?1:0,source.periodStart,source.periodEnd,
    subscriptionId,source.providerReceiptSha256,receiptPayload,subscriptionId,subscriptionId,source.sourceVersion,native.nativeOrderId),
  db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
   SELECT ?,'org_tngo',?,'creator_native_subscription',?,?,? WHERE changes()=1 AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND payload_json=?)`)
   .bind(id,CREATOR_RECURRING_OBSERVATION_TOPIC,subscriptionId,payload,native.observedAt,id,payload),
  db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id
   AND o.payload_json=a.payload_json AND o.topic=? WHERE a.id=? AND a.payload_json=?) THEN 1 ELSE json_extract('native subscription receipt incomplete','$') END`)
   .bind(CREATOR_RECURRING_OBSERVATION_TOPIC,id,payload),
 ]);}catch{const existing=await saved();if(!existing)fail("CREATOR_RECURRING_SAVE_UNAVAILABLE",503);validatePrior(existing);return {status:"observed" as const,replayed:true,disposition:native.disposition};}
 return {status:"observed" as const,replayed:false,disposition:native.disposition};
}
