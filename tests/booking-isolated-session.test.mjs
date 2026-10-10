import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
const deps={...await load("lib/domain/commerce-policy.ts"),...await load("lib/server/crypto.ts")};
Object.assign(deps,await load("lib/domain/booking-operations.ts",deps));
Object.assign(deps,await load("lib/server/odoo-booking-json2.ts",deps),await load("lib/server/odoo-appointment-availability-transport.ts",deps));
const {createOdooBookingIsolatedSession:create,APPOINTMENT_TEST_COPY_ORIGIN:ORIGIN}=await load("lib/server/odoo-booking-isolated-session.ts",deps);
const context={allowed_company_ids:[1],website_id:1,active_test:false};
const readArgs=()=>({ids:[1],fields:["id","company_id"],context:structuredClone(context)});
function fixture(){
 const f={now:Date.parse("2026-10-08T23:00:00.000Z"),calls:[],scopes:[],records:[],mutate:null,onScope:null,onPost:null,onRecord:null};
 f.binding={origin:ORIGIN,databaseIdentity:"synthetic_copy_identity",neutralizationReceiptSha256:"a".repeat(64),accessScopeReceiptSha256:"b".repeat(64),validUntil:"2026-10-09T00:00:00.000Z"};
 f.options={binding:f.binding,now:()=>f.now,timeoutMs:1000,reservation:{actionId:802,modelId:92,administratorGroupId:5},cancellation:{actionId:801,modelId:91,administratorGroupId:5},assertScope:async(binding,call)=>{f.scopes.push(structuredClone(call));await f.onScope?.(binding,call);},recordExchange:async proof=>{await f.onRecord?.(proof);f.records.push(proof);},sessionPost:async request=>{
  f.calls.push(request);await f.onPost?.(request);const body=JSON.parse(request.body);
  const result=request.url.endsWith("/get_availability_data")?{slots:[]}:body.params.method==="run"?{schemaVersion:1,operationKey:body.params.kwargs.context.tngo_booking.request.operationKey,requestSha256:body.params.kwargs.context.tngo_booking.requestSha256,kind:"reserve",nativeEventId:401,status:"request",mode:"test"}:[{id:1,company_id:[1,"Synthetic"]}];
  const response={destinationUrl:request.url,databaseIdentity:"synthetic_copy_identity",status:200,contentType:"application/json",redirected:false,body:JSON.stringify({jsonrpc:"2.0",id:body.id,result})};f.mutate?.(response,body);return response;
 }};f.make=()=>create(f.options);return f;
}
test("isolated session read preserves closed validation and records the actual destination without forwarding a bearer",async()=>{
 const f=fixture(),x=f.make(),result=await x.rpc("website","read",readArgs());assert.equal(result[0].id,1);assert.equal(f.calls.length,1);
 const call=f.calls[0],body=JSON.parse(call.body);assert.equal(call.url,ORIGIN+"/web/dataset/call_kw");assert.deepEqual(Object.keys(call).sort(),["body","maximumBytes","signal","url"]);assert.deepEqual(body.params,{model:"website",method:"read",args:[[1]],kwargs:{fields:["id","company_id"],context}});assert.doesNotMatch(JSON.stringify(call),/Bearer|authorization|isolated-session-validation-only|Cookie/);
 assert.equal(f.scopes.length,2);assert.equal(f.records[0].protocol,"odoo-session-jsonrpc");assert.equal(f.records[0].origin,ORIGIN);assert.equal(f.records[0].logicalUrl,"https://tngo-tv.odoo.com/json/2/website/read");assert.equal(f.records[0].destinationUrl,call.url);assert.equal(f.records[0].databaseIdentity,f.binding.databaseIdentity);assert.match(f.records[0].requestSha256,/^[a-f0-9]{64}$/);assert.match(f.records[0].responseSha256,/^[a-f0-9]{64}$/);assert.equal(Object.hasOwn(f.records[0],"body"),false);
});
test("public availability uses exact copy endpoint and native JSON-RPC envelope",async()=>{const f=fixture(),x=f.make();assert.deepEqual(await x.availability({typeId:301,assignmentId:201,scheduleBasedOn:"resources",capacity:2,month:10,year:2026}),{slots:[]});assert.equal(f.calls[0].url,ORIGIN+"/appointment/301/get_availability_data");const body=JSON.parse(f.calls[0].body);assert.equal(body.params.resource_selected_id,201);assert.equal(body.params.timezone,"UTC");assert.equal(f.records[0].kind,"availability");});
test("raw call_kw action result survives without UI action cleaning",async()=>{
 const f=fixture(),x=f.make(),mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,appointmentTypeId:301,customerPartnerId:101,customerAccountUserId:"clerk:user_example",instructorChannelId:"instructor_example",scheduleBasedOn:"users",assignmentId:201,mappingRevision:1};
 const request=deps.parseBookingOperationRequest({schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",operationKey:"tngo:booking:operation:"+"a".repeat(64),kind:"reserve",accountUserId:"clerk:user_example",accountScope:"b".repeat(64),requestId:"reserve_request_0001",mapping,startsAt:"2027-01-09T12:00:00.000Z",endsAt:"2027-01-09T13:00:00.000Z",capacity:1,bookingId:null,nativeEventId:null,nativeSourceSha256:null,nativeRevision:null,availabilitySourceSha256:"d".repeat(64)}),requestSha256=await deps.sha256Hex(JSON.stringify(request));
 const result=await x.rpc("ir.actions.server","run",{ids:[802],context:{...context,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true,mail_notify_force_send:false,calendar_no_mail:true,active_model:"appointment.type",active_id:301,active_ids:[301],tngo_booking:{request,requestSha256}}});
 assert.equal(result.nativeEventId,401);assert.equal(result.status,"request");const body=JSON.parse(f.calls[0].body);assert.equal(body.params.model,"ir.actions.server");assert.equal(body.params.method,"run");assert.deepEqual(body.params.args,[[802]]);assert.equal(Object.hasOwn(body.params.kwargs,"ids"),false);
});
test("production origin, unverified/expired binding and unexpected credential options cannot configure",async t=>{
 for(const [name,change] of [["production",f=>f.binding.origin="https://tngo-tv.odoo.com"],["lookalike",f=>f.binding.origin=ORIGIN+".evil.test"],["missing scope",f=>f.binding.accessScopeReceiptSha256=""],["missing neutralization",f=>f.binding.neutralizationReceiptSha256=""],["missing database",f=>f.binding.databaseIdentity=""],["expired",f=>f.binding.validUntil="2026-10-08T22:59:59.000Z"],["normalized invalid calendar date",f=>f.binding.validUntil="2027-02-30T00:00:00.000Z"],["new key loader",f=>f.options.getApiKey=async()=>"do not use"],["missing session executor",f=>delete f.options.sessionPost],["missing authority",f=>delete f.options.assertScope],["missing actual destination recorder",f=>delete f.options.recordExchange]])await t.test(name,()=>{const f=fixture();change(f);assert.throws(f.make);assert.equal(f.calls.length,0);});
});
test("generic writes, foreign scope, arbitrary action and broad searches reject before session access",async()=>{
 for(const [model,method,args] of [["res.partner","create",{...readArgs(),vals_list:[{}]}],["website","read",{...readArgs(),context:{...context,allowed_company_ids:[3]}}],["calendar.event","search_read",{domain:[],fields:["id"],limit:100,order:"id asc",context}],["ir.actions.server","read",{...readArgs(),ids:[999],fields:["code"]}],["res.users","read",{...readArgs(),fields:["password"]}]]){const f=fixture();await assert.rejects(f.make().rpc(model,method,args));assert.equal(f.calls.length,0);assert.equal(f.scopes.length,0);}
});
test("per-call fixture authority denial and post-call revocation withhold results",async()=>{
 const f=fixture();f.onScope=()=>{throw Error("Synthetic fixture not permitted");};await assert.rejects(f.make().rpc("website","read",readArgs()));assert.equal(f.calls.length,0);
 const g=fixture();g.onScope=()=>{if(g.scopes.length===2)throw Error("Synthetic revoked");};await assert.rejects(g.make().rpc("website","read",readArgs()));assert.equal(g.calls.length,1);assert.equal(g.records.length,0);
});
test("wrong origin/database, redirects, errors, malformed and oversized responses fail closed",async t=>{
 for(const [name,change] of [["production destination",r=>r.destinationUrl="https://tngo-tv.odoo.com/web/dataset/call_kw"],["wrong database",r=>r.databaseIdentity="other_copy"],["redirect",r=>r.redirected=true],["unauthorized",r=>r.status=401],["HTML",r=>r.contentType="text/html"],["oversize",r=>r.body="x".repeat(262145)],["bad JSON",r=>r.body="{"],["wrong RPC ID",r=>{const p=JSON.parse(r.body);p.id="wrong";r.body=JSON.stringify(p);}],["RPC error",r=>r.body=JSON.stringify({jsonrpc:"2.0",id:1,error:{message:"private data"}})],["extra envelope",r=>{const p=JSON.parse(r.body);p.extra=true;r.body=JSON.stringify(p);} ]])await t.test(name,async()=>{const f=fixture();f.mutate=change;await assert.rejects(f.make().rpc("website","read",readArgs()));assert.equal(f.records.length,0);});
});
test("expiry before dispatch, after native response and during evidence persistence blocks return",async()=>{
 const f=fixture(),x=f.make();f.now=Date.parse(f.binding.validUntil);await assert.rejects(x.rpc("website","read",readArgs()));assert.equal(f.calls.length,0);
 for(const stage of ["onPost","onRecord"]){const g=fixture();g[stage]=()=>{g.now=Date.parse(g.binding.validUntil);};await assert.rejects(g.make().rpc("website","read",readArgs()));assert.equal(g.calls.length,1);}
});
test("stalled session, authority and evidence callbacks are bounded by adapter timeout",async()=>{
 for(const stage of ["onPost","onScope","onRecord"]){const f=fixture();f.options.timeoutMs=100;f[stage]=()=>new Promise(()=>{});const start=Date.now();await assert.rejects(f.make().rpc("website","read",readArgs()));assert.ok(Date.now()-start<1000);}
});
test("lost reply or missing evidence is surfaced without automatic native retry",async()=>{for(const stage of ["onPost","onRecord"]){const f=fixture();f[stage]=()=>{throw Error("Synthetic lost acknowledgement");};await assert.rejects(f.make().rpc("website","read",readArgs()));assert.equal(f.calls.length,1);}});
test("constructor snapshots target and dependencies; callback argument mutation cannot rewrite dispatch",async()=>{const f=fixture(),x=f.make();f.binding.origin="https://tngo-tv.odoo.com";f.options.sessionPost=()=>{throw Error("replaced");};f.onScope=(_binding,call)=>{if(call.kind==="model")call.args.ids=[999];};await x.rpc("website","read",readArgs());assert.equal(f.calls[0].url,ORIGIN+"/web/dataset/call_kw");assert.deepEqual(JSON.parse(f.calls[0].body).params.args,[[1]]);});
