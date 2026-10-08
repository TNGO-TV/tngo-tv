import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {paymentOperationFixture} from "./support/merchandise-payment-operation-fixture.mjs";
async function fixture(t){
 const f=await paymentOperationFixture(t),domain=await load("lib/domain/merchandise-payment-session.ts");
 const control={paid:false,notReady:false,completions:0,evidenceReads:0,beforeEvidence:null};
 const gross=JSON.parse(f.raw.prepare("SELECT native_json FROM merchandise_orders WHERE id=?").get(f.order.orderId).native_json).totalMinor;
 const gateway={...f.gateway,settlement:async()=>{control.evidenceReads++;await control.beforeEvidence?.();return {nativeOrderId:200,revision:"2026-10-08T00:03:00.000Z",currency:"USD",grossMinor:gross,paid:control.paid,disputed:false,refundedMinor:0,paymentTransactionId:control.paid?701:null,invoiceIds:control.paid?[901]:[],creditNoteIds:[],fulfilment:[]};}};
 const commerce=f.api.createMerchandiseCommerce({db:f.db,gateway,paymentConfigured:true});
 const {createMerchandisePayments}=await load("lib/server/merchandise-payments.ts",{...f.deps,...domain});
 const payments=createMerchandisePayments({commerce,operations:f.service,origin:"https://testing.example.test",complete:async(processing,intent)=>{
  assert.equal(processing.transactionId,701);assert.equal(intent,"pi_journalfixture");control.completions++;if(control.notReady)throw new f.policy.CommerceError("NATIVE_CHECKOUT_RECORDING_NOT_READY",409);
 }});
 const request=(action,op,extra={})=>f.asUser(()=>payments.execute(f.account,f.order.orderId,{action,accountScope:f.order.accountScope,expectedVersion:f.order.version,...(op?{operationId:op.operationId,expectedOperationVersion:op.version}:{}),...extra}));
 async function processed(){let result=await request("begin");for(let i=0;i<3;i++)result=await request("advance",result.operation);return result;}
 return {...f,commerce,payments,paymentControl:control,request,processed};
}
test("composition reaches transient form then preserves accepted quote until accounting proof",async t=>{
 const f=await fixture(t),result=await f.processed();assert.equal(result.payment.paymentIntentId,"pi_journalfixture");assert.equal(result.payment.appReturnUrl,"https://testing.example.test/shop/orders/"+f.order.orderId);
 assert.doesNotMatch(f.durable(),/clientSecret|_secret_/);assert.equal(result.order.paymentVerified,false);
 const pending=await f.request("refresh",result.operation);assert.equal(pending.order.version,f.order.version);assert.equal(pending.order.paymentVerified,false);assert.equal(f.paymentControl.completions,1);
 const resumed=await f.request("advance",pending.operation);assert.equal(resumed.payment.paymentIntentId,result.payment.paymentIntentId);assert.equal(f.control.intents,1);
 f.paymentControl.paid=true;const paid=await f.request("refresh",resumed.operation);assert.equal(paid.order.paymentVerified,true);assert.equal(paid.order.status,"paid");assert.equal(paid.order.version,f.order.version+1);
 await assert.rejects(f.advance(resumed.operation),/PAYMENT_ORDER_NOT_QUOTED/);
 const refresh=await f.asUser(()=>f.commerce.refresh(f.account,f.order.orderId,{accountScope:paid.order.accountScope,expectedVersion:paid.order.version}));assert.equal(refresh.paymentVerified,true);
});
test("native not-ready observation never writes local settlement or reads accounting",async t=>{
 const f=await fixture(t),r=await f.processed();f.paymentControl.notReady=true;const result=await f.request("refresh",r.operation);
 assert.equal(result.order.version,f.order.version);assert.equal(f.paymentControl.evidenceReads,0);assert.equal(f.raw.prepare("SELECT settlement_json FROM merchandise_orders WHERE id=?").get(f.order.orderId).settlement_json,null);
});
test("payment journal excludes legacy checkout, delivery changes and unsafe refresh",async t=>{
 const f=await fixture(t);await f.request("begin");const body={accountScope:f.order.accountScope,expectedVersion:f.order.version};
 await assert.rejects(f.commerce.checkout(f.account,f.order.orderId,body),/PAYMENT_ALREADY_STARTED/);
 await assert.rejects(f.commerce.delivery(f.account,f.order.orderId,{...body,expectedShippingVersion:f.order.delivery.version},"options"),/PAYMENT_ALREADY_STARTED/);
 await assert.rejects(f.commerce.refresh(f.account,f.order.orderId,body),/PAYMENT_CONFIRMATION_REQUIRED/);
 assert.equal(f.control.prepareCalls,0);assert.equal(f.paymentControl.evidenceReads,0);
});
test("source or journal substitution between proof and final write never marks paid",async t=>{
 for(const mutation of ["source","journal"])await t.test(mutation,async t=>{
  const f=await fixture(t),r=await f.processed();f.paymentControl.paid=true;
  f.paymentControl.beforeEvidence=async()=>{f.control.beforeBatch=async()=>{
   if(mutation==="source")f.raw.prepare("UPDATE merchandise_orders SET operation_token='substituted' WHERE id=?").run(f.order.orderId);
   else f.raw.prepare("UPDATE merchandise_payment_operations SET version=version+1 WHERE id=?").run(r.operation.operationId);
  };};
  await assert.rejects(f.request("refresh",r.operation));assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders WHERE id=?").get(f.order.orderId).status,"quoted");
 });
});
test("forged account scope, order and browser payment identifiers reject before native effects",async t=>{
 const f=await fixture(t);await assert.rejects(f.request("begin",null,{accountScope:"f".repeat(64)}),/ACCOUNT_CHANGED/);
 await assert.rejects(f.request("begin",null,{paymentIntentId:"pi_forged"}),/PAYMENT_REQUEST_INVALID/);
 const r=await f.request("begin");await assert.rejects(f.request("advance",r.operation,{expectedOperationVersion:999}),/PAYMENT_OPERATION_CHANGED/);assert.equal(f.control.prepareCalls,0);
});

test("trusted runtime composes real preparation snapshots with journal without native IDs from browser",async t=>{
 const f=await paymentOperationFixture(t),domain=await load("lib/domain/merchandise-payment-session.ts");
 const payments=await load("lib/server/merchandise-payments.ts",{...f.deps,...domain});
 const {createMerchandiseNativeRuntime}=await load("lib/server/merchandise-native-runtime.ts",{...f.deps,...f.api,...f.native,...payments});
 const runtime=createMerchandiseNativeRuntime({db:f.db,origin:"https://testing.example.test",transport:f.transport,binding:f.adapters.binding,prepare:f.adapters.prepare,claim:f.adapters.claim,process:f.adapters.process,complete:async()=>assert.fail("completion not requested")});
 const base={accountScope:f.order.accountScope,expectedVersion:f.order.version};
 let result=await f.asUser(()=>runtime.payments.execute(f.account,f.order.orderId,{...base,action:"begin"}));
 for(let i=0;i<3;i++)result=await f.asUser(()=>runtime.payments.execute(f.account,f.order.orderId,{...base,action:"advance",operationId:result.operation.operationId,expectedOperationVersion:result.operation.version}));
 assert.equal(result.payment.paymentIntentId,"pi_journalfixture");assert.equal(f.control.builds,0,"production preparation builder used instead of fixture builder");assert.equal(f.control.nativeTransactions,1);
});
