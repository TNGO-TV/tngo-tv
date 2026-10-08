import test from "node:test";
import {timingSafeEqual} from "node:crypto";
import assert from "node:assert/strict";
import {creatorBridgeFixture} from "./support/creator-posting-bridge-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await creatorBridgeFixture(t),body=await load("lib/server/odoo-bridge-body.ts"),auth=await load("lib/server/odoo-bridge-auth.ts",{timingSafeEqual});
 const controls={databaseCalls:0,loseConfirm:false,requests:[]},token="c".repeat(64);
 const route=await load("app/api/internal/odoo/creator-invoices/route.ts",{...f.deps,...body,...auth,
  env:{TNGO_ODOO_COMMERCE_TOKEN:token,TNGO_ODOO_CRM_TOKEN:"a".repeat(64),TNGO_ODOO_CATALOG_TOKEN:"b".repeat(64)},
  getD1:()=>{controls.databaseCalls++;return{withSession:mode=>{assert.equal(mode,"first-primary");return f.db;}};}});
 const client=f.deps.createCreatorPostingBridgeClient({origin:"https://tngo.tv",token,fetch:async(url,init)=>{
  assert.equal(url,"https://tngo.tv/api/internal/odoo/creator-invoices");const input=JSON.parse(init.body);
  controls.requests.push(structuredClone(input));
  const response=await route.POST(new Request(url,init));
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  if(input.operation==="confirm"&&controls.loseConfirm){controls.loseConfirm=false;throw TypeError("Synthetic lost HTTP response");}
  return response;
 }});
 const bridge=f.deps.createCreatorPostingVpsBridge({...f.bridgeOptions,client});
 return{...f,route,realClient:client,realBridge:bridge,routeControls:controls,token};
}
test("actual protected Creator route joins current D1 source with VPS posting and paired confirmation",async t=>{
 const f=await fixture(t),result=await f.realBridge.run(f.invoiceId);
 assert.equal(result.status,"posted");assert.equal(f.control.posts,1);
 assert.equal((await f.mappings.get(f.invoiceId)).nativeInvoiceId,701);
 assert.ok(f.routeControls.databaseCalls>=4);
 assert.deepEqual([...new Set(f.routeControls.requests.map(r=>r.operation))].sort(),["confirm","prepare","read"]);
 assert.equal((await f.realBridge.run(f.invoiceId)).replayed,true);assert.equal(f.control.posts,1);
});
test("lost actual route confirmation reply recovers its exact persisted invoice without native reposting",async t=>{
 const f=await fixture(t);f.routeControls.loseConfirm=true;
 await assert.rejects(f.realBridge.run(f.invoiceId));const pending=f.journalState().pending;
 assert.equal(pending.operation,"confirm");assert.ok(await f.mappings.get(f.invoiceId));
 assert.equal((await f.realBridge.run(f.invoiceId)).replayed,true);assert.equal(f.control.posts,1);
 const confirmations=f.routeControls.requests.filter(r=>r.operation==="confirm");assert.deepEqual(confirmations[1],pending);
});
test("actual route rejects unauthenticated and browser requests before database or native work",async t=>{
 const f=await fixture(t);
 for(const [headers,status]of [[{},401],[{authorization:"Bearer "+"a".repeat(64)},401],
  [{authorization:"Bearer "+f.token,origin:"https://tngo.tv"},400]]){
  const response=await f.route.POST(new Request("https://tngo.tv/api/internal/odoo/creator-invoices",{method:"POST",headers:{"content-type":"application/json",...headers},body:JSON.stringify({operation:"read",invoiceId:f.invoiceId})}));
  assert.equal(response.status,status);assert.equal(response.headers.get("cache-control"),"private, no-store");
 }
 assert.equal(f.routeControls.databaseCalls,0);assert.equal(f.control.posts,0);
});
test("authorized route still rejects arbitrary RPC and forged native configuration",async t=>{
 const f=await fixture(t);
 for(const body of [{operation:"read",invoiceId:f.invoiceId,model:"res.partner"},{operation:"prepare",invoiceId:f.invoiceId,descriptor:{...f.descriptor,config:{...f.config,mode:"live"}}}]){
  const response=await f.route.POST(new Request("https://tngo.tv/api/internal/odoo/creator-invoices",{method:"POST",headers:{authorization:"Bearer "+f.token,"content-type":"application/json"},body:JSON.stringify(body)}));
  assert.equal(response.status,400);assert.equal((await response.json()).error.code,"CREATOR_BRIDGE_INVALID_REQUEST");
 }
 assert.equal(f.control.posts,0);assert.equal(await f.mappings.get(f.invoiceId),null);
});
