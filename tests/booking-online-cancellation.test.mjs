import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
const deps={...await load("lib/domain/commerce-policy.ts")};
Object.assign(deps,await load("lib/server/crypto.ts"));
Object.assign(deps,await load("lib/domain/booking-operations.ts",deps));
const {createOdooOnlineBookingCancellation,ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256}=await load("lib/server/odoo-online-booking-cancellation.ts",deps);
const code=fs.readFileSync("integrations/odoo/online/tngo_booking_operations_online/actions/cancel_booking.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function fixture(){
 const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,appointmentTypeId:301,customerPartnerId:101,
  customerAccountUserId:"clerk:user_example",instructorChannelId:"instructor_example",scheduleBasedOn:"users",assignmentId:201,mappingRevision:1};
 const request={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",
  operationKey:"tngo:booking:operation:"+"a".repeat(64),kind:"cancel",accountUserId:"clerk:user_example",accountScope:"b".repeat(64),
  requestId:"cancel_request_0001",mapping,startsAt:"2027-10-09T12:00:00.000Z",endsAt:"2027-10-09T13:00:00.000Z",capacity:1,
  bookingId:"instructor_"+"c".repeat(64),nativeEventId:401,nativeSourceSha256:"d".repeat(64),nativeRevision:"2026-10-08T00:00:00.000Z",availabilitySourceSha256:null};
 const source={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,nativeEventId:401,nativeTypeId:301,nativePartnerId:101,
  customerAccountUserId:request.accountUserId,instructorChannelId:mapping.instructorChannelId,assignmentId:201,scheduleBasedOn:"users",mappingRevision:1,
  status:"booked",startsAt:request.startsAt,endsAt:request.endsAt,sourceUpdatedAt:request.nativeRevision,sourceSha256:request.nativeSourceSha256,
  observedAt:request.nativeRevision,payment:"not_required",nativeCurrency:null,grossMinor:null};
 const action={id:801,model_id:[91,"Calendar"],state:"code",group_ids:[5],code,website_published:false,binding_model_id:false,write_date:"2026-10-08 00:00:00"};
 const row={id:401,x_tngo_booking_test:true,x_tngo_booking_cancellation:false,write_date:"2026-10-08 00:00:00"};
 const f={request,source,action,row,reads:0,calls:[],mutations:0,loseAck:false,omitReceipt:false,onCall:null,onSource:null,resultChange:null};
 f.sha=()=>hash(deps.parseBookingOperationRequest(f.request));
 f.rpc=async(model,method,args)=>{
  f.calls.push({model,method,args:structuredClone(args)});
  if(f.onCall)await f.onCall(model,method,args);
  if(method==="run"){
   f.mutations++;
   const p=args.context.tngo_booking;
   const result={schemaVersion:1,operationKey:p.request.operationKey,requestSha256:p.requestSha256,kind:"cancel",nativeEventId:401,status:"cancelled",mode:"test"};
   source.status="cancelled";source.sourceSha256="e".repeat(64);source.sourceUpdatedAt="2026-10-08T01:00:00.000Z";
   row.write_date="2026-10-08 01:00:00";
   if(!f.omitReceipt)row.x_tngo_booking_cancellation={request:p.request,requestSha256:p.requestSha256,result:structuredClone(result)};
   if(f.loseAck)throw Error("Synthetic commit then lost response");
   return f.resultChange?f.resultChange(result):result;
  }
  if(model==="ir.model.data"){
   const moduleName=args.domain[0][2];
   const [res_id,type]=moduleName==="base"?[5,"res.groups"]:moduleName==="calendar"?[91,"ir.model"]:[801,"ir.actions.server"];
   return [{id:res_id,res_id,model:type}];
  }
  const selected={"ir.actions.server":action,"ir.model":{id:91,model:"calendar.event"},"calendar.event":row}[model];
  assert.ok(selected,"Unexpected native model "+model);assert.deepEqual(args.ids,[selected.id]);
  return [Object.fromEntries(["id",...args.fields].map(k=>[k,structuredClone(selected[k])]))];
 };
 f.bridge=createOdooOnlineBookingCancellation({rpc:f.rpc,descriptor:{actionId:801,modelId:91,administratorGroupId:5},
  source:{get:async id=>{assert.equal(id,401);f.reads++;if(f.onSource)await f.onSource();return structuredClone(source);}}});
 return f;
}
const rejects=(promise,code)=>assert.rejects(promise,e=>e.code===code);
test("frozen actual XML source and exact private cancellation request are required",async()=>{
 const f=fixture();
 assert.deepEqual(f.bridge.supportedKinds,["cancel"]);
 assert.equal(createHash("sha256").update(code).digest("hex"),ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256);
 const result=await f.bridge.execute(f.request,f.sha());
 assert.equal(result.status,"cancelled");assert.equal(f.mutations,1);
 const run=f.calls.find(c=>c.method==="run");
 assert.equal(run.model,"ir.actions.server");assert.deepEqual(run.args.ids,[801]);
 assert.equal(run.args.context.active_model,"calendar.event");assert.deepEqual(run.args.context.active_ids,[401]);
 assert.equal(run.args.context.calendar_no_mail,true);
 assert.deepEqual(run.args.context.tngo_booking.request,f.request);
 assert.equal(run.args.context.tngo_booking.requestSha256,f.sha());
 assert.equal(Object.hasOwn(result,"request"),false);
 assert.deepEqual(await f.bridge.lookup(f.request,f.sha()),result);
 assert.deepEqual(await f.bridge.execute(f.request,f.sha()),result);assert.equal(f.mutations,1);
});
test("lost native acknowledgement reconciles only the exact stored receipt without another write",async()=>{
 const f=fixture();f.loseAck=true;
 await assert.rejects(f.bridge.execute(f.request,f.sha()),/lost response/);
 const result=await f.bridge.lookup(f.request,f.sha());
 assert.equal(result.status,"cancelled");assert.equal(f.mutations,1);
});
test("success-shaped response without persisted receipt remains unconfirmed",async()=>{
 const f=fixture();f.omitReceipt=true;
 await rejects(f.bridge.execute(f.request,f.sha()),"NATIVE_BOOKING_RECEIPT_MISSING");assert.equal(f.mutations,1);
 assert.equal(await f.bridge.lookup(f.request,f.sha()),null);
});
test("native source/mapping/account and test marker changes reject before mutation",async t=>{
 for(const [key,value] of [["nativeEventId",999],["nativeTypeId",999],["nativePartnerId",999],["customerAccountUserId","clerk:user_foreign"],
  ["instructorChannelId","foreign"],["assignmentId",999],["mappingRevision",2],["companyId",3],["websiteId",3],
  ["startsAt","2027-10-10T12:00:00.000Z"],["status","attended"],["sourceSha256","f".repeat(64)]]){
  await t.test(key,async()=>{const f=fixture();f.source[key]=value;await assert.rejects(f.bridge.execute(f.request,f.sha()));assert.equal(f.mutations,0);});
 }
 const f=fixture();f.row.x_tngo_booking_test=false;await rejects(f.bridge.execute(f.request,f.sha()),"NATIVE_BOOKING_SCOPE_CHANGED");assert.equal(f.mutations,0);
});
test("action source/model/public binding/groups are pinned before mutation",async t=>{
 for(const [key,value] of [["code",code+"\n# changed"],["model_id",[99,"Foreign"]],["state","multi"],["website_published",true],["binding_model_id",[91,"Calendar"]],["group_ids",[5,8]]]){
  await t.test(key,async()=>{const f=fixture();f.action[key]=value;await rejects(f.bridge.execute(f.request,f.sha()),"NATIVE_BOOKING_ACTION_CHANGED");assert.equal(f.mutations,0);});
 }
});
test("evidence changes during private reads reject and never execute",async()=>{
 const f=fixture();f.onSource=async()=>{f.action.write_date="2026-10-08 02:00:00";};
 await rejects(f.bridge.execute(f.request,f.sha()),"NATIVE_BOOKING_ACTION_CHANGED");assert.equal(f.mutations,0);
});
test("reconciliation rejects corrupted request, result, test marker or reactivated source",async t=>{
 const changes=[
  f=>f.row.x_tngo_booking_cancellation.request.mapping.customerPartnerId=999,
  f=>f.row.x_tngo_booking_cancellation.requestSha256="f".repeat(64),
  f=>f.row.x_tngo_booking_cancellation.result.nativeEventId=999,
  f=>f.row.x_tngo_booking_cancellation.result.extra="private",
  f=>f.row.x_tngo_booking_test=false,
  f=>f.source.status="booked"
 ];
 for(const [i,change] of changes.entries())await t.test(String(i),async()=>{const f=fixture();await f.bridge.execute(f.request,f.sha());change(f);await assert.rejects(f.bridge.lookup(f.request,f.sha()));assert.equal(f.mutations,1);});
});
test("private source changes during receipt lookup never verify stale cancellation",async()=>{
 const f=fixture();await f.bridge.execute(f.request,f.sha());
 let reads=0;f.onSource=async()=>{if(++reads===2)f.source.sourceSha256="f".repeat(64);};
 await rejects(f.bridge.lookup(f.request,f.sha()),"NATIVE_BOOKING_SOURCE_CHANGED");assert.equal(f.mutations,1);
});
test("bad digest, reserve request and caller mutation cannot retarget captured cancellation",async()=>{
 const f=fixture();await rejects(f.bridge.execute(f.request,"f".repeat(64)),"NATIVE_BOOKING_REQUEST_INVALID");assert.equal(f.calls.length,0);
 const g=fixture(),sha=g.sha();g.onCall=async()=>{g.request.nativeEventId=999;g.request.mapping.customerPartnerId=999;};
 await g.bridge.execute(g.request,sha);assert.equal(g.calls.find(c=>c.method==="run").args.context.active_id,401);
 const h=fixture();h.request.kind="reserve";h.request.bookingId=null;h.request.nativeEventId=null;h.request.nativeSourceSha256=null;h.request.nativeRevision=null;h.request.availabilitySourceSha256="a".repeat(64);
 await rejects(h.bridge.execute(h.request,h.sha()),"NATIVE_BOOKING_REQUEST_INVALID");assert.equal(h.calls.length,0);
});

test("native JSONB key ordering preserves exact receipt reconciliation",async()=>{
 const f=fixture();await f.bridge.execute(f.request,f.sha());
 const reverse=value=>Array.isArray(value)?value.map(reverse):value&&typeof value==="object"?Object.fromEntries(Object.entries(value).reverse().map(([k,v])=>[k,reverse(v)])):value;
 f.row.x_tngo_booking_cancellation=reverse(f.row.x_tngo_booking_cancellation);
 const receipt=await f.bridge.lookup(f.request,f.sha());assert.equal(receipt.status,"cancelled");
 assert.equal((await f.bridge.execute(f.request,f.sha())).status,"cancelled");assert.equal(f.mutations,1);
});
