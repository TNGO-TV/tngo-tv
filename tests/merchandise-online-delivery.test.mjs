import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts");
const {createOdooOnlineDeliveryBridge,createOdooCurrentPrivateCopyDeliveryBridge,CURRENT_PRIVATE_COPY_DELIVERY_SOURCE_SHA256,verifyOnlineDeliveryReceipt,ONLINE_DELIVERY_SOURCE_SHA256}=await load("lib/server/odoo-online-merchandise-delivery.ts",policy);
const code=fs.readFileSync("integrations/odoo/online/tngo_merchandise_delivery_online/actions/confirm_delivery.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const config={actionId:800,modelId:90,administratorGroupId:5};
const revision="2026-10-08T00:00:00.000Z";
const nativeRevision="2026-10-08 00:00:00";
function fixture(){
 const order={id:200,company_id:[1,"TNGo"],website_id:[1,"TNGo"],partner_id:[101,"Fixture"],partner_shipping_id:[102,"Fixture"],client_order_ref:"tngo:merchandise:merch_"+"a".repeat(64),state:"draft",currency_id:[2,"USD"],amount_untaxed:50,amount_tax:4,amount_total:54,order_line:[201],write_date:nativeRevision,tngo_merchandise_test_order:true};
 const line={id:201,order_id:[200,"Fixture"],product_id:[11,"Fixture"],product_uom_qty:2,price_unit:25,price_subtotal:50,price_tax:4,price_total:54,is_delivery:false};
 const address={id:102,company_id:[1,"TNGo"],parent_id:[101,"Fixture"],active:true,name:"Fixture recipient",street:"12 Test Way",street2:false,city:"Test City",zip:"10001",country_id:[1,"US"],state_id:[9,"Synthetic"],write_date:nativeRevision};
 const action={id:800,model_id:[90,"Delivery"],state:"code",group_ids:[5],code,website_published:false,binding_model_id:false,write_date:nativeRevision};
 const orderSnapshot=[200,1,1,101,102,order.client_order_ref,"draft","USD",5000,400,5400,revision,[[201,200,11,2,2500,5000,400,5400,false]]];
 const addressSnapshot=[102,1,101,true,address.name,address.street,"",address.city,address.zip,1,9,revision];
 const expected={wizardId:900,nativeOrderId:200,partnerId:101,shippingPartnerId:102,carrierId:88,carrierRevision:revision,orderRevision:revision,addressRevision:revision,wizardRevision:revision,orderFingerprint:digest(orderSnapshot),addressFingerprint:digest(addressSnapshot),deliveryPriceMinor:500,currency:"USD",companyId:1,websiteId:1,operationKey:"tngo:merchandise:shipping:merch_"+"a".repeat(64)+":3",mode:"test"};
 const f={order,line,address,action,expected,orderSnapshot,addressSnapshot,calls:[],onCall:null,result:{operationKey:expected.operationKey,nativeOrderId:200,applied:true,mode:"test"}};
 f.rpc=async(model,method,args)=>{
  f.calls.push({model,method,args:structuredClone(args)});
  if(f.onCall)await f.onCall(model,method,args);
  if(method==="run"){if(f.result instanceof Error)throw f.result;return structuredClone(f.result);}
  if(model==="ir.model.data"){
   const group=args.domain[0][2]==="base";
   return [{id:group?2:1,res_id:group?5:800,model:group?"res.groups":"ir.actions.server"}];
  }
  const rows={"ir.actions.server":action,"ir.model":{id:90,model:"choose.delivery.carrier"},"sale.order":order,"sale.order.line":line,"res.currency":{id:2,name:"USD"},"res.partner":address};
  const row=rows[model];assert.ok(row,"Unexpected model "+model);assert.deepEqual(args.ids,[row.id]);
  return [Object.fromEntries(["id",...args.fields].map(field=>[field,structuredClone(row[field])]))];
 };
 f.confirm=createOdooOnlineDeliveryBridge(f.rpc,config);
 return f;
}
const rejects=(promise,code)=>assert.rejects(promise,error=>error.code===code);
test("frozen source hash matches the actual XML and a verified native call carries full current snapshots",async()=>{
 assert.equal(createHash("sha256").update(code).digest("hex"),ONLINE_DELIVERY_SOURCE_SHA256);
 const f=fixture();assert.deepEqual(await f.confirm(f.expected),f.result);
 const run=f.calls.filter(call=>call.method==="run");assert.equal(run.length,1);
 assert.equal(run[0].model,"ir.actions.server");assert.deepEqual(run[0].args.ids,[800]);
 const ctx=run[0].args.context;
 assert.deepEqual(ctx.allowed_company_ids,[1]);assert.equal(ctx.active_model,"choose.delivery.carrier");assert.deepEqual(ctx.active_ids,[900]);assert.equal(ctx.active_id,900);
 assert.deepEqual(ctx.tngo_delivery.orderSnapshot,f.orderSnapshot);assert.deepEqual(ctx.tngo_delivery.addressSnapshot,f.addressSnapshot);
 assert.equal(ctx.tngo_delivery.requestSha256,digest(Object.fromEntries(Object.entries(f.expected).sort(([a],[b])=>a.localeCompare(b)))));
});
test("unreviewed source, public binding, wrong groups, native model and duplicate external identity fail before execution",async t=>{
 for(const [name,change] of [
  ["source",f=>f.action.code+="\n# unreviewed change"],["public",f=>f.action.website_published=true],
  ["binding",f=>f.action.binding_model_id=[90,"Delivery"]],["groups",f=>f.action.group_ids=[5,8]],
  ["model",f=>f.action.model_id=[91,"Other"]],["state",f=>f.action.state="multi"],
 ])await t.test(name,async()=>{const f=fixture();change(f);await rejects(f.confirm(f.expected),"NATIVE_ONLINE_ACTION_CHANGED");assert.equal(f.calls.filter(c=>c.method==="run").length,0);});
 const f=fixture(),rpc=f.rpc;
 f.confirm=createOdooOnlineDeliveryBridge(async(model,method,args)=>model==="ir.model.data"?[{id:1,res_id:800,model:"ir.actions.server"},{id:2,res_id:800,model:"ir.actions.server"}]:rpc(model,method,args),config);
 await rejects(f.confirm(f.expected),"NATIVE_ONLINE_ACTION_CHANGED");
});
test("foreign account, company, website, order marker, address, native line or same-second amount never run action",async t=>{
 for(const [name,change] of [
  ["partner",f=>f.order.partner_id=[999,"Foreign"]],["company",f=>f.order.company_id=[3,"Foreign"]],
  ["website",f=>f.order.website_id=[3,"Foreign"]],["marker",f=>f.order.tngo_merchandise_test_order=false],
  ["address owner",f=>f.address.parent_id=[999,"Foreign"]],["address content",f=>f.address.street="Changed"],
  ["line order",f=>f.line.order_id=[999,"Foreign"]],["same timestamp amount",f=>f.line.price_unit=26],
 ])await t.test(name,async()=>{const f=fixture();change(f);await assert.rejects(f.confirm(f.expected));assert.equal(f.calls.filter(c=>c.method==="run").length,0);});
});
test("action changes during native snapshot reads are rejected by the repeated native metadata proof",async()=>{
 const f=fixture();f.onCall=async(model)=>{if(model==="res.partner")f.action.code+="\n# changed";};
 await rejects(f.confirm(f.expected),"NATIVE_ONLINE_ACTION_CHANGED");assert.equal(f.calls.filter(c=>c.method==="run").length,0);
});
test("caller mutation while awaiting native reads cannot retarget the captured confirmation",async()=>{
 const f=fixture();f.onCall=async()=>{f.expected.nativeOrderId=999;f.expected.partnerId=999;};
 await f.confirm(f.expected);
 const run=f.calls.find(c=>c.method==="run");assert.equal(run.args.context.tngo_delivery.expected.nativeOrderId,200);assert.equal(run.args.context.tngo_delivery.expected.partnerId,101);
});
test("malformed/null prior receipt and arbitrary configuration reject without native read",async()=>{
 for(const change of [e=>e.previousConfirmation=null,e=>e.companyId=true,e=>e.wizardId=true,e=>e.extra=true,e=>e.deliveryPriceMinor=-1]){
  const f=fixture();change(f.expected);await rejects(f.confirm(f.expected),"INVALID_DELIVERY_REQUEST");assert.equal(f.calls.length,0);
 }
 for(const value of [{...config,actionId:0},{...config,modelId:true},{...config,url:"https://foreign.test/"}]){
  assert.throws(()=>createOdooOnlineDeliveryBridge(fixture().rpc,value),e=>e.code==="NATIVE_ONLINE_ACTION_NOT_CONFIGURED");
 }
});
test("lost response and malformed/extra result remain ambiguous with exactly one native attempt",async t=>{
 for(const result of [new Error("synthetic lost acknowledgement"),{applied:true},null,{operationKey:fixture().expected.operationKey,nativeOrderId:200,applied:true,mode:"test",private:"must not return"}]){
  await t.test(String(result),async()=>{const f=fixture();f.result=result;await assert.rejects(f.confirm(f.expected));assert.equal(f.calls.filter(c=>c.method==="run").length,1);});
 }
});

test("complete receipt evidence is checked then private snapshots are removed from reconciliation DTO",async()=>{
 const f=fixture();await f.confirm(f.expected);
 const request=f.calls.find(c=>c.method==="run").args.context.tngo_delivery;
 const receipt={operationKey:f.expected.operationKey,requestSha256:request.requestSha256,request,result:f.result};
 const clean=await verifyOnlineDeliveryReceipt(receipt,200);
 assert.deepEqual(clean,{operationKey:receipt.operationKey,requestSha256:receipt.requestSha256,result:f.result});
 assert.equal(JSON.stringify(clean).includes("Test Way"),false);assert.equal(Object.hasOwn(clean,"request"),false);
 for(const change of [
  r=>r.request.addressSnapshot[5]="Changed",
  r=>r.request.orderSnapshot[8]=1,
  r=>r.request.expected.partnerId=999,
  r=>r.requestSha256="b".repeat(64),
  r=>r.result.nativeOrderId=999,
  r=>r.history=[structuredClone(r)],
 ]){
  const copy=structuredClone(receipt);change(copy);
  await rejects(verifyOnlineDeliveryReceipt(copy,200),"NATIVE_DELIVERY_RECEIPT_INVALID");
 }
 const retarget=structuredClone(receipt);
 retarget.request.orderSnapshot[0]=999;
 retarget.request.expected.orderFingerprint=digest(retarget.request.orderSnapshot);
 retarget.requestSha256=retarget.request.requestSha256=digest(Object.fromEntries(Object.entries(retarget.request.expected).sort(([a],[b])=>a.localeCompare(b))));
 await rejects(verifyOnlineDeliveryReceipt(retarget,200),"NATIVE_DELIVERY_RECEIPT_INVALID");
});
test("receipt history must form the exact previous-operation chain",async()=>{
 const f=fixture();await f.confirm(f.expected);
 const request=f.calls.find(c=>c.method==="run").args.context.tngo_delivery;
 const previous={operationKey:f.expected.operationKey,requestSha256:request.requestSha256,request,result:f.result};
 const next=structuredClone(previous);
 next.operationKey=next.request.expected.operationKey=next.result.operationKey=previous.operationKey.slice(0,-1)+"7";
 next.request.expected.previousConfirmation={requestSha256:previous.requestSha256,operationKey:previous.operationKey};
 next.requestSha256=next.request.requestSha256=digest(Object.fromEntries(Object.entries(next.request.expected).sort(([a],[b])=>a.localeCompare(b))));
 next.history=[previous];
 const result=await verifyOnlineDeliveryReceipt(next,200);
 assert.equal(result.history.length,1);assert.equal(result.history[0].operationKey,previous.operationKey);
 assert.equal(JSON.stringify(result).includes("Test Way"),false);
 next.request.expected.previousConfirmation.operationKey=next.operationKey;
 await rejects(verifyOnlineDeliveryReceipt(next,200),"NATIVE_DELIVERY_RECEIPT_INVALID");
});
test("protected Online bridge composes through the fixed authenticated JSON2 HTTP transport",async()=>{
 const f=fixture(),httpCalls=[];
 const domain=await load("lib/domain/merchandise.ts",policy);
 const online=await load("lib/server/odoo-online-merchandise-delivery.ts",policy);
 const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...online});
 const rpc=createOdooMerchandiseJson2({onlineDelivery:config,getApiKey:async()=>"synthetic-protected-key",fetch:async(url,options)=>{
  httpCalls.push({url,body:JSON.parse(options.body)});
  assert.equal(options.headers.authorization,"Bearer synthetic-protected-key");
  const [model,method]=new URL(url).pathname.split("/").slice(-2);
  const args=JSON.parse(options.body),aliases={x_tngo_merchandise_test_order:"tngo_merchandise_test_order",x_tngo_delivery_confirmation:"tngo_delivery_confirmation"};
  if(args.fields)args.fields=args.fields.map(field=>aliases[field]??field);
  const value=await f.rpc(model,method,args);
  const native=model==="sale.order"&&Array.isArray(value)?value.map(row=>Object.fromEntries(Object.entries(row).map(([key,v])=>[Object.entries(aliases).find(([,canonical])=>canonical===key)?.[0]??key,v]))):value;
  return Response.json(native);
 }});
 assert.deepEqual(await createOdooOnlineDeliveryBridge(rpc,config)(f.expected),f.result);
 assert.equal(httpCalls.filter(c=>c.url.endsWith("/run")).length,1);
 assert.ok(httpCalls.some(c=>c.body.fields?.includes("x_tngo_merchandise_test_order")));
 assert.equal(httpCalls.some(c=>c.url.includes("tngo_confirm_delivery")),false);
});

test("activated delivery bridge pins fresh module/source and refuses historical action source",async()=>{
 const currentCode=fs.readFileSync("integrations/odoo/online/tngo_merchandise_delivery_qa20261009/actions/confirm_delivery.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
 assert.equal(createHash("sha256").update(currentCode).digest("hex"),CURRENT_PRIVATE_COPY_DELIVERY_SOURCE_SHA256);
 const f=fixture();f.action.code=currentCode;
 assert.deepEqual(await createOdooCurrentPrivateCopyDeliveryBridge(f.rpc,config)(f.expected),f.result);
 const lookup=f.calls.find(c=>c.model==="ir.model.data");
 assert.deepEqual(lookup.args.domain,[["module","=","tngo_merchandise_delivery_qa20261009"],["name","=","confirm_private_copy_delivery"],["model","=","ir.actions.server"]]);
 const old=fixture();
 await rejects(createOdooCurrentPrivateCopyDeliveryBridge(old.rpc,config)(old.expected),"NATIVE_ONLINE_ACTION_CHANGED");
 assert.equal(old.calls.filter(c=>c.method==="run").length,0);
});
