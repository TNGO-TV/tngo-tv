import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),domain=await load("lib/domain/merchandise.ts",policy);
const checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy),delivery=await load("lib/server/odoo-online-merchandise-delivery.ts",policy),proof=await load("lib/server/merchandise-payment-proof.ts",policy);
const processing=await load("lib/server/odoo-online-merchandise-processing.ts",{...policy,...checkout,...proof});
const completion=await load("lib/server/odoo-online-merchandise-completion.ts",{...policy,...checkout,...processing,...proof});
const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...checkout,...delivery,...processing,...completion});
const digest=v=>createHash("sha256").update(typeof v==="string"?v:JSON.stringify(v)).digest("hex");
const code=fs.readFileSync("integrations/odoo/online/tngo_merchandise_completion_online/actions/record_checkout.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
const config={actionId:804,modelId:91,administratorGroupId:5},binding={stripeAccountId:"acct_synthetic",publishableKey:"pk_test_synthetic"};
function fixture(){
 const revision="2026-10-08T00:00:00.000Z",reference="tngo:merchandise:merch_"+"a".repeat(64);
 const orderSnapshot=[200,1,1,101,102,reference,"draft","USD",5000,400,5400,revision,[[201,200,11,2,2500,5000,400,5400,false]]];
 const addressSnapshot=[102,1,101,true,"Fixture","12 Test Way","","Test","10001",1,9,revision];
 const expected={nativeOrderId:200,partnerId:101,shippingPartnerId:102,providerId:55,paymentMethodId:44,totalMinor:5400,orderRevision:revision,addressRevision:revision,orderFingerprint:digest(orderSnapshot),addressFingerprint:digest(addressSnapshot),deliveryConfirmation:null,currency:"USD",companyId:1,websiteId:1,operationKey:reference.replace("merchandise:","merchandise:checkout:"),mode:"test"};
 const preparation={expected,requestSha256:digest(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))),orderSnapshot,addressSnapshot};
 const f={input:{preparation,transactionId:701,stripeAccountId:"acct_synthetic",stripeCustomerId:"cus_synthetic"},calls:[],stripeCalls:[],keys:0,onCall:null,onStripe:null,sourceChange:false};
 f.result={nativeOrderId:200,transactionId:701,paymentIntentId:"pi_synthetic",status:"succeeded",recorded:true,nativeState:"draft",mode:"test"};
 f.intent={object:"payment_intent",id:"pi_synthetic",livemode:false,customer:"cus_synthetic",currency:"usd",amount:5400,amount_received:5400,status:"succeeded",latest_charge:"ch_synthetic",description:expected.operationKey,payment_method:"pm_synthetic",client_secret:"pi_synthetic_secret_ignored"};
 f.charge={object:"charge",id:"ch_synthetic",livemode:false,customer:"cus_synthetic",payment_intent:"pi_synthetic",currency:"usd",amount:5400,paid:true,captured:true,status:"succeeded",amount_refunded:0,disputed:false};
 f.stripeRead=async path=>{f.stripeCalls.push(path);await f.onStripe?.(path);if(path==="/v1/account")return {object:"account",id:f.account??"acct_synthetic"};if(path==="/v1/balance")return {object:"balance",livemode:f.live??false};return structuredClone(path.includes("/charges/")?f.charge:f.intent);};
 f.rpc=createOdooMerchandiseJson2({onlineCompletion:config,getApiKey:async()=>{f.keys++;return "synthetic-key-only";},fetch:async(url,options)=>{
  const model=url.split("/").at(-2),method=url.split("/").at(-1),args=JSON.parse(options.body);f.calls.push({model,method,args});await f.onCall?.(model,method,args);
  if(method==="run"){if(f.result instanceof Error)throw f.result;return Response.json(f.result);}
  if(model==="ir.model.data"){const group=args.domain[0][2]==="base";return Response.json([{id:group?2:1,res_id:group?5:804,model:group?"res.groups":"ir.actions.server"}]);}
  const row=model==="ir.actions.server"?{id:804,model_id:[91,"Order"],state:"code",group_ids:[5],code:code+(f.sourceChange?"\n# changed":""),website_published:false,binding_model_id:false,write_date:"2026-10-08 00:00:00"}:{id:91,model:"sale.order"};
  return Response.json([Object.fromEntries(["id",...args.fields].map(field=>[field,row[field]]))]);
 }});
 f.record=completion.createOdooOnlineCompletionBridge(f.rpc,config,f.stripeRead,binding);return f;
}
const runs=f=>f.calls.filter(c=>c.method==="run");
test("closed completion contract uses independent paid charge proof and returns native pending honestly",async()=>{
 assert.equal(digest(code),completion.ONLINE_COMPLETION_SOURCE_SHA256);
 const f=fixture();assert.deepEqual(await f.record(f.input,"pi_synthetic"),f.result);
 assert.equal(runs(f).length,1);assert.equal(runs(f)[0].args.context.tngo_recording.paymentMethodId,"pm_synthetic");
 assert.equal(f.result.nativeState,"draft");assert.equal(f.result.recorded,true);
 assert.ok(f.stripeCalls.includes("/v1/charges/ch_synthetic"));assert.equal(JSON.stringify(runs(f)[0].args).includes("secret"),false);
});
test("processing event records pending without claiming a paid charge",async()=>{
 const f=fixture();Object.assign(f.intent,{status:"processing",amount_received:0,latest_charge:null});f.result.status="processing";
 assert.equal((await f.record(f.input,"pi_synthetic")).status,"processing");assert.equal(f.stripeCalls.some(p=>p.includes("/charges/")),false);
});
test("uncaptured, disputed, refunded, partial or foreign evidence never records native success",async t=>{
 for(const [name,change] of [["uncaptured",f=>f.charge.captured=false],["dispute",f=>f.charge.disputed=true],
  ["refund",f=>f.charge.amount_refunded=100],["partial",f=>f.intent.amount_received=1],
  ["foreign customer",f=>f.intent.customer="cus_foreign"],["wrong account",f=>f.account="acct_foreign"],
  ["no payment method",f=>f.intent.payment_method=null],["live",f=>f.live=true],["unconfirmed",f=>f.intent.status="requires_payment_method"]]){
  await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.record(f.input,"pi_synthetic"));assert.equal(runs(f).length,0);});
 }
});
test("fresh independent snapshot changes block native recording",async()=>{
 const f=fixture();let count=0;f.onStripe=path=>{if(path.includes("payment_intents")&&++count===4)f.intent.payment_method="pm_changed";};
 await assert.rejects(f.record(f.input,"pi_synthetic"));assert.equal(runs(f).length,0);
});
test("source identity and configured binding are required before action execution",async()=>{
 const f=fixture();f.sourceChange=true;await assert.rejects(f.record(f.input,"pi_synthetic"));assert.equal(runs(f).length,0);
 const g=fixture();g.input.stripeAccountId="acct_foreign";await assert.rejects(g.record(g.input,"pi_synthetic"));assert.equal(g.keys,0);
});
test("current immutable request survives caller mutation during proof reads",async()=>{
 const f=fixture();f.onStripe=()=>{f.input.transactionId=999;f.input.preparation.expected.nativeOrderId=999;};
 await f.record(f.input,"pi_synthetic");const ctx=runs(f)[0].args.context;assert.equal(ctx.active_id,200);assert.equal(ctx.tngo_processing.transactionId,701);
});
test("ambiguous native reply is not retried and secrets cannot enter recording DTO",async()=>{
 for(const value of [new Error("synthetic lost reply"),{...fixture().result,clientSecret:"forbidden"},{...fixture().result,nativeOrderId:999}]){
  const f=fixture();f.result=value;await assert.rejects(f.record(f.input,"pi_synthetic"));assert.equal(runs(f).length,1);
 }
});


test("completion rejects the integrated verifier's returned dispute flag before native recording",async()=>{
 const variant=await load("lib/server/odoo-online-merchandise-completion.ts",{...policy,...checkout,...processing,...proof,verifyMerchandiseStripePayment:async()=>({disputed:true})});
 const f=fixture(),record=variant.createOdooOnlineCompletionBridge(f.rpc,config,f.stripeRead,binding);
 await assert.rejects(record(f.input,"pi_synthetic"),error=>error.code==="NATIVE_CHECKOUT_RECORDING_UNVERIFIED");assert.equal(runs(f).length,0);
});
