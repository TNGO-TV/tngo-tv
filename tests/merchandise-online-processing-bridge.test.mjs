import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),domain=await load("lib/domain/merchandise.ts",policy);
const checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy),delivery=await load("lib/server/odoo-online-merchandise-delivery.ts",policy),proof=await load("lib/server/merchandise-payment-proof.ts",policy);
const processing=await load("lib/server/odoo-online-merchandise-processing.ts",{...policy,...checkout,...proof});
const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...checkout,...delivery,...processing});
const {createOdooOnlineProcessingBridge,ONLINE_PROCESSING_SOURCE_SHA256}=processing;
const digest=v=>createHash("sha256").update(typeof v==="string"?v:JSON.stringify(v)).digest("hex");
const codes=Object.fromEntries(["claim","process"].map(name=>[name,fs.readFileSync("integrations/odoo/online/tngo_merchandise_processing_online/actions/"+name+"_checkout.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim()]));
const binding={stripeAccountId:"acct_synthetic",publishableKey:"pk_test_synthetic"};
const config={claimActionId:802,processActionId:803,modelId:91,administratorGroupId:5};
function fixture(){
 const revision="2026-10-08T00:00:00.000Z",reference="tngo:merchandise:merch_"+"a".repeat(64);
 const orderSnapshot=[200,1,1,101,102,reference,"draft","USD",5000,400,5400,revision,[[201,200,11,2,2500,5000,400,5400,false]]];
 const addressSnapshot=[102,1,101,true,"Fixture","12 Test Way","","Test","10001",1,9,revision];
 const expected={nativeOrderId:200,partnerId:101,shippingPartnerId:102,providerId:55,paymentMethodId:44,totalMinor:5400,orderRevision:revision,addressRevision:revision,orderFingerprint:digest(orderSnapshot),addressFingerprint:digest(addressSnapshot),deliveryConfirmation:null,currency:"USD",companyId:1,websiteId:1,operationKey:reference.replace("merchandise:","merchandise:checkout:"),mode:"test"};
 const preparation={expected,requestSha256:digest(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))),orderSnapshot,addressSnapshot};
 const input={preparation,transactionId:701,stripeAccountId:"acct_synthetic",stripeCustomerId:"cus_synthetic"};
 const result={nativeOrderId:200,transactionId:701,paymentIntentId:"pi_synthetic",mode:"test",clientSecret:"pi_synthetic_secret_private",publishableKey:"pk_test_synthetic",status:"requires_payment_method",returnUrl:"https://tngo-tv.odoo.com/payment/stripe/return?reference="+expected.operationKey};
 const f={input,result,calls:[],stripeCalls:[],keys:0,onCall:null,drift:null,sourceChange:false};
 f.claimResult={nativeOrderId:200,transactionId:701,preparationSha256:preparation.requestSha256,claimed:true,mode:"test"};
 f.intent={object:"payment_intent",id:"pi_synthetic",livemode:false,customer:input.stripeCustomerId,currency:"usd",amount:5400,amount_received:0,status:"requires_payment_method",latest_charge:null,description:expected.operationKey,client_secret:result.clientSecret};
 f.stripeRead=async path=>{f.stripeCalls.push(path);if(path==="/v1/account")return {object:"account",id:f.account??input.stripeAccountId};if(path==="/v1/balance")return {object:"balance",livemode:f.live??false};const intent=structuredClone(f.intent);f.drift?.(intent);return intent;};
 f.rpc=createOdooMerchandiseJson2({onlineProcessing:config,getApiKey:async()=>{f.keys++;return "synthetic-key-only";},fetch:async(url,options)=>{
  const model=url.split("/").at(-2),method=url.split("/").at(-1),args=JSON.parse(options.body);f.calls.push({model,method,args});await f.onCall?.(model,method,args);
  if(method==="run"){if(f.result instanceof Error)throw f.result;return Response.json(args.ids[0]===802?f.claimResult:f.result);}
  if(model==="ir.model.data"){
   const group=args.domain[0][2]==="base",claim=args.domain[1][2]==="claim_test_checkout";
   return Response.json([{id:group?2:1,res_id:group?5:claim?802:803,model:group?"res.groups":"ir.actions.server"}]);
  }
  const aid=args.ids[0],row=model==="ir.actions.server"?{id:aid,model_id:[91,"Order"],state:"code",group_ids:[5],code:codes[aid===802?"claim":"process"]+(f.sourceChange?"\n# changed":""),website_published:false,binding_model_id:false,write_date:"2026-10-08 00:00:00"}:{id:91,model:"sale.order"};
  return Response.json([Object.fromEntries(["id",...args.fields].map(field=>[field,row[field]]))]);
 }});
 f.bridge=createOdooOnlineProcessingBridge(f.rpc,config,f.stripeRead,binding);return f;
}
const runs=f=>f.calls.filter(c=>c.method==="run");
test("frozen native sources and actual closed JSON-2 compose claim then independently verified processing",async()=>{
 for(const name of ["claim","process"])assert.equal(digest(codes[name]),ONLINE_PROCESSING_SOURCE_SHA256[name]);
 const f=fixture();assert.deepEqual(await f.bridge.claim(f.input),f.claimResult);assert.equal(f.stripeCalls.length,0);
 assert.deepEqual(await f.bridge.process(f.input),f.result);assert.deepEqual(runs(f).map(c=>c.args.ids[0]),[802,803]);
 assert.deepEqual(runs(f)[1].args.context.tngo_processing,{transactionId:701,stripeAccountId:"acct_synthetic",stripeCustomerId:"cus_synthetic",stripePublishableKey:"pk_test_synthetic",preparationSha256:f.input.preparation.requestSha256});
 assert.ok(f.stripeCalls.filter(path=>path==="/v1/payment_intents/pi_synthetic").length>=3);
});
test("missing descriptor, overlapping actions and invalid input reject before native mutation",async()=>{
 for(const configBad of [{...config,claimActionId:803},{...config,modelId:true}])assert.throws(()=>createOdooOnlineProcessingBridge(fixture().rpc,configBad,fixture().stripeRead,binding));
 const f=fixture();assert.throws(()=>createOdooMerchandiseJson2({getApiKey:async()=>"x",onlineProcessing:config,onlineCheckout:{actionId:802,modelId:91,administratorGroupId:5}}));
 f.input.stripeCustomerId="foreign";await assert.rejects(f.bridge.process(f.input));assert.equal(f.keys,0);
});
test("independent wrong-account or live evidence blocks native processing before dispatch",async()=>{
 for(const change of [f=>f.account="acct_foreign",f=>f.live=true]){
  const f=fixture();change(f);await assert.rejects(f.bridge.process(f.input));assert.equal(runs(f).length,0);
 }
});
test("native source drift blocks claim and dispatch",async()=>{
 for(const method of ["claim","process"]){const f=fixture();f.sourceChange=true;await assert.rejects(f.bridge[method](f.input));assert.equal(runs(f).length,0);}
});
test("mutated caller input cannot change captured claim or processing identity",async()=>{
 const f=fixture();f.onCall=()=>{f.input.stripeCustomerId="cus_foreign";f.input.preparation.expected.nativeOrderId=999;};
 // Separate evidence reader stays fixed to the verified original account/customer.
 f.stripeRead=async path=>path==="/v1/account"?{object:"account",id:"acct_synthetic"}:path==="/v1/balance"?{object:"balance",livemode:false}:structuredClone(f.intent);
 f.bridge=createOdooOnlineProcessingBridge(f.rpc,config,f.stripeRead,binding);await f.bridge.process(f.input);
 assert.equal(runs(f)[0].args.context.tngo_processing.stripeCustomerId,"cus_synthetic");assert.equal(runs(f)[0].args.context.active_id,200);
});
test("native secrets, customer, amount, state and return URL must match independent provider evidence",async t=>{
 for(const [name,change] of [
  ["secret",f=>f.result.clientSecret="pi_synthetic_secret_other"],["key",f=>f.result.publishableKey="pk_live_forbidden"],
  ["foreign return",f=>f.result.returnUrl="https://foreign.test/payment/stripe/return"],["extra query",f=>f.result.returnUrl+="&foreign=true"],
  ["customer",f=>f.intent.customer="cus_foreign"],["amount",f=>f.intent.amount=1],["status",f=>f.result.status="succeeded"],
  ["extra field",f=>f.result.private="forbidden"],
 ])await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.bridge.process(f.input));assert.equal(runs(f).length,1);});
});
test("lost native acknowledgement and changed independent proof never repeat provider dispatch",async()=>{
 for(const change of [f=>f.result=new Error("synthetic lost acknowledgement"),f=>{let reads=0;f.drift=intent=>{if(++reads===2)intent.amount=1;};}]){
  const f=fixture();change(f);await assert.rejects(f.bridge.process(f.input));assert.equal(runs(f).length,1);
 }
});

test("isolated processing accepts only the selected copy return host and production remains pinned",async()=>{
 const copy="https://tngo-tv-qa-20261008.odoo.com",f=fixture();
 f.bridge=createOdooOnlineProcessingBridge(f.rpc,config,f.stripeRead,binding,copy);
 await assert.rejects(f.bridge.process(f.input),{code:"NATIVE_CHECKOUT_PROCESSING_UNVERIFIED"});
 f.result.returnUrl=f.result.returnUrl.replace("https://tngo-tv.odoo.com",copy);
 assert.deepEqual(await f.bridge.process(f.input),f.result);
 await assert.rejects(createOdooOnlineProcessingBridge(f.rpc,config,f.stripeRead,binding).process(f.input),{code:"NATIVE_CHECKOUT_PROCESSING_UNVERIFIED"});
 assert.throws(()=>createOdooOnlineProcessingBridge(f.rpc,config,f.stripeRead,binding,"https://foreign.test"));
});
