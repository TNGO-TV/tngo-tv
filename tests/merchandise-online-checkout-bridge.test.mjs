import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),domain=await load("lib/domain/merchandise.ts",policy);
const checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy);
const delivery=await load("lib/server/odoo-online-merchandise-delivery.ts",policy);
const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...checkout,...delivery});
const {createOdooOnlineCheckoutBridge,validateNativeCheckoutPreparation,ONLINE_CHECKOUT_SOURCE_SHA256}=checkout;
const digest=v=>createHash("sha256").update(typeof v==="string"?v:JSON.stringify(v)).digest("hex");
const code=fs.readFileSync("integrations/odoo/online/tngo_merchandise_checkout_online/actions/prepare_checkout.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
const config={actionId:801,modelId:91,administratorGroupId:5};
const context={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
function fixture(){
 const revision="2026-10-08T00:00:00.000Z",reference="tngo:merchandise:merch_"+"a".repeat(64);
 const orderSnapshot=[200,1,1,101,102,reference,"draft","USD",5000,400,5400,revision,[[201,200,11,2,2500,5000,400,5400,false]]];
 const addressSnapshot=[102,1,101,true,"Fixture","12 Test Way","","Test","10001",1,9,revision];
 const expected={nativeOrderId:200,partnerId:101,shippingPartnerId:102,providerId:55,paymentMethodId:44,totalMinor:5400,orderRevision:revision,addressRevision:revision,orderFingerprint:digest(orderSnapshot),addressFingerprint:digest(addressSnapshot),deliveryConfirmation:null,currency:"USD",companyId:1,websiteId:1,operationKey:reference.replace("merchandise:","merchandise:checkout:"),mode:"test"};
 const payload={expected,requestSha256:digest(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))),orderSnapshot,addressSnapshot};
 const action={id:801,model_id:[91,"Order"],state:"code",group_ids:[5],code,website_published:false,binding_model_id:false,write_date:"2026-10-08 00:00:00"};
 const result={operationKey:expected.operationKey,nativeOrderId:200,transactionId:701,prepared:true,mode:"test"};
 const f={payload,action,result,calls:[],onCall:null,keys:0};
 f.fetch=async(url,options)=>{
  const model=url.split("/").at(-2),method=url.split("/").at(-1),args=JSON.parse(options.body);
  f.calls.push({model,method,args});await f.onCall?.(model,method,args);
  if(method==="run"){if(f.result instanceof Error)throw f.result;return Response.json(f.result);}
  if(model==="ir.model.data"){
   const group=args.domain[0][2]==="base";
   return Response.json([{id:group?2:1,res_id:group?5:801,model:group?"res.groups":"ir.actions.server"}]);
  }
  const row=model==="ir.actions.server"?f.action:{id:91,model:"sale.order"};
  return Response.json([Object.fromEntries(["id",...args.fields].map(field=>[field,row[field]]))]);
 };
 f.rpc=createOdooMerchandiseJson2({getApiKey:async()=>{f.keys++;return "synthetic-key-only";},fetch:f.fetch,onlineCheckout:config});
 f.prepare=createOdooOnlineCheckoutBridge(f.rpc,config);
 return f;
}
const attempts=f=>f.calls.filter(c=>c.method==="run");
test("source pinned to actual XML; actual closed JSON-2 adapter sends one exact native preparation",async()=>{
 assert.equal(digest(code),ONLINE_CHECKOUT_SOURCE_SHA256);
 const f=fixture();assert.deepEqual(await f.prepare(f.payload),f.result);
 assert.equal(attempts(f).length,1);const run=attempts(f)[0];
 assert.deepEqual(run.args.ids,[801]);assert.equal(run.args.context.active_model,"sale.order");assert.deepEqual(run.args.context.active_ids,[200]);
 assert.deepEqual(run.args.context.tngo_checkout,f.payload);
});
test("accepted fingerprint and scope changes reject before any credentials or native access",async t=>{
 for(const [name,change] of [
  ["amount",p=>p.expected.totalMinor=1],["line",p=>p.orderSnapshot[12][0][4]=1],["address",p=>p.addressSnapshot[5]="Changed"],
  ["request digest",p=>p.requestSha256="b".repeat(64)],["foreign company",p=>p.expected.companyId=3],["truthy ID",p=>p.expected.providerId=true],
  ["extra key",p=>p.extra=true],["wrong prior",p=>p.expected.deliveryConfirmation={operationKey:"foreign",requestSha256:"a".repeat(64)}],
 ])await t.test(name,async()=>{const f=fixture();change(f.payload);await assert.rejects(f.prepare(f.payload));assert.equal(f.keys,0);});
});
test("action source, binding, model, groups and changing metadata reject before mutation",async t=>{
 for(const [name,change] of [
  ["source",f=>f.action.code+="\n# changed"],["binding",f=>f.action.binding_model_id=[91,"Order"]],
  ["published",f=>f.action.website_published=true],["groups",f=>f.action.group_ids=[5,9]],["model",f=>f.action.model_id=[90,"Wrong"]],
  ["revision drift",f=>{let reads=0;f.onCall=(model)=>{if(model==="ir.actions.server"&&++reads===2)f.action.write_date="2026-10-08 00:00:01";};}],
 ])await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.prepare(f.payload));assert.equal(attempts(f).length,0);});
});
test("caller mutation during metadata reads cannot change captured accepted payload",async()=>{
 const f=fixture(),accepted=structuredClone(f.payload);f.onCall=()=>{f.payload.expected.nativeOrderId=999;f.payload.addressSnapshot[5]="Changed";};
 await f.prepare(f.payload);assert.deepEqual(attempts(f)[0].args.context.tngo_checkout,accepted);
});
test("direct JSON-2 call captures context before hashing awaits",async()=>{
 const f=fixture(),args={ids:[801],context:{...context,active_model:"sale.order",active_id:200,active_ids:[200],tngo_checkout:f.payload}};
 const request=f.rpc("ir.actions.server","run",args);args.context.active_id=999;args.context.active_ids=[999];args.ids=[999];
 await request;assert.equal(attempts(f)[0].args.context.active_id,200);assert.deepEqual(attempts(f)[0].args.ids,[801]);
});
test("unconfigured or arbitrary native action is rejected before credentials",async()=>{
 const f=fixture();const rpc=createOdooMerchandiseJson2({getApiKey:async()=>{throw Error("MUST NOT READ");},fetch:f.fetch});
 const args={ids:[801],context:{...context,active_model:"sale.order",active_id:200,active_ids:[200],tngo_checkout:f.payload}};
 await assert.rejects(rpc("ir.actions.server","run",args));args.ids=[802];await assert.rejects(f.rpc("ir.actions.server","run",args));assert.equal(f.keys,0);
});
test("lost or malformed preparation acknowledgement never automatically repeats native execution",async()=>{
 for(const value of [new Error("synthetic lost reply"),null,{prepared:true},{...fixture().result,private:"secret"},{...fixture().result,transactionId:true}]){
  const f=fixture();f.result=value;await assert.rejects(f.prepare(f.payload));assert.equal(attempts(f).length,1);
 }
});
test("request validation returns an independent captured copy",async()=>{
 const f=fixture(),copy=await validateNativeCheckoutPreparation(f.payload);f.payload.expected.totalMinor=1;assert.equal(copy.expected.totalMinor,5400);
});
