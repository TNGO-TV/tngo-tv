import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),domain=await load("lib/domain/merchandise.ts",policy),proof=await load("lib/server/merchandise-payment-proof.ts",policy);
const checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy),processing=await load("lib/server/odoo-online-merchandise-processing.ts",{...policy,...checkout,...proof});
const refund=await load("lib/server/odoo-online-merchandise-refund.ts",{...policy,...processing,...proof});
const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...checkout,...processing,...refund});
const digest=v=>createHash("sha256").update(typeof v==="string"?v:JSON.stringify(v)).digest("hex");
const codes=Object.fromEntries(["claim","process"].map(k=>[k,fs.readFileSync("integrations/odoo/online/tngo_merchandise_refund_online/actions/"+k+"_refund.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim()]));
const descriptor={claimActionId:804,processActionId:805,modelId:91,administratorGroupId:5},binding={stripeAccountId:"acct_synthetic"};
function fixture(){
 const reference="tngo:merchandise:checkout:merch_"+"a".repeat(64);
 const expected={nativeOrderId:200,partnerId:101,transactionId:701,invoiceId:801,providerId:55,paymentIntentId:"pi_synthetic",chargeId:"ch_synthetic",stripeAccountId:"acct_synthetic",stripeCustomerId:"cus_synthetic",amountMinor:1000,parentAmountMinor:5000,parentReference:reference,priorRefunds:[],currency:"USD",companyId:1,websiteId:1,operationKey:reference.replace(":checkout:",":refund:")+":"+"b".repeat(64),mode:"test"};
 const input={expected,requestSha256:digest(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b))))};
 const f={input,calls:[],reads:[],keys:0,mutateSource:false,onCall:null};
 const base={nativeOrderId:200,parentTransactionId:701,refundTransactionId:702,invoiceId:801,requestSha256:input.requestSha256,mode:"test"};
 f.claim={...base,claimed:true};f.result={...base,refundId:"re_synthetic",status:"succeeded",nativeState:"draft"};
 f.pi={object:"payment_intent",id:"pi_synthetic",livemode:false,customer:"cus_synthetic",currency:"usd",amount:5000,amount_received:5000,status:"succeeded",description:reference,latest_charge:"ch_synthetic"};
 f.charge={object:"charge",id:"ch_synthetic",livemode:false,customer:"cus_synthetic",payment_intent:"pi_synthetic",currency:"usd",amount:5000,paid:true,captured:true,status:"succeeded",disputed:false,amount_refunded:1000};
 f.providerRefund={object:"refund",id:"re_synthetic",charge:"ch_synthetic",payment_intent:"pi_synthetic",amount:1000,currency:"usd",status:"succeeded",metadata:{tngo_request_sha256:input.requestSha256}};
 f.read=async path=>{f.reads.push(path);if(path==="/v1/account")return {object:"account",id:f.account??"acct_synthetic"};if(path==="/v1/balance")return {object:"balance",livemode:f.live??false};return structuredClone(path.includes("/payment_intents/")?f.pi:path.includes("/charges/")?f.charge:f.providerRefund);};
 f.rpc=createOdooMerchandiseJson2({onlineRefund:descriptor,getApiKey:async()=>{f.keys++;return "synthetic-key";},fetch:async(url,options)=>{
  const model=url.split("/").at(-2),method=url.split("/").at(-1),args=JSON.parse(options.body);f.calls.push({model,method,args});await f.onCall?.(model,method,args);
  if(method==="run"){if(f.error)throw f.error;return Response.json(args.ids[0]===804?f.claim:f.result);}
  if(model==="ir.model.data"){const group=args.domain[0][2]==="base",claim=args.domain[1][2]==="claim_test_refund";return Response.json([{id:group?2:1,res_id:group?5:claim?804:805,model:group?"res.groups":"ir.actions.server"}]);}
  const aid=args.ids[0],row=model==="ir.actions.server"?{id:aid,model_id:[91,"Order"],state:"code",group_ids:[5],code:codes[aid===804?"claim":"process"]+(f.mutateSource?"\n# drift":""),website_published:false,binding_model_id:false,write_date:"2026-10-08 00:00:00"}:{id:91,model:"sale.order"};
  return Response.json([Object.fromEntries(["id",...args.fields].map(k=>[k,row[k]]))]);
 }});
 f.bridge=refund.createOdooOnlineRefundBridge(f.rpc,descriptor,f.read,binding);return f;
}
const runs=f=>f.calls.filter(c=>c.method==="run");
test("frozen native sources and closed JSON2 claim/process match exact refund contract",async()=>{
 for(const kind of ["claim","process"])assert.equal(digest(codes[kind]),refund.ONLINE_REFUND_SOURCE_SHA256[kind]);
 const f=fixture();assert.deepEqual(await f.bridge.claim(f.input),f.claim);assert.equal(f.reads.length,0);
 assert.deepEqual(await f.bridge.process(f.input,702),f.result);assert.deepEqual(runs(f).map(c=>c.args.ids[0]),[804,805]);
 assert.deepEqual(runs(f)[1].args.context.tngo_refund,f.input);
 assert.ok(f.reads.includes("/v1/refunds/re_synthetic"));
});
test("invalid request fingerprint, scope, amount, history and extra fields fail before credentials",async t=>{
 for(const [name,mutate] of [["fingerprint",f=>f.input.requestSha256="0".repeat(64)],["company",f=>f.input.expected.companyId=3],["boolean",f=>f.input.expected.invoiceId=true],["over-refund",f=>f.input.expected.amountMinor=5001],["prior duplicate",f=>f.input.expected.priorRefunds=[[1,"re_prior",1],[1,"re_prior",1]]],["extra",f=>f.input.extra=true]])await t.test(name,async()=>{const f=fixture();mutate(f);await assert.rejects(f.bridge.claim(f.input));assert.equal(f.keys,0);});
});
test("fixed account binding and native source drift reject before mutation",async()=>{
 for(const mutate of [f=>f.mutateSource=true,f=>f.account="acct_foreign",f=>f.live=true,f=>f.charge.disputed=true,f=>f.charge.captured=false,f=>f.charge.amount_refunded=2000,f=>f.pi.customer="cus_foreign"]){const f=fixture();mutate(f);await assert.rejects(f.bridge.process(f.input,702));assert.equal(runs(f).length,0);}
 const f=fixture();assert.throws(()=>refund.createOdooOnlineRefundBridge(f.rpc,descriptor,f.read,{stripeAccountId:"invalid"}));
});
test("native action response and provider refund substitution cannot verify",async t=>{
 for(const [name,mutate] of [["native invoice",f=>f.result.invoiceId=900],["parent as refund",f=>f.result.refundTransactionId=701],["foreign refund child",f=>f.result.refundTransactionId=999],["extra result",f=>f.result.clientSecret="secret"],["foreign charge",f=>f.providerRefund.charge="ch_other"],["amount",f=>f.providerRefund.amount=1],["fingerprint",f=>f.providerRefund.metadata={}],["status",f=>f.providerRefund.status="failed"]])await t.test(name,async()=>{const f=fixture();mutate(f);await assert.rejects(f.bridge.process(f.input,702));assert.equal(runs(f).length,1);});
});
test("uncertain native acknowledgement never triggers an automatic second run",async()=>{const f=fixture();f.error=new Error("lost reply");await assert.rejects(f.bridge.process(f.input,702));assert.equal(runs(f).length,1);});
test("caller mutation cannot rewrite captured reviewed request",async()=>{const f=fixture();f.onCall=()=>{f.input.expected.amountMinor=1;f.input.expected.invoiceId=900;};await f.bridge.process(f.input,702);assert.equal(runs(f)[0].args.context.tngo_refund.expected.amountMinor,1000);assert.equal(runs(f)[0].args.context.tngo_refund.expected.invoiceId,801);});
test("unconfigured actions and direct native refund APIs stay outside the JSON2 allowlist",async()=>{
 const f=fixture();const ctx={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
 await assert.rejects(f.rpc("payment.transaction","action_refund",{ids:[701],context:ctx}));
 await assert.rejects(f.rpc("ir.actions.server","run",{ids:[806],context:{...ctx,active_model:"sale.order",active_id:200,active_ids:[200],tngo_refund:f.input}}));
 assert.equal(f.keys,0);
 assert.throws(()=>createOdooMerchandiseJson2({getApiKey:async()=>"x",onlineRefund:descriptor,onlineCheckout:{actionId:804,modelId:91,administratorGroupId:5}}));
});

test("processing requires the committed claim child identifier before reading credentials",async()=>{const f=fixture();for(const id of [undefined,true,701,0])await assert.rejects(f.bridge.process(f.input,id));assert.equal(f.keys,0);});
