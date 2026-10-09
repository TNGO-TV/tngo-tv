import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {load} from "./helpers/studios-fixture.mjs";
const deps={...await load("lib/domain/commerce-policy.ts"),...await load("lib/server/crypto.ts")};
Object.assign(deps,await load("lib/domain/booking-operations.ts",deps),await load("lib/server/odoo-booking-fresh-copy-profile.ts"),await load("lib/server/odoo-booking-private-copy-profile.ts"));
const {createOdooOnlineBookingReservation,createOdooPrivateCopyBookingReservation,ONLINE_BOOKING_RESERVATION_SOURCE_SHA256}=await load("lib/server/odoo-online-booking-reservation.ts",deps);
const code=fs.readFileSync("integrations/odoo/online/tngo_booking_operations_online/actions/reserve_booking.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function fixture(fresh=false){
 const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,appointmentTypeId:301,customerPartnerId:101,
  customerAccountUserId:"clerk:user_example",instructorChannelId:"instructor_example",scheduleBasedOn:"users",assignmentId:201,mappingRevision:1};
 const request={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",
  operationKey:"tngo:booking:operation:"+"a".repeat(64),kind:"reserve",accountUserId:"clerk:user_example",accountScope:"b".repeat(64),
  requestId:"reserve_request_0001",mapping,startsAt:"2027-01-09T12:00:00.000Z",endsAt:"2027-01-09T13:00:00.000Z",capacity:1,
  bookingId:null,nativeEventId:null,nativeSourceSha256:null,nativeRevision:null,availabilitySourceSha256:"d".repeat(64)};
 const source={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,nativeEventId:401,nativeTypeId:301,nativePartnerId:101,
  customerAccountUserId:request.accountUserId,instructorChannelId:mapping.instructorChannelId,assignmentId:201,scheduleBasedOn:"users",mappingRevision:1,
  status:"booked",startsAt:request.startsAt,endsAt:request.endsAt,sourceUpdatedAt:"2026-10-08T00:00:00.000Z",sourceSha256:"e".repeat(64),
  observedAt:"2026-10-08T00:00:00.000Z",payment:"not_required",nativeCurrency:null,grossMinor:null};
 const action={id:802,model_id:[92,"Appointment"],state:"code",group_ids:[5],code:fresh?fs.readFileSync("integrations/odoo/online/tngo_booking_operations_copy_20261009/actions/reserve_booking.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim():code,website_published:false,binding_model_id:false,write_date:"2026-10-08 00:00:00"};
 const f={request,mapping:structuredClone(mapping),source,action,rows:[],calls:[],mutations:0,loseAck:false,omitReceipt:false,onCall:null,onSource:null,resultChange:null};
 f.sha=()=>hash(deps.parseBookingOperationRequest(f.request));
 f.rpc=async(model,method,args)=>{
  f.calls.push({model,method,args:structuredClone(args)});
  if(f.onCall)await f.onCall(model,method,args);
  if(method==="run"){
   f.mutations++;const p=args.context.tngo_booking;
   const result={schemaVersion:1,operationKey:p.request.operationKey,requestSha256:p.requestSha256,kind:"reserve",nativeEventId:401,status:"booked",mode:"test"};
   if(!f.omitReceipt)f.rows=[{id:401,x_tngo_booking_test:true,x_tngo_booking_request_key:p.request.operationKey,write_date:"2026-10-08 00:00:00",
    x_tngo_booking_reservation:{request:structuredClone(p.request),requestSha256:p.requestSha256,result:structuredClone(result)}}];
   if(f.loseAck)throw Error("Synthetic commit then lost response");
   return f.resultChange?f.resultChange(result):result;
  }
  if(model==="calendar.event"){
   assert.equal(method,"search_read");assert.deepEqual(args.domain,[["x_tngo_booking_request_key","=",request.operationKey]]);
   assert.equal(args.limit,2);assert.equal(args.order,"id asc");return structuredClone(f.rows);
  }
  if(model==="ir.model.data"){
   const moduleName=args.domain[0][2];
   const [res_id,type]=moduleName==="base"?[5,"res.groups"]:moduleName==="appointment"?[92,"ir.model"]:[802,"ir.actions.server"];
   return [{id:res_id,res_id,model:type}];
  }
  const row={"ir.actions.server":action,"ir.model":{id:92,model:"appointment.type"}}[model];
  assert.ok(row,"Unexpected native model "+model);assert.deepEqual(args.ids,[row.id]);
  return [Object.fromEntries(["id",...args.fields].map(k=>[k,structuredClone(row[k])]))];
 };
 f.bridge=(fresh?options=>createOdooPrivateCopyBookingReservation(options,true):createOdooOnlineBookingReservation)({rpc:f.rpc,descriptor:{actionId:802,modelId:92,administratorGroupId:5},
  mappings:{get:async(account,channel)=>{assert.equal(account,"clerk:user_example");assert.equal(channel,"instructor_example");return structuredClone(f.mapping);}},
  source:async(r,id)=>{assert.equal(id,401);assert.equal(r.mapping.customerPartnerId,101);if(f.onSource)await f.onSource();return structuredClone(f.source);}});
 return f;
}
const rejects=(promise,code)=>assert.rejects(promise,e=>e.code===code);
test("actual reservation XML enforces native capacity, replay and simulated rollback",()=>{
 const result=spawnSync("python3",["tests/odoo_online_booking_reservation_test.py"],{cwd:process.cwd(),encoding:"utf8",env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"},timeout:30000});
 assert.equal(result.error,undefined);assert.equal(result.status,0,result.stdout+"\n"+result.stderr);
});
test("frozen action and exact request are verified before native reservation and reconciliation",async()=>{
 const f=fixture();
 assert.deepEqual(f.bridge.supportedKinds,["reserve"]);
 assert.equal(createHash("sha256").update(code).digest("hex"),ONLINE_BOOKING_RESERVATION_SOURCE_SHA256);
 const result=await f.bridge.execute(f.request,f.sha());
 assert.equal(result.nativeEventId,401);assert.equal(f.mutations,1);
 const run=f.calls.find(c=>c.method==="run");assert.deepEqual(run.args.ids,[802]);assert.equal(run.args.context.active_model,"appointment.type");
 assert.deepEqual(run.args.context.active_ids,[301]);assert.equal(run.args.context.calendar_no_mail,true);
 assert.deepEqual(await f.bridge.lookup(f.request,f.sha()),result);
 assert.deepEqual(await f.bridge.execute(f.request,f.sha()),result);assert.equal(f.mutations,1);
});
test("lost response uses exact native receipt with no second creation",async()=>{
 const f=fixture();f.loseAck=true;await assert.rejects(f.bridge.execute(f.request,f.sha()),/lost response/);
 assert.equal((await f.bridge.lookup(f.request,f.sha())).status,"booked");assert.equal(f.mutations,1);
});
test("success-shaped native result without persisted event receipt stays unconfirmed",async()=>{
 const f=fixture();f.omitReceipt=true;await rejects(f.bridge.execute(f.request,f.sha()),"NATIVE_BOOKING_RECEIPT_MISSING");
 assert.equal(f.mutations,1);assert.equal(await f.bridge.lookup(f.request,f.sha()),null);
});
test("duplicate request key records and receipt retargeting never verify",async t=>{
 for(const change of [
  f=>f.rows.push({...structuredClone(f.rows[0]),id:999}),f=>f.rows[0].id=999,f=>f.rows[0].x_tngo_booking_test=false,
  f=>f.rows[0].x_tngo_booking_reservation.request.mapping.customerPartnerId=999,
  f=>f.rows[0].x_tngo_booking_reservation.result.nativeEventId=999,
  f=>f.rows[0].x_tngo_booking_reservation.result.extra=true,
  f=>f.rows[0].x_tngo_booking_request_key="other",
 ])await t.test(String(change),async()=>{const f=fixture();await f.bridge.execute(f.request,f.sha());change(f);await assert.rejects(f.bridge.lookup(f.request,f.sha()));assert.equal(f.mutations,1);});
});
test("current native account, assignment, time, status and company are checked independently",async t=>{
 for(const [key,value] of [["nativePartnerId",999],["nativeTypeId",999],["nativeEventId",999],["companyId",3],["websiteId",3],
  ["customerAccountUserId","clerk:user_other"],["instructorChannelId","other"],["assignmentId",999],["mappingRevision",2],
  ["startsAt","2027-01-09T13:00:00.000Z"],["status","cancelled"]]){
  await t.test(key,async()=>{const f=fixture();await f.bridge.execute(f.request,f.sha());f.source[key]=value;await rejects(f.bridge.lookup(f.request,f.sha()),"NATIVE_BOOKING_SCOPE_CHANGED");});
 }
});
test("current mapping changes before execution or during source proof prevent confirmation",async()=>{
 const f=fixture();f.mapping.customerPartnerId=999;await rejects(f.bridge.execute(f.request,f.sha()),"BOOKING_AUTHORITY_CHANGED");assert.equal(f.mutations,0);
 const g=fixture();g.onSource=async()=>{g.mapping.mappingRevision=2;};await rejects(g.bridge.execute(g.request,g.sha()),"BOOKING_AUTHORITY_CHANGED");assert.equal(g.mutations,1);
});
test("changed action identity/source/public binding never executes",async t=>{
 for(const [key,value] of [["code",code+"\n# changed"],["state","multi"],["website_published",true],["group_ids",[5,9]],["binding_model_id",[92,"Appointment"]]]){
  await t.test(key,async()=>{const f=fixture();f.action[key]=value;await rejects(f.bridge.execute(f.request,f.sha()),"NATIVE_BOOKING_ACTION_CHANGED");assert.equal(f.mutations,0);});
 }
});
test("JSONB key order and later native confirmation preserve immutable original receipt",async()=>{
 const f=fixture();await f.bridge.execute(f.request,f.sha());
 const reverse=v=>Array.isArray(v)?v.map(reverse):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reverse(x)])):v;
 f.rows[0].x_tngo_booking_reservation=reverse(f.rows[0].x_tngo_booking_reservation);
 f.rows[0].x_tngo_booking_reservation.result.status="request";
 assert.equal((await f.bridge.lookup(f.request,f.sha())).status,"request");assert.equal(f.mutations,1);
});
test("native source changes during receipt verification leave outcome unconfirmed",async()=>{
 const f=fixture();let reads=0;f.onSource=async()=>{if(++reads===2)f.source.sourceSha256="f".repeat(64);};
 await rejects(f.bridge.execute(f.request,f.sha()),"NATIVE_BOOKING_SOURCE_CHANGED");assert.equal(f.mutations,1);
});

test("fresh reservation filters archived availability but keeps inactive receipt lookups and strict transport guards",async()=>{
 const {createOdooBookingFreshCopyJson2}=await load("lib/server/odoo-booking-json2.ts",deps);
 for(const fresh of [false,true]){
  const f=fixture(fresh);await f.bridge.execute(f.request,f.sha());
  const run=f.calls.find(c=>c.method==="run");assert.equal(run.args.context.active_test,fresh);
  assert.ok(f.calls.filter(c=>c.method!=="run").every(c=>c.args.context.active_test===false));
  if(fresh){
   let sends=0;const t=createOdooBookingFreshCopyJson2({reservation:{actionId:802,modelId:92,administratorGroupId:5},getApiKey:async()=>"synthetic",fetch:async()=>{sends++;return Response.json(f.rows[0].x_tngo_booking_reservation.result);}});
   assert.equal((await t.rpc(run.model,run.method,run.args)).status,"booked");assert.equal(sends,1);
   const historicalContext=structuredClone(run.args);historicalContext.context.active_test=false;
   await assert.rejects(t.rpc(run.model,run.method,historicalContext));assert.equal(sends,1);
  }
 }
});
