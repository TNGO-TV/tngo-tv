import assert from "node:assert/strict";
import {load} from "../helpers/studios-fixture.mjs";
import {paymentOperationFixture} from "./merchandise-payment-operation-fixture.mjs";
export async function protectedMerchandiseRuntimeFixture(t){
 const f=await paymentOperationFixture(t),deps={...f.deps,...f.api,...f.native,...f.proof};
 for(const file of ["lib/domain/merchandise-payment-session.ts","lib/server/odoo-online-merchandise-delivery.ts","lib/server/odoo-online-merchandise-processing.ts","lib/server/odoo-online-merchandise-completion.ts","lib/server/odoo-merchandise-json2.ts","lib/server/stripe-merchandise-read.ts","lib/server/merchandise-payments.ts","lib/server/merchandise-native-runtime.ts","lib/server/merchandise-protected-runtime.ts"])Object.assign(deps,await load(file,deps));
 const configuration={origin:"https://testing.example.test",providerId:77,stripeAccountId:f.binding.stripeAccountId,publishableKey:f.binding.publishableKey,delivery:{actionId:10,modelId:1,administratorGroupId:3},checkout:{actionId:11,modelId:2,administratorGroupId:3},processing:{claimActionId:12,processActionId:13,modelId:2,administratorGroupId:3},completion:{actionId:14,modelId:2,administratorGroupId:3}};
 const control={calls:[],keys:0,hook:null,record:{binding:structuredClone(f.binding),pricelistId:9}};
 const send=async(input,init)=>{
  const url=new URL(input);control.calls.push({origin:url.origin,path:url.pathname,method:init.method});await control.hook?.(url);
  assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");assert.equal(init.cache,"no-store");
  if(url.origin==="https://api.stripe.com")return Response.json(await f.transport.stripeRead(url.pathname));
  assert.equal(url.origin,"https://tngo-tv.odoo.com");assert.equal(init.method,"POST");
  const [model,method]=url.pathname.slice("/json/2/".length).split("/");assert.ok(["read","search_read"].includes(method),"begin is read-only");
  const args=JSON.parse(init.body),aliases={x_tngo_delivery_confirmation:"tngo_delivery_confirmation",x_tngo_merchandise_test_order:"tngo_merchandise_test_order"};
  const fields=args.fields;args.fields=fields.map(field=>aliases[field]??field);
  const result=await f.transport.rpc(model,method,args);
  return Response.json(result.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[Object.entries(aliases).find(([native,canonical])=>canonical===key&&fields.includes(native))?.[0]??key,value]))));
 };
 const options={db:f.db,configuration,getOdooKey:async()=>{control.keys++;return "syntheticOdooCredential";},getStripeTestKey:async()=>{control.keys++;return "sk_test_synthetic";},approvedAccount:async account=>{assert.equal(account,f.account);return structuredClone(control.record);},fetch:send};
 const make=()=>deps.createProtectedMerchandiseRuntime(options);
 const begin=runtime=>f.asUser(()=>runtime.payments.execute(f.account,f.order.orderId,{action:"begin",accountScope:f.order.accountScope,expectedVersion:f.order.version}));
 return {...f,databaseControl:f.control,deps,configuration,control,options,make,begin};
}
