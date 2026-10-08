import test from "node:test";
import {timingSafeEqual} from "node:crypto";
import assert from "node:assert/strict";
import {creatorSettlementBridgeFixture} from "./support/creator-settlement-bridge-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await creatorSettlementBridgeFixture(t),body=await load("lib/server/odoo-bridge-body.ts"),auth=await load("lib/server/odoo-bridge-auth.ts",{timingSafeEqual});
 const controls={databaseCalls:0,loseConfirm:false,requests:[]},token="c".repeat(64);
 const route=await load("app/api/internal/odoo/creator-settlements/route.ts",{...f.deps,...body,...auth,
  env:{TNGO_ODOO_COMMERCE_TOKEN:token,TNGO_ODOO_CRM_TOKEN:"a".repeat(64),TNGO_ODOO_CATALOG_TOKEN:"b".repeat(64)},
  getD1:()=>{controls.databaseCalls++;return{withSession:mode=>{assert.equal(mode,"first-primary");return f.db;}};}});
 const client=f.deps.createCreatorSettlementBridgeClient({origin:"https://tngo.tv",token,fetch:async(url,init)=>{
  assert.equal(url,"https://tngo.tv/api/internal/odoo/creator-settlements");const input=JSON.parse(init.body);
  controls.requests.push(structuredClone(input));
  const response=await route.POST(new Request(url,init));
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  if(input.operation==="confirm"&&controls.loseConfirm){controls.loseConfirm=false;throw TypeError("Synthetic lost HTTP response");}
  return response;
 }});
 const bridge=f.deps.createCreatorSettlementVpsBridge({...f.bridgeOptions,client});
 return{...f,route,realClient:client,realBridge:bridge,routeControls:controls,token};
}
test("actual settlement route joins committed D1 proof, VPS settlement and scoped credit mapping",async t=>{
 const f=await fixture(t);assert.equal((await f.realBridge.run(f.invoiceId)).status,"settled");
 await f.refund(123);assert.equal((await f.realBridge.run(f.invoiceId)).status,"settled");
 await f.refund(10000);assert.equal((await f.realBridge.run(f.invoiceId)).status,"settled");
 const receipt=await f.realClient.read(f.invoiceId);assert.equal(receipt.confirmation.refundedMinor,10000);
 const mapping=await f.deps.createSettledCreatorInvoiceMappings(f.db).get(f.invoiceId);
 assert.deepEqual(mapping.creditNoteIds,receipt.confirmation.creditNoteIds);assert.equal(mapping.accountUserId,f.user.accountUserId);
 assert.equal(mapping.creditNoteIds.length,2);assert.equal(f.control.posts,3);
 assert.equal((await f.realBridge.run(f.invoiceId)).replayed,true);assert.equal(f.control.posts,3);
 assert.deepEqual([...new Set(f.routeControls.requests.map(r=>r.operation))].sort(),["confirm","prepare","read"]);
});
test("lost actual HTTP confirmation recovers immutable old receipt before advancing refund",async t=>{
 const f=await fixture(t);f.routeControls.loseConfirm=true;
 await assert.rejects(f.realBridge.run(f.invoiceId));const pending=f.journalState().pending;
 assert.equal(pending.operation,"confirm");await f.refund(123);
 assert.equal((await f.realBridge.run(f.invoiceId)).status,"source_changed");assert.equal(f.control.posts,1);
 const confirmations=f.routeControls.requests.filter(r=>r.operation==="confirm");assert.deepEqual(confirmations[1],pending);
 assert.equal((await f.realBridge.run(f.invoiceId)).status,"settled");assert.equal(f.control.posts,2);
});
test("actual settlement HTTP route rejects unauthorized and browser requests before database access",async t=>{
 const f=await fixture(t);
 for(const [headers,status]of [[{},401],[{authorization:"Bearer "+"a".repeat(64)},401],
  [{authorization:"Bearer "+f.token,origin:"https://tngo.tv"},400]]){
  const response=await f.route.POST(new Request("https://tngo.tv/api/internal/odoo/creator-settlements",{method:"POST",headers:{"content-type":"application/json",...headers},body:JSON.stringify({operation:"read",invoiceId:f.invoiceId})}));
  assert.equal(response.status,status);assert.equal(response.headers.get("cache-control"),"private, no-store");
 }
 assert.equal(f.routeControls.databaseCalls,0);assert.equal(f.control.posts,0);
});
test("actual route refuses missing posting receipt pair and fabricated caller source",async t=>{
 const f=await fixture(t);
 const response=await f.route.POST(new Request("https://tngo.tv/api/internal/odoo/creator-settlements",{method:"POST",headers:{authorization:"Bearer "+f.token,"content-type":"application/json"},body:JSON.stringify({operation:"prepare",invoiceId:f.invoiceId,descriptor:f.descriptor,source:{companyId:3}})}));
 assert.equal(response.status,400);
 f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.creator.native-posting.inactive'").run();
 await assert.rejects(f.realBridge.run(f.invoiceId));assert.equal(f.control.posts,0);
});
test("actual route confirms only after fresh native final-observation authority",async t=>{
 const f=await fixture(t);let reads=0;
 f.control.onNative=(path,args)=>{if(path==="/json/2/account.move/read"&&args.fields.includes("x_tngo_creator_settlement_receipt")&&++reads===5)f.metadata["res.company"][0].x_tngo_creator_settlement_config={...f.config,enabled:false};};
 await assert.rejects(f.realBridge.run(f.invoiceId));assert.equal(f.control.posts,1);assert.equal(f.routeControls.requests.filter(r=>r.operation==="confirm").length,0);
 f.control.onNative=null;f.metadata["res.company"][0].x_tngo_creator_settlement_config=f.config;
 assert.equal((await f.realBridge.run(f.invoiceId)).status,"settled");assert.equal(f.control.posts,1);
});
