import assert from "node:assert/strict";
import {load} from "../helpers/studios-fixture.mjs";
import {refundCreditFixture} from "./merchandise-refund-credit-fixture.mjs";
export async function refundAccountingFixture(t){
 const f=await refundCreditFixture(t),applied=await f.advanceCredit(await f.reviewCredit(await f.advanceCredit(await f.beginCredit()))),deps={...f.deps},control={verifications:0,beforeCommit:null,loseCommit:false,skip:null,proofChange:null};
 for(const file of ["merchandise-refund-accounting-receipt","merchandise-refund-accounting"])Object.assign(deps,await load("lib/server/"+file+".ts",deps));
 const db={prepare:f.db.prepare,batch:async statements=>{
  const final=statements.some(s=>s.sql.startsWith("UPDATE merchandise_refund_operations SET version=")&&s.sql.includes("phase='accounting_verified'"));
  if(final){await control.beforeCommit?.();if(control.skip)statements=statements.filter(s=>!s.sql.includes(control.skip));}
  const result=await f.db.batch(statements);if(final&&control.loseCommit){control.loseCommit=false;throw Error("Synthetic lost final acknowledgement");}return result;
 }};
 const receipts=deps.createMerchandiseRefundAccountingReceipts({db});
 const history={capturePrior:async(account,id,version)=>{const c=await f.refundService.captureCredit(account,id,version);assert.equal(c.retained.request.expected.priorRefunds.length,0);return {priorCredits:[],priorReceipts:[],guardStatements:c.guardStatements,assertCurrent:c.assertCurrent};},
 capture:async(account,id,versions)=>{
  const authority=await deps.createMerchandiseAccountMappings({db}).captureForOwner(account),saved=await receipts.read(account,id);assert.ok(saved);assert.equal(saved.record.creditVersion,versions.expectedCreditVersion);
  const parent=f.refundRow(),order=f.raw.prepare("SELECT * FROM merchandise_orders WHERE id=?").get(f.order.orderId);
  assert.equal(parent.phase,"accounting_verified");assert.equal(parent.credit_note_id,saved.record.bundle.result.creditId);
  assert.equal(order.version,saved.record.orderAfter.version);
  const receipt=f.raw.prepare("SELECT * FROM merchandise_order_events WHERE id=?").get(saved.record.orderReceipt.id);assert.ok(receipt);assert.equal(receipt.payload_json,saved.record.orderReceipt.payload);
  return {completionReceipt:saved,latestObservation:JSON.parse(parent.observation_json),settlement:JSON.parse(order.settlement_json),pending:parent.lease_token!==null,held:parent.provider_status!=="succeeded"||parent.lease_token!==null||JSON.parse(order.settlement_json).disputed,guardStatements:[...authority.guardStatements,...saved.guardStatements],assertCurrent:async()=>{await authority.assertCurrent();await db.batch(saved.guardStatements);}};
 }};
 const source={verify:async input=>{
  control.verifications++;const b=input,r=b.request.refund.expected,stable=deps.creatorPostingCanonical,hash=v=>deps.sha256Hex(stable(v)),inputSha256=await hash(input),nativeSha256="a".repeat(64),providerSha256="b".repeat(64);
  const proof={schemaVersion:1,scope:{companyId:1,websiteId:1,currency:"USD",mode:"test",providerId:r.providerId,stripeAccountId:r.stripeAccountId},nativeOrderId:r.nativeOrderId,invoiceId:r.invoiceId,parentTransactionId:r.transactionId,paymentIntentId:r.paymentIntentId,chargeId:r.chargeId,operationKey:r.operationKey,refundRequestSha256:b.request.refund.requestSha256,creditRequestSha256:b.request.requestSha256,priorTotalMinor:0,currentAmountMinor:r.amountMinor,totalMinor:r.amountMinor,parentAmountMinor:r.parentAmountMinor,
   bindings:[{operationKey:r.operationKey,refundTransactionId:b.result.refundTransactionId,refundId:b.result.refundId,paymentId:b.result.paymentId,creditId:b.result.creditId,amountMinor:r.amountMinor,refundRequestSha256:b.request.refund.requestSha256,creditRequestSha256:b.request.requestSha256,reviewSha256:await hash(b.review),partialReconcileId:21,fullReconcileId:31,paymentReceivableLineId:41,creditReceivableLineId:51}],nativeSha256,providerSha256,inputSha256,sourceFingerprint:await hash({schemaVersion:1,nativeSha256,providerSha256,inputSha256}),observedAt:new Date(f.control.now).toISOString()};
  await control.proofChange?.(proof);return proof;
 }};
 const service=deps.createMerchandiseRefundAccounting({db,credits:f.creditService,history,source,now:()=>f.control.now});
 const finalize=()=>f.asOwner(()=>service.finalize(f.account,applied.creditOperationId,applied.version));
 return {...f,deps,applied,accountingControl:control,accountingDb:db,accountingReceipts:receipts,accountingService:service,finalize};
}
