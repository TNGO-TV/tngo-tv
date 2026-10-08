import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),domain=await load("lib/domain/merchandise.ts",policy),proof=await load("lib/server/merchandise-payment-proof.ts",policy);
const checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy),processing=await load("lib/server/odoo-online-merchandise-processing.ts",{...policy,...checkout,...proof}),refund=await load("lib/server/odoo-online-merchandise-refund.ts",{...policy,...processing,...proof});
const credit=await load("lib/server/odoo-online-merchandise-credit.ts",{...policy,...refund,...proof});
const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...checkout,...processing,...refund,...credit});
const digest=v=>createHash("sha256").update(typeof v==="string"?v:JSON.stringify(v)).digest("hex");
const canonical=v=>Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)));
const codes=Object.fromEntries(["claim","apply"].map(k=>[k,fs.readFileSync("integrations/odoo/online/tngo_merchandise_credit_online/actions/"+k+"_credit.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim()]));
const descriptor={claimActionId:806,applyActionId:807,modelId:91,administratorGroupId:5},binding={stripeAccountId:"acct_synthetic"};
function fixture(){
 const reference="tngo:merchandise:checkout:merch_"+"a".repeat(64);
 const re={nativeOrderId:200,partnerId:101,transactionId:701,invoiceId:801,providerId:55,paymentIntentId:"pi_synthetic",chargeId:"ch_synthetic",stripeAccountId:"acct_synthetic",stripeCustomerId:"cus_synthetic",amountMinor:1000,parentAmountMinor:5000,parentReference:reference,priorRefunds:[],currency:"USD",companyId:1,websiteId:1,operationKey:reference.replace(":checkout:",":refund:")+":"+"b".repeat(64),mode:"test"};
 const refundInput={expected:re,requestSha256:digest(canonical(re))};
 const expected={refundTransactionId:702,refundId:"re_synthetic",paymentId:900,date:"2026-10-08",lines:[[1001,0.4,2500]]};
 const input={refund:refundInput,expected,requestSha256:digest(canonical({...expected,refundRequestSha256:refundInput.requestSha256}))};
 const snapshot=[901,1,101,"USD","out_refund",801,90,"2026-10-08","2026-10-08",re.operationKey.replace(":refund:",":credit:"),1000,0,1000,[[990,11,77,"Synthetic credit",0.4,2500,0,[],[201],1000,1000]],[[990,"product",77,101,"USD",1000,1000,null,null],[991,"payment_term",78,101,"USD",-1000,-1000,null,null]]];
 const f={input,calls:[],reads:[],keys:0,mutateSource:false,onCall:null,review:{creditId:901,snapshot}};
 const base={nativeOrderId:200,invoiceId:801,refundTransactionId:702,refundId:"re_synthetic",paymentId:900,creditId:901,requestSha256:input.requestSha256,mode:"test"};
 f.claim={...base,reviewedSnapshot:snapshot,requiresReview:true};f.result={...base,applied:true};
 f.pi={object:"payment_intent",id:"pi_synthetic",livemode:false,customer:"cus_synthetic",currency:"usd",amount:5000,amount_received:5000,status:"succeeded",description:reference,latest_charge:"ch_synthetic"};
 f.charge={object:"charge",id:"ch_synthetic",livemode:false,customer:"cus_synthetic",payment_intent:"pi_synthetic",currency:"usd",amount:5000,paid:true,captured:true,status:"succeeded",disputed:false,amount_refunded:1000};
 f.providerRefund={object:"refund",id:"re_synthetic",charge:"ch_synthetic",payment_intent:"pi_synthetic",amount:1000,currency:"usd",status:"succeeded",metadata:{tngo_request_sha256:refundInput.requestSha256}};
 f.read=async path=>{f.reads.push(path);if(path==="/v1/account")return {object:"account",id:f.account??"acct_synthetic"};if(path==="/v1/balance")return {object:"balance",livemode:f.live??false};return structuredClone(path.includes("/payment_intents/")?f.pi:path.includes("/charges/")?f.charge:f.providerRefund);};
 f.rpc=createOdooMerchandiseJson2({onlineCredit:descriptor,getApiKey:async()=>{f.keys++;return "synthetic-key";},fetch:async(url,options)=>{
  const model=url.split("/").at(-2),method=url.split("/").at(-1),args=JSON.parse(options.body);f.calls.push({model,method,args});await f.onCall?.(model,method,args);
  if(method==="run"){if(f.error)throw f.error;return Response.json(args.ids[0]===806?f.claim:f.result);}
  if(model==="ir.model.data"){const group=args.domain[0][2]==="base",claim=args.domain[1][2]==="claim_test_credit";return Response.json([{id:group?2:1,res_id:group?5:claim?806:807,model:group?"res.groups":"ir.actions.server"}]);}
  const aid=args.ids[0],row=model==="ir.actions.server"?{id:aid,model_id:[91,"Order"],state:"code",group_ids:[5],code:codes[aid===806?"claim":"apply"]+(f.mutateSource?"\n# drift":""),website_published:false,binding_model_id:false,write_date:"2026-10-08 00:00:00"}:{id:91,model:"sale.order"};
  return Response.json([Object.fromEntries(["id",...args.fields].map(k=>[k,row[k]]))]);
 }});
 f.bridge=credit.createOdooOnlineCreditBridge(f.rpc,descriptor,f.read,binding);return f;
}
const runs=f=>f.calls.filter(c=>c.method==="run");
test("frozen private credit actions compose through closed JSON2 with an explicit draft review",async()=>{
 for(const kind of ["claim","apply"])assert.equal(digest(codes[kind]),credit.ONLINE_CREDIT_SOURCE_SHA256[kind]);
 const f=fixture();assert.deepEqual(await f.bridge.claim(f.input),f.claim);assert.equal(runs(f).length,1);
 assert.deepEqual(await f.bridge.apply(f.input,f.review),f.result);assert.deepEqual(runs(f).map(c=>c.args.ids[0]),[806,807]);
 assert.deepEqual(runs(f)[1].args.context.tngo_credit_review,f.review);
});
test("missing or changed explicit review fails before native credentials",async t=>{
 for(const [name,review] of [["missing",undefined],["original invoice",{creditId:801,snapshot:[]}],["wrong total",{creditId:901,snapshot:fixture().review.snapshot.map((v,i)=>i===12?1:v)}],["wrong partner",{creditId:901,snapshot:fixture().review.snapshot.map((v,i)=>i===2?999:v)}]])await t.test(name,async()=>{const f=fixture();await assert.rejects(f.bridge.apply(f.input,review));assert.equal(f.keys,0);});
});
test("changed credit fingerprint, source lines, quantities and payment identity reject before credentials",async t=>{
 for(const [name,mutate] of [["fingerprint",f=>f.input.requestSha256="0".repeat(64)],["payment",f=>f.input.expected.paymentId=true],["negative quantity",f=>f.input.expected.lines[0][1]=-1],["duplicate source",f=>f.input.expected.lines.push(f.input.expected.lines[0])],["extra",f=>f.input.expected.arbitrary=true]])await t.test(name,async()=>{const f=fixture();mutate(f);await assert.rejects(f.bridge.claim(f.input));assert.equal(f.keys,0);});
});
test("source or current provider proof changes block both credit actions",async()=>{
 for(const kind of ["claim","apply"])for(const mutate of [f=>f.mutateSource=true,f=>f.account="acct_other",f=>f.live=true,f=>f.providerRefund.status="failed",f=>f.providerRefund.metadata={},f=>f.charge.disputed=true,f=>f.charge.amount_refunded=0]){const f=fixture();mutate(f);await assert.rejects(kind==="claim"?f.bridge.claim(f.input):f.bridge.apply(f.input,f.review));assert.equal(runs(f).length,0);}
});
test("returned invoice, refund, payment or credit cannot be substituted",async t=>{
 for(const [name,mutate] of [["invoice",f=>f.result.invoiceId=999],["refund",f=>f.result.refundTransactionId=703],["provider refund",f=>f.result.refundId="re_other"],["payment",f=>f.result.paymentId=999],["credit",f=>f.result.creditId=999],["extra",f=>f.result.extra=true]])await t.test(name,async()=>{const f=fixture();mutate(f);await assert.rejects(f.bridge.apply(f.input,f.review));assert.equal(runs(f).length,1);});
});
test("caller mutation cannot rewrite captured review and request",async()=>{const f=fixture();f.onCall=()=>{f.input.expected.paymentId=999;f.review.snapshot[12]=1;};await f.bridge.apply(f.input,f.review);assert.equal(runs(f)[0].args.context.tngo_credit.expected.paymentId,900);assert.equal(runs(f)[0].args.context.tngo_credit_review.snapshot[12],1000);});
test("lost native acknowledgement is surfaced without automatic retry",async()=>{const f=fixture();f.error=new Error("lost ack");await assert.rejects(f.bridge.apply(f.input,f.review));assert.equal(runs(f).length,1);});
test("direct reversal, post and reconcile APIs remain unexposed",async()=>{
 const f=fixture(),context={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
 for(const method of ["_reverse_moves","action_post","js_assign_outstanding_line"])await assert.rejects(f.rpc("account.move",method,{ids:[801],context}));assert.equal(f.keys,0);
 assert.throws(()=>createOdooMerchandiseJson2({getApiKey:async()=>"x",onlineCredit:descriptor,onlineRefund:{claimActionId:806,processActionId:805,modelId:91,administratorGroupId:5}}));
});

test("unbalanced accounting lines fail review before credentials",async()=>{const f=fixture();f.review.snapshot[14][0][5]=999;await assert.rejects(f.bridge.apply(f.input,f.review));assert.equal(f.keys,0);});
