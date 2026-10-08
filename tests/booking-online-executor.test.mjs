import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {load} from "./helpers/studios-fixture.mjs";
import {instructorBookingRequestFixture} from "./helpers/instructor-booking-request-fixture.mjs";
const code=kind=>fs.readFileSync("integrations/odoo/online/tngo_booking_operations_online/actions/"+kind+"_booking.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
const descriptors={reservation:{actionId:802,modelId:92,administratorGroupId:5},cancellation:{actionId:801,modelId:91,administratorGroupId:5}};
async function fixture(t,kinds=["reserve","cancel"]){
 const f=await instructorBookingRequestFixture(t),deps={...f.deps,...f.service};
 for(const path of ["lib/domain/booking-operations.ts","lib/server/odoo-appointment-reader.ts","lib/server/odoo-booking-json2.ts",
  "lib/server/odoo-online-booking-cancellation.ts","lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-executor.ts"])
  Object.assign(deps,await load(path,deps));
 const controls={keyReads:0,httpCalls:[],writes:0,loseReply:false,receiptMissing:false,nativeStatus:"request",onHttp:null,onKey:null};
 const event=f.native.get("calendar.event:51");
 Object.assign(event,{x_tngo_booking_test:true,x_tngo_booking_request_key:false,x_tngo_booking_reservation:false,x_tngo_booking_cancellation:false});
 for(const [name,id,modelId,model,module] of [["cancel",801,91,"calendar.event","calendar"],["reserve",802,92,"appointment.type","appointment"]]){
  f.native.set("ir.actions.server:"+id,{id,model_id:[modelId,model],state:"code",group_ids:[5],code:code(name),website_published:false,binding_model_id:false,write_date:event.write_date});
  f.native.set("ir.model:"+modelId,{id:modelId,model});
  f.native.set("xml:"+name,{id,res_id:id,model:"ir.actions.server"});
  f.native.set("xml:"+module,{id:modelId,res_id:modelId,model:"ir.model"});
 }
 f.native.set("xml:base",{id:5,res_id:5,model:"res.groups"});
 const getApiKey=async()=>{controls.keyReads++;await controls.onKey?.();return "synthetic-test-booking-key";};
 const send=async(url,options)=>{
  const parts=new URL(url).pathname.split("/"),model=parts.at(-2),method=parts.at(-1),args=JSON.parse(options.body);
  assert.equal(new URL(url).origin,"https://tngo-tv.odoo.com");assert.equal(options.headers.authorization,"Bearer synthetic-test-booking-key");
  assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");
  controls.httpCalls.push({model,method,args:structuredClone(args)});
  await controls.onHttp?.({model,method,args});
  let result;
  if(method==="run"){
   controls.writes++;const {request,requestSha256}=args.context.tngo_booking;
   const status=request.kind==="cancel"?"cancelled":controls.nativeStatus;f.status(status);
   const receipt={schemaVersion:1,operationKey:request.operationKey,requestSha256,kind:request.kind,nativeEventId:51,status,mode:"test"};
   const key=request.kind==="cancel"?"x_tngo_booking_cancellation":"x_tngo_booking_reservation";
   if(!controls.receiptMissing)event[key]={request:structuredClone(request),requestSha256,result:structuredClone(receipt)};
   if(request.kind==="reserve")event.x_tngo_booking_request_key=request.operationKey;
   if(controls.loseReply)throw Error("Synthetic HTTP reply lost after native receipt");
   result=receipt;
  }else if(model==="ir.model.data"){
   const moduleName=args.domain[0][2],name=args.domain[1][2];
   result=[f.native.get("xml:"+(moduleName==="tngo_booking_operations_online"?(name==="reserve_test_booking"?"reserve":"cancel"):moduleName))];
  }else if(method==="search_read"){
   assert.equal(model,"calendar.event");assert.equal(args.limit,2);
   result=event.x_tngo_booking_request_key===args.domain[0][2]?[event]:[];
  }else{
   assert.equal(method,"read");result=args.ids.map(id=>f.native.get(model+":"+id)).filter(Boolean);
  }
  if(method!=="run")result=result.map(row=>Object.fromEntries(["id",...args.fields].map(k=>[k,structuredClone(row[k])])));
  return new Response(JSON.stringify(result),{status:200,headers:{"content-type":"application/json"}});
 };
 const options={getApiKey,fetch:send,mappings:f.requestOptions.mappings,now:f.requestOptions.now,
  ...(kinds.includes("reserve")?{reservation:descriptors.reservation}:{}),...(kinds.includes("cancel")?{cancellation:descriptors.cancellation}:{})};
 const composed=deps.createOdooOnlineBookingExecutor(options);
 const service=f.serviceModule.createInstructorBookingRequests({...f.requestOptions,db:f.db,read:composed.read,native:composed.native});
 const reserve=()=>f.asCustomer(()=>service.prepareReservation(f.customer,f.selected));
 const cancel=input=>f.asCustomer(()=>service.prepareCancellation(f.customer,input));
 const advance=id=>f.asCustomer(()=>service.advance(f.customer,id,f.scope));
 const request=id=>JSON.parse(f.raw.prepare("SELECT request_json FROM instructor_booking_operations WHERE id=?").get(id).request_json);
 return {...f,deps,controls,options,composed,service,reserve,cancel,advance,request,event};
}
const rejects=(promise,code)=>assert.rejects(promise,e=>e.code===code);
test("actual journal, native reader, both guarded adapters and JSON2 compose reserve then cancel",async t=>{
 const f=await fixture(t),prepared=await f.reserve();
 assert.equal(f.controls.writes,0);assert.deepEqual(f.composed.native.supportedKinds,["reserve","cancel"]);
 const reserved=await f.advance(prepared.id);
 assert.equal(reserved.status,"confirmed");assert.equal(reserved.bookingStatus,"request");assert.equal(f.controls.writes,1);
 assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_records").get().status,"request");
 assert.ok(f.controls.httpCalls.some(c=>c.model==="ir.actions.server"&&c.method==="run"&&c.args.ids[0]===802));
 const cancelled=await f.cancel({requestId:"cancel_composed_0001",accountScope:f.scope,bookingId:reserved.bookingId});
 const result=await f.advance(cancelled.id);
 assert.equal(result.status,"confirmed");assert.equal(result.bookingStatus,"cancelled");assert.equal(f.controls.writes,2);
 assert.ok(f.controls.httpCalls.some(c=>c.model==="ir.actions.server"&&c.method==="run"&&c.args.ids[0]===801));
 assert.equal((await f.advance(cancelled.id)).status,"confirmed");assert.equal(f.controls.writes,2);
 for(const key of ["customerPartnerId","appointmentTypeId","nativeEventId","x_tngo","sourceSha256","synthetic-test-booking-key"])
  assert.ok(!JSON.stringify(result).includes(key));
});
test("lost JSON2 reply reconciles each exact native receipt without duplicate mutation",async t=>{
 const f=await fixture(t),prepared=await f.reserve();f.controls.loseReply=true;
 assert.equal((await f.advance(prepared.id)).status,"outcome_unknown");assert.equal(f.controls.writes,1);
 f.controls.availabilityMode="none";
 assert.equal((await f.reserve()).id,prepared.id);
 const result=await f.advance(prepared.id);assert.equal(result.status,"confirmed");assert.equal(result.bookingStatus,"request");assert.equal(f.controls.writes,1);
 const cancelled=await f.cancel({requestId:"cancel_composed_lost",accountScope:f.scope,bookingId:result.bookingId});
 assert.equal((await f.advance(cancelled.id)).status,"outcome_unknown");
 assert.equal((await f.advance(cancelled.id)).bookingStatus,"cancelled");assert.equal(f.controls.writes,2);
});
test("configured kinds are immutable and unsupported action never retrieves credentials",async t=>{
 for(const kinds of [[],["cancel"],["reserve"]])await t.test(JSON.stringify(kinds),async t=>{
  const f=await fixture(t,kinds),prepared=await f.reserve(),r=f.request(prepared.id);
  assert.deepEqual(f.composed.native.supportedKinds,kinds);
  assert.throws(()=>f.composed.native.supportedKinds.push("reserve"),TypeError);
  if(!kinds.includes("reserve")){
   const before=f.controls.keyReads;
   await rejects(f.composed.native.execute(r,await f.deps.sha256Hex(JSON.stringify(r))),"NATIVE_BOOKING_KIND_NOT_CONFIGURED");
   assert.equal(f.controls.keyReads,before);assert.equal(f.controls.writes,0);
  }
 });
});
test("mapping revision changed after native effect prevents local confirmation and restores via exact receipt",async t=>{
 const f=await fixture(t),prepared=await f.reserve();let changed=false;
 f.controls.onHttp=async({model,method})=>{if(model==="calendar.event"&&method==="search_read"&&f.controls.writes&&!changed){
  changed=true;const mapping=await f.requestOptions.mappings.get(f.customer.accountUserId,f.channelId);mapping.mappingRevision=2;
 }};
 const result=await f.advance(prepared.id);assert.equal(result.status,"outcome_unknown");assert.equal(f.controls.writes,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,0);
 f.controls.onHttp=null;const mapping=await f.requestOptions.mappings.get(f.customer.accountUserId,f.channelId);mapping.mappingRevision=1;
 assert.equal((await f.advance(prepared.id)).status,"confirmed");assert.equal(f.controls.writes,1);
});
test("native receipt absence and retargeted native event never become a local success",async t=>{
 for(const mode of ["missing","retarget"])await t.test(mode,async t=>{
  const f=await fixture(t),prepared=await f.reserve();
  if(mode==="missing")f.controls.receiptMissing=true;
  else f.controls.onHttp=({model,method})=>{if(f.controls.writes&&model==="calendar.event"&&method==="read")f.event.appointment_booker_id=[999,"Foreign"];};
  assert.equal((await f.advance(prepared.id)).status,"outcome_unknown");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,0);
  assert.equal(f.controls.writes,1);
  if(mode==="missing"){await rejects(f.advance(prepared.id),"BOOKING_RECONCILIATION_UNAVAILABLE");assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"outcome_unknown");assert.equal(f.controls.writes,1);}
 });
});
test("different authenticated account cannot use the composed operation or its native receipt",async t=>{
 const f=await fixture(t),prepared=await f.reserve();f.controls.loseReply=true;
 assert.equal((await f.advance(prepared.id)).status,"outcome_unknown");
 const calls=f.controls.httpCalls.length,foreign={accountUserId:"clerk:user_other",email:"other@fixture.test",provider:"clerk"};
 await f.as(foreign,()=>rejects(f.service.advance(foreign,prepared.id,f.scope),"BOOKING_OPERATION_NOT_FOUND"));
 assert.equal(f.controls.httpCalls.length,calls);assert.equal(f.controls.writes,1);
});
test("descriptor mutation after construction cannot retarget configured native actions",async t=>{
 const f=await fixture(t),prepared=await f.reserve();f.options.reservation={actionId:999,modelId:999,administratorGroupId:999};
 assert.equal((await f.advance(prepared.id)).status,"confirmed");
 assert.equal(f.controls.httpCalls.find(c=>c.method==="run").args.ids[0],802);
});
test("account revocation during protected key retrieval does not disclose or confirm a native result",async t=>{
 const f=await fixture(t),prepared=await f.reserve();let revoked=false;
 f.controls.onKey=()=>{if(!revoked){revoked=true;f.deps.getCustomerContext().user={accountUserId:"clerk:user_other",email:"other@fixture.test",provider:"clerk"};}};
 await assert.rejects(f.advance(prepared.id));
 assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"executing");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,0);
});

test("closed transport failure before native dispatch recovers the same exact key with one native effect",async t=>{
 const f=await fixture(t),prepared=await f.reserve();let interrupted=false;
 f.controls.onHttp=({method})=>{if(method==="run"&&!interrupted){interrupted=true;throw Error("Synthetic request never reached native action");}};
 assert.equal((await f.advance(prepared.id)).status,"outcome_unknown");assert.equal(f.controls.writes,0);
 const saved=f.request(prepared.id);
 const result=await f.advance(prepared.id);assert.equal(result.status,"confirmed");assert.equal(f.controls.writes,1);
 assert.deepEqual(f.request(prepared.id),saved);
 assert.equal(f.controls.httpCalls.filter(c=>c.method==="run").length,2);
 assert.equal((await f.advance(prepared.id)).status,"confirmed");assert.equal(f.controls.writes,1);
});
test("fixed recovery refuses changed native descriptor and keeps a pre-dispatch operation unresolved",async t=>{
 const f=await fixture(t),prepared=await f.reserve();let interrupted=false;
 f.controls.onHttp=({method})=>{if(method==="run"&&!interrupted){interrupted=true;throw Error("Synthetic request did not reach action");}};
 assert.equal((await f.advance(prepared.id)).status,"outcome_unknown");
 f.native.get("ir.actions.server:802").code+="\n# changed";
 await rejects(f.advance(prepared.id),"BOOKING_RECONCILIATION_UNAVAILABLE");
 assert.equal(f.controls.writes,0);assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"outcome_unknown");
});
