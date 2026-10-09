import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {instructorBookingRequestFixture} from "./helpers/instructor-booking-request-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
const UUID="aff2f581-1fb0-4b2d-b93a-286a0c4386bd",ORIGIN="https://tngo-tv-qa-20261008.odoo.com",APP="http://127.0.0.1:4179";
const code=name=>readFileSync("integrations/odoo/online/tngo_booking_operations_online/actions/"+name+"_booking.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
async function fixture(t){
 const f=await instructorBookingRequestFixture(t),deps={...f.deps,...f.service};
 for(const file of ["lib/domain/booking-payments.ts","lib/server/instructor-booking-payment-evidence.ts","lib/server/instructor-bookings.ts","lib/domain/booking-operations.ts","lib/server/instructor-booking-operations.ts","lib/server/odoo-appointment-reader.ts",
  "lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-cancellation.ts","lib/domain/booking-mappings.ts",
  "lib/server/instructor-booking-mappings.ts","lib/server/odoo-booking-json2.ts","lib/server/odoo-appointment-availability-transport.ts",
  "lib/server/odoo-booking-isolated-session.ts","lib/server/odoo-booking-isolated-json2.ts","lib/server/odoo-appointment-availability.ts","lib/server/instructor-booking-requests.ts",
  "lib/server/instructor-availability.ts","lib/server/odoo-native-commerce.ts","lib/server/booking-app-http.ts","lib/server/isolated-booking-app.ts"])
  {
   const ast=ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest,true);
   const names=ast.statements.filter(ts.isImportDeclaration).flatMap(node=>node.importClause?.isTypeOnly?[]:(node.importClause?.namedBindings?.elements??[]).filter(v=>!v.isTypeOnly).map(v=>v.name.text));
   Object.assign(deps,await load(file,Object.fromEntries(names.filter(name=>name in deps).map(name=>[name,deps[name]]))));
  }
 const clock={now:Date.now()},control={user:{...f.customer,displayName:"Synthetic learner",fullName:null},nativeUuid:UUID,appUuid:UUID,
  requests:[],records:[],runs:0,occupied:false,lose:false,onPost:null,environmentCalls:0};
 const event=f.native.get("calendar.event:51");Object.assign(event,{x_tngo_booking_test:true,x_tngo_booking_request_key:false,x_tngo_booking_reservation:false,x_tngo_booking_cancellation:false});
 Object.assign(f.native.get("appointment.type:31"),{question_ids:[],max_bookings:0,appointment_duration:1,min_schedule_hours:1,max_schedule_days:30});
 for(const [id,model] of [[91,"calendar.event"],[92,"appointment.type"]])f.native.set("ir.model:"+id,{id,model});
 for(const [id,modelId,kind] of [[801,91,"cancel"],[802,92,"reserve"]])f.native.set("ir.actions.server:"+id,{id,model_id:[modelId,"Synthetic"],state:"code",group_ids:[5],code:code(kind),website_published:false,binding_model_id:false,write_date:event.write_date});
 const binding={origin:ORIGIN,databaseIdentity:UUID,neutralizationReceiptSha256:"a".repeat(64),accessScopeReceiptSha256:"b".repeat(64),validUntil:new Date(clock.now+3600000).toISOString()};
 const options={appOrigin:APP,db:f.db,binding,now:()=>clock.now,reservation:{actionId:802,modelId:92,administratorGroupId:5},cancellation:{actionId:801,modelId:91,administratorGroupId:5},
  authenticate:async()=>({user:control.user,clerkSessionPresent:!!control.user}),
  assertEnvironment:async()=>{control.environmentCalls++;return {nativeDatabaseUuid:control.nativeUuid,applicationDatabaseUuid:control.appUuid};},
  assertScope:async b=>assert.equal(b.databaseIdentity,UUID),recordExchange:async p=>control.records.push(p),
  sessionPost:async input=>{
   control.requests.push(input);assert.equal(new URL(input.url).origin,ORIGIN);assert.deepEqual(Object.keys(input).sort(),["body","maximumBytes","signal","url"]);
   const payload=JSON.parse(input.body);let result;
   if(input.url.endsWith("/get_availability_data"))result=control.occupied?{}:{slots:[{weeks:[[{slots:[{url_parameters:"date_time="+encodeURIComponent(event.start)+"&duration=1",available_staff_users:[{id:21}]}]}]]}]};
   else{
    const {model,method,args,kwargs}=payload.params;
    if(method==="run"){
     control.runs++;const {request,requestSha256}=kwargs.context.tngo_booking;
     result={schemaVersion:1,operationKey:request.operationKey,requestSha256,kind:request.kind,nativeEventId:51,status:request.kind==="cancel"?"cancelled":"booked",mode:"test"};
     if(request.kind==="reserve"){assert.equal(control.occupied,false);control.occupied=true;event.x_tngo_booking_request_key=request.operationKey;event.x_tngo_booking_reservation={request,requestSha256,result};}
     else{control.occupied=false;f.status("cancelled");event.x_tngo_booking_cancellation={request,requestSha256,result};}
     if(control.lose){control.lose=false;throw Error("Synthetic lost native acknowledgement after retained receipt");}
    }else{
     let rows;
     if(model==="ir.model.data"){
      const moduleName=kwargs.domain[0][2],name=kwargs.domain[1][2],target=kwargs.domain[2][2];
      const id=moduleName==="base"?5:moduleName==="appointment"?92:moduleName==="calendar"?91:name==="reserve_test_booking"?802:801;rows=[{id,res_id:id,model:target}];
     }else if(method==="search_read")rows=event.x_tngo_booking_request_key===kwargs.domain[0][2]?[event]:[];
     else rows=args[0].map(id=>f.native.get(model+":"+id)).filter(Boolean);
     result=rows.map(row=>Object.fromEntries(["id",...kwargs.fields].map(k=>[k,structuredClone(row[k])])));
    }
   }
   await control.onPost?.(input,payload,result);
   return {destinationUrl:input.url,databaseIdentity:UUID,status:200,contentType:"application/json",redirected:false,body:JSON.stringify({jsonrpc:"2.0",id:payload.id,result})};
  }};
 const repo=deps.createInstructorBookingMappings({db:f.db,now:()=>clock.now}),mapping=structuredClone(await f.requestOptions.mappings.get(f.customer.accountUserId,f.channelId));
 const reviewed=await repo.reviewed("owner@fixture.test",{expectedVersion:0,accountEmail:f.customer.email,mapping,reason:"Synthetic explicit reviewed copy mapping"});
 await repo.verify(reviewed.id,1,{schemaVersion:1,mappingSha256:await deps.bookingMappingSha256(mapping),observedAt:new Date(clock.now).toISOString(),nativeSourceSha256:"c".repeat(64),
  policy:{offeringActive:true,websitePublished:true,scheduleBasedOn:"users",assignmentIds:[21],manageCapacity:false,hasPaymentStep:false,questionCount:0,maxBookings:0,durationMinutes:60,minScheduleHours:1,maxScheduleDays:30,assignmentCapacity:1,shareable:false},
  reservationActionSha256:deps.ONLINE_BOOKING_RESERVATION_SOURCE_SHA256,cancellationActionSha256:deps.ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256,reserveSupported:true,cancelSupported:true});
 const make=()=>deps.createIsolatedBookingApp(options);let app=make();
 const request=(path,body,headers={})=>new Request(APP+path,{method:body===undefined?"GET":"POST",headers:{origin:APP,"content-type":"application/json",...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 async function call(path,body,headers){const response=await app.handle(request(path,body,headers));return {status:response.status,headers:response.headers,body:await response.json()};}
 const avail=()=>call("/api/account/instructors/"+f.selected.instructorSlug+"/availability",{...f.selected.query,capacity:1});
 const op=body=>call("/api/account/bookings/operations",body);
 const reserve=()=>op({action:"reserve",...f.selected});
 const history=()=>call("/api/account/bookings");
 return {...f,deps,repo,reviewed,clock,control,options,make,reload:()=>{app=make();},request,call,avail,op,reserve,history,app};
}
function ok(result){assert.equal(result.status,200,JSON.stringify(result.body));return result.body;}
test("same real handler factories complete availability, reserve, persisted reload, cancel and restored slot with isolated native session transport",async t=>{
 const f=await fixture(t);const before=ok(await f.avail());assert.equal(before.slots.length,1);assert.equal(before.canReserve,true);
 const reserved=ok(await f.reserve());assert.equal(reserved.status,"confirmed");assert.equal(f.control.runs,1);
 f.reload();const history=ok(await f.history());assert.equal(history.bookings.length,1);assert.equal(history.bookings[0].status,"booked");assert.equal(history.bookings[0].monthlyFeeMinor,0);assert.equal(history.bookings[0].dataPricing.tariffId,null);assert.equal(history.bookings[0].dataPricing.amountMinor,null);
 assert.equal(ok(await f.avail()).slots.length,0);assert.equal(ok(await f.reserve()).id,reserved.id);assert.equal(f.control.runs,1);
 const cancelled=ok(await f.op({action:"cancel",requestId:"cancel_isolated_0001",accountScope:f.scope,bookingId:reserved.bookingId}));assert.equal(cancelled.status,"confirmed");assert.equal(cancelled.bookingStatus,"cancelled");
 f.reload();assert.equal(ok(await f.history()).bookings[0].cancellation,"confirmed");assert.equal(ok(await f.avail()).slots.length,1);assert.equal(f.control.runs,2);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations WHERE status='confirmed'").get().n,2);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,1);
 f.control.user={...f.user,displayName:"Synthetic instructor",fullName:null};assert.equal(ok(await f.call("/api/academy-studio/bookings")).bookings[0].status,"cancelled");
 assert.ok(f.control.records.length>0);assert.ok(f.control.records.every(x=>x.databaseIdentity===UUID&&new URL(x.destinationUrl).origin===ORIGIN));
 assert.doesNotMatch(JSON.stringify(history),/x_tngo|requestSha256|customerPartnerId|sessionPost/);
});
test("second account cannot see, cancel or replay another account's persisted booking",async t=>{
 const f=await fixture(t),reserved=ok(await f.reserve());f.control.user={...f.control.user,accountUserId:"clerk:user_other",email:"other@example.invalid"};
 assert.equal(ok(await f.history()).bookings.length,0);assert.equal((await f.op({action:"cancel",requestId:"cancel_foreign_0001",accountScope:f.scope,bookingId:reserved.bookingId})).status,404);
 assert.equal((await f.op({action:"read",operationId:reserved.id,accountScope:f.scope})).status,404);assert.equal(f.control.runs,1);
 f.control.user=null;assert.equal((await f.history()).status,401);
});
test("native and application database replacement mismatch rejects before any native access or local operation",async t=>{
 for(const field of ["nativeUuid","appUuid"]){const f=await fixture(t);f.control[field]="00000000-0000-4000-8000-000000000000";assert.equal((await f.reserve()).body.code,"ISOLATED_BOOKING_ENVIRONMENT_CHANGED");assert.equal(f.control.requests.length,0);assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);}
});
test("same hostname never authorizes an old binding, expired copy, or production app origin",async t=>{
 const f=await fixture(t);for(const change of [{binding:{...f.options.binding,databaseIdentity:"old-copy"}},{appOrigin:"https://tngo.tv"},{assertEnvironment:undefined},{sessionPost:undefined}])assert.throws(()=>f.deps.createIsolatedBookingApp({...f.options,...change}));
 f.clock.now=Date.parse(f.options.binding.validUntil);assert.equal((await f.history()).body.code,"APPOINTMENT_COPY_ACCESS_EXPIRED");assert.equal(f.control.requests.length,0);
});
test("lost native acknowledgement reconciles retained exact receipt after app reload without another native effect",async t=>{
 const f=await fixture(t);f.control.lose=true;const first=ok(await f.reserve());assert.equal(first.status,"outcome_unknown");assert.equal(f.control.runs,1);f.reload();
 const result=ok(await f.op({action:"reconcile",operationId:first.id,accountScope:f.scope}));assert.equal(result.status,"confirmed");assert.equal(f.control.runs,1);assert.equal(ok(await f.history()).bookings.length,1);
});
test("mapping revocation disables both public readiness and mutation using existing reviewed store",async t=>{
 const f=await fixture(t);await f.repo.revoke("owner@fixture.test",f.reviewed.id,2,"Synthetic authority removed");assert.equal((await f.avail()).status,404);assert.notEqual((await f.reserve()).status,200);assert.equal(f.control.runs,0);
});
test("account or environment change during native read withholds response and makes no reservation",async t=>{
 for(const kind of ["account","environment"]){const f=await fixture(t);f.control.onPost=()=>{if(kind==="account")f.control.user={...f.control.user,accountUserId:"clerk:user_changed"};else f.control.appUuid="old-copy";};const result=await f.avail();assert.ok([401,409].includes(result.status));assert.equal(f.control.runs,0);}
});
test("environment change after native commit never reports application confirmation or retries automatically",async t=>{
 const f=await fixture(t);f.control.onPost=(_input,body)=>{if(body.params?.method==="run")f.control.appUuid="old-copy";};const result=await f.reserve();assert.equal(result.status,409);assert.equal(f.control.runs,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations WHERE status='confirmed'").get().n,0);
});
test("shared route restrictions reject foreign origin, oversized or native-identity injection and unknown routes",async t=>{
 const f=await fixture(t);assert.equal((await f.call("/api/account/bookings/operations",{action:"reserve",...f.selected},{origin:"https://foreign.test"})).status,403);
 assert.equal((await f.op({action:"reserve",...f.selected,nativeEventId:51})).status,400);
 assert.equal((await f.op({action:"reserve",padding:"x".repeat(5000)})).status,413);
 assert.equal((await f.call("/api/native/arbitrary",{})).status,404);assert.equal(f.control.runs,0);
});
test("changed pinned action fails closed through actual adapters before native run",async t=>{
 const f=await fixture(t);f.native.get("ir.actions.server:802").code="changed";const result=ok(await f.reserve());assert.equal(result.status,"outcome_unknown");assert.equal(f.control.runs,0);assert.equal(ok(await f.history()).bookings.length,0);
});

test("private JSON2 app requires a precise event descriptor before authentication, storage or native work",async t=>{
 const f=await fixture(t);let calls=0;
 const options={...f.options,transportKind:"json2",getApiKey:async()=>{calls++;return "synthetic";},assertDatabaseIdentity:async()=>{calls++;return UUID;},fetch:async()=>{calls++;throw Error("unexpected native request");}};
 delete options.sessionPost;
 assert.throws(()=>f.deps.createIsolatedBookingApp(options),e=>e.code==="ISOLATED_BOOKING_NOT_CONFIGURED");
 assert.equal(calls,0);assert.equal(f.control.environmentCalls,0);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);
 assert.ok(f.deps.createIsolatedBookingApp({...options,eventSnapshotAction:{actionId:1600,modelId:3714,administratorGroupId:5}}));
 assert.equal(calls,0);
});
