import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),domain=await load("lib/domain/merchandise.ts",policy),proof=await load("lib/server/merchandise-payment-proof.ts",policy);
const checkout=await load("lib/server/odoo-online-merchandise-checkout.ts",policy),processing=await load("lib/server/odoo-online-merchandise-processing.ts",{...policy,...checkout,...proof});
const refund=await load("lib/server/odoo-online-merchandise-refund.ts",{...policy,...processing,...proof});
const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...checkout,...processing,...refund});
const {createMerchandiseStripeRead}=await load("lib/server/stripe-merchandise-read.ts",policy);
const context={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
function native(configured=true){
 let keys=0;const calls=[];
 const rpc=createOdooMerchandiseJson2({...(configured?{onlineRefund:{claimActionId:804,processActionId:805,modelId:91,administratorGroupId:5}}:{}),getApiKey:async()=>{keys++;return "synthetic-key";},fetch:async(url,options)=>{
  const args=JSON.parse(options.body);calls.push({url,args});return Response.json(args.ids?[Object.fromEntries([["id",args.ids[0]],...args.fields.map(f=>[f,false])])]:[]);
 }});
 return {rpc,calls,keys:()=>keys};
}
test("refund source reads exact additional native fields and requires configured private checkout receipt",async()=>{
 const f=native();
 for(const [model,fields] of [["sale.order",["partner_invoice_id","pricelist_id","transaction_ids","x_tngo_checkout_processing"]],["payment.transaction",["invoice_ids","payment_id","is_post_processed","is_live"]],["payment.provider",["is_live","stripe_publishable_key"]]]){
  await f.rpc(model,"read",{ids:[11],fields,context});
  assert.deepEqual(f.calls.at(-1).args.fields,fields);
 }
 const closed=native(false);
 await assert.rejects(closed.rpc("sale.order","read",{ids:[11],fields:["x_tngo_checkout_processing"],context}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 assert.equal(closed.keys(),0);
 for(const [model,field] of [["payment.provider","stripe_secret_key"],["sale.order","x_unrelated"],["payment.transaction","token_id"]])await assert.rejects(f.rpc(model,"read",{ids:[11],fields:[field],context}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 assert.equal(f.keys(),3);
});
test("refund history search is complete for one exact native parent and fixed company",async()=>{
 const f=native(),args={domain:[["company_id","=",1],["source_transaction_id","=",701],["operation","=","refund"]],fields:["partner_id","state","provider_reference","source_transaction_id"],limit:101,order:"id asc",context};
 assert.deepEqual(await f.rpc("payment.transaction","search_read",args),[]);
 for(const domain of [[["company_id","=",3],["source_transaction_id","=",701],["operation","=","refund"]],[["company_id","=",1],["operation","=","refund"]],[["company_id","=",1],["source_transaction_id","in",[701,702]],["operation","=","refund"]],[["company_id","=",1],["source_transaction_id","=",701],["operation","=","online_direct"]]])
  await assert.rejects(f.rpc("payment.transaction","search_read",{...args,domain}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 await assert.rejects(f.rpc("payment.transaction","search_read",{...args,limit:20}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 assert.equal(f.keys(),1);
});
test("refund list transport permits only bounded exact charge query and GET",async()=>{
 let keys=0;const calls=[];
 const read=createMerchandiseStripeRead({getTestKey:async()=>{keys++;return "sk_test_synthetic";},fetch:async(url,options)=>{calls.push({url,options});return Response.json({object:"list",data:[],has_more:false});}});
 assert.deepEqual(await read("/v1/refunds?charge=ch_synthetic&limit=21"),{object:"list",data:[],has_more:false});
 assert.equal(calls[0].url,"https://api.stripe.com/v1/refunds?charge=ch_synthetic&limit=21");assert.equal(calls[0].options.method,"GET");assert.equal(calls[0].options.redirect,"error");assert.equal(calls[0].options.credentials,"omit");
 for(const path of ["/v1/refunds","/v1/refunds?charge=ch_x","/v1/refunds?charge=ch_x&limit=100","/v1/refunds?limit=21&charge=ch_x","/v1/refunds?charge=ch_x&limit=21&starting_after=re_y","/v1/refunds?charge=ch_x&charge=ch_y&limit=21","/v1/refunds?charge=ch_x%26foo&limit=21","/v1/refunds?charge=ch_x&limit=21#x","/v1/refunds?payment_intent=pi_x&limit=21"])
  await assert.rejects(read(path),{code:"MERCHANDISE_STRIPE_PATH_INVALID"});
 assert.equal(keys,1);assert.equal(calls.length,1);
});

test("prior-refund accounting reads only exact payment IDs and bounded native fields",async()=>{
 const f=native(),fields=["company_id","partner_id","currency_id","payment_transaction_id","payment_type","partner_type","amount","state","move_id","reconciled_invoice_ids","write_date"];
 await f.rpc("account.payment","read",{ids:[901],fields,context});assert.deepEqual(f.calls[0].args.fields,fields);
 const closed=native(false);await assert.rejects(closed.rpc("account.payment","read",{ids:[901],fields,context}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});assert.equal(closed.keys(),0);
 for(const field of ["invoice_ids","partner_bank_id","qr_code","communication"])await assert.rejects(f.rpc("account.payment","read",{ids:[901],fields:[field],context}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 await assert.rejects(f.rpc("account.payment","search_read",{domain:[["company_id","=",1],["partner_id","=",101],["state","=","done"]],fields,limit:101,order:"id asc",context}),{code:"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED"});
 assert.equal(f.keys(),1);
});
