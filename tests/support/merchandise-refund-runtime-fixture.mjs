import assert from "node:assert/strict";
import fs from "node:fs";
import {load} from "../helpers/studios-fixture.mjs";
import {refundOperationFixture} from "./merchandise-refund-operation-fixture.mjs";
import {refundNativeSourceFixture} from "./merchandise-refund-native-source-fixture.mjs";
/** Actual owner runtime, journal, source readers and fixed transports. HTTP/native
 * responses are synthetic; this is not real provider or native execution evidence. */
export async function refundRuntimeFixture(t){
 const f=await refundOperationFixture(t),n=await refundNativeSourceFixture(),deps={...f.deps,...n.deps};
 const s=await f.asOwner(()=>f.deps.createMerchandiseRefundLocalSource({db:f.db}).capture(f.account,f.order.orderId,f.refundInput.expectedOrderVersion));
 const b=s.approvedAccount.binding,pi=s.paidJournal.paymentIntentId,invoice=s.settlement.invoiceIds[0],reference="tngo:merchandise:checkout:"+f.order.orderId;
 Object.assign(n.records["sale.order"][0],{partner_id:b.partnerId,partner_invoice_id:b.partnerId,partner_shipping_id:b.shippingPartnerId,pricelist_id:s.approvedAccount.pricelistId,client_order_ref:s.quote.reference,amount_total:s.quote.totalMinor/100,invoice_ids:[invoice],x_tngo_checkout_processing:{request:{transactionId:s.paidJournal.transactionId,stripeAccountId:b.stripeAccountId,stripeCustomerId:b.stripeCustomerId,stripePublishableKey:b.publishableKey,preparationSha256:s.paidJournal.preparationSha256},paymentIntentId:pi}});
 Object.assign(n.records["payment.transaction"][0],{reference,amount:s.quote.totalMinor/100,provider_reference:pi,invoice_ids:[invoice]});
 Object.assign(n.records["account.move"][0],{id:invoice,amount_total:s.quote.totalMinor/100});
 n.records["product.pricelist"][0].id=s.approvedAccount.pricelistId;
 n.provider.account.id=b.stripeAccountId;Object.assign(n.provider.intent,{id:pi,customer:b.stripeCustomerId,amount:s.quote.totalMinor,amount_received:s.quote.totalMinor,description:reference,client_secret:pi+"_secret_synthetic"});
 Object.assign(n.provider.charge,{customer:b.stripeCustomerId,payment_intent:pi,amount:s.quote.totalMinor});
 const control={calls:[],keys:0,runs:0,children:0,refunds:0,hook:null,keyHook:null,retained:null};
 const codes=Object.fromEntries(["claim","process"].map(k=>[k,fs.readFileSync("integrations/odoo/online/tngo_merchandise_refund_online/actions/"+k+"_refund.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim()]));
 const configuration={origin:"https://testing.example.test",providerId:b.providerId,stripeAccountId:b.stripeAccountId,publishableKey:b.publishableKey,delivery:{actionId:800,modelId:90,administratorGroupId:5},refund:{claimActionId:804,processActionId:805,modelId:91,administratorGroupId:5}};
 const fetch=async(url,options)=>{
  const u=new URL(url);control.calls.push({url,method:options.method});assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");
  let result,kind="read";
  if(u.origin==="https://api.stripe.com"){
   assert.equal(options.method,"GET");
   result=u.pathname==="/v1/account"?n.provider.account:u.pathname==="/v1/balance"?n.provider.balance:u.pathname==="/v1/payment_intents/"+pi?n.provider.intent:u.pathname==="/v1/charges/ch_fixture"?n.provider.charge:u.pathname==="/v1/refunds"?{object:"list",has_more:false,data:n.provider.refunds}:n.provider.refunds.find(v=>u.pathname==="/v1/refunds/"+v.id);assert.ok(result,url);
  }else{
   assert.equal(u.origin,"https://tngo-tv.odoo.com");assert.equal(options.method,"POST");const model=u.pathname.split("/").at(-2),method=u.pathname.split("/").at(-1),args=JSON.parse(options.body);
   if(method==="run"){
    control.runs++;const request=args.context.tngo_refund,e=request.expected,base={nativeOrderId:e.nativeOrderId,parentTransactionId:e.transactionId,refundTransactionId:702,invoiceId:e.invoiceId,requestSha256:request.requestSha256,mode:"test"};
    if(args.ids[0]===804){kind="claim";if(control.retained)assert.deepEqual(request,control.retained);else{control.retained=structuredClone(request);control.children++;}result={...base,claimed:true};}
    else{kind="process";assert.equal(args.ids[0],805);assert.equal(args.context.tngo_refund_transaction_id,702);assert.deepEqual(request,control.retained);control.refunds=1;
     const refund={object:"refund",id:"re_runtimeFixture",charge:e.chargeId,payment_intent:pi,amount:e.amountMinor,currency:"usd",status:"succeeded",metadata:{tngo_request_sha256:request.requestSha256}};n.provider.refunds=[refund];n.provider.charge.amount_refunded=e.amountMinor;
     result={...base,refundId:refund.id,status:"succeeded",nativeState:"done"};}
   }else if(model==="ir.model.data"){
    const group=args.domain[0][2]==="base",claim=args.domain[1][2]==="claim_test_refund";result=[{id:group?2:1,res_id:group?5:claim?804:805,model:group?"res.groups":"ir.actions.server"}];
   }else if(model==="ir.actions.server"||model==="ir.model"){
    const aid=args.ids[0],row=model==="ir.actions.server"?{id:aid,model_id:[91,"Order"],state:"code",group_ids:[5],code:codes[aid===804?"claim":"process"],website_published:false,binding_model_id:false,write_date:"2026-10-08 00:00:00"}:{id:91,model:"sale.order"};
    result=[Object.fromEntries(["id",...args.fields].map(k=>[k,row[k]]))];
   }else{
    const alias="x_tngo_merchandise_test_order",selected=args.fields.includes(alias);args.fields=args.fields.map(k=>k===alias?"tngo_merchandise_test_order":k);
    result=(await n.transport.rpc(model,method,args)).map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[selected&&k==="tngo_merchandise_test_order"?alias:k,v])));
   }
  }
  const response=Response.json(result);await control.hook?.(kind,url);return response;
 };
 for(const [file,key] of [["lib/server/odoo-online-merchandise-delivery.ts","createOdooOnlineDeliveryBridge"],["lib/server/odoo-merchandise-json2.ts","createOdooMerchandiseJson2"],["lib/server/stripe-merchandise-read.ts","createMerchandiseStripeRead"],["lib/server/merchandise-refund-runtime.ts","createProtectedMerchandiseRefundRuntime"]])if(!deps[key])Object.assign(deps,await load(file,deps));
 const options={db:f.db,accountUserId:f.account,configuration,getOdooKey:async()=>{control.keys++;await control.keyHook?.();return "synthetic-key";},getStripeTestKey:async()=>{control.keys++;await control.keyHook?.();return "sk_test_synthetic";},fetch};
 const make=()=>f.asOwner(()=>deps.createProtectedMerchandiseRefundRuntime(options));
 const begin=runtime=>f.asOwner(()=>runtime.refunds.begin(f.account,f.refundInput));
 const advance=(runtime,op)=>f.asOwner(()=>runtime.refunds.advance(f.account,op.operationId,op.version));
 return {...f,deps,configuration,options,runtimeControl:control,makeRuntime:make,runtimeBegin:begin,runtimeAdvance:advance,native:n};
}
