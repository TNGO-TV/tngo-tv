import assert from "node:assert/strict";
import {load} from "../helpers/studios-fixture.mjs";
import {refundCreditFixture} from "./merchandise-refund-credit-fixture.mjs";
/** Real owner/runtime/journals/SQL. Native preview/claim/apply are injected
 * synthetic adapters; fixed native transport is tested independently. */
export async function creditRuntimeFixture(t,overrides={}){
 const f=overrides.base??await refundCreditFixture(t),deps={...f.deps},state={sourceOptions:null,nativeOptions:null,keys:0,http:0,httpHook:null};
 for(const [file,key] of [["odoo-online-merchandise-delivery","validateOnlineDeliveryDescriptor"],["odoo-merchandise-json2","createOdooMerchandiseJson2"],["stripe-merchandise-read","createMerchandiseStripeRead"],["merchandise-refund-native-source","createMerchandiseRefundNativeSource"]])if(!deps[key])Object.assign(deps,await load("lib/server/"+file+".ts",deps));
 for(const [name,key] of [["merchandise-refund-accounting-receipt","createMerchandiseRefundAccountingReceipts"],["merchandise-refund-finalized-source","createMerchandiseRefundFinalizedSource"],["merchandise-refund-accounting","createMerchandiseRefundAccounting"],["merchandise-credit-accounting-source","createMerchandiseCreditAccountingSource"],["merchandise-refund-completion","createMerchandiseRefundCompletion"],["merchandise-refund-completed-provider","createMerchandiseRefundCompletedProvider"],["merchandise-refund-completed-observer","createMerchandiseRefundCompletedObserver"]])if(!deps[key])Object.assign(deps,await load("lib/server/"+name+".ts",deps));
 Object.assign(deps,await load("lib/server/merchandise-refund-runtime.ts",{...deps,
  createMerchandiseRefundCompletedProvider:options=>overrides.completedProvider??deps.createMerchandiseRefundCompletedProvider(options),
  createMerchandiseCreditAccountingSource:options=>overrides.accountingSource??deps.createMerchandiseCreditAccountingSource(options),
  createMerchandiseCreditNativeSource:options=>{state.sourceOptions=options;return f.creditSource;},
  createOdooOnlineCreditBridge:(rpc,descriptor,stripeRead,options)=>{state.nativeOptions={rpc,descriptor,stripeRead,options};return f.creditNative;}
 }));
 const b=f.binding,configuration={origin:"https://testing.example.test",providerId:b.providerId,stripeAccountId:b.stripeAccountId,publishableKey:b.publishableKey,delivery:{actionId:800,modelId:90,administratorGroupId:5},refund:{claimActionId:804,processActionId:805,modelId:91,administratorGroupId:5},credit:{claimActionId:806,applyActionId:807,modelId:91,administratorGroupId:5}};
 const options={db:f.db,accountUserId:f.account,configuration,creditLineKeySecret:new Uint8Array(32).fill(7),getOdooKey:async()=>{state.keys++;return "synthetic-key";},getStripeTestKey:async()=>{state.keys++;return "sk_test_synthetic";},fetch:async(url,init)=>{
  state.http++;await state.httpHook?.();assert.equal(init.redirect,"error");return Response.json([{id:11,account_type:"asset_receivable"}]);
 }};
 const make=(patch={})=>f.asOwner(()=>deps.createProtectedMerchandiseRefundRuntime({...options,...patch}));
 return {...f,deps,runtimeState:state,configuration,options,makeCreditRuntime:make};
}
