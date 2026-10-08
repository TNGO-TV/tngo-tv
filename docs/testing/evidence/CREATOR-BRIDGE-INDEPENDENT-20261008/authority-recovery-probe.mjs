import test from "node:test";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const {creatorBridgeFixture}=await import(pathToFileURL(process.cwd()+"/tests/support/creator-posting-bridge-fixture.mjs"));
test("restoring exact native descriptor reconciles the retained original invoice once",async t=>{
 const f=await creatorBridgeFixture(t);let reads=0;
 f.bridgeControl.onNative=path=>{if(path==="/json/2/account.move/search_read"&&++reads===5)f.metadata["res.company"][0].x_tngo_creator_test_config={...f.config,enabled:false};};
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_POSTING_DESCRIPTOR_CHANGED"});
 assert.equal(await f.mappings.get(f.invoiceId),null);assert.equal(f.control.posts,1);
 f.bridgeControl.onNative=null;f.metadata["res.company"][0].x_tngo_creator_test_config=f.config;
 const result=await f.bridge.run(f.invoiceId);
 assert.equal(result.status,"posted");assert.equal(f.control.posts,1);
 assert.equal((await f.mappings.get(f.invoiceId)).nativeInvoiceId,701);
 assert.equal(f.requests.filter(x=>x.operation==="confirm").length,1);
});
