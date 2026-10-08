import test from "node:test";
import assert from "node:assert/strict";
import {instructorBookingFixture} from "./support/instructor-booking-fixture.mjs";
import {load,insert} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await instructorBookingFixture(t);
 insert(f.raw,"organization_memberships",{id:"booking-fixture-owner",organization_id:"org_tngo",user_email:"owner@fixture.test",role:"owner",status:"active"});
 insert(f.raw,"academy_instructor_profiles",{channel_id:f.channelId,organization_id:"org_tngo",display_name:"Reviewed instructor",created_by:"owner@fixture.test",updated_by:"owner@fixture.test"});
 f.raw.prepare("UPDATE academy_instructor_profiles SET verification_status='verified',verification_evidence_json='{}',verification_evidence_sha256=?,verified_by=?,verified_at=CURRENT_TIMESTAMP,status='active',version=2 WHERE channel_id=?").run("1".repeat(64),"owner@fixture.test",f.channelId);
 const {eventId,...mapping}=f.mapping;void eventId;
 const controls={mapping:structuredClone(mapping),nativeCalls:0,availabilityCalls:0,availabilityMode:"available",onAvailability:null,onRead:null,loseAck:false};
 const now=Date.now(),day=new Date(now+10*86400000);day.setUTCHours(0,0,0,0);
 const start=new Date(day.getTime()+12*3600000),end=new Date(start.getTime()+3600000);
 const event=f.native.get("calendar.event:51");event.start=start.toISOString().slice(0,19).replace("T"," ");event.stop=end.toISOString().slice(0,19).replace("T"," ");
 Object.assign(f.native.get("appointment.type:31"),{website_published:true,manage_capacity:false});
 const read=async query=>{controls.onRead?.(query);return query.args.ids.map(id=>structuredClone(f.native.get(query.model+":"+id))).filter(Boolean);};
 const mappings={get:async(account,channel)=>account===f.customer.accountUserId&&channel===f.channelId?controls.mapping:null};
 const deps={...f.deps,...f.service};
 Object.assign(deps,await load("lib/domain/booking-operations.ts",deps));
 Object.assign(deps,await load("lib/server/instructor-booking-operations.ts",deps));
 Object.assign(deps,await load("lib/server/odoo-appointment-reader.ts",deps));
 const availabilityModule=await load("lib/server/odoo-appointment-availability.ts",deps);
 const availability=availabilityModule.createOdooAppointmentAvailability({read,mappings,now:()=>now,availability:async()=>{
  controls.availabilityCalls++;controls.onAvailability?.();
  return controls.availabilityMode==="none"?{}:{slots:[{weeks:[[{slots:[{url_parameters:"date_time="+encodeURIComponent(event.start)+"&duration=1",available_staff_users:[{id:21}]}]}]]}]};
 }});
 const receipts=new Map();
 const executor={lookup:async request=>structuredClone(receipts.get(request.operationKey)??null),
  execute:async(request,sha)=>{controls.nativeCalls++;if(request.kind==="cancel")f.status("cancelled");
   const receipt={schemaVersion:1,operationKey:request.operationKey,requestSha256:sha,kind:request.kind,nativeEventId:51,status:request.kind==="cancel"?"cancelled":"booked",mode:"test"};
   receipts.set(request.operationKey,receipt);if(controls.loseAck)throw Error("synthetic lost reply");return receipt;}};
 const serviceModule=await load("lib/server/instructor-booking-requests.ts",Object.fromEntries(["CommerceError","parseBookingOfferingMapping","parseBookingOperationRequest","getCustomerContext","createInstructorBookingOperations","bookingOperationIdentity","instructorBookingAccountScope","createOdooAppointmentReader","getCommittedInstructorBooking","observeInstructorBooking"].map(name=>[name,deps[name]])));
 const service=serviceModule.createInstructorBookingRequests({db:f.db,read,availability,mappings,native:executor,now:()=>now});
 const slug=f.raw.prepare("SELECT slug FROM channels WHERE id=?").get(f.channelId).slug;
 const scope=await deps.instructorBookingAccountScope(f.customer.accountUserId,f.channelId,1);
 const selected={requestId:"selected_booking_0001",accountScope:scope,instructorSlug:slug,startsAt:start.toISOString(),endsAt:end.toISOString(),capacity:1,
  query:{startUtc:day.toISOString(),endUtc:new Date(day.getTime()+2*86400000).toISOString(),timezone:"UTC"}};
 const reserve=(input=selected)=>f.asCustomer(()=>service.prepareReservation(f.customer,input));
 const cancel=input=>f.asCustomer(()=>service.prepareCancellation(f.customer,input));
 const advance=id=>f.asCustomer(()=>service.advance(f.customer,id,scope));
 const cancellation=async()=>({requestId:"cancel_booking_0001",accountScope:scope,bookingId:(await f.observe()).id});
 return {...f,controls,service,selected,reserve,cancel,advance,cancellation,scope,receipts};
}
const rejects=(promise,code)=>assert.rejects(promise,e=>e.code===code);
test("public slot selection derives server-only identities and completes through actual native observation",async t=>{
 const f=await fixture(t),prepared=await f.reserve();
 assert.equal(prepared.status,"prepared");assert.equal(f.controls.nativeCalls,0);
 const result=await f.advance(prepared.id);assert.equal(result.status,"confirmed");assert.equal(f.controls.nativeCalls,1);
 const row=f.raw.prepare("SELECT request_json FROM instructor_booking_operations").get(),request=JSON.parse(row.request_json);
 assert.equal(request.mapping.customerPartnerId,41);assert.equal(request.mapping.appointmentTypeId,31);assert.match(request.availabilitySourceSha256,/^[a-f0-9]{64}$/);
 for(const key of ["mapping","nativeEventId","customerPartnerId","sourceSha256"])assert.ok(!JSON.stringify(result).includes(key));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,1);
});
test("same reservation retry survives consumed availability and never makes another native call",async t=>{
 const f=await fixture(t),prepared=await f.reserve();f.controls.loseAck=true;
 assert.equal((await f.advance(prepared.id)).status,"outcome_unknown");
 f.controls.availabilityMode="none";const reads=f.controls.availabilityCalls;
 assert.equal((await f.reserve()).status,"outcome_unknown");assert.equal(f.controls.availabilityCalls,reads);
 assert.equal((await f.advance(prepared.id)).status,"confirmed");assert.equal(f.controls.nativeCalls,1);
 await rejects(f.reserve({...f.selected,capacity:2}),"BOOKING_OPERATION_CONFLICT");
});
test("cancellation derives capacity/native source and retries retain the original request after native revision changes",async t=>{
 const f=await fixture(t),input=await f.cancellation(),prepared=await f.cancel(input);
 assert.equal(prepared.status,"prepared");
 const request=JSON.parse(f.raw.prepare("SELECT request_json FROM instructor_booking_operations").get().request_json);
 assert.equal(request.capacity,1);assert.equal(request.nativeEventId,51);assert.equal(request.mapping.customerPartnerId,41);
 const result=await f.advance(prepared.id);assert.equal(result.status,"confirmed");
 assert.deepEqual(await f.cancel(input),result);assert.equal(f.controls.nativeCalls,1);
 assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_records").get().status,"cancelled");
});
test("owned cancellation works after local public withdrawal while a new reserve rejects",async t=>{
 const f=await fixture(t),input=await f.cancellation();
 f.raw.prepare("UPDATE channels SET publishing_status='draft',version=version+1 WHERE id=?").run(f.channelId);
 const prepared=await f.cancel(input);assert.equal(prepared.kind,"cancel");
 assert.equal((await f.advance(prepared.id)).status,"confirmed");
 await rejects(f.reserve(),"INSTRUCTOR_NOT_FOUND");
});
test("cross-account selection, stale account scope and injected native ids never persist operations",async t=>{
 const f=await fixture(t);
 await rejects(f.reserve({...f.selected,accountScope:"f".repeat(64)}),"BOOKING_ACCOUNT_CHANGED");
 await rejects(f.reserve({...f.selected,nativeEventId:999}),"BOOKING_SELECTION_INVALID");
 const input=await f.cancellation();
 await rejects(f.cancel({...input,accountScope:"f".repeat(64)}),"BOOKING_ACCOUNT_CHANGED");
 await rejects(f.cancel({...input,capacity:5}),"BOOKING_SELECTION_INVALID");
 const foreign={accountUserId:"clerk:user_other",email:"other@fixture.test",provider:"clerk"};
 await f.as(foreign,()=>rejects(f.service.prepareCancellation(foreign,input),"BOOKING_NOT_FOUND"));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);
});
test("removed slot, revoked local identity and changed mapping reject during actual availability reads",async t=>{
 for(const mode of ["slot","withdraw","mapping"])await t.test(mode,async t=>{
  const f=await fixture(t);
  if(mode==="slot")f.controls.availabilityMode="none";
  else f.controls.onAvailability=()=>{if(mode==="withdraw")f.raw.prepare("UPDATE academy_instructor_profiles SET status='suspended',version=version+1 WHERE channel_id=?").run(f.channelId);else f.controls.mapping.mappingRevision=2;};
  await assert.rejects(f.reserve());assert.equal(f.controls.nativeCalls,0);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);
 });
});
test("cancellation rejects native multi-assignment, wrong line or quantity substitution",async t=>{
 for(const mode of ["multiple","foreign","quantity","otherKind"])await t.test(mode,async t=>{
  const f=await fixture(t),input=await f.cancellation();
  const line=f.native.get("appointment.booking.line:61");
  if(mode==="multiple"){const copy={...line,id:62};f.native.set("appointment.booking.line:62",copy);f.native.get("calendar.event:51").booking_line_ids.push(62);}
  else if(mode==="foreign")line.calendar_event_id=[999,"Foreign"];
  else if(mode==="quantity")line.capacity_reserved=2;
  else line.appointment_resource_id=[999,"Foreign"];
  await assert.rejects(f.cancel(input));assert.equal(f.controls.nativeCalls,0);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);
 });
});
test("account switch during native availability clears authorization before persistence",async t=>{
 const f=await fixture(t);
 f.controls.onAvailability=()=>{f.deps.getCustomerContext().user={accountUserId:"clerk:user_other",email:"other@fixture.test",provider:"clerk"};};
 await rejects(f.reserve(),"ACCOUNT_REQUIRED");assert.equal(f.controls.nativeCalls,0);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);
});
test("cancel line changes between its repeated native reads reject stale capacity",async t=>{
 const f=await fixture(t),input=await f.cancellation();let reads=0;
 f.controls.onRead=query=>{if(query.model==="appointment.booking.line"&&query.args.fields.includes("id")&&++reads===3)f.native.get("appointment.booking.line:61").capacity_reserved=2;};
 await rejects(f.cancel(input),"BOOKING_CANCELLATION_SCOPE_CHANGED");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);
});
