import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createMerchandiseAccountMappings} from "./merchandise-account-mappings";
import {createMerchandiseRefundLocalSource} from "./merchandise-refund-local-source";
import {createMerchandiseRefundAccountingReceipts,type MerchandiseRefundAccountingRecord} from "./merchandise-refund-accounting-receipt";
import type {createMerchandiseRefundCredits} from "./merchandise-refund-credits";
import type {createMerchandiseCreditAccountingSource,RetainedAppliedCredit} from "./merchandise-credit-accounting-source";
import type {NativeRefundResult} from "./odoo-online-merchandise-refund";
type Database=D1Database|D1DatabaseSession;
type Row=Record<string,unknown>;
type Receipt=NonNullable<Awaited<ReturnType<ReturnType<typeof createMerchandiseRefundAccountingReceipts>["read"]>>>;
type Guarded={guardStatements:D1PreparedStatement[];assertCurrent():Promise<void>};
type History={
 capture(account:string,id:string,versions?:{expectedCreditVersion?:number}):Promise<Guarded&{completionReceipt:Receipt;latestObservation:NativeRefundResult;settlement:{disputed:boolean};pending:boolean;held:boolean}>;
 capturePrior(account:string,refundId:string,expectedVersion?:number):Promise<Guarded&{priorCredits:RetainedAppliedCredit[];priorReceipts:{creditOperationId:string;payloadSha256:string}[]}>;
};
const stable=creatorPostingCanonical,hex=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
function fail(code="REFUND_ACCOUNTING_CHANGED",status=409):never{throw new CommerceError(code,status);}
const positive=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>0;
/** Fresh cross-system observations followed by one atomic local write. There is
 * no distributed transaction: later provider changes require separate observation. */
export function createMerchandiseRefundAccounting({db,credits,history,source,now=Date.now}:{db:Database;credits:Pick<ReturnType<typeof createMerchandiseRefundCredits>,"captureApplied">;history:History;source:ReturnType<typeof createMerchandiseCreditAccountingSource>;now?:()=>number}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const mappings=createMerchandiseAccountMappings({db}),local=createMerchandiseRefundLocalSource({db}),receipts=createMerchandiseRefundAccountingReceipts({db});
 const capture=credits.captureApplied.bind(credits),prior=history.capturePrior.bind(history),completed=history.capture.bind(history),verify=source.verify.bind(source);
 function rowGuard(table:"merchandise_orders"|"merchandise_refund_operations"|"merchandise_refund_credit_operations",row:Row){
  const entries=Object.entries(row);if(!entries.length||entries.some(([k])=>!/^[a-z_][a-z0-9_]*$/.test(k)))fail();
  return db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM "+table+" WHERE "+entries.map(([k])=>k+" IS ?").join(" AND ")+") THEN 1 ELSE json_extract('refund accounting row changed','$') END").bind(...entries.map(([,v])=>v));
 }
 function project(record:MerchandiseRefundAccountingRecord,latest:NativeRefundResult,disputed:boolean,pending:boolean,held:boolean){
  return {creditOperationId:record.creditOperationId,refundOperationId:record.refundOperationId,orderId:String(record.orderAfter.id),orderVersion:Number(record.orderAfter.version),status:String(record.orderAfter.status),
   accountingVerified:true,refundedMinor:record.evidence.totalMinor,currency:"USD" as const,providerStatus:latest.status,held:latest.status!=="succeeded"||disputed||pending||held,mode:"test" as const};
 }
 async function finalize(account:string,id:string,expectedVersion:number){
  if(!positive(expectedVersion))fail("CREDIT_VERSION_REQUIRED");
  const authority=await mappings.captureForOwner(account),existing=await receipts.read(account,id);
  if(existing){const saved=await completed(account,id,{expectedCreditVersion:expectedVersion});await saved.assertCurrent();return project(saved.completionReceipt.record,saved.latestObservation,saved.settlement.disputed,saved.pending,saved.held);}
  const c=await capture(account,id,expectedVersion),p=await prior(account,c.refundOperationId,c.refundVersion),r=c.bundle.request.refund.expected;
  const localSource=await local.capture(account,c.bundle.request.refund.expected.parentReference.replace("tngo:merchandise:checkout:",""),c.sourceOrderVersion);
  const orderBefore=localSource.snapshot.order,refundBefore=await db.prepare("SELECT * FROM merchandise_refund_operations WHERE id=? AND account_user_id=?").bind(c.refundOperationId,account).first<Row>(),creditRow=await db.prepare("SELECT * FROM merchandise_refund_credit_operations WHERE id=? AND account_user_id=?").bind(id,account).first<Row>();
  if(!refundBefore||!creditRow||refundBefore.version!==c.refundVersion||creditRow.version!==c.creditVersion||refundBefore.phase!=="provider_observed"||refundBefore.provider_status!=="succeeded"||refundBefore.lease_token!==null||creditRow.phase!=="applied"||creditRow.lease_token!==null
   ||refundBefore.credit_request_json!==null||refundBefore.credit_note_id!==null||refundBefore.order_id!==orderBefore.id||creditRow.refund_operation_id!==c.refundOperationId
   ||creditRow.request_json!==JSON.stringify(c.bundle.request)||creditRow.applied_result_json!==JSON.stringify(c.bundle.result)||creditRow.snapshot_json!==JSON.stringify(c.bundle.review.snapshot))fail();
  const priorCredits=structuredClone(p.priorCredits).sort((a,b)=>a.request.expected.refundTransactionId-b.request.expected.refundTransactionId),input={...structuredClone(c.bundle),priorCredits},all=[...priorCredits,c.bundle];
  if(stable(priorCredits.map(b=>[b.request.expected.refundTransactionId,b.request.expected.refundId,b.request.refund.expected.amountMinor]))!==stable(r.priorRefunds)||p.priorReceipts.length!==priorCredits.length)fail();
  const inputSha256=await sha256Hex(stable(input)),evidence=structuredClone(await verify(input));
  const priorTotal=priorCredits.reduce((n,b)=>n+b.request.refund.expected.amountMinor,0),total=priorTotal+r.amountMinor;
  if(evidence.schemaVersion!==1||stable(evidence.scope)!==stable({companyId:1,websiteId:1,currency:"USD",mode:"test",providerId:r.providerId,stripeAccountId:r.stripeAccountId})
   ||evidence.nativeOrderId!==r.nativeOrderId||evidence.invoiceId!==r.invoiceId||evidence.parentTransactionId!==r.transactionId||evidence.paymentIntentId!==r.paymentIntentId||evidence.chargeId!==r.chargeId||evidence.operationKey!==r.operationKey
   ||evidence.refundRequestSha256!==c.bundle.request.refund.requestSha256||evidence.creditRequestSha256!==c.bundle.request.requestSha256||evidence.priorTotalMinor!==priorTotal||evidence.currentAmountMinor!==r.amountMinor||evidence.totalMinor!==total||evidence.parentAmountMinor!==r.parentAmountMinor
   ||evidence.inputSha256!==inputSha256||![evidence.nativeSha256,evidence.providerSha256,evidence.sourceFingerprint].every(hex)||!Number.isFinite(Date.parse(evidence.observedAt))||evidence.sourceFingerprint!==await sha256Hex(stable({schemaVersion:1,nativeSha256:evidence.nativeSha256,providerSha256:evidence.providerSha256,inputSha256}))
   ||!Array.isArray(evidence.bindings)||evidence.bindings.length!==all.length||JSON.stringify(evidence).length>65536||total>r.parentAmountMinor)fail("REFUND_ACCOUNTING_EVIDENCE_INVALID",503);
  for(let i=0;i<all.length;i++){
   const b=all[i],v=evidence.bindings[i],e=b.request.expected;
   if(v.operationKey!==b.request.refund.expected.operationKey||v.refundTransactionId!==e.refundTransactionId||v.refundId!==e.refundId||v.paymentId!==e.paymentId||v.creditId!==b.result.creditId||v.amountMinor!==b.request.refund.expected.amountMinor||v.refundRequestSha256!==b.request.refund.requestSha256||v.creditRequestSha256!==b.request.requestSha256||v.reviewSha256!==await sha256Hex(stable(b.review))
    ||![v.partialReconcileId,v.fullReconcileId,v.paymentReceivableLineId,v.creditReceivableLineId].every(positive))fail("REFUND_ACCOUNTING_EVIDENCE_INVALID",503);
  }
  for(const key of ["creditId","paymentId","partialReconcileId","fullReconcileId","paymentReceivableLineId","creditReceivableLineId"] as const)if(new Set(evidence.bindings.map(b=>b[key])).size!==all.length)fail("REFUND_ACCOUNTING_EVIDENCE_INVALID",503);
  const old=localSource.settlement,priorCreditIds=priorCredits.map(b=>b.result.creditId).sort((a,b)=>a-b);
  if(old.refundedMinor!==priorTotal||old.grossMinor!==r.parentAmountMinor||old.paymentTransactionId!==r.transactionId||stable(old.invoiceIds)!==stable([r.invoiceId])||stable([...old.creditNoteIds].sort((a,b)=>a-b))!==stable(priorCreditIds))fail();
  await c.assertCurrent();await p.assertCurrent();await localSource.assertCurrent();await authority.assertCurrent();
  const at=now();if(!positive(at))fail("REFUND_ACCOUNTING_CLOCK_INVALID",503);const stamp=new Date(at).toISOString(),status=total===r.parentAmountMinor?"refunded":"partially_refunded",token=crypto.randomUUID(),event="merch_event_"+crypto.randomUUID();
  const settlement={...old,refundedMinor:total,creditNoteIds:evidence.bindings.map(b=>b.creditId).sort((a,b)=>a-b)},settlementJson=JSON.stringify(settlement);
  const orderAfter={...orderBefore,status,settlement_json:settlementJson,operation_token:token,version:orderBefore.version+1,updated_at:stamp};
  const orderPayload=JSON.stringify({status,native:orderBefore.native_json,checkout:null,settlement:settlementJson}),orderHash=await sha256Hex(orderPayload);
  const refundAfter={...refundBefore,version:c.refundVersion+1,phase:"accounting_verified",credit_request_json:JSON.stringify(c.bundle.request),credit_request_sha256:c.bundle.request.requestSha256,credit_note_id:c.bundle.result.creditId,updated_by_email:authority.actor.email,updated_by_account_user_id:authority.actor.accountUserId,updated_at:stamp};
  const refundPayload=stable(refundAfter),refundHash=await sha256Hex(refundPayload),refundEvent=c.refundOperationId+":"+refundAfter.version;
  const record:MerchandiseRefundAccountingRecord={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",accountUserId:account,creditOperationId:id,creditVersion:c.creditVersion,refundOperationId:c.refundOperationId,bundle:c.bundle,refundBefore,refundAfter,creditRow,orderBefore,orderAfter,
   orderReceipt:{id:event,version:orderAfter.version,action:status,sha256:orderHash,payload:orderPayload,createdAt:stamp},evidence,priorReceipts:p.priorReceipts,actor:authority.actor,createdAt:stamp};
  const receiptStatements=await receipts.statements(record);
  try{await db.batch([...authority.guardStatements,...c.guardStatements,...p.guardStatements,...localSource.guardStatements,rowGuard("merchandise_refund_operations",refundBefore),rowGuard("merchandise_refund_credit_operations",creditRow),
   db.prepare("UPDATE merchandise_orders SET status=?,settlement_json=?,operation_token=?,version=version+1,updated_at=? WHERE id=? AND account_user_id=? AND version=? AND operation_token=?").bind(status,settlementJson,token,stamp,orderBefore.id,account,orderBefore.version,orderBefore.operation_token),
   db.prepare("INSERT INTO merchandise_order_events(id,organization_id,order_id,account_user_id,action,order_version,receipt_sha256,payload_json,created_at) VALUES(?,'org_tngo',?,?,?,?,?,?,?)").bind(event,orderBefore.id,account,status,orderAfter.version,orderHash,orderPayload,stamp),
   db.prepare("UPDATE merchandise_refund_operations SET version=?,phase='accounting_verified',credit_request_json=?,credit_request_sha256=?,credit_note_id=?,updated_by_email=?,updated_by_account_user_id=?,updated_at=? WHERE id=? AND version=? AND phase='provider_observed' AND provider_status='succeeded' AND lease_token IS NULL").bind(refundAfter.version,refundAfter.credit_request_json,refundAfter.credit_request_sha256,refundAfter.credit_note_id,authority.actor.email,authority.actor.accountUserId,stamp,c.refundOperationId,c.refundVersion),
   db.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,'merchandise.refund.operation','merchandise_refund_operation',?,?,?)").bind(refundEvent,authority.actor.email,c.refundOperationId,refundHash,refundPayload),
   db.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_tngo','tngo.odoo.merchandise.refund.inactive','merchandise_refund_operation',?,?,?)").bind(refundEvent,c.refundOperationId,refundPayload,stamp),
   db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json WHERE a.id=? AND a.request_id=? AND a.payload_json=? AND o.topic='tngo.odoo.merchandise.refund.inactive') THEN 1 ELSE json_extract('final refund receipt missing','$') END").bind(refundEvent,refundHash,refundPayload),
   db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM merchandise_order_events WHERE id=? AND organization_id='org_tngo' AND order_id=? AND account_user_id=? AND order_version=? AND payload_json=? AND receipt_sha256=?) THEN 1 ELSE json_extract('final order receipt missing','$') END").bind(event,orderBefore.id,account,orderAfter.version,orderPayload,orderHash),
   rowGuard("merchandise_orders",orderAfter),rowGuard("merchandise_refund_operations",refundAfter),...receiptStatements,...authority.guardStatements
  ]);}catch{/* Recover only the exact retained completion; never repeat provider/native effects. */}
  await authority.assertCurrent();
  const saved=await receipts.read(account,id);if(!saved||stable(saved.record)!==stable(record))fail("REFUND_ACCOUNTING_COMMIT_UNCONFIRMED");
  const confirmed=await completed(account,id,{expectedCreditVersion:expectedVersion});await confirmed.assertCurrent();return project(confirmed.completionReceipt.record,confirmed.latestObservation,confirmed.settlement.disputed,confirmed.pending,confirmed.held);
 }
 return {finalize};
}
