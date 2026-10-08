import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import type {createMerchandiseRefundFinalizedSource} from "./merchandise-refund-finalized-source";
import type {createMerchandiseRefundCompletedProvider,CompletedRefundProviderObservation} from "./merchandise-refund-completed-provider";
type Database=D1Database|D1DatabaseSession;
type Row=Record<string,unknown>;
type History=ReturnType<typeof createMerchandiseRefundFinalizedSource>;
type Capture=Awaited<ReturnType<History["capture"]>>;
const stable=creatorPostingCanonical,positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const exact=(v:unknown,keys:string):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const hex=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
function fail(code="REFUND_COMPLETED_OBSERVATION_CHANGED",status=409):never{throw new CommerceError(code,status);}
/** Completed observation performs provider GETs only. Accounting amounts and the
 * last observed native state are retained, never inferred or reversed. */
export function createMerchandiseRefundCompletedObserver({db,history,provider,now=Date.now}:{db:Database;history:History;provider:ReturnType<typeof createMerchandiseRefundCompletedProvider>;now?:()=>number}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const readProvider=provider.read.bind(provider);
 const tick=()=>{const n=now();if(!positive(n))fail("REFUND_CLOCK_INVALID",503);return n;};
 const row=(account:string,id:string)=>db.prepare("SELECT * FROM merchandise_refund_operations WHERE id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(id,account).first<Row>();
 function rowGuard(table:string,value:Row){const entries=Object.entries(value);if(!/^[a-z_]+$/.test(table)||entries.some(([k])=>!/^[a-z_][a-z0-9_]*$/.test(k)))fail();return db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM "+table+" WHERE "+entries.map(([k])=>k+" IS ?").join(" AND ")+") THEN 1 ELSE json_extract('completed observation changed','$') END").bind(...entries.map(([,v])=>v));}
 async function capture(account:string,id:string,version?:number){
  if(!/^merch_refund_[a-f0-9]{64}$/.test(id)||version!==undefined&&!positive(version))fail("REFUND_VERSION_REQUIRED");
  const credit=await db.prepare("SELECT id FROM merchandise_refund_credit_operations WHERE refund_operation_id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(id,account).first<{id:string}>();
  if(!credit)fail("REFUND_ACCOUNTING_COMPLETION_REQUIRED");
  return history.capture(account,credit.id,version===undefined?{}:{expectedRefundVersion:version});
 }
 const project=(c:Capture)=>({operationId:c.refundOperationId,orderId:String(c.order.id),version:c.refundVersion,phase:"accounting_verified" as const,providerStatus:c.latestObservation.status,pending:c.pending,retryAvailable:c.pending&&c.leaseUntil!==null&&c.leaseUntil<=tick(),mode:"test" as const});
 async function pair(id:string,entity:string,entityId:string,action:string,topic:string,payload:string,actor:string,stamp:string){
  const digest=await sha256Hex(payload);
  const guard=db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json WHERE a.id=? AND a.organization_id='org_tngo' AND a.entity_type=? AND a.entity_id=? AND a.action=? AND a.actor_email=? AND a.request_id=? AND a.payload_json=? AND o.topic=?) THEN 1 ELSE json_extract('completed observation receipt missing','$') END").bind(id,entity,entityId,action,actor,digest,payload,topic);
  return {guard,statements:[
   db.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,?,?,?,?,?)").bind(id,actor,action,entity,entityId,digest,payload),
   db.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_tngo',?,?,?,?,?)").bind(id,topic,entity,entityId,payload,stamp),guard]};
 }
 async function write(c:Capture,before:Row,next:Row,proof?:CompletedRefundProviderObservation){
  await c.assertCurrent();if(before.version!==c.refundVersion||before.id!==c.refundOperationId)fail();
  const payload=stable(next),stamp=String(next.updated_at),account=String(next.account_user_id),id=String(next.id);
  const receipt=await pair(id+":"+next.version,"merchandise_refund_operation",id,"merchandise.refund.operation","tngo.odoo.merchandise.refund.inactive",payload,c.actor.email,stamp);
  const extra:D1PreparedStatement[]=[],post:D1PreparedStatement[]=[];
  if(proof){
   const evidencePayload=stable({schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",accountUserId:account,refundOperationId:id,refundVersion:next.version,creditOperationId:c.creditOperationId,bundleSha256:c.bundleSha256,provider:proof,lastNativeStateRetained:true,nativeState:c.latestObservation.nativeState,actor:c.actor});
   const evidence=await pair(id+":provider:"+next.version,"merchandise_refund_provider_observation",id,"merchandise.refund.provider.observation","tngo.odoo.merchandise.refund.provider.inactive",evidencePayload,c.actor.email,stamp);
   extra.push(...evidence.statements);post.push(evidence.guard);
   // A provider GET can set a hold; clearing a recorded dispute belongs to independent full settlement
   // reconciliation and is never inferred by this saved-refund reader.
   if(proof.disputed&&!c.settlement.disputed){
    const settlementJson=JSON.stringify({...c.settlement,disputed:true}),after:Row={...c.order,settlement_json:settlementJson,version:c.orderVersion+1,operation_token:crypto.randomUUID(),updated_at:stamp};
    const event="merch_event_"+crypto.randomUUID(),orderPayload=JSON.stringify({status:after.status,native:after.native_json,checkout:null,settlement:settlementJson}),hash=await sha256Hex(orderPayload);
    extra.push(db.prepare("UPDATE merchandise_orders SET settlement_json=?,version=version+1,operation_token=?,updated_at=? WHERE id=? AND account_user_id=? AND version=?").bind(settlementJson,after.operation_token,stamp,after.id,account,c.orderVersion),
     db.prepare("INSERT INTO merchandise_order_events(id,organization_id,order_id,account_user_id,action,order_version,receipt_sha256,payload_json,created_at) VALUES(?,'org_tngo',?,?,?,?,?,?,?)").bind(event,after.id,account,after.status,after.version,hash,orderPayload,stamp),rowGuard("merchandise_orders",after),
     db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM merchandise_order_events WHERE id=? AND organization_id=\'org_tngo\' AND order_id=? AND account_user_id=? AND action=? AND order_version=? AND receipt_sha256=? AND payload_json=? AND created_at=?) THEN 1 ELSE json_extract(\'completed dispute receipt missing\',\'$\') END").bind(event,after.id,account,after.status,after.version,hash,orderPayload,stamp));
   }
  }
  const mutable=["version","provider_status","observation_json","lease_token","lease_until","updated_by_email","updated_by_account_user_id","updated_at"];
  try{await db.batch([...c.guardStatements,rowGuard("merchandise_refund_operations",before),
   db.prepare("UPDATE merchandise_refund_operations SET "+mutable.map(k=>k+"=?").join(",")+" WHERE id=? AND version=? AND phase='accounting_verified' AND lease_token IS ?").bind(...mutable.map(k=>next[k]),id,before.version,before.lease_token),
   ...receipt.statements,rowGuard("merchandise_refund_operations",next),...extra]);}catch{/* Exact readback handles only a lost local commit acknowledgement. */}
  const saved=await row(account,id);if(!saved||stable(saved)!==payload)fail();
  const confirmed=await capture(account,id,Number(next.version));await db.batch([receipt.guard,...post]);await confirmed.assertCurrent();return confirmed;
 }
 async function observe(account:string,id:string,expectedVersion:number){
  const c=await capture(account,id,expectedVersion),before=await row(account,id),at=tick();
  if(!before)fail();if(c.pending&&c.leaseUntil!==null&&c.leaseUntil>at)fail("REFUND_OPERATION_IN_PROGRESS");
  const leasedRow={...before,version:c.refundVersion+1,lease_token:crypto.randomUUID(),lease_until:at+120000,updated_by_email:c.actor.email,updated_by_account_user_id:c.actor.accountUserId,updated_at:new Date(at).toISOString()};
  const leased=await write(c,before,leasedRow);await leased.assertCurrent();
  let result:CompletedRefundProviderObservation;try{result=structuredClone(await readProvider(structuredClone(leased.bundle)));}catch{fail("REFUND_PROVIDER_OBSERVATION_UNKNOWN",503);}
  const e=result.evidence;
  if(!exact(result,"refundId status disputed amountRefundedMinor requestSha256 mode evidence")||!exact(e,"schemaVersion inputSha256 providerSha256 sourceFingerprint observedAt")||result.refundId!==leased.bundle.result.refundId||result.requestSha256!==leased.bundle.request.refund.requestSha256||result.mode!=="test"||!["pending","requires_action","succeeded","failed","canceled"].includes(result.status)||typeof result.disputed!=="boolean"||!Number.isSafeInteger(result.amountRefundedMinor)||result.amountRefundedMinor<0||result.amountRefundedMinor>leased.bundle.request.refund.expected.parentAmountMinor||result.status==="succeeded"&&result.amountRefundedMinor<leased.bundle.request.refund.expected.amountMinor||e.schemaVersion!==1||e.inputSha256!==leased.bundleSha256||![e.providerSha256,e.sourceFingerprint].every(hex)||!Number.isFinite(Date.parse(e.observedAt))||e.sourceFingerprint!==await sha256Hex(stable({schemaVersion:1,inputSha256:e.inputSha256,providerSha256:e.providerSha256})))fail("REFUND_PROVIDER_RESULT_UNVERIFIED",503);
  await leased.assertCurrent();
  const after={...leasedRow,version:leased.refundVersion+1,provider_status:result.status,observation_json:JSON.stringify({...leased.latestObservation,status:result.status}),lease_token:null,lease_until:null,updated_at:new Date(tick()).toISOString()};
  return project(await write(leased,leasedRow,after,result));
 }
 return {observe};
}
