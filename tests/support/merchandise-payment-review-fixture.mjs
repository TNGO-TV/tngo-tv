import assert from "node:assert/strict";
import {load} from "../helpers/studios-fixture.mjs";
import {paymentOperationFixture} from "./merchandise-payment-operation-fixture.mjs";
export async function paymentReviewFixture(t){
 const f=await paymentOperationFixture(t),domain=await load("lib/domain/merchandise-payment-session.ts");
 const control={paid:false,completions:0,evidenceReads:0,afterEvidence:null,beforePaidBatch:null,losePaidReply:false,transactionId:701};
 const gross=JSON.parse(f.raw.prepare("SELECT native_json FROM merchandise_orders WHERE id=?").get(f.order.orderId).native_json).totalMinor;
 const gateway={...f.gateway,settlement:async()=>{control.evidenceReads++;const evidence={nativeOrderId:200,revision:"2026-10-08T00:03:00.000Z",currency:"USD",grossMinor:gross,paid:control.paid,disputed:false,refundedMinor:0,paymentTransactionId:control.paid?control.transactionId:null,invoiceIds:control.paid?[901]:[],creditNoteIds:[],fulfilment:[]};await control.afterEvidence?.();return evidence;}};
 const db={prepare:f.db.prepare,batch:async statements=>{
  const paid=statements.some(s=>s.sql.includes("UPDATE merchandise_orders SET status="));
  if(paid)await control.beforePaidBatch?.();
  const result=await f.db.batch(statements);
  if(paid&&control.losePaidReply){control.losePaidReply=false;throw Error("Synthetic lost paid transition acknowledgement");}return result;
 }};
 const commerce=f.api.createMerchandiseCommerce({db,gateway,paymentConfigured:true});
 const {createMerchandisePayments}=await load("lib/server/merchandise-payments.ts",{...f.deps,...domain});
 const payments=createMerchandisePayments({commerce,operations:f.service,origin:"https://testing.example.test",complete:async(processing,intent)=>{assert.equal(processing.transactionId,701);assert.equal(intent,"pi_journalfixture");control.completions++;}});
 const request=(action,op,extra={})=>f.asUser(()=>payments.execute(f.account,f.order.orderId,{action,accountScope:f.order.accountScope,expectedVersion:f.order.version,...(op?{operationId:op.operationId,expectedOperationVersion:op.version}:{}),...extra}));
 async function processed(){let result=await request("begin");for(let i=0;i<3;i++)result=await request("advance",result.operation);return result;}
 return {...f,commerce,payments,review:control,request,processed};
}
