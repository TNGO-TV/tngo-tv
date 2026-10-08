import test from "node:test";
import assert from "node:assert/strict";
import {queuedBookingRouteFixture as fixture} from "./helpers/queued-booking-route-fixture.mjs";
test("public queued reservation replays without native execution and reflects protected confirmation",async t=>{
 const f=await fixture(t),response=await f.dispatch();assert.equal(response.status,200);
 const value=await response.json();assert.equal(value.status,"prepared");assert.equal(f.controls.nativeCalls,0);
 assert.equal(value.bookingStatus,null);assert.deepEqual(await(await f.dispatch()).json(),value);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,0);
 const {claim}=await f.bridge.handle({operation:"pull",operationId:value.id});f.status("request");
 await f.bridge.handle({operation:"confirm",claim,receipt:{schemaVersion:1,operationKey:claim.request.operationKey,requestSha256:claim.requestSha256,kind:"reserve",nativeEventId:51,status:"request",mode:"test"},observation:await f.source.get(51)});
 const current=await(await f.dispatch(f.request({action:"read",operationId:value.id,accountScope:f.scope}))).json();
 assert.equal(current.status,"confirmed");assert.equal(current.bookingStatus,"request");
 assert.doesNotMatch(JSON.stringify(current),/partner|nativeEvent|assignment|requestSha|sourceSha|email/);
 assert.equal(f.controls.nativeCalls,0);
});
test("reviewed policy advertises reserve and cancel per offering and rejects unsupported reservation",async t=>{
 const f=await fixture(t),native=f.composed.createTngoNativeCommerceInterface({db:f.db,bookingRequests:f.requestOptions});
 assert.deepEqual(await f.asCustomer(()=>native.bookings.readiness(f.customer.accountUserId,f.channelId)),{reserve:true,cancel:true});
 await f.repo.verify(f.review.id,2,{...f.proof,policy:{...f.proof.policy,hasPaymentStep:true},reserveSupported:false});
 assert.deepEqual(await f.asCustomer(()=>native.bookings.readiness(f.customer.accountUserId,f.channelId)),{reserve:false,cancel:true});
 const response=await f.dispatch();assert.equal(response.status,409);assert.equal((await response.json()).code,"BOOKING_OFFERING_NOT_READY");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);assert.equal(f.controls.nativeCalls,0);
});
test("expired or revoked mapping cannot execute an already queued public request",async t=>{
 for(const mode of ["expired","revoked"])await t.test(mode,async t=>{
  const f=await fixture(t),value=await(await f.dispatch()).json();assert.equal(value.status,"prepared");
  if(mode==="expired")f.clock.now+=600001;else await f.repo.revoke("owner@fixture.test",f.review.id,2,"Owner withdrew offering authority");
  await assert.rejects(f.bridge.handle({operation:"pull",operationId:value.id}));
  assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"prepared");assert.equal(f.controls.nativeCalls,0);
 });
});
test("queued mode rejects direct executor and missing reviewed readiness",async t=>{
 const f=await fixture(t);
 for(const change of [{native:{supportedKinds:["reserve"]}},{mappings:{get:async()=>f.controls.mapping}}])
  assert.throws(()=>f.composed.createTngoNativeCommerceInterface({db:f.db,bookingRequests:{...f.requestOptions,...change}}),{code:"BOOKING_EXECUTION_CONFIGURATION_INVALID"});
});
