import assert from "node:assert/strict";
import test from "node:test";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const {createNativeOrderFixture,load}=await import(pathToFileURL(resolve(process.cwd(),"tests/support/odoo-native-order-fixture.mjs")));
async function fixture(t){
 const f=await createNativeOrderFixture(t);
 const {createOdooOrderProjection}=await load("lib/server/odoo-order-projection.ts",{...f.cryptoHelpers,...f.sourceModule});
 const objects=new Map();let counter=0;
 const bucket={get:async key=>{const v=objects.get(key);return v?{etag:v.etag,size:Buffer.byteLength(v.body),json:async()=>JSON.parse(v.body)}:null;},
  put:async(key,body,options)=>{const old=objects.get(key);if(options.onlyIf instanceof Headers){if(old)return null;}else if(options.onlyIf.etagMatches!==old?.etag)return null;const etag="review-"+(++counter);objects.set(key,{etag,body});return {etag};}};
 const mappings={get:async id=>{const s=await f.source.get(id);return {schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,
  orderId:s.orderId,courseId:s.courseId,accountUserId:s.accountUserId,sourceVersion:s.sourceVersion,sourceSha256:s.sourceSha256,amountMinor:s.amountMinor,currency:"USD",mode:"test",productId:21,partnerId:34,revision:1};}};
 return {...f,projection:createOdooOrderProjection({bucket,source:f.source,mappings}),objects};
}
test("REPRO: authoritative partial-refund source rejected by unchanged native order projection",async t=>{
 const f=await fixture(t),order=await f.createOrder();await f.pay(order.id);await f.refund(order.id,501,"re_projectionPartial");
 const s=await f.source.get(order.id);assert.equal(s.refundedMinor,501);
 await assert.rejects(f.projection.prepare(order.id),{code:"SOURCE_INVALID"});
 assert.equal(f.objects.size,0);
});
test("REPRO: existing prepared native projection cannot record the changed authoritative partial source",async t=>{
 const f=await fixture(t),order=await f.createOrder();await f.pay(order.id);
 const before=await f.projection.prepare(order.id);assert.equal(before.record.state,"prepared");
 await f.refund(order.id,501,"re_existingProjection");
 await assert.rejects(f.projection.prepare(order.id),{code:"SOURCE_INVALID"});
 assert.equal([...f.objects.values()].map(v=>JSON.parse(v.body))[0].state,"prepared");
});
test("REPRO: completed cumulative full refund following partials also rejected by native projection",async t=>{
 const f=await fixture(t),order=await f.createOrder();await f.pay(order.id);
 await f.refund(order.id,500,"re_projectionFirst");await f.refund(order.id,2000,"re_projectionFinal");
 assert.equal((await f.source.get(order.id)).refundedMinor,2500);
 await assert.rejects(f.projection.prepare(order.id),{code:"SOURCE_INVALID"});
});
