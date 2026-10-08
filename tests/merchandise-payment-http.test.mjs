import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts"),body=await load("lib/server/odoo-bridge-body.ts"),origin=await load("lib/server/request.ts");
async function fixture(){
 const control={context:{clerkSessionPresent:true,user:{provider:"clerk",accountUserId:"clerk:user_fixture"}},database:0,calls:0};
 const {createMerchandisePaymentHttp}=await load("lib/server/merchandise-payment-http.ts",{...policy,...body,...origin,getCustomerContext:()=>control.context,getD1:()=>{control.database++;return {withSession:mode=>{assert.equal(mode,"first-primary");return {};}};}});
 const handle=createMerchandisePaymentHttp((_db,host)=>{assert.equal(host,"https://testing.example.test");return {origin:host,execute:async(account,orderId,input)=>{control.calls++;assert.equal(account,"clerk:user_fixture");return {orderId,input};}};});
 const id="merch_"+"a".repeat(64),url="https://testing.example.test/api/account/merchandise/orders/"+id+"/payment";
 const request=(value={},extra={})=>new Request(url,{method:"POST",headers:{origin:"https://testing.example.test","content-type":"application/json",...extra},body:JSON.stringify(value)});
 return {control,handle,id,url,request,createMerchandisePaymentHttp};
}
test("payment HTTP scopes current Clerk account and uses private primary-session response",async()=>{
 const f=await fixture(),r=await f.handle(f.request({action:"begin"}),f.id);assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"private, no-store");assert.equal(r.headers.get("referrer-policy"),"no-referrer");assert.equal(f.control.calls,1);
});
test("signed out, cross-origin, query, compressed and oversized requests cannot access database",async()=>{
 for(const kind of ["signed-out","origin","query","compressed","oversized"]){
  const f=await fixture();let req=f.request();
  if(kind==="signed-out")f.control.context=null;
  if(kind==="origin")req=f.request({}, {origin:"https://foreign.example.test"});
  if(kind==="query")req=new Request(f.url+"?payment_intent=pi_forged",{method:"POST",headers:{origin:"https://testing.example.test","content-type":"application/json"},body:"{}"});
  if(kind==="compressed")req=f.request({}, {"content-encoding":"gzip"});
  if(kind==="oversized")req=f.request({value:"a".repeat(8193)});
  const r=await f.handle(req,f.id);assert.ok(r.status>=400,kind);assert.equal(f.control.database,0,kind);assert.equal(f.control.calls,0,kind);
 }
});
test("unconfigured runtime fails closed and unexpected errors cannot expose client secrets",async()=>{
 const f=await fixture(),disabled=f.createMerchandisePaymentHttp();const r=await disabled(f.request(),f.id);assert.equal(r.status,503);assert.equal(f.control.database,0);
 const failed=f.createMerchandisePaymentHttp(()=>{throw new Error("pi_synthetic_secret_private");});const bad=await failed(f.request(),f.id);assert.equal(await bad.text(),JSON.stringify({code:"PAYMENT_UNAVAILABLE"}));
});

test("request host cannot select a different configured payment return origin",async()=>{
 const f=await fixture();let executed=false;
 const handle=f.createMerchandisePaymentHttp(()=>({origin:"https://different.example.test",execute:async()=>{executed=true;return {};}}));
 const r=await handle(f.request(),f.id);assert.equal(r.status,400);assert.equal((await r.json()).code,"PAYMENT_ORIGIN_INVALID");assert.equal(executed,false);
});

test("existing merchandise HTTP shares protected runtime only on its configured origin",async()=>{
 let calls=0;const user={provider:"clerk",accountUserId:"clerk:user_fixture"};
 const {createMerchandiseHttp}=await load("lib/server/merchandise-http.ts",{...policy,...body,...origin,getCustomerContext:()=>({user,clerkSessionPresent:true}),getD1:()=>({withSession:mode=>{assert.equal(mode,"first-primary");return {};}}),createMerchandiseCommerce:()=>({configured:false})});
 const request=new Request("https://testing.example.test/api/account/merchandise/cart");
 const callback=async(service,account)=>{calls++;assert.equal(account,user.accountUserId);return {configured:service.configured};};
 const configured=createMerchandiseHttp(()=>({origin:"https://testing.example.test",commerce:{configured:true}}));
 assert.deepEqual(await (await configured(request,callback)).json(),{configured:true});
 const mismatch=createMerchandiseHttp(()=>({origin:"https://wrong.example.test",commerce:{configured:true}}));assert.equal((await mismatch(request,callback)).status,400);assert.equal(calls,1);
 assert.deepEqual(await (await createMerchandiseHttp()(request,callback)).json(),{configured:false});
});
