import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {timingSafeEqual} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
import {instructorBookingRequestFixture} from "./helpers/instructor-booking-request-fixture.mjs";
async function fixture(t){
 const f=await instructorBookingRequestFixture(t),deps={...f.deps};
 for(const file of ["lib/domain/booking-payments.ts","lib/server/instructor-booking-payment-evidence.ts","lib/server/instructor-bookings.ts","lib/domain/booking-operations.ts","lib/domain/booking-operation-bridge.ts","lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-cancellation.ts","lib/domain/booking-mappings.ts","lib/server/instructor-booking-mappings.ts","lib/server/instructor-booking-operations.ts","lib/server/booking-operation-bridge.ts"])
  Object.assign(deps,await load(file,deps));
 const clock={now:Date.now()},repo=deps.createInstructorBookingMappings({db:f.db,now:()=>clock.now});
 const mapping=structuredClone(f.controls.mapping),review=await repo.reviewed("owner@fixture.test",{accountEmail:f.customer.email,expectedVersion:0,mapping,reason:"Reviewed native booking test identity"});
 const proof={schemaVersion:1,mappingSha256:await deps.bookingMappingSha256(mapping),observedAt:new Date(clock.now).toISOString(),nativeSourceSha256:"a".repeat(64),
  policy:{offeringActive:true,websitePublished:true,scheduleBasedOn:"users",assignmentIds:[21],manageCapacity:false,hasPaymentStep:false,questionCount:0,maxBookings:0,durationMinutes:60,minScheduleHours:1,maxScheduleDays:30,assignmentCapacity:1,shareable:false},
  reservationActionSha256:deps.ONLINE_BOOKING_RESERVATION_SOURCE_SHA256,cancellationActionSha256:deps.ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256,reserveSupported:true,cancelSupported:true};
 await repo.verify(review.id,1,proof);
 const bridge=deps.createBookingOperationBridgeService({db:f.db,now:()=>clock.now});
 const prepared=await f.reserve();
 const pull=()=>bridge.handle({operation:"pull",operationId:prepared.id});
 const confirm=async(claim,overrides={})=>bridge.handle({operation:"confirm",claim,
  receipt:{schemaVersion:1,operationKey:claim.request.operationKey,requestSha256:claim.requestSha256,kind:claim.request.kind,nativeEventId:51,status:claim.request.kind==="cancel"?"cancelled":"booked",mode:"test"},
  observation:await f.source.get(51),...overrides});
 return {...f,deps,clock,repo,review,proof,bridge,prepared,pull,confirm};
}
test("protected pull/confirm commits exact native observation without a browser session and replays lost confirmation",async t=>{
 const f=await fixture(t),result=await f.pull();assert.equal(result.state,"claimed");
 const confirmed=await f.confirm(result.claim);assert.equal(confirmed.accepted,true);assert.equal(confirmed.operation.status,"confirmed");assert.equal(confirmed.operation.bookingStatus,"booked");
 assert.equal((await f.confirm(result.claim)).replayed,true);
 assert.equal((await f.pull()).state,"complete");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,1);
});
test("pull serializes concurrent attempts and preserves claim identity across recovery",async t=>{
 const f=await fixture(t),results=await Promise.allSettled([f.pull(),f.pull()]);
 const claimed=results.filter(v=>v.status==="fulfilled"&&v.value.state==="claimed");assert.equal(claimed.length,1);
 const first=claimed[0].value.claim;assert.equal((await f.pull()).state,"busy");
 f.clock.now+=31000;const second=(await f.pull()).claim;
 assert.equal(second.claimToken,first.claimToken);assert.equal(second.requestSha256,first.requestSha256);assert.equal(second.version,first.version+1);
 await assert.rejects(f.confirm(first),{code:"BOOKING_OPERATION_CHANGED"});
 assert.equal((await f.confirm(second)).accepted,true);
});
test("claim hash, native identity, stale proof, unsupported policy and revocation reject without false confirmation",async t=>{
 for(const kind of ["hash","claim","partner","scope","expiredObservation","expiredProof","revoked","unsupported"])await t.test(kind,async t=>{
  const f=await fixture(t),{claim}=await f.pull();let overrides={};
  if(kind==="hash")claim.requestSha256="b".repeat(64);
  if(kind==="claim")claim.claimToken=crypto.randomUUID();
  if(["partner","scope","expiredObservation"].includes(kind)){
   const observation=await f.source.get(51);
   if(kind==="partner")observation.nativePartnerId=999;
   if(kind==="scope")observation.companyId=2;
   if(kind==="expiredObservation")observation.observedAt=new Date(f.clock.now-61000).toISOString();
   observation.sourceSha256=await f.deps.nativeBookingSourceSha256(observation);overrides={observation};
  }
  if(kind==="expiredProof")f.clock.now+=600001;
  if(kind==="revoked")await f.repo.revoke("owner@fixture.test",f.review.id,2,"Owner withdrew mapping authority");
  if(kind==="unsupported")await f.repo.verify(f.review.id,2,{...f.proof,policy:{...f.proof.policy,hasPaymentStep:true},reserveSupported:false});
  await assert.rejects(f.confirm(claim,overrides));
  assert.notEqual(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"confirmed");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,0);
 });
});
test("ignored operation claim receipt rolls back before any native execution can be requested",async t=>{
 const f=await fixture(t);
 f.raw.exec("CREATE TRIGGER ignore_operation_claim BEFORE INSERT ON outbox_events WHEN NEW.aggregate_type='instructor_booking_operation' BEGIN SELECT RAISE(IGNORE); END;");
 await assert.rejects(f.pull());assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"prepared");
});
test("native pending instructor approval stays request rather than booked",async t=>{
 const f=await fixture(t),{claim}=await f.pull();f.status("request");
 const receipt={schemaVersion:1,operationKey:claim.request.operationKey,requestSha256:claim.requestSha256,kind:"reserve",nativeEventId:51,status:"request",mode:"test"};
 const result=await f.confirm(claim,{receipt});assert.equal(result.operation.bookingStatus,"request");
});
test("actual booking bridge route rejects browser and unrelated capabilities before database access",async t=>{
 const f=await fixture(t),env={TNGO_ODOO_COMMERCE_TOKEN:"a".repeat(64),TNGO_ODOO_CRM_TOKEN:"b".repeat(64),TNGO_ODOO_CATALOG_TOKEN:"c".repeat(64)};
 const auth=await load("lib/server/odoo-bridge-auth.ts",{timingSafeEqual});let sessions=0;
 const route=await load("app/api/internal/odoo/booking-operations/route.ts",{...f.deps,...auth,env,getD1:()=>({withSession:hint=>{assert.equal(hint,"first-primary");sessions++;return f.db;}})});
 const req=(body,headers={},suffix="")=>new Request("https://tngo.tv/api/internal/odoo/booking-operations"+suffix,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+env.TNGO_ODOO_COMMERCE_TOKEN,...headers},body:JSON.stringify(body)});
 const body={operation:"pull",operationId:f.prepared.id};
 for(const headers of [{authorization:"Bearer "+env.TNGO_ODOO_CRM_TOKEN},{origin:"https://tngo.tv"},{"content-encoding":"gzip"}]){
  const result=await route.POST(req(body,headers));assert.ok([400,401].includes(result.status));assert.equal(result.headers.get("cache-control"),"private, no-store");
 }
 assert.equal((await route.POST(req(body,{},"?debug=1"))).status,400);assert.equal(sessions,0);
 assert.equal((await route.POST(req({x:"x".repeat(33000)}))).status,413);assert.equal(sessions,0);
 const result=await route.POST(req(body));assert.equal(result.status,200);assert.equal((await result.json()).state,"claimed");
 assert.equal(sessions,1);
});

test("mapping revocation at the atomic claim or confirmation boundary blocks the transition",async t=>{
 for(const status of ["executing","confirmed"])await t.test(status,async t=>{
  const f=await fixture(t),claim=status==="confirmed"?(await f.pull()).claim:null;
  const batch=f.db.batch;let revoked=false;
  f.db.batch=async statements=>{if(!revoked&&statements[0].sql.includes("UPDATE instructor_booking_operations")&&statements[0].args[0]===status){
   revoked=true;await f.repo.revoke("owner@fixture.test",f.review.id,2,"Owner revoked at atomic operation boundary");
  }return batch(statements);};
  await assert.rejects(claim?f.confirm(claim):f.pull());
  assert.notEqual(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,status);
 });
});

async function vpsFixture(t){
 const f=await fixture(t),deps={...f.deps},descriptors={reservation:{actionId:802,modelId:92,administratorGroupId:5},cancellation:{actionId:801,modelId:91,administratorGroupId:5}};
 for(const file of ["lib/server/odoo-appointment-reader.ts","lib/server/odoo-booking-json2.ts","lib/server/odoo-online-booking-executor.ts","lib/server/odoo-booking-mapping-verifier.ts","lib/server/booking-operation-bridge-client.ts","lib/server/booking-operation-vps-bridge.ts"])Object.assign(deps,await load(file,deps));
 const event=f.native.get("calendar.event:51"),controls={writes:0,loseNative:false,loseConfirm:false,confirmedThenLost:false,onNative:null,journal:null};
 Object.assign(event,{x_tngo_booking_test:true,x_tngo_booking_request_key:false,x_tngo_booking_reservation:false,x_tngo_booking_cancellation:false});
 Object.assign(f.native.get("appointment.type:31"),{question_ids:[],max_bookings:0,appointment_duration:1,min_schedule_hours:1,max_schedule_days:30});
 for(const [kind,id,modelId,model,module] of [["cancel",801,91,"calendar.event","calendar"],["reserve",802,92,"appointment.type","appointment"]]){
  const code=fs.readFileSync("integrations/odoo/online/tngo_booking_operations_online/actions/"+kind+"_booking.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
  f.native.set("ir.actions.server:"+id,{id,model_id:[modelId,model],state:"code",group_ids:[5],code,website_published:false,binding_model_id:false,write_date:event.write_date});
  f.native.set("ir.model:"+modelId,{id:modelId,model});f.native.set("xml:"+kind,{id,res_id:id,model:"ir.actions.server"});f.native.set("xml:"+module,{id:modelId,res_id:modelId,model:"ir.model"});
 }
 f.native.set("xml:base",{id:5,res_id:5,model:"res.groups"});
 const nativeFetch=async(url,options)=>{
  assert.equal(new URL(url).origin,"https://tngo-tv.odoo.com");assert.equal(options.headers.authorization,"Bearer synthetic-operation-key");
  const parts=new URL(url).pathname.split("/"),model=parts.at(-2),method=parts.at(-1),args=JSON.parse(options.body);await controls.onNative?.({model,method,args});let result;
  if(method==="run"){
   controls.writes++;const {request,requestSha256}=args.context.tngo_booking,status=request.kind==="cancel"?"cancelled":"request";f.status(status);
   result={schemaVersion:1,operationKey:request.operationKey,requestSha256,kind:request.kind,nativeEventId:51,status,mode:"test"};
   event[request.kind==="reserve"?"x_tngo_booking_reservation":"x_tngo_booking_cancellation"]={request:structuredClone(request),requestSha256,result:structuredClone(result)};
   if(request.kind==="reserve")event.x_tngo_booking_request_key=request.operationKey;
   if(controls.loseNative)throw Error("Synthetic lost native reply");
  }else if(model==="ir.model.data"){
   const moduleName=args.domain[0][2],name=args.domain[1][2];result=[f.native.get("xml:"+(moduleName==="tngo_booking_operations_online"?(name==="reserve_test_booking"?"reserve":"cancel"):moduleName))];
  }else if(method==="search_read")result=event.x_tngo_booking_request_key===args.domain[0][2]?[event]:[];
  else result=args.ids.map(id=>f.native.get(model+":"+id)).filter(Boolean);
  if(method!=="run")result=result.map(row=>Object.fromEntries(["id",...args.fields].map(k=>[k,structuredClone(row[k])])));
  return Response.json(result);
 };
 const auth=await load("lib/server/odoo-bridge-auth.ts",{timingSafeEqual});
 const route=await load("app/api/internal/odoo/booking-operations/route.ts",{...deps,...auth,env:{TNGO_ODOO_COMMERCE_TOKEN:"a".repeat(64)},getD1:()=>f.db,
  createBookingOperationBridgeService:options=>deps.createBookingOperationBridgeService({...options,now:()=>f.clock.now})});
 const client=deps.createBookingOperationBridgeClient({origin:"https://tngo.tv",token:"a".repeat(64),fetch:async(url,options)=>{
  assert.equal(options.redirect,"error");const operation=JSON.parse(options.body).operation;
  if(operation==="confirm"&&controls.loseConfirm)throw Error("Synthetic HTTP loss before confirmation");
  const response=await route.POST(new Request(url,options));
  if(operation==="confirm"&&controls.confirmedThenLost)throw Error("Synthetic HTTP loss after confirmation");return response;
 }});
 const journal={transaction:async fn=>fn({read:async()=>structuredClone(controls.journal),write:async state=>{controls.journal=structuredClone(state);}})};
 const runner=deps.createBookingOperationVpsBridge({origin:"https://tngo.tv",client,journal,getApiKey:async()=>"synthetic-operation-key",nativeFetch,...descriptors,now:()=>f.clock.now});
 return {...f,deps,controls,client,runner,run:(id=f.prepared.id)=>runner.run(id,f.review.id)};
}
test("actual VPS client, protected route, JSON2 adapters and journal complete reserve then cancel",async t=>{
 const f=await vpsFixture(t),result=await f.run();assert.equal(result.state,"confirmed");assert.equal(result.bookingStatus,"request");assert.equal(f.controls.writes,1);
 assert.equal(f.controls.journal.pending,null);
 const booking=f.raw.prepare("SELECT id FROM instructor_booking_records").get();
 const cancelled=await f.cancel({requestId:"cancel_bridge_native_001",accountScope:f.scope,bookingId:booking.id});
 f.controls.journal=null;
 const second=await f.run(cancelled.id);assert.equal(second.bookingStatus,"cancelled");assert.equal(f.controls.writes,2);
});
test("lost native reply recovers the immutable claim through native lookup without another native effect",async t=>{
 const f=await vpsFixture(t);f.controls.loseNative=true;await assert.rejects(f.run());assert.equal(f.controls.writes,1);
 f.controls.loseNative=false;assert.equal((await f.run()).state,"busy");f.clock.now+=31000;
 assert.equal((await f.run()).state,"confirmed");assert.equal(f.controls.writes,1);
});
test("lost confirmation before or after commit persists journal and never repeats native action",async t=>{
 for(const mode of ["loseConfirm","confirmedThenLost"])await t.test(mode,async t=>{
  const f=await vpsFixture(t);f.controls[mode]=true;await assert.rejects(f.run());assert.ok(f.controls.journal.pending);assert.equal(f.controls.writes,1);
  f.controls[mode]=false;f.clock.now+=90000;f.status("booked");
  const result=await f.run();assert.equal(result.state,"confirmed");assert.equal(f.controls.writes,1);assert.equal(f.controls.journal.pending,null);
  assert.equal(result.replayed,mode==="confirmedThenLost");
 });
});

test("unsupported native payment policy never dispatches an action through the protected bridge",async t=>{
 const f=await vpsFixture(t);f.native.get("appointment.type:31").has_payment_step=true;
 await assert.rejects(f.run());assert.equal(f.controls.writes,0);assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"prepared");
});
test("native-side mapping revocation prevents local success and keeps the native result ambiguous",async t=>{
 const f=await vpsFixture(t);let revoked=false;
 f.controls.onNative=async({method})=>{if(method==="run"&&!revoked){revoked=true;const row=(await f.repo.snapshot(f.review.id)).row;await f.repo.revoke("owner@fixture.test",row.id,row.version,"Authority revoked during native execution");}};
 await assert.rejects(f.run());assert.equal(f.controls.writes,1);assert.notEqual(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"confirmed");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,0);
});
test("bounded client rejects altered claims, oversized responses, redirects and invalid origins",async t=>{
 const f=await fixture(t),clientModule=await load("lib/server/booking-operation-bridge-client.ts",f.deps),{claim}=await f.pull();
 for(const mode of ["hash","size","redirect","type"])await t.test(mode,async()=>{
  const altered=structuredClone(claim);if(mode==="hash")altered.requestSha256="f".repeat(64);
  const client=clientModule.createBookingOperationBridgeClient({origin:"https://tngo.tv",token:"a".repeat(64),fetch:async()=>{
   if(mode==="size")return Response.json({padding:"x".repeat(66000)});
   if(mode==="type")return new Response("not json");
   const response=Response.json({state:"claimed",claim:altered});if(mode==="redirect")Object.defineProperty(response,"redirected",{value:true});return response;
  }});
  await assert.rejects(client.pull(f.prepared.id));
 });
 assert.throws(()=>clientModule.createBookingOperationBridgeClient({origin:"https://foreign.test",token:"a".repeat(64)}));
});
