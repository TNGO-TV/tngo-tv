import test from "node:test";
import assert from "node:assert/strict";
import {legacySourceFixture} from "./support/legacy-original-source-fixture.mjs";
test("legacy signed source rejects cross-company or substituted object ownership before bytes",async()=>{
 const f=await legacySourceFixture();try{
  assert.deepEqual(Buffer.from(await (await f.get()).arrayBuffer()),f.data);
  for(const metadata of [{organization:"org_other",asset:f.assetId},{organization:"org_tngo",asset:"asset_other"}]){
   f.objects.get(f.key).customMetadata=metadata;assert.equal((await f.get()).status,409);
  }
 }finally{f.raw.close();}
});
test("legacy signed source refuses mismatched upload identity and missing or resized original",async()=>{
 const f=await legacySourceFixture();try{
  f.raw.exec("UPDATE media_uploads SET storage_key='foreign/key'");assert.equal((await f.get()).status,404);
  f.raw.prepare("UPDATE media_uploads SET storage_key=?").run(f.key);f.objects.get(f.key).size++;
  assert.equal((await f.get()).status,409);f.objects.clear();assert.equal((await f.get()).status,409);
 }finally{f.raw.close();}
});
