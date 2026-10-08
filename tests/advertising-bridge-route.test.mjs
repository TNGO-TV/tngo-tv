import assert from "node:assert/strict";
import { timingSafeEqual } from "node:crypto";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const token="a".repeat(64),crm="b".repeat(64),catalog="c".repeat(64);
const origin="https://fixture.test/api/internal/odoo/advertising-accounting";
async function fixture(){
 const env={TNGO_ODOO_COMMERCE_TOKEN:token,TNGO_ODOO_CRM_TOKEN:crm,TNGO_ODOO_CATALOG_TOKEN:catalog};
 const policy=await load("lib/domain/commerce-policy.ts");
 const body=await load("lib/server/odoo-bridge-body.ts");
 const auth=await load("lib/server/odoo-bridge-auth.ts",{timingSafeEqual});
 const seen=[];let accesses=0,factoryCalls=0,fail=null;
 const db={withSession(value){assert.equal(value,"first-primary");return db;}};
 const route=await load("app/api/internal/odoo/advertising-accounting/route.ts",{
  env,...policy,...body,...auth,getD1(){accesses++;return db;},
  createAdvertisingBridgeService(options){factoryCalls++;assert.equal(options.db,db);return {async handle(value){seen.push(value);if(fail)throw fail;return {schemaVersion:1,requestId:"ad_request_"+"d".repeat(64),replayed:true};}};},
 });
 const request=(value={operation:"read",requestId:"ad_request_"+"d".repeat(64)},options={})=>new Request(origin+(options.query??""),{
  method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token,...options.headers},
  body:options.raw??JSON.stringify(value),
 });
 return {env,seen,request,post:route.POST,policy,counts:()=>({accesses,factoryCalls}),fail:error=>{fail=error;}};
}
function privateResponse(response){
 assert.equal(response.headers.get("cache-control"),"private, no-store");
 assert.equal(response.headers.get("referrer-policy"),"no-referrer");
 assert.equal(response.headers.get("x-content-type-options"),"nosniff");
}
test("dedicated commerce capability rejects catalog, CRM, browser and malformed credentials before database access",async()=>{
 const f=await fixture();
 for(const authorization of ["","Bearer "+crm,"Bearer "+catalog,"Bearer "+token.toUpperCase(),"Basic "+token,"Bearer short"]){
  const r=await f.post(f.request(undefined,{headers:{authorization,cookie:"session=browser"}}));
  assert.equal(r.status,401);privateResponse(r);
 }
 assert.deepEqual(f.counts(),{accesses:0,factoryCalls:0});
});
test("unconfigured or reused bridge capability fails closed without creating a credential",async()=>{
 for(const value of [undefined,"",crm,catalog,"invalid"]){
  const f=await fixture();f.env.TNGO_ODOO_COMMERCE_TOKEN=value;
  const r=await f.post(f.request());assert.equal(r.status,503);privateResponse(r);
  assert.deepEqual(f.counts(),{accesses:0,factoryCalls:0});
 }
});
test("browser origins, query authority and content encoding never reach the service",async()=>{
 const f=await fixture();
 for(const options of [{headers:{origin:"https://fixture.test"}},{headers:{origin:"null"}},{query:"?account=other"},{headers:{"content-encoding":"gzip"}},{headers:{"content-encoding":"identity"}}]){
  const r=await f.post(f.request(undefined,options));assert.equal(r.status,400);privateResponse(r);
 }
 assert.deepEqual(f.counts(),{accesses:0,factoryCalls:0});
});
test("declared and streamed body limits, invalid JSON and media types fail before database access",async()=>{
 const f=await fixture();
 for(const [options,status] of [
  [{headers:{"content-length":"32769"}},413],[{raw:"x".repeat(32769)},413],
  [{raw:"{"},400],[{headers:{"content-type":"text/plain"}},400],
 ]){
  const r=await f.post(f.request(undefined,options));assert.equal(r.status,status);privateResponse(r);
 }
 assert.deepEqual(f.counts(),{accesses:0,factoryCalls:0});
});
test("authorized fixed route dispatches to the primary-session service and returns private receipt",async()=>{
 const f=await fixture(),input={operation:"read",requestId:"ad_request_"+"d".repeat(64)};
 const r=await f.post(f.request(input));assert.equal(r.status,200);privateResponse(r);
 assert.deepEqual(f.seen,[input]);assert.deepEqual(f.counts(),{accesses:1,factoryCalls:1});
 assert.deepEqual(await r.json(),{schemaVersion:1,requestId:"ad_request_"+"d".repeat(64),replayed:true});
});
test("contract errors preserve recoverable status and unexpected diagnostics never escape",async()=>{
 const f=await fixture();
 f.fail(new f.policy.CommerceError("ADVERTISING_CHANGED",409));
 const conflict=await f.post(f.request());assert.equal(conflict.status,409);privateResponse(conflict);
 assert.equal((await conflict.json()).error.code,"ADVERTISING_CHANGED");
 f.fail(new Error("private-key-path-and-provider-response"));
 const unavailable=await f.post(f.request());assert.equal(unavailable.status,503);privateResponse(unavailable);
 assert.doesNotMatch(await unavailable.text(),/private-key|provider-response|aaaaaa|bbbbbb|cccccc/);
});
