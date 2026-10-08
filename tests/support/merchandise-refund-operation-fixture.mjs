import assert from "node:assert/strict";
import {load} from "../helpers/studios-fixture.mjs";
import {reviewedPaymentFixture} from "./merchandise-reviewed-payment-fixture.mjs";
/** Actual SQLite, owner registry, retained paid source and refund journal; native
 * claim/process and source observations below are explicitly synthetic adapters. */
export async function refundOperationFixture(t){
 const f=await reviewedPaymentFixture(t),runtime=await f.make(),paid=await f.processed(runtime);f.review.paid=true;await f.request(runtime,"refresh",paid.operation);
 const deps={...f.deps};for(const file of ["lib/server/merchandise-payment-proof.ts","lib/server/odoo-online-merchandise-processing.ts","lib/server/odoo-online-merchandise-refund.ts","lib/server/merchandise-refund-local-source.ts","lib/server/merchandise-refund-operations.ts"])Object.assign(deps,await load(file,deps));
 const control={reads:0,claims:0,processes:0,children:0,refunds:0,hook:null,beforeWrite:null,afterWrite:null,loseWrite:false,lose:null,status:"succeeded",resultPatch:null,readRow:null};
 const db={prepare:f.db.prepare,batch:async statements=>{
  const write=statements.some(s=>/^(INSERT INTO|UPDATE) merchandise_refund_operations/.test(s.sql));
  if(write)await control.beforeWrite?.(statements);const results=await f.db.batch(statements);
  if(write){await control.afterWrite?.(statements);if(control.loseWrite){control.loseWrite=false;throw Error("Synthetic lost journal acknowledgement");}}return results;
 }};
 let retained=null;
 const adapters={readSource:async input=>{
  control.reads++;await control.hook?.("read",input);
  const b=input.approvedAccount.binding,expected={nativeOrderId:input.quote.nativeOrderId,partnerId:b.partnerId,transactionId:input.paidJournal.transactionId,invoiceId:input.invoiceId,providerId:b.providerId,paymentIntentId:input.paidJournal.paymentIntentId,chargeId:"ch_refundFixture",stripeAccountId:b.stripeAccountId,stripeCustomerId:b.stripeCustomerId,amountMinor:input.amountMinor,parentAmountMinor:input.quote.totalMinor,parentReference:"tngo:merchandise:checkout:"+input.orderId,priorRefunds:[],currency:"USD",companyId:1,websiteId:1,operationKey:input.operationKey,mode:"test"};
  const requestSha256=await deps.sha256Hex(JSON.stringify(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))));
  const request=await deps.validateNativeRefundRequest({expected,requestSha256});
  return {request,evidence:{schemaVersion:1,nativeSha256:"a".repeat(64),providerSha256:"b".repeat(64),sourceSha256:await deps.sha256Hex(deps.creatorPostingCanonical(input)),priorRefunds:[],invoiceId:input.invoiceId,creditNoteIds:[],remainingMinor:input.quote.totalMinor,observedAt:new Date(f.control.now).toISOString()}};
 },claim:async request=>{
  control.claims++;await control.hook?.("claim",request);if(retained)assert.deepEqual(request,retained);else{retained=structuredClone(request);control.children++;}
  if(control.lose==="claim"){control.lose=null;throw Error("Synthetic lost native claim");}
  return {nativeOrderId:request.expected.nativeOrderId,parentTransactionId:request.expected.transactionId,refundTransactionId:702,invoiceId:request.expected.invoiceId,requestSha256:request.requestSha256,claimed:true,mode:"test",...control.resultPatch};
 },process:async(request,child)=>{
  control.processes++;assert.deepEqual(request,retained);assert.equal(child,702);
  const row=control.readRow?await control.readRow():f.raw.prepare("SELECT * FROM merchandise_refund_operations").get();assert.equal(row.native_refund_transaction_id,702);assert.notEqual(row.phase,"reviewed");assert.ok(row.lease_token);
  await control.hook?.("process",request);control.refunds=1;if(control.lose==="process"){control.lose=null;throw Error("Synthetic lost provider response sk_test_secret");}
  return {nativeOrderId:request.expected.nativeOrderId,parentTransactionId:request.expected.transactionId,refundTransactionId:702,invoiceId:request.expected.invoiceId,requestSha256:request.requestSha256,refundId:"re_refundFixture",status:control.status,nativeState:control.status==="succeeded"?"done":control.status==="failed"?"error":"pending",mode:"test",...control.resultPatch};
 }};
 const service=deps.createMerchandiseRefundOperations({db,adapters,now:()=>f.control.now}),input={orderId:f.order.orderId,expectedOrderVersion:f.paidState().version,amountMinor:123,requestId:"refund-review-001",reason:"Owner-reviewed synthetic return"};
 const begin=(patch={})=>f.asOwner(()=>service.begin(f.account,{...input,...patch})),advance=op=>f.asOwner(()=>service.advance(f.account,op.operationId,op.version)),get=id=>f.asOwner(()=>service.get(f.account,id)),row=()=>f.raw.prepare("SELECT * FROM merchandise_refund_operations").get();
 const expire=()=>{f.control.now+=120001;};
 const durable=()=>JSON.stringify({rows:f.raw.prepare("SELECT * FROM merchandise_refund_operations").all(),audit:f.raw.prepare("SELECT * FROM audit_events WHERE entity_type='merchandise_refund_operation'").all(),outbox:f.raw.prepare("SELECT * FROM outbox_events WHERE aggregate_type='merchandise_refund_operation'").all()});
 return {...f,deps,db,refundControl:control,refundAdapters:adapters,refundService:service,refundInput:input,beginRefund:begin,advanceRefund:advance,getRefund:get,refundRow:row,expire,durableRefund:durable};
}
