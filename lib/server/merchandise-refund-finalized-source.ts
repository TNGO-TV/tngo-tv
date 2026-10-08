import {CommerceError} from "../domain/commerce-policy";
import type {NativeMerchandiseQuote,NativeMerchandiseSettlement} from "../domain/merchandise";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createMerchandiseAccountMappings} from "./merchandise-account-mappings";
import {createMerchandisePaymentSource,validateMerchandisePaymentBinding,type MerchandisePaymentSource} from "./merchandise-payment-operation-source";
import {createMerchandiseRefundAccountingReceipts} from "./merchandise-refund-accounting-receipt";
import {validateNativeCreditRequest,validateNativeCreditReview} from "./odoo-online-merchandise-credit";
import type {NativeRefundResult} from "./odoo-online-merchandise-refund";
import type {RetainedAppliedCredit} from "./merchandise-credit-accounting-source";
import type {createMerchandiseRefundOperations} from "./merchandise-refund-operations";
import type {createMerchandiseRefundLocalSource} from "./merchandise-refund-local-source";
type Database=D1Database|D1DatabaseSession;
type Row=Record<string,unknown>;
type Snapshot=Awaited<ReturnType<ReturnType<typeof createMerchandiseRefundLocalSource>["capture"]>>["snapshot"];
type Refunds=Pick<ReturnType<typeof createMerchandiseRefundOperations>,"captureCredit">;
const stable=creatorPostingCanonical,same=(a:unknown,b:unknown)=>stable(a)===stable(b);
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const hex=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
function fail(code="REFUND_FINALIZED_SOURCE_INVALID",status=409):never{throw new CommerceError(code,status);}
function text(row:Row,key:string){const v=row[key];return typeof v==="string"?v:fail();}
function number(row:Row,key:string){const v=row[key];return positive(v)?v:fail();}
function parse<T>(v:unknown):T{if(typeof v!=="string")fail();try{return JSON.parse(v) as T;}catch{fail();}}
function exact(v:unknown,keys:string):v is Row{return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");}
const refundMutable=new Set(["version","updated_by_email","updated_by_account_user_id","updated_at","provider_status","observation_json","lease_token","lease_until"]);
const orderMutable=new Set(["version","status","settlement_json","updated_at","operation_token"]);
function immutable(a:Row,b:Row,allowed:Set<string>){if(!same(Object.fromEntries(Object.entries(a).filter(([k])=>!allowed.has(k))),Object.fromEntries(Object.entries(b).filter(([k])=>!allowed.has(k)))))fail("REFUND_FINALIZED_ECONOMIC_SOURCE_CHANGED");}
const triple=(b:RetainedAppliedCredit)=>[b.request.expected.refundTransactionId,b.request.expected.refundId,b.request.refund.expected.amountMinor];
/** Separate read-only history path. Original unresolved captures retain their
 * paid-order version pin. Completed captures require the independent accounting
 * receipt, complete local credit history and current owner/mapping authority. */
export function createMerchandiseRefundFinalizedSource({db,refunds}:{db:Database;refunds:Refunds}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const mappings=createMerchandiseAccountMappings({db}),receipts=createMerchandiseRefundAccountingReceipts({db}),payments=createMerchandisePaymentSource(db);
 function exactRow(table:string,row:Row){const entries=Object.entries(row);if(!/^[a-z_]+$/.test(table)||!entries.length||entries.some(([k])=>!/^[a-z_][a-z0-9_]*$/.test(k)))fail();return db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM "+table+" WHERE "+entries.map(([k])=>k+" IS ?").join(" AND ")+") THEN 1 ELSE json_extract('finalized row changed','$') END").bind(...entries.map(([,v])=>v));}
 async function pair(row:Row,kind:"payment"|"refund"|"credit"){
  const entity=kind==="credit"?"merchandise_refund_credit_operation":"merchandise_"+kind+"_operation",action=kind==="credit"?"merchandise.refund.credit.operation":"merchandise."+kind+".operation",actor=kind==="payment"?"merchandise-payment@tngo.internal":text(row,"updated_by_email"),payload=stable(row),hash=await sha256Hex(payload);
  const sql="SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json AND o.topic=? WHERE a.id=? AND a.organization_id='org_tngo' AND a.entity_type=? AND a.entity_id=? AND a.action=? AND a.actor_email=? AND a.request_id=? AND a.payload_json=?";
  const args=["tngo.odoo.merchandise."+kind+".inactive",text(row,"id")+":"+number(row,"version"),entity,row.id,action,actor,hash,payload];
  if(!await db.prepare(sql).bind(...args).first())fail("REFUND_FINALIZED_RECEIPT_INVALID",503);
  return db.prepare("SELECT CASE WHEN EXISTS("+sql+") THEN 1 ELSE json_extract('finalized journal changed','$') END").bind(...args);
 }
 async function orderReceipt(account:string,row:Row){
  const payload=JSON.stringify({status:row.status,native:row.native_json,checkout:null,settlement:row.settlement_json}),hash=await sha256Hex(payload);
  const sql="SELECT 1 FROM merchandise_order_events WHERE organization_id='org_tngo' AND account_user_id=? AND order_id=? AND order_version=? AND payload_json=? AND receipt_sha256=?",args=[account,row.id,row.version,payload,hash];
  const receipt=await db.prepare("SELECT * FROM merchandise_order_events WHERE organization_id='org_tngo' AND account_user_id=? AND order_id=? AND order_version=?").bind(account,row.id,row.version).first<Row>();
  if(row.checkout_json!==null||!receipt||receipt.action!==row.status||!await db.prepare(sql).bind(...args).first())fail("REFUND_FINALIZED_RECEIPT_INVALID",503);
  return {payload,hash,receipt,guard:exactRow("merchandise_order_events",receipt)};
 }
 async function hashes(row:Row,keys:string[]){for(const key of keys)if(await sha256Hex(text(row,key+"_json"))!==row[key+"_sha256"])fail("REFUND_FINALIZED_RECEIPT_INVALID",503);}
 function observation(row:Row,b:RetainedAppliedCredit){
  const v=parse<NativeRefundResult>(row.observation_json),r=b.request.refund.expected,e=b.request.expected;
  if(!exact(v,"nativeOrderId parentTransactionId refundTransactionId invoiceId requestSha256 mode refundId status nativeState")||v.nativeOrderId!==r.nativeOrderId||v.parentTransactionId!==r.transactionId||v.refundTransactionId!==e.refundTransactionId||v.invoiceId!==r.invoiceId||v.requestSha256!==b.request.refund.requestSha256||v.mode!=="test"||v.refundId!==e.refundId||v.status!==row.provider_status||!["pending","requires_action","succeeded","failed","canceled"].includes(v.status)||!["draft","pending","done","cancel","error"].includes(v.nativeState))fail();return v;
 }
 async function captureAll(account:string,id:string,expected:{expectedCreditVersion?:number;expectedRefundVersion?:number;expectedOrderVersion?:number}={}){
  const authority=await mappings.captureForOwner(account);
  if(!/^merch_credit_[a-f0-9]{64}$/.test(id)||Object.values(expected).some(v=>v!==undefined&&!positive(v)))fail();
  const selected=await db.prepare("SELECT * FROM merchandise_refund_credit_operations WHERE id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(id,account).first<Row>();if(!selected)fail("CREDIT_OPERATION_NOT_FOUND",404);
  const order=await db.prepare("SELECT * FROM merchandise_orders WHERE id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(selected.order_id,account).first<Row>();if(!order)fail();
  const currentReceipt=await orderReceipt(account,order),quote=parse<NativeMerchandiseQuote>(order.native_json),settlement=parse<NativeMerchandiseSettlement>(order.settlement_json);
  const payment=await db.prepare("SELECT * FROM merchandise_payment_operations WHERE order_id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(order.id,account).first<Row>();
  if(!payment||payment.phase!=="processed"||payment.lease_token!==null||payment.lease_until!==null||payment.id!=="merch_payment_"+await sha256Hex(stable(["tngo-merchandise-payment-v1","org_tngo",order.id])))fail();
  await hashes(payment,["source","binding"]);const source=parse<MerchandisePaymentSource>(payment.source_json),binding=validateMerchandisePaymentBinding(parse(payment.binding_json),account),preparation=await payments.preparation(parse(payment.preparation_json),source,binding);
  if(source.order.id!==order.id||source.order.account_user_id!==account||source.order.version!==payment.source_order_version||source.order.status!=="quoted"||source.order.native_json!==order.native_json||source.order.basket_json!==order.basket_json||!same(binding,authority.approvedAccount.binding)||preparation.requestSha256!==payment.preparation_sha256)fail("REFUND_FINALIZED_ECONOMIC_SOURCE_CHANGED");
  if(settlement.paid!==true||typeof settlement.disputed!=="boolean"||settlement.nativeOrderId!==quote.nativeOrderId||settlement.paymentTransactionId!==payment.native_transaction_id||settlement.currency!=="USD"||settlement.grossMinor!==quote.totalMinor||!positive(settlement.refundedMinor)||settlement.refundedMinor>settlement.grossMinor||order.status!==(settlement.refundedMinor===settlement.grossMinor?"refunded":"partially_refunded")||!Array.isArray(settlement.invoiceIds)||settlement.invoiceIds.length!==1||!settlement.invoiceIds.every(positive)||!Array.isArray(settlement.creditNoteIds)||settlement.creditNoteIds.length>20||!settlement.creditNoteIds.every(positive)||new Set(settlement.creditNoteIds).size!==settlement.creditNoteIds.length)fail();
  const guardStatements=[...authority.guardStatements,exactRow("merchandise_orders",order),currentReceipt.guard,exactRow("merchandise_payment_operations",payment),await pair(payment,"payment")];
  const rows=await db.prepare("SELECT c.* FROM merchandise_refund_credit_operations c JOIN merchandise_refund_operations r ON r.id=c.refund_operation_id WHERE c.order_id=? AND c.account_user_id=? AND c.organization_id='org_tngo' AND c.company_id=1 AND c.website_id=1 AND c.mode='test' AND r.phase='accounting_verified' ORDER BY r.native_refund_transaction_id LIMIT 21").bind(order.id,account).all<Row>();
  if(!rows.results?.length||rows.results.length>20||!rows.results.some(r=>r.id===id))fail("REFUND_ACCOUNTING_COMPLETION_REQUIRED");
  // The set guard also rejects a new completion inserted between read and write.
  const historyIds=rows.results.map(r=>r.id);guardStatements.push(db.prepare("SELECT CASE WHEN (SELECT count(*) FROM merchandise_refund_operations WHERE organization_id='org_tngo' AND order_id=? AND phase='accounting_verified')=? THEN 1 ELSE json_extract('finalized history changed','$') END").bind(order.id,historyIds.length));
  const entries=[];
  for(const credit of rows.results){
   const parent=await db.prepare("SELECT * FROM merchandise_refund_operations WHERE id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(credit.refund_operation_id,account).first<Row>();
   const completionReceipt=await receipts.read(account,text(credit,"id"));if(!parent||!completionReceipt)fail("REFUND_ACCOUNTING_COMPLETION_REQUIRED");const record=completionReceipt.record;
   if(credit.phase!=="applied"||credit.lease_token!==null||credit.lease_until!==null||parent.phase!=="accounting_verified"||(parent.lease_token===null)!==(parent.lease_until===null)||parent.lease_token!==null&&(typeof parent.lease_token!=="string"||!positive(parent.lease_until))||parent.order_id!==order.id||!same(credit,record.creditRow)||number(parent,"version")<number(record.refundAfter,"version")||number(order,"version")<number(record.orderAfter,"version"))fail();
   immutable(parent,record.refundAfter,refundMutable);immutable(record.refundBefore,record.refundAfter,new Set(["version","phase","credit_request_json","credit_request_sha256","credit_note_id","updated_by_email","updated_by_account_user_id","updated_at"]));immutable(order,record.orderAfter,orderMutable);immutable(record.orderBefore,record.orderAfter,orderMutable);
   await hashes(credit,["request_review","source","snapshot","approval","applied_result"]);await hashes(parent,["review","source","binding","evidence"]);
   const request=await validateNativeCreditRequest(parse(credit.request_json)),review=validateNativeCreditReview({creditId:credit.native_credit_id,snapshot:parse(credit.snapshot_json)},request),result=parse<RetainedAppliedCredit["result"]>(credit.applied_result_json),r=request.refund.expected,e=request.expected;
   if(credit.id!=="merch_credit_"+await sha256Hex(stable(["tngo-merchandise-credit-v1","org_tngo",parent.id]))||credit.request_sha256!==request.requestSha256||parent.request_sha256!==request.refund.requestSha256||!same(parse(parent.request_json),request.refund)||!same(parse(parent.credit_request_json),request)||parent.credit_request_sha256!==request.requestSha256||parent.credit_note_id!==credit.native_credit_id||parent.native_refund_transaction_id!==e.refundTransactionId||parent.provider_refund_id!==e.refundId)fail();
   if(!exact(result,"nativeOrderId invoiceId refundTransactionId refundId paymentId creditId requestSha256 applied mode")||result.nativeOrderId!==r.nativeOrderId||result.invoiceId!==r.invoiceId||result.refundTransactionId!==e.refundTransactionId||result.refundId!==e.refundId||result.paymentId!==e.paymentId||result.creditId!==review.creditId||result.requestSha256!==request.requestSha256||result.applied!==true||result.mode!=="test")fail();
   const approval=parse<Row>(credit.approval_json);if(!exact(approval,"snapshotSha256 requestId reason reviewed")||approval.reviewed!==true||approval.snapshotSha256!==credit.snapshot_sha256||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(text(credit,"approved_by_account_user_id"))||!text(credit,"approved_by_email"))fail();
   const historical=await db.prepare("SELECT payload_json FROM audit_events WHERE id=? AND organization_id='org_tngo'").bind(text(parent,"id")+":"+number(credit,"source_refund_version")).first<{payload_json:string}>();if(!historical)fail("REFUND_FINALIZED_RECEIPT_INVALID",503);const approved=parse<Row>(historical.payload_json);
   immutable(approved,record.refundBefore,refundMutable);if(approved.id!==parent.id||approved.version!==credit.source_refund_version||approved.phase!=="provider_observed"||approved.provider_status!=="succeeded"||approved.lease_token!==null||approved.lease_until!==null||number(approved,"version")>number(record.refundBefore,"version"))fail();
   const bundle:RetainedAppliedCredit={request,result,review,approvedRefund:{request:request.refund,result:parse(record.refundBefore.observation_json)}};
   if(!same(bundle,record.bundle)||observation(approved,bundle).status!=="succeeded"||observation(record.refundBefore,bundle).status!=="succeeded"||observation(record.refundAfter,bundle).status!=="succeeded")fail();
   const latestObservation=observation(parent,bundle),original=parse<Snapshot>(parent.source_json),ownerReview=parse<Row>(parent.review_json),saved=parse<{refundSource:Row}>(credit.source_json);
   const identity={refundOperationId:parent.id,orderId:parent.order_id,accountUserId:account,sourceOrderVersion:parent.source_order_version,sourceSha256:parent.source_sha256,bindingSha256:parent.binding_sha256,requestSha256:parent.request_sha256,nativeRefundTransactionId:parent.native_refund_transaction_id,providerRefundId:parent.provider_refund_id};
   if(!same(saved.refundSource,identity)||parent.id!=="merch_refund_"+await sha256Hex(stable(["tngo-merchandise-refund-v1","org_tngo",order.id,ownerReview.requestId]))||ownerReview.orderId!==order.id||ownerReview.expectedOrderVersion!==parent.source_order_version||ownerReview.invoiceId!==r.invoiceId||ownerReview.amountMinor!==r.amountMinor||r.operationKey!=="tngo:merchandise:refund:"+order.id+":"+text(parent,"id").slice("merch_refund_".length)||original.order.id!==order.id||original.order.account_user_id!==account||original.order.version!==parent.source_order_version||!same(original.order,record.orderBefore)||!same(original.payment,payment)||!same(original.preparation,preparation)||!same(original.binding,binding)||stable(original.approvedAccount)!==parent.binding_json||!same(original.approvedAccount,authority.approvedAccount)||original.actor.email!==parent.reviewed_by_email||original.actor.accountUserId!==parent.reviewed_by_account_user_id)fail("REFUND_FINALIZED_ECONOMIC_SOURCE_CHANGED");
   const oldReceipt=await orderReceipt(account,original.order),afterReceipt=await orderReceipt(account,record.orderAfter);
   if(!same(original.orderReceipt,{payload:oldReceipt.payload,hash:oldReceipt.hash})||record.orderReceipt.payload!==afterReceipt.payload||record.orderReceipt.sha256!==afterReceipt.hash||record.orderReceipt.version!==record.orderAfter.version||record.orderReceipt.id!==afterReceipt.receipt.id||record.orderReceipt.createdAt!==afterReceipt.receipt.created_at||record.orderReceipt.action!==afterReceipt.receipt.action)fail();
   const before=parse<NativeMerchandiseSettlement>(record.orderBefore.settlement_json),after=parse<NativeMerchandiseSettlement>(record.orderAfter.settlement_json),prior=r.priorRefunds.reduce((n,v)=>n+v[2],0);
   if(before.paid!==true||before.disputed!==false||before.refundedMinor!==prior||before.nativeOrderId!==quote.nativeOrderId||before.paymentTransactionId!==payment.native_transaction_id||before.grossMinor!==quote.totalMinor||before.currency!=="USD"||!same(before.invoiceIds,[r.invoiceId])||record.orderBefore.status!==(prior?"partially_refunded":"paid")||!same({...before,refundedMinor:prior+r.amountMinor,creditNoteIds:[...before.creditNoteIds,result.creditId].sort((a,b)=>a-b)}, {...after,creditNoteIds:[...after.creditNoteIds].sort((a,b)=>a-b)})||record.orderAfter.status!==(after.refundedMinor===after.grossMinor?"refunded":"partially_refunded"))fail();
   if(r.nativeOrderId!==quote.nativeOrderId||r.parentAmountMinor!==quote.totalMinor||r.transactionId!==payment.native_transaction_id||r.paymentIntentId!==payment.payment_intent_id||r.parentReference!=="tngo:merchandise:checkout:"+order.id||r.invoiceId!==settlement.invoiceIds[0]||r.partnerId!==binding.partnerId||r.providerId!==binding.providerId||r.stripeAccountId!==binding.stripeAccountId||r.stripeCustomerId!==binding.stripeCustomerId)fail();
   guardStatements.push(exactRow("merchandise_refund_credit_operations",credit),await pair(credit,"credit"),exactRow("merchandise_refund_operations",parent),await pair(parent,"refund"),await pair(approved,"refund"),await pair(record.refundBefore,"refund"),await pair(record.refundAfter,"refund"),oldReceipt.guard,afterReceipt.guard,...completionReceipt.guardStatements);
   entries.push({credit,parent,bundle,latestObservation,completionReceipt});
  }
  for(const key of ["creditId","paymentId","refundTransactionId","refundId"] as const)if(new Set(entries.map(v=>v.bundle.result[key])).size!==entries.length)fail("REFUND_FINALIZED_HISTORY_CHANGED");
  for(let i=0;i<entries.length;i++){
   const entry=entries[i],prior=entries.slice(0,i),record=entry.completionReceipt.record,r=entry.bundle.request.refund.expected,ev=record.evidence;
   if(!same(r.priorRefunds,prior.map(v=>triple(v.bundle)))||!same(record.priorReceipts,prior.map(v=>({creditOperationId:text(v.credit,"id"),payloadSha256:v.completionReceipt.payloadSha256})))||!same(parse<NativeMerchandiseSettlement>(record.orderBefore.settlement_json).creditNoteIds.toSorted((a,b)=>a-b),prior.map(v=>v.bundle.result.creditId).sort((a,b)=>a-b)))fail("REFUND_FINALIZED_HISTORY_CHANGED");
   if(ev.schemaVersion!==1||ev.inputSha256!==await sha256Hex(stable({...entry.bundle,priorCredits:prior.map(v=>v.bundle)}))||!hex(ev.nativeSha256)||!hex(ev.providerSha256)||ev.sourceFingerprint!==await sha256Hex(stable({schemaVersion:1,nativeSha256:ev.nativeSha256,providerSha256:ev.providerSha256,inputSha256:ev.inputSha256}))||!same(ev.scope,{companyId:1,websiteId:1,currency:"USD",mode:"test",providerId:r.providerId,stripeAccountId:r.stripeAccountId})||ev.nativeOrderId!==r.nativeOrderId||ev.invoiceId!==r.invoiceId||ev.parentTransactionId!==r.transactionId||ev.paymentIntentId!==r.paymentIntentId||ev.chargeId!==r.chargeId||ev.operationKey!==r.operationKey||ev.refundRequestSha256!==entry.bundle.request.refund.requestSha256||ev.creditRequestSha256!==entry.bundle.request.requestSha256||ev.currentAmountMinor!==r.amountMinor||ev.priorTotalMinor!==r.priorRefunds.reduce((n,v)=>n+v[2],0)||ev.totalMinor!==ev.priorTotalMinor+r.amountMinor||ev.parentAmountMinor!==r.parentAmountMinor||!Array.isArray(ev.bindings)||ev.bindings.length!==i+1||!Number.isFinite(Date.parse(ev.observedAt)))fail("REFUND_FINALIZED_EVIDENCE_INVALID");
   for(const key of ["creditId","paymentId","partialReconcileId","fullReconcileId","paymentReceivableLineId","creditReceivableLineId"] as const)if(new Set(ev.bindings.map(v=>v[key])).size!==ev.bindings.length)fail("REFUND_FINALIZED_EVIDENCE_INVALID");
   for(let j=0;j<=i;j++){const b=entries[j].bundle,v=ev.bindings[j];if(v.operationKey!==b.request.refund.expected.operationKey||v.refundTransactionId!==b.result.refundTransactionId||v.refundId!==b.result.refundId||v.paymentId!==b.result.paymentId||v.creditId!==b.result.creditId||v.amountMinor!==b.request.refund.expected.amountMinor||v.refundRequestSha256!==b.request.refund.requestSha256||v.creditRequestSha256!==b.request.requestSha256||v.reviewSha256!==await sha256Hex(stable(b.review))||![v.partialReconcileId,v.fullReconcileId,v.paymentReceivableLineId,v.creditReceivableLineId].every(positive))fail("REFUND_FINALIZED_EVIDENCE_INVALID");}
  }
  if(settlement.refundedMinor!==entries.reduce((n,v)=>n+v.bundle.request.refund.expected.amountMinor,0)||!same([...settlement.creditNoteIds].sort((a,b)=>a-b),entries.map(v=>v.bundle.result.creditId).sort((a,b)=>a-b)))fail("REFUND_FINALIZED_HISTORY_CHANGED");
  const selectedEntry=entries.find(v=>v.credit.id===id)!;
  if(expected.expectedCreditVersion!==undefined&&selectedEntry.credit.version!==expected.expectedCreditVersion||expected.expectedRefundVersion!==undefined&&selectedEntry.parent.version!==expected.expectedRefundVersion||expected.expectedOrderVersion!==undefined&&order.version!==expected.expectedOrderVersion)fail("REFUND_FINALIZED_VERSION_CHANGED");
  async function assertCurrent(){await authority.assertCurrent();try{await db.batch(guardStatements);}catch{fail("REFUND_FINALIZED_SOURCE_CHANGED");}await authority.assertCurrent();}
  await assertCurrent();return {creditOperationId:id,creditVersion:number(selectedEntry.credit,"version"),refundOperationId:text(selectedEntry.parent,"id"),refundVersion:number(selectedEntry.parent,"version"),sourceOrderVersion:number(selectedEntry.parent,"source_order_version"),orderVersion:number(order,"version"),order:structuredClone(order),settlement:structuredClone(settlement),bundle:structuredClone(selectedEntry.bundle),bundleSha256:await sha256Hex(stable(selectedEntry.bundle)),latestObservation:structuredClone(selectedEntry.latestObservation),held:settlement.disputed||entries.some(v=>v.latestObservation.status!=="succeeded"||v.parent.lease_token!==null),pending:selectedEntry.parent.lease_token!==null,leaseUntil:selectedEntry.parent.lease_until===null?null:number(selectedEntry.parent,"lease_until"),completionReceipt:selectedEntry.completionReceipt,actor:authority.actor,guardStatements,assertCurrent,entries};
 }
 async function capture(account:string,id:string,expected?:{expectedCreditVersion?:number;expectedRefundVersion?:number;expectedOrderVersion?:number}){const {entries,...captured}=await captureAll(account,id,expected);void entries;return captured;}
 async function capturePrior(account:string,refundId:string,expectedRefundVersion?:number){
  const current=await refunds.captureCredit(account,refundId,expectedRefundVersion);if(current.retained.result.status!=="succeeded")fail("REFUND_SUCCEEDED_HISTORY_REQUIRED");
  const priorCredits:RetainedAppliedCredit[]=[],priorReceipts:{creditOperationId:string;payloadSha256:string}[]=[],guardStatements=[...current.guardStatements],expected=current.retained.request.expected.priorRefunds;
  if(expected.length){
   const [child,provider]=expected[0],row=await db.prepare("SELECT c.id FROM merchandise_refund_credit_operations c JOIN merchandise_refund_operations r ON r.id=c.refund_operation_id WHERE r.organization_id='org_tngo' AND r.account_user_id=? AND r.order_id=? AND r.native_refund_transaction_id=? AND r.provider_refund_id=? AND r.phase='accounting_verified'").bind(account,current.identity.orderId,child,provider).first<{id:string}>();if(!row)fail("REFUND_APPROVED_HISTORY_REQUIRED");
   const previous=await captureAll(account,row.id,{expectedOrderVersion:current.identity.sourceOrderVersion});
   if(previous.settlement.disputed||previous.entries.some(v=>v.latestObservation.status!=="succeeded"||v.parent.lease_token!==null))fail("REFUND_SUCCEEDED_HISTORY_REQUIRED");
   if(!same(previous.entries.map(v=>triple(v.bundle)),expected))fail("REFUND_FINALIZED_HISTORY_CHANGED");
   for(const entry of previous.entries){
    const b=entry.bundle;for(const k of ["nativeOrderId","partnerId","transactionId","invoiceId","providerId","paymentIntentId","chargeId","stripeAccountId","stripeCustomerId","parentAmountMinor","parentReference","currency","companyId","websiteId","mode"] as const)if(b.request.refund.expected[k]!==current.retained.request.expected[k])fail("REFUND_FINALIZED_HISTORY_CHANGED");
    priorCredits.push(b);priorReceipts.push({creditOperationId:text(entry.credit,"id"),payloadSha256:entry.completionReceipt.payloadSha256});
   }
   guardStatements.push(...previous.guardStatements);
  }
  async function assertCurrent(){await current.assertCurrent();try{await db.batch(guardStatements);}catch{fail("REFUND_FINALIZED_SOURCE_CHANGED");}await current.assertCurrent();}
  await assertCurrent();return {priorCredits,priorReceipts,guardStatements,assertCurrent};
 }
 return {capture,capturePrior};
}
