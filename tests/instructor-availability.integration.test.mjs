import assert from "node:assert/strict";
import test from "node:test";
import {instructorAvailabilityFixture} from "./helpers/instructor-availability-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
test("real scoped Instructor endpoint projects native calendar observations without tokens or booking claims",async t=>{
 const f=await instructorAvailabilityFixture();t.after(f.close);
 const response=await f.dispatch();assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"private, no-store");
 const data=await response.json();assert.equal(data.instructor.name,"Reviewed Instructor");assert.equal(data.canReserve,false);
 assert.deepEqual(data.slots,[{startsAt:"2026-11-01T12:00:00.000Z",endsAt:"2026-11-01T13:00:00.000Z",capacity:1}]);
 assert.doesNotMatch(JSON.stringify(data),/Private|native|partner|assignment|email|companyId|websiteId|sourceSha|payment|currency|price|user_availability/i);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,0);
});
for(const role of ["signed-out","legacy","other-account"])test(role+" cannot read another account offering",async t=>{
 const f=await instructorAvailabilityFixture();t.after(f.close);
 f.control.user=role==="signed-out"?null:{...f.control.user,accountUserId:role==="legacy"?"legacy:123":"clerk:user_other"};
 const response=await f.dispatch();assert.equal(response.status,role==="other-account"?404:401);assert.equal(f.control.calls,0);
});
for(const sql of [
 "UPDATE channels SET verification_status='pending' WHERE id='availability_instructor'",
 "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id='availability_instructor'",
 "UPDATE academy_instructor_profiles SET status='suspended',version=version+1 WHERE channel_id='availability_instructor'"
])test("revoked Instructor scope is rejected before and after native reads: "+sql,async t=>{
 const f=await instructorAvailabilityFixture();t.after(f.close);f.control.afterRead=()=>f.raw.exec(sql);
 assert.equal((await f.dispatch()).status,404);
 f.control.calls=0;assert.equal((await f.dispatch()).status,404);assert.equal(f.control.calls,0);
});
test("profile revision change and account replacement during native read discard the observation",async t=>{
 const f=await instructorAvailabilityFixture();t.after(f.close);
 f.control.afterRead=()=>f.raw.exec("UPDATE academy_instructor_profiles SET headline='Changed',version=version+1 WHERE channel_id='availability_instructor'");
 assert.equal((await f.dispatch()).status,409);
 f.control.afterRead=()=>{f.control.user={...f.control.user,accountUserId:"clerk:user_replaced"};};
 assert.equal((await f.dispatch()).status,401);
});
test("none, unconfigured and native outage remain distinct and do not leak provider errors",async t=>{
 const f=await instructorAvailabilityFixture();t.after(f.close);
 f.control.mode="none";assert.equal((await(await f.dispatch()).json()).status,"none");
 f.control.configured=false;let response=await f.dispatch();assert.equal(response.status,503);assert.equal((await response.json()).code,"APPOINTMENT_AVAILABILITY_UNAVAILABLE");
 f.control.configured=true;f.control.mode="outage";response=await f.dispatch();assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:"AVAILABILITY_UNAVAILABLE"});
});
test("foreign origin, query injection, native identifiers and oversized bodies are rejected",async t=>{
 const f=await instructorAvailabilityFixture();t.after(f.close);
 assert.equal((await f.dispatch(f.request(f.input,{origin:"https://foreign.test"}))).status,403);
 for(const value of [null,[],{...f.input,customerPartnerId:9},{...f.input,instructorChannelId:"other"},{...f.input,capacity:0},{...f.input,timezone:"No/Such"}]){
  const response=await f.dispatch(f.request(value));assert.equal(response.status,400,JSON.stringify(value));
 }
 assert.equal((await f.dispatch(f.request({body:"x".repeat(2200)}))).status,413);
 const url=f.request().url+"?partnerId=4";
 assert.equal((await f.dispatch(new Request(url,{method:"POST",headers:{"content-type":"application/json",origin:"http://fixture.test"},body:JSON.stringify(f.input)}))).status,400);
 assert.equal(f.control.calls,0);
});
test("final DTO rejects wrong-scope or unbounded native evidence",async t=>{
 const f=await instructorAvailabilityFixture();t.after(f.close);const original=await f.native.get(f.control.user.accountUserId,{...f.input,instructorChannelId:f.channel});
 for(const change of [{companyId:2},{instructorChannelId:"other"},{accountScope:"invalid"},{slots:[...original.slots,...original.slots]},{slots:[{...original.slots[0],endsAt:"invalid"}]},{observedAt:"2020-01-01T00:00:00.000Z"}]){
  const service=f.serviceModule.createInstructorAvailability({db:f.db,now:()=>f.control.now,native:async()=>({...original,...change})});
  await assert.rejects(service.get(f.slug,f.input),{code:"AVAILABILITY_EVIDENCE_INVALID"});
 }
});
const {availabilityWindow}=await load("lib/domain/instructor-availability.ts");
test("calendar windows follow selected timezone across DST, with invalid dates rejected",()=>{
 const now=Date.parse("2026-10-01T00:00:00.000Z");
 assert.deepEqual(availabilityWindow("2026-11-01","America/New_York",now),{startUtc:"2026-11-01T04:00:00.000Z",endUtc:"2026-11-08T05:00:00.000Z"});
 assert.deepEqual(availabilityWindow("2026-11-01","Asia/Tokyo",now),{startUtc:"2026-10-31T15:00:00.000Z",endUtc:"2026-11-07T15:00:00.000Z"});
 assert.throws(()=>availabilityWindow("2026-02-30","UTC",now));
 assert.throws(()=>availabilityWindow("2026-11-01","No/Such",now));
});

test("valid calendar days with skipped midnight retain their first actual instant",()=>{
 const now=Date.parse("2026-10-08T00:00:00.000Z");
 assert.deepEqual(availabilityWindow("2027-09-05","America/Santiago",now),{startUtc:"2027-09-05T04:00:00.000Z",endUtc:"2027-09-12T03:00:00.000Z"});
 assert.deepEqual(availabilityWindow("2027-08-29","America/Santiago",now),{startUtc:"2027-08-29T04:00:00.000Z",endUtc:"2027-09-05T04:00:00.000Z"});
 assert.equal(availabilityWindow("2027-04-30","Africa/Cairo",now).startUtc,"2027-04-29T22:00:00.000Z");
 assert.equal(availabilityWindow("2027-03-28","Asia/Beirut",now).startUtc,"2027-03-27T22:00:00.000Z");
 assert.throws(()=>availabilityWindow("2026-10-01","UTC",Date.parse("2026-10-07T23:59:30Z")));
});

test("availability capability follows current per-offering readiness and rechecks account after readiness",async t=>{
 const f=await instructorAvailabilityFixture();t.after(f.close);
 let reserve=false;
 const service=f.serviceModule.createInstructorAvailability({db:f.db,now:()=>f.control.now,native:(account,input)=>f.native.get(account,input),canReserve:true,
  readiness:async(account,channel)=>{assert.equal(account,f.control.user.accountUserId);assert.equal(channel,f.channel);return {reserve,cancel:true};}});
 assert.equal((await service.get(f.slug,f.input)).canReserve,false);reserve=true;
 assert.equal((await service.get(f.slug,f.input)).canReserve,true);
 const revoked=f.serviceModule.createInstructorAvailability({db:f.db,now:()=>f.control.now,native:(account,input)=>f.native.get(account,input),canReserve:true,
  readiness:async()=>{f.control.user=null;return {reserve:true,cancel:true};}});
 await assert.rejects(revoked.get(f.slug,f.input),{code:"ACCOUNT_REQUIRED"});
});
