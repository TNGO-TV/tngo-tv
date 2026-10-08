import test from "node:test";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const {creatorBridgeFixture}=await import(pathToFileURL(process.cwd()+"/tests/support/creator-posting-bridge-fixture.mjs"));
test("independent: native partner rebind after lost acknowledgement rejects the old mapping proof",async t=>{
 const f=await creatorBridgeFixture(t);f.bridgeControl.loseConfirm=true;
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_BRIDGE_UNAVAILABLE"});
 f.rows["res.partner"][0].x_tngo_creator_account="clerk:user_foreign";
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_NATIVE_CHANGED"});
 assert.equal(f.control.posts,1);assert.equal(f.requests.filter(x=>x.operation==="confirm").length,1);
});
test("independent: Worker confirmation audit failure and concurrent exact recovery create one durable pair",async t=>{
 const f=await creatorBridgeFixture(t);
 f.bridgeControl.onWorker=body=>{if(body.operation==="confirm")f.databaseControl.skipOutbox=true;};
 await assert.rejects(f.bridge.run(f.invoiceId));
 const pending=f.journalState().pending;assert.equal(await f.mappings.get(f.invoiceId),null);
 f.bridgeControl.onWorker=null;f.databaseControl.skipOutbox=false;
 const outcomes=await Promise.all([f.worker.handle(pending),f.worker.handle(pending),f.worker.handle(pending)]);
 assert.equal(outcomes.every(x=>x.accepted),true);
 const counts=f.raw.prepare("SELECT (SELECT count(*) FROM audit_events WHERE entity_type='creator_native_posting' AND action='creator.native_invoice.posting_confirmed') AS audit,(SELECT count(*) FROM outbox_events WHERE aggregate_type='creator_native_posting' AND id LIKE 'creator_native_posting_confirmed_%') AS outbox").get();
 assert.deepEqual({...counts},{audit:1,outbox:1});assert.equal(f.control.posts,1);
});
test("independent: current native configuration revoked during final financial observation cannot confirm",async t=>{
 const f=await creatorBridgeFixture(t);let invoiceSearches=0,revoked=false;
 f.bridgeControl.onNative=path=>{
  if(path==="/json/2/account.move/search_read"&&++invoiceSearches===5){
   revoked=true;f.metadata["res.company"][0].x_tngo_creator_test_config={...f.config,enabled:false};
  }
 };
 let result,error;
 try{result=await f.bridge.run(f.invoiceId);}catch(e){error=e.code;}
 const mapping=await f.mappings.get(f.invoiceId);
 console.log(JSON.stringify({probe:"descriptor-revoked-during-final-invoice-observation",revoked,invoiceSearches,
  nativePosts:f.control.posts,result,error:error??null,confirmed:!!mapping,confirmCalls:f.requests.filter(x=>x.operation==="confirm").length}));
 assert.equal(revoked,true);assert.equal(error,"CREATOR_POSTING_DESCRIPTOR_CHANGED");
 assert.equal(mapping,null);
});
