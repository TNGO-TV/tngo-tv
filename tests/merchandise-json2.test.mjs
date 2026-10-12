import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts");
const domain=await load("lib/domain/merchandise.ts",policy);
const online=await load("lib/server/odoo-online-merchandise-delivery.ts",policy);
const {createOdooMerchandiseJson2,createOdooCurrentTestCopyMerchandiseJson2,createOdooTestCopyMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...online});
const descriptor={actionId:800,modelId:90,administratorGroupId:5};
const context={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const reference="tngo:merchandise:merch_"+"a".repeat(64);
const read={ids:[11],fields:["company_id","active"],context};
const create={vals_list:[{company_id:1,website_id:1,partner_id:101,partner_invoice_id:101,partner_shipping_id:102,pricelist_id:9,client_order_ref:reference,tngo_merchandise_test_order:true,order_line:[[0,0,{product_id:11,product_uom_qty:2}]]}],context};
const rejects=(promise,code)=>assert.rejects(promise,error=>error.code===code);
function fixture(value=[{id:11,company_id:[1,"Synthetic"],active:true}],configuration=descriptor){
 const calls=[];let keys=0;
 const rpc=createOdooMerchandiseJson2({...(configuration?{onlineDelivery:configuration}:{}),getApiKey:async()=>{keys++;return "synthetic-key-only";},fetch:async(url,options)=>{calls.push({url,options});return Response.json(value);}});
 return {rpc,calls,keys:()=>keys};
}
test("closed native reader uses fixed HTTPS origin, protected bearer and exact company context",async()=>{
 const f=fixture();assert.deepEqual(await f.rpc("product.pricelist","read",read),[{id:11,company_id:[1,"Synthetic"],active:true}]);
 assert.equal(f.calls[0].url,"https://tngo-tv.odoo.com/json/2/product.pricelist/read");
 assert.equal(f.calls[0].options.headers.authorization,"Bearer synthetic-key-only");
 assert.equal(f.calls[0].options.redirect,"error");assert.equal(f.calls[0].options.credentials,"omit");
 assert.deepEqual(JSON.parse(f.calls[0].options.body),read);
});
test("native order and guarded wizard creation cannot accept a client price",async()=>{
 const f=fixture([99]);assert.deepEqual(await f.rpc("sale.order","create",create),[99]);
 await f.rpc("choose.delivery.carrier","create",{vals_list:[{order_id:99,carrier_id:88}],context});
 const bad=structuredClone(create);bad.vals_list[0].order_line[0][2].price_unit=0;
 await rejects(f.rpc("sale.order","create",bad),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 assert.equal(f.calls.length,2);
});
test("missing tenant/domain, arbitrary model/method/field/context and unscoped search reject before key retrieval",async t=>{
 for(const [name,model,method,args] of [
  ["arbitrary model","res.users","read",read],["arbitrary write","sale.order","write",read],
  ["credential field","product.pricelist","read",{...read,fields:["password"]}],
  ["foreign company","product.pricelist","read",{...read,context:{...context,allowed_company_ids:[2]}}],
  ["extra context","product.pricelist","read",{...read,context:{...context,sudo:true}}],
  ["empty ids","product.pricelist","read",{...read,ids:[]}],
  ["foreign order domain","sale.order","search_read",{domain:[["company_id","=",2],["website_id","=",1],["partner_id","=",101],["client_order_ref","=",reference]],fields:["id"],limit:101,order:"id asc",context}],
  ["unbounded history","payment.transaction","search_read",{domain:[["company_id","=",1],["partner_id","=",101],["sale_order_ids","in",[200]]],fields:["id"],limit:1000,order:"id asc",context}],
  ["unscoped search","payment.transaction","search_read",{domain:[["company_id","=",1],["state","=","done"],["operation","=","refund"]],fields:["id"],limit:101,order:"id asc",context}],
  ["foreign invoice partner","sale.order","create",{...create,vals_list:[{...create.vals_list[0],partner_invoice_id:999}]}],
  ["unsafe marker","sale.order","create",{...create,vals_list:[{...create.vals_list[0],tngo_merchandise_test_order:false}]}],
 ])await t.test(name,async()=>{
  const f=fixture();await rejects(f.rpc(model,method,args),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");assert.equal(f.keys(),0);assert.equal(f.calls.length,0);
 });
});
test("bounded complete native history includes the sentinel row",async()=>{
 const f=fixture(Array.from({length:101},(_,i)=>({id:i+1})));
 const result=await f.rpc("payment.transaction","search_read",{domain:[["company_id","=",1],["partner_id","=",101],["sale_order_ids","in",[200]],["state","=","done"]],fields:["id"],limit:101,order:"id asc",context});
 assert.equal(result.length,101);
});
test("unexpected identities, missing fields, extra fields and duplicate rows fail closed",async t=>{
 for(const value of [[{id:12,company_id:1,active:true}],[{id:11,company_id:1}],[{id:11,company_id:1,active:true,password:"private"}],[{id:11,company_id:1,active:true},{id:11,company_id:1,active:true}]])
 await t.test(JSON.stringify(value),async()=>{await rejects(fixture(value).rpc("product.pricelist","read",read),"ODOO_MERCHANDISE_RESPONSE_INVALID");});
});
test("native failures, redirects and malformed bodies never repeat an order mutation or expose response/key text",async t=>{
 for(const result of [new Response("synthetic-key-only private native error",{status:503}),new Response("denied",{status:401}),new Response("{invalid",{headers:{"content-type":"application/json"}}),new Response("[]",{headers:{"content-type":"application/json","content-length":"99999999"}})]){
  await t.test(String(result.status)+" "+result.headers.get("content-length"),async()=>{
   let calls=0;const rpc=createOdooMerchandiseJson2({onlineDelivery:descriptor,getApiKey:async()=>"synthetic-key-only",fetch:async()=>{calls++;return result;}});
   await assert.rejects(rpc("sale.order","create",create),error=>!error.message.includes("synthetic-key-only")&&!error.message.includes("private native error"));
   assert.equal(calls,1);
  });
 }
 const redirect=Response.json([99]);Object.defineProperty(redirect,"url",{value:"https://foreign.test/"});
 const rpc=createOdooMerchandiseJson2({onlineDelivery:descriptor,getApiKey:async()=>"synthetic-key-only",fetch:async()=>redirect});
 await rejects(rpc("sale.order","create",create),"ODOO_MERCHANDISE_NATIVE_UNAVAILABLE");
});
test("Online dispatch is restricted to the configured action and absent Python-addon method is rejected",async()=>{
 const f=fixture({applied:true});
 const e={wizardId:900,nativeOrderId:200,partnerId:101,shippingPartnerId:102,carrierId:88,carrierRevision:"2026-10-08T00:00:00.000Z",orderRevision:"2026-10-08T00:00:00.000Z",addressRevision:"2026-10-08T00:00:00.000Z",wizardRevision:"2026-10-08T00:00:00.000Z",orderFingerprint:"a".repeat(64),addressFingerprint:"b".repeat(64),deliveryPriceMinor:500,currency:"USD",companyId:1,websiteId:1,operationKey:"tngo:merchandise:shipping:merch_"+"a".repeat(64)+":3",mode:"test"};
 const actionContext={...context,active_model:"choose.delivery.carrier",active_id:900,active_ids:[900],tngo_delivery:{expected:e,requestSha256:"c".repeat(64),orderSnapshot:Array(13).fill(1),addressSnapshot:Array(12).fill(1)}};
 await f.rpc("ir.actions.server","run",{ids:[800],context:actionContext});
 assert.equal(f.calls[0].url,"https://tngo-tv.odoo.com/json/2/ir.actions.server/run");
 await rejects(f.rpc("ir.actions.server","run",{ids:[801],context:actionContext}),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 await rejects(f.rpc("ir.actions.server","run",{ids:[800],context:{...actionContext,active_ids:[900,901]}}),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 await rejects(f.rpc("ir.actions.server","run",{ids:[800],context:{...actionContext,sudo:true}}),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 await rejects(f.rpc("choose.delivery.carrier","tngo_confirm_delivery",{ids:[900],expected:e,context}),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 const notConfigured=fixture({applied:true},null);
 await rejects(notConfigured.rpc("ir.actions.server","run",{ids:[800],context:actionContext}),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 assert.equal(notConfigured.keys(),0);assert.equal(f.calls.length,1);
});
test("only explicit Online configuration maps marker and receipt aliases, never arbitrary custom fields",async()=>{
 const f=fixture([200]);await f.rpc("sale.order","create",create);
 const value=JSON.parse(f.calls[0].options.body).vals_list[0];assert.equal(value.x_tngo_merchandise_test_order,true);assert.equal(Object.hasOwn(value,"tngo_merchandise_test_order"),false);
 const receipt=fixture([{id:200,x_tngo_delivery_confirmation:false,x_tngo_merchandise_test_order:true}]);
 assert.deepEqual(await receipt.rpc("sale.order","read",{ids:[200],fields:["tngo_delivery_confirmation","tngo_merchandise_test_order"],context}),[{id:200,tngo_delivery_confirmation:false,tngo_merchandise_test_order:true}]);
 assert.deepEqual(JSON.parse(receipt.calls[0].options.body).fields,["x_tngo_delivery_confirmation","x_tngo_merchandise_test_order"]);
 await rejects(receipt.rpc("sale.order","read",{ids:[200],fields:["x_unrelated_private"],context}),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 const closed=fixture([200],null);await rejects(closed.rpc("sale.order","create",create),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");assert.equal(closed.keys(),0);
});
test("installed action metadata is limited to exact descriptor and two fixed external identities",async()=>{
 const f=fixture([{id:800,code:"fixture"}]);
 await f.rpc("ir.actions.server","read",{ids:[800],fields:["code"],context});
 await rejects(f.rpc("ir.actions.server","read",{ids:[801],fields:["code"],context}),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 await rejects(f.rpc("ir.model","read",{ids:[91],fields:["model"],context}),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 await rejects(f.rpc("ir.model.data","search_read",{domain:[["module","=","base"],["name","=","group_other"],["model","=","res.groups"]],fields:["res_id","model"],limit:2,order:"id asc",context}),"ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED");
 const metadata=fixture([{id:1,res_id:800,model:"ir.actions.server"}]);
 assert.equal((await metadata.rpc("ir.model.data","search_read",{domain:[["module","=","tngo_merchandise_delivery_online"],["name","=","confirm_test_delivery"],["model","=","ir.actions.server"]],fields:["res_id","model"],limit:2,order:"id asc",context}))[0].res_id,800);
});

test("native invoice attachment reads do not require Online shipping configuration",async()=>{
 const f=fixture([{id:11,public:false}],null);assert.deepEqual(await f.rpc("ir.attachment","read",{ids:[11],fields:["public"],context}),[{id:11,public:false}]);
});


test("Odoo20 private invoice Binary envelope normalizes to canonical base64 only for the permitted invoice field",async()=>{
 const content=Buffer.from("%PDF-1.7\nsynthetic invoice only").toString("base64"),size=Buffer.from(content,"base64").length;
 for(const value of [{content,size},{filename:"Synthetic invoice.pdf",content,size},content,false]){
  const f=fixture([{id:321,invoice_pdf_report_file:value}]);
  const rows=await f.rpc("account.move","read",{ids:[321],fields:["invoice_pdf_report_file"],context});
  assert.equal(rows[0].invoice_pdf_report_file,value===false?false:content);
 }
});
test("malformed binary envelope sizes, content and extra metadata reject",async t=>{
 const content=Buffer.from("%PDF-synthetic").toString("base64"),size=Buffer.from(content,"base64").length;
 for(const [name,value] of [["mismatch",{content,size:size+1}],["bool size",{content,size:true}],["null",null],["raw object",{content}],["extra",{content,size,url:"https://foreign.test/"}],["invalid base64",{content:"!!!!",size:3}],["control name",{content,size,filename:"file\n.pdf"}],["negative",{content,size:-1}]]){
  await t.test(name,async()=>{const f=fixture([{id:321,invoice_pdf_report_file:value}]);await rejects(f.rpc("account.move","read",{ids:[321],fields:["invoice_pdf_report_file"],context}),"ODOO_MERCHANDISE_RESPONSE_INVALID");});
 }
});

test("activated-copy transport preserves distinct origins and rejects redirected native responses",async()=>{
 const calls=[],options={getApiKey:async()=>"synthetic-key-only",fetch:async(url)=>{calls.push(url);return Response.json([{id:11,company_id:[1,"Synthetic"],active:true}]);}};
 await createOdooCurrentTestCopyMerchandiseJson2(options)("product.pricelist","read",read);
 await createOdooTestCopyMerchandiseJson2(options)("product.pricelist","read",read);
 assert.deepEqual(calls,["https://tngo-tv-test-12102026.odoo.com/json/2/product.pricelist/read","https://tngo-tv-qa-20261008.odoo.com/json/2/product.pricelist/read"]);
 const response=Response.json([{id:11,company_id:[1,"Synthetic"],active:true}]);
 Object.defineProperty(response,"url",{value:"https://tngo-tv-qa-20261008.odoo.com/json/2/product.pricelist/read"});
 await rejects(createOdooCurrentTestCopyMerchandiseJson2({...options,fetch:async()=>response})("product.pricelist","read",read),"ODOO_MERCHANDISE_NATIVE_UNAVAILABLE");
});
