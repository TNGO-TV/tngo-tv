import test from "node:test";
import assert from "node:assert/strict";
import {creatorBridgeFixture} from "./support/creator-posting-bridge-fixture.mjs";
test("actual bridge service/client/VPS dispatcher posts and derives a paired mapping",async t=>{
 const f=await creatorBridgeFixture(t);const r=await f.bridge.run(f.invoiceId);assert.equal(r.status,"posted");assert.equal(f.control.posts,1);
 const mapping=await f.mappings.get(f.invoiceId);assert.equal(mapping.nativeInvoiceId,701);
 const prepared=f.requests.find(r=>r.operation==="prepare");assert.deepEqual(prepared.descriptor,f.descriptor);
 const request=(await f.client.read(f.invoiceId)).request;assert.equal(request.customer.email,f.user.email);assert.equal(request.customer.name,f.user.email);
 assert.equal(f.journalState().pending,null);assert.equal((await f.bridge.run(f.invoiceId)).replayed,true);assert.equal(f.control.posts,1);
});
test("a lost native response recovers the same invoice through read-only native evidence",async t=>{
 const f=await creatorBridgeFixture(t);f.control.lostPost=true;
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_OUTCOME_UNKNOWN"});assert.equal(f.control.posts,1);
 assert.equal((await f.bridge.run(f.invoiceId)).status,"posted");assert.equal(f.control.posts,1);
});
test("a lost Worker confirmation acknowledgement recovers the exact durable pending receipt",async t=>{
 const f=await creatorBridgeFixture(t);f.bridgeControl.loseConfirm=true;
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_BRIDGE_UNAVAILABLE"});
 const pending=f.journalState().pending;assert.equal(pending.operation,"confirm");assert.ok(await f.mappings.get(f.invoiceId));
 const r=await f.bridge.run(f.invoiceId);assert.equal(r.replayed,true);assert.equal(f.control.posts,1);
 assert.deepEqual(f.requests.filter(r=>r.operation==="confirm")[1],pending);
});
test("a revoked native invoice cannot be recovered from an old pending acknowledgement",async t=>{
 const f=await creatorBridgeFixture(t);f.bridgeControl.loseConfirm=true;await assert.rejects(f.bridge.run(f.invoiceId));
 f.rows["account.move"][0].journal_id=999;
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_NATIVE_CHANGED"});assert.equal(f.requests.filter(r=>r.operation==="confirm").length,1);
});
test("a refund before native dispatch prevents fresh full-gross posting",async t=>{
 const f=await creatorBridgeFixture(t);let once=false;
 f.bridgeControl.onWorker=async body=>{if(body.operation==="read"&&!once){once=true;await f.refund(100);}};
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_SOURCE_CHANGED"});assert.equal(f.control.posts,0);
});
test("a refund after native posting is confirmed explicitly as source_changed",async t=>{
 const f=await creatorBridgeFixture(t);let once=false;
 f.bridgeControl.onNative=async path=>{if(path==="/json/2/account.move/search_read"&&f.control.posts===1&&!once){once=true;await f.refund(100);}};
 const r=await f.bridge.run(f.invoiceId);assert.equal(r.status,"source_changed");assert.equal(f.control.posts,1);assert.ok(await f.mappings.get(f.invoiceId));
});
for(const [model,field,value] of [
 ["ir.actions.server","code","raise UserError('other')"],["ir.actions.server","model_id",999],["ir.actions.server","group_ids",[]],
 ["ir.actions.server","state","object_write"],["website","company_id",2],["res.company","x_tngo_creator_test_config",{enabled:false}],
 ["ir.model.data","res_id",999],
])test("native protected descriptor rejects "+model+" "+field+" substitution",async t=>{
 const f=await creatorBridgeFixture(t);f.metadata[model][0][field]=value;
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_DESCRIPTOR_CHANGED"});assert.equal(f.control.posts,0);assert.equal(f.requests.length,0);
});
test("native descriptor mutation during double-read rejects before dispatch",async t=>{
 const f=await creatorBridgeFixture(t);let reads=0;
 f.bridgeControl.onNative=path=>{if(path==="/json/2/website/read"&&++reads===2)f.metadata.website[0].company_id=2;};
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_DESCRIPTOR_CHANGED"});assert.equal(f.control.posts,0);
});
test("descriptor replacement after preparation cannot retarget its durable operation",async t=>{
 const f=await creatorBridgeFixture(t);await f.client.prepare(f.invoiceId,f.descriptor);
 await assert.rejects(f.client.prepare(f.invoiceId,{...f.descriptor,actionId:425}),{code:"CREATOR_POSTING_DESCRIPTOR_CHANGED"});assert.equal(f.control.posts,0);
});
test("unknown browser authority and generic RPC fields are rejected before database activity",async t=>{
 const f=await creatorBridgeFixture(t);
 for(const body of [
  {operation:"prepare",invoiceId:f.invoiceId,descriptor:f.descriptor,customer:{email:"other@example.invalid"}},
  {operation:"read",invoiceId:f.invoiceId,model:"res.partner"},
  {operation:"delete",invoiceId:f.invoiceId},
  {operation:"prepare",invoiceId:f.invoiceId,descriptor:{...f.descriptor,config:{...f.config,mode:"live"}}},
 ])await assert.rejects(f.worker.handle(body),{code:"CREATOR_BRIDGE_INVALID_REQUEST"});
 assert.equal(f.requests.length,0);assert.equal(f.control.posts,0);
});
test("confirmation with a substituted invoice/account/request proof never creates a mapping",async t=>{
 const f=await creatorBridgeFixture(t);f.bridgeControl.loseConfirm=true;await assert.rejects(f.bridge.run(f.invoiceId));
 const good=f.journalState().pending;
 for(const input of [{...good,requestSha256:"a".repeat(64)},{...good,descriptorSha256:"a".repeat(64)},{...good,result:{...good.result,accountUserId:"clerk:user_other"}},{...good,result:{...good.result,nativeInvoiceId:702}}])
  await assert.rejects(f.worker.handle(input));
});
test("stale new confirmation is rejected while the exact original committed acknowledgement remains recoverable",async t=>{
 const f=await creatorBridgeFixture(t);f.bridgeControl.loseConfirm=true;await assert.rejects(f.bridge.run(f.invoiceId));const good=f.journalState().pending;
 const stale={...good,observedAt:new Date(Date.now()-3600000).toISOString()};await assert.rejects(f.worker.handle(stale),{code:"CREATOR_POSTING_OBSERVATION_EXPIRED"});
 assert.equal((await f.worker.handle(good)).replayed,true);
});
test("source proof revocation at the receipt boundary rolls back native mapping confirmation",async t=>{
 const f=await creatorBridgeFixture(t);let armed=false;
 f.bridgeControl.onWorker=body=>{if(body.operation==="confirm"&&!armed){armed=true;f.databaseControl.beforeBatch=()=>f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.creator.billing.inactive'").run();}};
 await assert.rejects(f.bridge.run(f.invoiceId));assert.equal(await f.mappings.get(f.invoiceId),null);assert.equal(f.control.posts,1);
});
test("failed confirmation outbox is recovered without repeating native action",async t=>{
 const f=await creatorBridgeFixture(t);
 f.bridgeControl.onWorker=body=>{if(body.operation==="confirm")f.databaseControl.skipOutbox=true;};
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_SAVE_UNAVAILABLE"});assert.equal(await f.mappings.get(f.invoiceId),null);
 f.bridgeControl.onWorker=null;f.databaseControl.skipOutbox=false;
 assert.equal((await f.bridge.run(f.invoiceId)).status,"posted");assert.equal(f.control.posts,1);
});
test("journal identity cannot be reused for another native posting request",async t=>{
 const f=await creatorBridgeFixture(t);await f.bridge.run(f.invoiceId);f.setJournal({...f.journalState(),invoiceId:"in_other"});
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_BRIDGE_JOURNAL_CONFLICT"});assert.equal(f.control.posts,1);
});
test("fixed-origin client rejects arbitrary destinations, redirects and sensitive provider errors",async t=>{
 const f=await creatorBridgeFixture(t);
 assert.throws(()=>f.deps.createCreatorPostingBridgeClient({origin:"https://other.invalid",token:"a".repeat(64)}));
 const client=f.deps.createCreatorPostingBridgeClient({origin:"https://tngo.tv",token:"a".repeat(64),fetch:async()=>Response.json({code:"secret_provider_payload",details:"private"},{status:500})});
 await assert.rejects(client.read(f.invoiceId),error=>error.code==="CREATOR_BRIDGE_HTTP_FAILED"&&!/private|secret/.test(error.message));
});

test("native invoice mutation during final descriptor reads cannot confirm stale posting scope",async t=>{
 const f=await creatorBridgeFixture(t);let confirmedReads=0;
 f.bridgeControl.onNative=path=>{if(f.control.posts&&path==="/json/2/website/read"&&++confirmedReads===3)f.rows["account.move"][0].journal_id=999;};
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_NATIVE_CHANGED"});
 assert.equal(await f.mappings.get(f.invoiceId),null);
});
test("unconfirmed pending receipt older than freshness window re-observes native scope before retry",async t=>{
 const f=await creatorBridgeFixture(t);
 f.bridgeControl.onWorker=body=>{if(body.operation==="confirm")f.databaseControl.skipOutbox=true;};
 await assert.rejects(f.bridge.run(f.invoiceId));const state=f.journalState();
 const old=new Date(Date.now()-3600000).toISOString();state.pending.observedAt=old;f.setJournal(state);
 f.databaseControl.skipOutbox=false;f.bridgeControl.onWorker=null;
 assert.equal((await f.bridge.run(f.invoiceId)).status,"posted");assert.equal(f.control.posts,1);
 assert.notEqual(f.requests.filter(r=>r.operation==="confirm").at(-1).observedAt,old);
});

test("client rejects a create disposition whose current committed source digest changed",async t=>{
 const f=await creatorBridgeFixture(t),snapshot=await f.client.prepare(f.invoiceId,f.descriptor);
 const bad={...snapshot,currentSourceSha256:"a".repeat(64)};
 await assert.rejects(f.deps.parseCreatorPostingSnapshot(bad),{code:"CREATOR_BRIDGE_INVALID_REQUEST"});
});

test("native configuration revoked during final invoice observation prevents Worker confirmation",async t=>{
 const f=await creatorBridgeFixture(t);let reads=0;
 f.bridgeControl.onNative=path=>{
  if(path==="/json/2/account.move/search_read"&&++reads===5)
   f.metadata["res.company"][0].x_tngo_creator_test_config={...f.config,enabled:false};
 };
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_DESCRIPTOR_CHANGED"});
 assert.equal(f.requests.filter(r=>r.operation==="confirm").length,0);
 assert.equal(await f.mappings.get(f.invoiceId),null);assert.equal(f.control.posts,1);
});
test("local protected descriptor replacement during final invoice observation prevents confirmation",async t=>{
 const f=await creatorBridgeFixture(t);let reads=0;
 f.bridgeControl.onNative=path=>{
  if(path==="/json/2/account.move/search_read"&&++reads===5)
   f.bridgeControl.descriptor={...f.descriptor,actionId:425};
 };
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_DESCRIPTOR_CHANGED"});
 assert.equal(f.requests.filter(r=>r.operation==="confirm").length,0);
 assert.equal(await f.mappings.get(f.invoiceId),null);
});
