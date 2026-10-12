import test from "node:test";
import assert from "node:assert/strict";
import {creatorTestCopyApplicationFixture} from "./support/creator-test-copy-application-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await creatorTestCopyApplicationFixture(t);Object.assign(f.deps,await load("lib/server/creator-test-copy-bootstrap.ts",f.deps),await load("lib/domain/creator-invoice-history.ts",f.deps));
 const binding={runtimeId:"creator_private_1234567890abcdef",origin:f.options.origin,accountUserId:f.user.accountUserId,expiresAt:new Date(Date.now()+3600000).toISOString()};
 f.raw.exec(f.deps.CREATOR_TEST_COPY_PRIVATE_SCHEMA);
 f.raw.prepare("INSERT INTO creator_test_copy_private_binding VALUES(1,?,?,?,?,1,1,?,?)").run(binding.runtimeId,binding.origin,f.deps.CREATOR_TEST_COPY_UUID,"https://tngo-tv-test-12102026.odoo.com",binding.accountUserId,binding.expiresAt);
 const ownership=f.deps.createCreatorTestCopyNativeOwnership({db:f.db});
 await f.asOwner(()=>ownership.provision({accountUserId:f.user.accountUserId,expectedRevision:0,requestId:"private-bootstrap-review-001",reason:"Reviewed synthetic private customer binding"}));
 const control={keys:0,calls:0,uuid:f.deps.CREATOR_TEST_COPY_UUID,onKey:null,onFetch:null};
 const options={db:f.db,binding,getApiKey:async()=>{control.keys++;await control.onKey?.();return "synthetic_private_key";},fetch:async(url,init)=>{control.calls++;await control.onFetch?.();assert.equal(url,"https://tngo-tv-test-12102026.odoo.com/json/2/ir.config_parameter/get_param");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");assert.equal(init.cache,"no-store");assert.deepEqual(JSON.parse(init.body),{key:"database.uuid",context:{allowed_company_ids:[1],website_id:1,active_test:false}});const response=Response.json(control.uuid);Object.defineProperty(response,"url",{value:url});return response;}};
 const request=(path="/api/account/invoices",method="GET",origin=binding.origin)=>new Request(binding.origin+path,{method,headers:{origin}});
 const make=()=>f.deps.createCreatorTestCopyBootstrap(options);
 return {...f,binding,ownership,control,options,request,make};
}
test("private bootstrap serves actual shared HTTP after durable scope and independent native checks, and survives recomposition",async t=>{
 const f=await fixture(t);const first=await f.asUser(()=>f.make().dispatch(f.request()));assert.equal(first.status,200);assert.equal((await first.json()).sourceKind,"odoo_native_unpaid");assert.equal(f.control.calls,2);
 const second=await f.asUser(()=>f.make().dispatch(f.request()));assert.equal(second.status,200);assert.equal(f.control.calls,4);assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_entitlements").get().n,0);
 assert.throws(()=>f.raw.prepare("UPDATE creator_test_copy_private_binding SET account_user_id='clerk:user_foreign'").run(),/immutable/);
 assert.throws(()=>f.raw.prepare("DELETE FROM creator_test_copy_private_binding").run(),/immutable/);
});
test("private bootstrap rejects absent/foreign sessions and cross-origin POST before credential access",async t=>{
 const f=await fixture(t);assert.equal((await f.make().dispatch(f.request())).status,401);
 await f.deps.withCustomerContext({user:{...f.user,accountUserId:"clerk:user_foreign"},clerkSessionPresent:true},async()=>assert.equal((await f.make().dispatch(f.request())).status,403));
 await f.asUser(async()=>assert.equal((await f.make().dispatch(f.request("/api/account/subscription","POST","https://foreign.test"))).status,403));assert.equal(f.control.keys,0);
});
test("private bootstrap refuses HTTP/production origins, expired or mismatched local bindings and old native UUID",async t=>{
 const f=await fixture(t);
 for(const origin of ["http://localhost:5196","https://tngo.tv","https://private.test/path"]){assert.throws(()=>f.deps.createCreatorTestCopyBootstrap({...f.options,binding:{...f.binding,origin}}),{code:"CREATOR_PRIVATE_CONFIGURATION_INVALID"});}
 for(const patch of [{runtimeId:"creator_private_mismatch123456789"},{expiresAt:"2020-01-01T00:00:00.000Z"}])await f.asUser(async()=>assert.equal((await f.deps.createCreatorTestCopyBootstrap({...f.options,binding:{...f.binding,...patch}}).dispatch(f.request())).status,503));
 assert.equal(f.control.keys,0);f.control.uuid="old-copy";const r=await f.asUser(()=>f.make().dispatch(f.request()));assert.equal(r.status,503);assert.equal((await r.json()).code,"CREATOR_PRIVATE_NATIVE_IDENTITY_CHANGED");
});
test("private bootstrap captures inputs and detects reviewed ownership revocation during credential access",async t=>{
 const f=await fixture(t),runtime=f.make();f.options.binding={...f.binding,origin:"https://foreign.test"};f.options.fetch=async()=>assert.fail("mutated dependency");
 assert.equal((await f.asUser(()=>runtime.dispatch(f.request()))).status,200);
 f.control.onKey=()=>f.asOwner(()=>f.ownership.revoke({accountUserId:f.user.accountUserId,expectedRevision:1,requestId:"private-bootstrap-revoke-001",reason:"Revoke private scope during credential wait"}));
 const before=f.control.calls;assert.notEqual((await f.asUser(()=>runtime.dispatch(f.request()))).status,200);assert.equal(f.control.calls,before);
});
test("native unpaid invoice projection uses persisted receipt time and passes strict customer UI validation",async t=>{
 const f=await fixture(t),approved=await f.ownership.capture(f.user.accountUserId),stamp="2026-10-09T07:38:54.423Z";
 const value={databaseUuid:f.deps.CREATOR_TEST_COPY_UUID,accountUserId:f.user.accountUserId,sourceKind:"odoo_native_unpaid",ownershipReceiptSha256:approved.receiptSha256,native:{accessGranted:false,invoices:[{nativeInvoiceId:10,number:"INV/2026/00001",state:"posted",paymentState:"not_paid",totalMinor:10000,residualMinor:10000,currency:"USD",storedPdfAvailable:false}]}};
 const payload=JSON.stringify(value);
 f.raw.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES('private-observed','org_tngo','test@fixture.test','creator.copy.native_billing.observed','creator_copy_native_billing',?,'synthetic-observation',?)").run(f.user.accountUserId,payload);
 f.raw.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES('private-observed','org_tngo','tngo.odoo.creator.copy-native-billing.inactive','creator_copy_native_billing',?,?,?)").run(f.user.accountUserId,payload,stamp);
 const response=await f.asUser(()=>f.make().dispatch(f.request()));assert.equal(response.status,200);const history=await response.json();assert.equal(history.records[0].native.observedAt,stamp);assert.equal(f.deps.validCreatorInvoiceHistory(history),true);
 for(const change of [h=>delete h.sourceKind,h=>h.records[0].native.paymentState="paid",h=>h.records[0].native.observedAt=null,h=>h.records[0].invoiceId="in_provider",h=>h.records[0].native.residualMinor=0]){const h=structuredClone(history);change(h);assert.equal(f.deps.validCreatorInvoiceHistory(h),false);}
});

test("private bootstrap checks native UUID again before returning a customer response",async t=>{
 const f=await fixture(t);f.control.onFetch=()=>{if(f.control.calls===2)f.control.uuid="replaced-after-handler";};
 const response=await f.asUser(()=>f.make().dispatch(f.request()));assert.equal(response.status,503);assert.equal((await response.json()).code,"CREATOR_PRIVATE_NATIVE_IDENTITY_CHANGED");
});
test("private identity reader bounds malformed and stalled responses without leaking provider errors",async t=>{
 for(const kind of ["oversized","wrong-url","stalled","exception"]){const f=await fixture(t);f.options.timeoutMs=100;
  f.options.fetch=async url=>{if(kind==="exception")throw Error("private-secret-must-not-escape");const response=kind==="stalled"?new Response(new ReadableStream({start(){}}),{headers:{"content-type":"application/json"}}):Response.json(kind==="oversized"?"x".repeat(300):f.control.uuid);Object.defineProperty(response,"url",{value:kind==="wrong-url"?"https://foreign.test":url});return response;};
  const response=await f.asUser(()=>f.make().dispatch(f.request()));assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:"CREATOR_PRIVATE_NATIVE_UNAVAILABLE"});
 }
});
