import test from "node:test";
import assert from "node:assert/strict";
import {instructorBookingFixture} from "./support/instructor-booking-fixture.mjs";

test("native Appointment observation uses actual website/staff/booker relationships and exact-account history",async t=>{
 const f=await instructorBookingFixture(t),saved=await f.observe(),replay=await f.observe();
 assert.equal(saved.id,replay.id);assert.equal(replay.replayed,true);
 const data=await f.state(),row=data.bookings[0];assert.equal(row.status,"booked");assert.equal(row.measuredBytes,null);
 assert.equal(row.monthlyFeeMinor,0);assert.equal(row.platformRateBasisPoints,1800);assert.equal(row.grossMinor,null);
 assert.deepEqual(row.dataPricing,{status:"unpriced",tariffId:null,amountMinor:null});
 assert.equal(JSON.stringify(data).includes("nativePartner"),false);
 const instructor=await f.asUser(()=>f.service.getInstructorBookings(f.db,f.user));assert.equal(instructor.bookings.length,1);
 assert.equal(f.nativeCalls.every(c=>c.method==="read"),true);
 assert.equal(f.source.capabilities.reservation,"native_atomic_contract_unverified");
});

test("another subject sharing email cannot see or cancel bookings; headers cannot impersonate a verified user",async t=>{
 const f=await instructorBookingFixture(t),{id}=await f.observe(),other={...f.customer,accountUserId:"clerk:user_other"};
 const history=await f.as(other,()=>f.routes.customer.GET(f.request()));assert.deepEqual((await history.json()).bookings,[]);
 assert.equal((await f.as(other,()=>f.routes.customer.POST(f.request({action:"request_cancellation",bookingId:id})))).status,404);
 assert.equal((await f.routes.customer.GET(f.request())).status,401);
 assert.equal((await f.asCustomer(()=>f.routes.customer.POST(f.request({action:"request_cancellation",bookingId:id},"https://evil.test")))).status,403);
 assert.equal((await f.asCustomer(()=>f.routes.customer.GET(f.request(undefined,"https://tngo.tv","?accountUserId=other")))).status,400);
 assert.equal((await f.asCustomer(()=>f.routes.customer.POST(f.request({action:"request_cancellation",bookingId:id,companyId:3})))).status,400);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_cancellations").get().n,0);
});

test("native company, website, booker and assignment mismatches cannot create financial or booking evidence",async t=>{
 for(const [name,edit]of [
 ["website company",f=>f.native.get("website:1").company_id=[3,"Other"]],
 ["type website",f=>f.native.get("appointment.type:31").website_id=[3,"Other"]],
 ["staff company",f=>f.native.get("res.users:21").company_id=[3,"Other"]],
 ["booker",f=>f.native.get("calendar.event:51").appointment_booker_id=[42,"Other"]],
 ["booking line",f=>f.native.get("appointment.booking.line:61").appointment_user_id=[22,"Other"]],
 ["unmapped",f=>f.controls.mapping=null],
 ["invalid date",f=>f.native.get("calendar.event:51").start="2026-02-30 08:00:00"],
 ["payment ambiguity",f=>delete f.native.get("appointment.type:31").has_payment_step],
 ])await t.test(name,async t=>{
  const f=await instructorBookingFixture(t);edit(f);await assert.rejects(f.observe());
  assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,0);
 });
});

test("source changes during native read and archived instructor workspaces fail closed",async t=>{
 const f=await instructorBookingFixture(t);let eventReads=0;
 // Change only on the second event read, while retaining the same mapping.
 const read=f.source.get;
 f.controls.onRead=input=>{
  if(input.model==="calendar.event"&&++eventReads===2)f.native.get("calendar.event:51").appointment_booker_id=[42,"Changed"];
 };
 await assert.rejects(f.observe());assert.equal(eventReads,2);
 f.controls.onRead=null;
 f.native.get("calendar.event:51").appointment_booker_id=[41,"Booker"];
 f.raw.prepare("UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?").run(f.channelId);
 await assert.rejects(f.service.observeInstructorBooking(f.db,{get:read},51));
});

test("provider quantities are durable, replay-safe and unpriced; revisions replace totals without deleting evidence",async t=>{
 const f=await instructorBookingFixture(t),{id}=await f.observe();
 const first=await f.measurement(id);await f.usage(first);assert.equal((await f.usage(first)).replayed,true);
 let row=(await f.state()).bookings[0];assert.equal(row.measuredBytes,123456);assert.equal(row.measurementCount,1);
 const corrected=await f.measurement(id,{sourceVersion:2,quantityBytes:100000});await f.usage(corrected);
 row=(await f.state()).bookings[0];assert.equal(row.measuredBytes,100000);assert.equal(row.measurementCount,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_usage").get().n,2);
 assert.equal(row.dataPricing.amountMinor,null);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_usage WHERE amount_minor IS NOT NULL OR tariff_id IS NOT NULL").get().n,0);
});

test("unverified/request-only bookings, changed periods, forged quantities and reused measurements are rejected",async t=>{
 const f=await instructorBookingFixture(t);f.status("request");const {id}=await f.observe();
 await assert.rejects(f.usage(await f.measurement(id)));
 f.status("booked");await f.observe();const m=await f.measurement(id);await f.usage(m);
 await assert.rejects(f.usage({...m,quantityBytes:1}));
 await assert.rejects(f.usage(await f.measurement(id,{quantityBytes:5})),e=>e.code==="BOOKING_MEASUREMENT_CONFLICT");
 await assert.rejects(f.usage(await f.measurement(id,{sourceVersion:2,periodStart:new Date(Date.parse(m.periodStart)-1000).toISOString()})));
 await assert.rejects(f.usage(await f.measurement(id,{sourceVersion:2,quantityBytes:Number.MAX_SAFE_INTEGER+1})));
 assert.equal((await f.state()).bookings[0].measuredBytes,123456);
});

test("cancellation remains pending until current native confirmation, retains usage and cannot revive canceled bookings",async t=>{
 const f=await instructorBookingFixture(t),{id}=await f.observe();await f.usage(await f.measurement(id));
 const input={action:"request_cancellation",bookingId:id};
 const first=await f.asCustomer(()=>f.routes.customer.POST(f.request(input)));
 assert.equal((await first.json()).status,"pending_native");
 assert.equal((await f.state()).bookings[0].status,"booked");
 const replay=await f.asCustomer(()=>f.routes.customer.POST(f.request(input)));assert.equal((await replay.json()).replayed,true);
 f.status("cancelled");await f.observe();
 const row=(await f.state()).bookings[0];assert.equal(row.cancellation,"confirmed");assert.equal(row.measuredBytes,123456);
 assert.equal(row.dataPricing.amountMinor,null);
 f.status("booked");f.native.get("calendar.event:51").active=true;await assert.rejects(f.observe());
 assert.equal((await f.state()).bookings[0].status,"cancelled");
});

test("missing outbox rolls back native observations and post-commit acknowledgement loss reconciles safely",async t=>{
 const f=await instructorBookingFixture(t);f.control.skipOutbox=true;
 await assert.rejects(f.observe());assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,0);
 f.control.skipOutbox=false;f.control.failAfterCommit=true;const {id}=await f.observe();assert.ok(id);
 const m=await f.measurement(id);f.control.skipOutbox=true;await assert.rejects(f.usage(m));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_usage").get().n,0);
 f.control.skipOutbox=false;await f.usage(m);
 f.raw.prepare("DELETE FROM outbox_events WHERE id IN (SELECT id FROM instructor_booking_usage)").run();
 await assert.rejects(f.usage(m),e=>e.code==="BOOKING_RECEIPT_MISSING");
});

test("instructor revocation removes instructor history without taking the customer's own booking record",async t=>{
 const f=await instructorBookingFixture(t);await f.observe();
 f.raw.prepare("UPDATE channel_memberships SET status='revoked',revoked_by='owner@fixture.test',revoked_at=CURRENT_TIMESTAMP,revocation_reason='Fixture' WHERE channel_id=?").run(f.channelId);
 assert.deepEqual((await f.asUser(()=>f.service.getInstructorBookings(f.db,f.user))).bookings,[]);
 assert.equal((await f.state()).bookings.length,1);
});

test("database guards retain account ownership, measurement history and null tariffs",async t=>{
 const f=await instructorBookingFixture(t),{id}=await f.observe();await f.usage(await f.measurement(id));
 for(const sql of [
 "UPDATE instructor_booking_records SET customer_account_user_id='clerk:user_other',version=version+1",
 "UPDATE instructor_booking_records SET company_id=3,version=version+1",
 "UPDATE instructor_booking_usage SET amount_minor=0",
 "UPDATE instructor_booking_usage SET quantity_bytes=0",
 "DELETE FROM instructor_booking_records","DELETE FROM instructor_booking_usage",
 ])assert.throws(()=>f.raw.exec(sql));
});

test("concurrent observation and cancellation retries converge on one paired receipt per operation",async t=>{
 const f=await instructorBookingFixture(t);
 const observations=await Promise.all([f.observe(),f.observe()]);
 assert.equal(observations[0].id,observations[1].id);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,1);
 const id=observations[0].id,input={action:"request_cancellation",bookingId:id};
 const responses=await Promise.all([f.asCustomer(()=>f.routes.customer.POST(f.request(input))),f.asCustomer(()=>f.routes.customer.POST(f.request(input)))]);
 assert.deepEqual(responses.map(r=>r.status),[200,200]);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_cancellations").get().n,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM outbox_events WHERE topic='tngo.odoo.instructor.booking.inactive'").get().n,2);
});

test("confirmed native cancellation can reconcile after instructor suspension without regranting access",async t=>{
 const f=await instructorBookingFixture(t),{id}=await f.observe();
 await f.asCustomer(()=>f.service.requestBookingCancellation(f.db,f.customer,id));
 f.raw.prepare("UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?").run(f.channelId);
 f.native.get("appointment.type:31").active=false;f.native.get("res.users:21").active=false;
 f.status("cancelled");await f.observe();
 assert.equal((await f.state()).bookings[0].cancellation,"confirmed");
 assert.deepEqual((await f.asUser(()=>f.service.getInstructorBookings(f.db,f.user))).bookings,[]);
});

test("altered outbox evidence is rejected and the matching audit proof stays append-only",async t=>{
 const f=await instructorBookingFixture(t);await f.observe();
 const altered=JSON.stringify({kind:"forged",source:"same-row-does-not-imply-proof"});
 f.raw.prepare("UPDATE outbox_events SET payload_json=? WHERE topic='tngo.odoo.instructor.booking.inactive'").run(altered);
 assert.throws(()=>f.raw.prepare("UPDATE audit_events SET payload_json=? WHERE action='instructor.booking.evidence'").run(altered));
 await assert.rejects(f.observe(),e=>e.code==="BOOKING_RECEIPT_MISSING");
});

test("resource appointments use resource company and booking-line ownership instead of a staff shortcut",async t=>{
 const f=await instructorBookingFixture(t);
 f.mapping.scheduleBasedOn="resources";f.mapping.assignmentId=81;
 const type=f.native.get("appointment.type:31");type.schedule_based_on="resources";type.resource_ids=[81];type.staff_user_ids=[];
 f.native.set("appointment.resource:81",{id:81,active:true,company_id:[1,"Company"]});
 const line=f.native.get("appointment.booking.line:61");line.appointment_user_id=false;line.appointment_resource_id=[81,"Resource"];
 await f.observe();assert.equal((await f.state()).bookings.length,1);
 f.native.get("appointment.resource:81").company_id=[3,"Other"];
 await assert.rejects(f.observe(),e=>e.code==="NATIVE_BOOKING_SCOPE_CHANGED");
});
