import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),domain=await load("lib/domain/merchandise.ts",policy),proof=await load("lib/server/merchandise-payment-proof.ts",policy);
const delivery=await load("lib/server/odoo-online-merchandise-delivery.ts",policy),checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy);
const processing=await load("lib/server/odoo-online-merchandise-processing.ts",{...policy,...checkout,...proof}),refund=await load("lib/server/odoo-online-merchandise-refund.ts",{...policy,...processing,...proof});
const credit=await load("lib/server/odoo-online-merchandise-credit.ts",{...policy,...refund,...proof});
const {createMerchandiseCreditNativeSource}=await load("lib/server/merchandise-credit-native-source.ts",{...policy,...refund,...credit});
const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...delivery,...checkout,...processing,...refund,...credit});
const {createMerchandiseStripeRead}=await load("lib/server/stripe-merchandise-read.ts",policy);
const captured=JSON.parse(fs.readFileSync(new URL("./support/merchandise-credit-native-source-records.json",import.meta.url),"utf8"));
const context={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const descriptor={claimActionId:806,applyActionId:807,modelId:91,administratorGroupId:5};
const id=v=>Array.isArray(v)?v[0]:v;
function transport(configuration={onlineCredit:descriptor},send){
 let keys=0;const calls=[];
 const rpc=createOdooMerchandiseJson2({...configuration,getApiKey:async()=>{keys++;return "synthetic-key";},fetch:async(url,options)=>{
  const args=JSON.parse(options.body);calls.push({url,args});
  return send?send(url,args,options):Response.json(args.ids?[Object.fromEntries([["id",args.ids[0]],...args.fields.map(f=>[f,false])])]:[]);
 }});
 return {rpc,calls,keys:()=>keys};
}
test("captured native allocation preview and preparation work through fixed HTTP transports",async()=>{
 const data=structuredClone(captured),providerCalls=[];
 const f=transport({onlineCredit:descriptor,onlineRefund:{claimActionId:804,processActionId:805,modelId:91,administratorGroupId:5},onlineDelivery:{actionId:800,modelId:90,administratorGroupId:5}},(url,args,options)=>{
  assert.equal(options.method,"POST");assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");assert.equal(options.cache,"no-store");
  assert.deepEqual(args.context,context);const path=new URL(url);assert.equal(path.origin,"https://tngo-tv.odoo.com");
  const [, , ,model,method]=path.pathname.split("/");assert.ok(["read","search_read"].includes(method));
  let rows=data.records[model];
  if(method==="read")rows=rows.filter(r=>args.ids.includes(r.id));
  else rows=rows.filter(r=>args.domain.every(([field,op,value])=>op==="="&&id(r[field])===value)).slice(0,args.limit);
  return Response.json(rows.map(r=>Object.fromEntries(["id",...args.fields].map(field=>[field,r[field==="x_tngo_merchandise_test_order"?"tngo_merchandise_test_order":field]]))));
 });
 const stripeRead=createMerchandiseStripeRead({getTestKey:async()=>"sk_test_synthetic",fetch:async(url,options)=>{
  assert.equal(options.method,"GET");assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");assert.equal(options.cache,"no-store");
  const path=new URL(url);assert.equal(path.origin,"https://api.stripe.com");providerCalls.push(path.pathname);assert.ok(Object.hasOwn(data.provider,path.pathname));return Response.json(data.provider[path.pathname]);
 }});
 const source=createMerchandiseCreditNativeSource({rpc:f.rpc,stripeRead,providerId:data.retained.request.expected.providerId,stripeAccountId:data.retained.request.expected.stripeAccountId,lineKeySecret:new Uint8Array(32).fill(7)});
 const preview=await source.preview(data.retained);
 const prepared=await source.prepare(data.retained,{sourceFingerprint:preview.sourceFingerprint,date:"2026-10-08",lines:[{lineKey:preview.lines[0].lineKey,quantity:0.4,unitPriceMinor:2500}],reviewed:true});
 assert.equal(preview.refundAmountMinor,1000);assert.equal(prepared.requiresDraftReview,true);
 assert.deepEqual(await credit.validateNativeCreditRequest(prepared.request),prepared.request);
 assert.ok(f.calls.length>40);assert.ok(providerCalls.length>=10);
 assert.doesNotMatch(JSON.stringify(preview),/nativeOrderId|invoiceId|paymentId|client_secret|pi_synthetic/);
});
test("private accounting reads require a configured credit action before credential access",async t=>{
 for(const configuration of [{},{onlineRefund:{claimActionId:804,processActionId:805,modelId:91,administratorGroupId:5}}])await t.test(Object.keys(configuration).join()||"closed",async()=>{
  const f=transport(configuration);
  for(const [model,fields] of [["account.move.line",["balance"]],["account.account",["account_type"]],["account.partial.reconcile",["amount"]],["sale.order",["x_tngo_refund_claims"]],["sale.order",["x_tngo_credit_claims"]],["account.payment",["invoice_ids"]],["account.payment",["destination_account_id"]]])
   await assert.rejects(f.rpc(model,"read",{ids:[11],fields,context}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
  assert.equal(f.keys(),0);
 });
});
test("credit recovery lookup pins one original invoice and exact operation reference",async()=>{
 const f=transport(),args={domain:[["company_id","=",1],["reversed_entry_id","=",11],["ref","=","tngo:merchandise:credit:merch_"+"a".repeat(64)+":"+"b".repeat(64)]],fields:["id"],limit:2,order:"id asc",context};
 assert.deepEqual(await f.rpc("account.move","search_read",args),[]);
 for(const edit of [a=>a.limit=101,a=>a.domain[0][2]=3,a=>a.domain[1][2]=0,a=>a.domain.pop(),a=>a.domain[2][2]="arbitrary",a=>a.order="id desc",a=>a.domain[1][1]="in"]){
  const changed=structuredClone(args);edit(changed);await assert.rejects(f.rpc("account.move","search_read",changed),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 }
 const closed=transport({});await assert.rejects(closed.rpc("account.move","search_read",args),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});assert.equal(closed.keys(),0);assert.equal(f.keys(),1);
 for(const model of ["account.move.line","account.account","account.partial.reconcile"])await assert.rejects(f.rpc(model,"search_read",args),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 for(const field of ["partner_bank_id","secret","tax_totals"])await assert.rejects(f.rpc("account.move","read",{ids:[11],fields:[field],context}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 assert.equal(f.keys(),1);
});
test("larger receipt budget applies only to private credit receipts and remains bounded",async()=>{
 const f=transport({onlineCredit:descriptor},(_url,args)=>Response.json([{id:11,[args.fields[0]]:"x".repeat(300000)}]));
 await f.rpc("sale.order","read",{ids:[11],fields:["x_tngo_credit_claims"],context});
 await assert.rejects(f.rpc("sale.order","read",{ids:[11],fields:["client_order_ref"],context}),{code:"ODOO_MERCHANDISE_RESPONSE_INVALID"});
 const over=transport({onlineCredit:descriptor},()=>Response.json([{id:11,x_tngo_credit_claims:"x".repeat(2*1024*1024)}]));
 await assert.rejects(over.rpc("sale.order","read",{ids:[11],fields:["x_tngo_credit_claims"],context}),{code:"ODOO_MERCHANDISE_RESPONSE_INVALID"});
});
