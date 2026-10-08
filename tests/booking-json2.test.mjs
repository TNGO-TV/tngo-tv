import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
const deps={...await load("lib/domain/commerce-policy.ts"),...await load("lib/server/crypto.ts")};
Object.assign(deps,await load("lib/domain/booking-operations.ts",deps));
const {createOdooBookingJson2}=await load("lib/server/odoo-booking-json2.ts",deps);
const readContext={allowed_company_ids:[1],website_id:1,active_test:false};
const actionContext={...readContext,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true,mail_notify_force_send:false,calendar_no_mail:true};
const config={reservation:{actionId:802,modelId:92,administratorGroupId:5},cancellation:{actionId:801,modelId:91,administratorGroupId:5}};
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function action(kind="reserve"){
 const request={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",
  operationKey:"tngo:booking:operation:"+"a".repeat(64),kind,accountUserId:"clerk:user_example",accountScope:"b".repeat(64),
  requestId:"booking_request_0001",mapping:{schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,appointmentTypeId:301,
   customerPartnerId:101,customerAccountUserId:"clerk:user_example",instructorChannelId:"instructor_example",scheduleBasedOn:"users",assignmentId:201,mappingRevision:1},
  startsAt:"2027-01-09T12:00:00.000Z",endsAt:"2027-01-09T13:00:00.000Z",capacity:1,
  bookingId:kind==="cancel"?"instructor_"+"c".repeat(64):null,nativeEventId:kind==="cancel"?401:null,
  nativeSourceSha256:kind==="cancel"?"d".repeat(64):null,nativeRevision:kind==="cancel"?"2026-10-08T00:00:00.000Z":null,
  availabilitySourceSha256:kind==="reserve"?"d".repeat(64):null};
 const sha=hash(deps.parseBookingOperationRequest(request)),selected=kind==="reserve"?301:401;
 return {ids:[kind==="reserve"?802:801],context:{...actionContext,active_model:kind==="reserve"?"appointment.type":"calendar.event",
  active_id:selected,active_ids:[selected],tngo_booking:{request,requestSha256:sha}}};
}
function fixture(options={}){
 const f={keys:0,calls:[],response:null,onKey:null};
 f.client=createOdooBookingJson2({...config,getApiKey:async()=>{f.keys++;if(f.onKey)return f.onKey();return "synthetic-test-key";},
  fetch:async(url,init)=>{
   f.calls.push({url,init,body:JSON.parse(init.body)});
   if(f.response instanceof Error)throw f.response;
   if(f.response)return f.response;
   const body=JSON.parse(init.body);
   if(url.endsWith("/run")){
    const {request,requestSha256}=body.context.tngo_booking;
    return Response.json({schemaVersion:1,operationKey:request.operationKey,requestSha256,kind:request.kind,nativeEventId:401,status:request.kind==="cancel"?"cancelled":"booked",mode:"test"});
   }
   return Response.json(body.ids.map(id=>Object.fromEntries(["id",...body.fields].map(k=>[k,k==="id"?id:k==="company_id"?1:true]))));
  },...options});
 return f;
}
test("fixed JSON2 reads bind HTTPS TNGo host, company context and nonredirecting private request",async()=>{
 const f=fixture();await f.client.read({model:"website",method:"read",args:{ids:[1],fields:["id","company_id"],context:readContext}});
 assert.equal(f.keys,1);assert.equal(f.calls.length,1);const call=f.calls[0];
 assert.equal(call.url,"https://tngo-tv.odoo.com/json/2/website/read");assert.equal(call.init.headers.authorization,"Bearer synthetic-test-key");
 assert.equal(call.init.redirect,"error");assert.equal(call.init.credentials,"omit");assert.equal(call.init.cache,"no-store");
 assert.deepEqual(call.body.context,readContext);
});
test("exact reservation and cancellation are the only permitted native mutations",async()=>{
 const f=fixture();
 for(const kind of ["reserve","cancel"]){const r=await f.client.rpc("ir.actions.server","run",action(kind));assert.equal(r.kind,kind);}
 assert.equal(f.calls.length,2);
 const mutations=[
  ["calendar.event","create",{vals_list:[{}],context:readContext}],["calendar.event","write",{ids:[401],vals:{active:false},context:readContext}],
  ["calendar.event","action_set_appointment_cancelled",{ids:[401],context:readContext}],
  ["appointment.type","calendar_get_available_slots",{ids:[301],context:readContext}],
  ["res.partner","unlink",{ids:[101],context:readContext}]
 ];
 for(const args of mutations){const before=f.keys;await assert.rejects(f.client.rpc(...args),e=>e.code==="ODOO_BOOKING_OPERATION_NOT_ALLOWED");assert.equal(f.keys,before);}
});
test("unconfigured action, wrong action/model/id, live mode and extra context reject before credentials",async t=>{
 const changes=[
  a=>a.ids=[999],a=>a.context.active_model="sale.order",a=>a.context.active_ids=[301,302],
  a=>a.context.active_id=999,a=>a.context.allowed_company_ids=[3],a=>a.context.website_id=3,
  a=>a.context.calendar_no_mail=false,a=>a.context.sudo=true,a=>a.context.tngo_booking.request.mode="live",
  a=>a.context.tngo_booking.requestSha256="f".repeat(64)
 ];
 for(const [i,change] of changes.entries())await t.test(String(i),async()=>{
  const f=fixture(),args=action();change(args);await assert.rejects(f.client.rpc("ir.actions.server","run",args));
  assert.equal(f.keys,0);assert.equal(f.calls.length,0);
 });
 const f=fixture({reservation:undefined});await assert.rejects(f.client.rpc("ir.actions.server","run",action()));assert.equal(f.keys,0);
});
test("only fixed native fields and exact operation identity search are accepted",async()=>{
 const f=fixture(),read={ids:[401],fields:["id","write_date"],context:readContext};
 for(const [model,args] of [["calendar.event",{...read,fields:["access_token"]}],["res.partner",{...read,fields:["email"]}],
  ["ir.actions.server",{...read,ids:[999],fields:["code"]}],["ir.model",{...read,ids:[999],fields:["model"]}],["unknown",read]]){
  await assert.rejects(f.client.rpc(model,"read",args));assert.equal(f.keys,0);
 }
 const search={domain:[["x_tngo_booking_request_key","=","tngo:booking:operation:"+"a".repeat(64)]],fields:["id","x_tngo_booking_test"],limit:2,order:"id asc",context:actionContext};
 f.response=Response.json([]);assert.deepEqual(await f.client.rpc("calendar.event","search_read",search),[]);
 for(const change of [q=>q.domain=[["id",">",0]],q=>q.limit=100,q=>q.domain.push(["appointment_booker_id","=",999]),q=>q.order="id desc"]){
  const q=structuredClone(search);change(q);const before=f.keys;await assert.rejects(f.client.rpc("calendar.event","search_read",q));assert.equal(f.keys,before);
 }
});
test("malformed, private-extra, foreign-id, duplicate or oversized responses never escape",async t=>{
 const responses=[
  Response.json([{id:1,company_id:1,email:"private@example.test"}]),Response.json([{id:999,company_id:1}]),
  Response.json([{id:1,company_id:1},{id:1,company_id:1}]),Response.json([{id:1}]),
  new Response("<html>private</html>",{headers:{"content-type":"text/html"}}),
  new Response("x".repeat(262145),{headers:{"content-type":"application/json"}}),
  new Response("[]",{headers:{"content-type":"application/json","content-length":"262145"}}),
 ];
 for(const [i,response] of responses.entries())await t.test(String(i),async()=>{
  const f=fixture();f.response=response;await assert.rejects(f.client.read({model:"website",method:"read",args:{ids:[1],fields:["company_id"],context:readContext}}));
  assert.equal(f.calls.length,1);
 });
});
test("HTTP errors, network loss and credential errors do not retry or expose private text",async()=>{
 for(const response of [new Response("private-native-detail",{status:401}),new Response("private-native-detail",{status:503}),new Error("private-network-detail")]){
  const f=fixture();f.response=response;
  await assert.rejects(f.client.rpc("ir.actions.server","run",action()),error=>!String(error).includes("private-"));
  assert.equal(f.calls.length,1);
 }
 const f=fixture();f.onKey=()=>{throw Error("private-key-location");};
 await assert.rejects(f.client.rpc("ir.actions.server","run",action()),e=>e.code==="ODOO_BOOKING_CREDENTIAL_UNAVAILABLE"&&!String(e).includes("private"));
 assert.equal(f.calls.length,0);
});
test("response URL change, invalid action receipt and descriptor retargeting reject",async()=>{
 const f=fixture();f.response=Response.json([]);Object.defineProperty(f.response,"url",{value:"https://foreign.test/read"});
 await assert.rejects(f.client.rpc("ir.actions.server","run",action()));assert.equal(f.calls.length,1);
 const g=fixture();g.response=Response.json({status:"booked",nativeEventId:999});await assert.rejects(g.client.rpc("ir.actions.server","run",action()));
 assert.throws(()=>fixture({reservation:{...config.reservation,actionId:801}}));
 assert.throws(()=>fixture({baseUrl:"https://foreign.test"}));
});
test("captured request cannot change while protected credential retrieval awaits",async()=>{
 const f=fixture(),args=action();let release;
 f.onKey=()=>new Promise(resolve=>{release=()=>resolve("synthetic-test-key");});
 const pending=f.client.rpc("ir.actions.server","run",args);
 while(!release)await new Promise(resolve=>setImmediate(resolve));
 args.context.active_id=999;args.context.tngo_booking.request.mapping.customerPartnerId=999;release();
 await pending;assert.equal(f.calls[0].body.context.active_id,301);
 assert.equal(f.calls[0].body.context.tngo_booking.request.mapping.customerPartnerId,101);
});
