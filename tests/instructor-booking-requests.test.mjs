import test from "node:test";
import assert from "node:assert/strict";
import {instructorBookingRequestFixture as fixture} from "./helpers/instructor-booking-request-fixture.mjs";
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
