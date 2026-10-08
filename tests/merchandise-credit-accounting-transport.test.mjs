import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),domain=await load("lib/domain/merchandise.ts",policy),proof=await load("lib/server/merchandise-payment-proof.ts",policy);
const delivery=await load("lib/server/odoo-online-merchandise-delivery.ts",policy),checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy);
const processing=await load("lib/server/odoo-online-merchandise-processing.ts",{...policy,...checkout,...proof}),refund=await load("lib/server/odoo-online-merchandise-refund.ts",{...policy,...processing,...proof});
const credit=await load("lib/server/odoo-online-merchandise-credit.ts",{...policy,...refund,...proof});
const {createMerchandiseCreditAccountingSource}=await load("lib/server/merchandise-credit-accounting-source.ts",{...policy,...credit});
const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...delivery,...checkout,...processing,...refund,...credit});
const {createMerchandiseStripeRead}=await load("lib/server/stripe-merchandise-read.ts",policy);
const captured=JSON.parse(fs.readFileSync(new URL("./support/merchandise-credit-accounting-source-records.json",import.meta.url),"utf8"));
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
test("captured applied credits verify through fixed native and provider HTTP readers",async()=>{
 const data=structuredClone(captured),providerCalls=[];
 const f=transport({onlineCredit:descriptor,onlineDelivery:{actionId:800,modelId:90,administratorGroupId:5}},(url,args,options)=>{
  assert.equal(options.method,"POST");assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");
  const u=new URL(url);assert.equal(u.origin,"https://tngo-tv.odoo.com");const model=u.pathname.split("/").at(-2),method=u.pathname.split("/").at(-1);assert.ok(["read","search_read"].includes(method));assert.deepEqual(args.context,context);
  let rows=data.records[model];rows=method==="read"?rows.filter(r=>args.ids.includes(r.id)):rows.filter(r=>args.domain.every(([field,op,value])=>op==="="&&id(r[field])===value)).slice(0,args.limit);
  return Response.json(rows.map(r=>Object.fromEntries(["id",...args.fields].map(field=>[field,r[field==="x_tngo_merchandise_test_order"?"tngo_merchandise_test_order":field]]))));
 });
 const stripeRead=createMerchandiseStripeRead({getTestKey:async()=>"sk_test_synthetic",fetch:async(url,options)=>{
  const u=new URL(url),path=u.pathname+u.search;assert.equal(u.origin,"https://api.stripe.com");assert.equal(options.method,"GET");assert.equal(options.redirect,"error");providerCalls.push(path);assert.ok(Object.hasOwn(data.provider,path));return Response.json(data.provider[path]);
 }});
 const e=data.input.request.refund.expected,source=createMerchandiseCreditAccountingSource({rpc:f.rpc,stripeRead,providerId:e.providerId,stripeAccountId:e.stripeAccountId}),proof=await source.verify(data.input);
 assert.equal(proof.totalMinor,2000);assert.equal(proof.bindings.length,2);assert.ok(f.calls.some(v=>v.url.endsWith("/account.full.reconcile/read")));assert.ok(providerCalls.includes("/v1/refunds?charge=ch_synthetic&limit=21"));
});
test("accounting searches expose only exact identities with a bounded credit-only history",async()=>{
 const f=transport(),searches=[
 ["payment.transaction",[["company_id","=",1],["source_transaction_id","=",701],["operation","=","refund"]]],
 ["account.move",[["company_id","=",1],["reversed_entry_id","=",901],["move_type","=","out_refund"]]]
 ];
 for(const [model,domain] of searches){
  const args={domain,fields:["id"],limit:21,order:"id asc",context};await f.rpc(model,"search_read",args);
  for(const edit of [a=>a.fields=["amount_total"],a=>a.domain.pop(),a=>a.domain[0][2]=3,a=>a.limit=20,a=>a.order="id desc"]){
   const changed=structuredClone(args);edit(changed);await assert.rejects(f.rpc(model,"search_read",changed),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
  }
  const closed=transport({onlineRefund:{claimActionId:804,processActionId:805,modelId:91,administratorGroupId:5}});
  await assert.rejects(closed.rpc(model,"search_read",args),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});assert.equal(closed.keys(),0);
 }
 await assert.rejects(f.rpc("account.move","search_read",{domain:searches[1][1],fields:["id"],limit:2,order:"id asc",context}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 assert.equal(f.keys(),2);
 const closed=transport({});await assert.rejects(closed.rpc("account.full.reconcile","read",{ids:[1],fields:["reconciled_line_ids"],context}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});assert.equal(closed.keys(),0);
 await f.rpc("account.full.reconcile","read",{ids:[1],fields:["reconciled_line_ids","partial_reconcile_ids"],context});
});
