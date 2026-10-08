import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {instructorBookingRouteFixture as fixture} from "./helpers/instructor-booking-route-fixture.mjs";
test("actual public route composes real native interface, journal and observed booking with private projection",async t=>{
 const f=await fixture(t),response=await f.dispatch();assert.equal(response.status,200);
 assert.equal(response.headers.get("cache-control"),"private, no-store");
 const value=await response.json();assert.equal(value.status,"confirmed");assert.equal(f.controls.nativeCalls,1);
 assert.doesNotMatch(JSON.stringify(value),/partner|nativeEvent|assignment|requestSha|sourceSha|email/);
 const read=await f.dispatch(f.request({action:"read",operationId:value.id,accountScope:f.scope}));
 assert.deepEqual(await read.json(),value);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,1);
});
test("lost native reply then repeated identical HTTP reservation recovers without second execution",async t=>{
 const f=await fixture(t);f.controls.loseAck=true;
 const first=await(await f.dispatch()).json();assert.equal(first.status,"outcome_unknown");
 f.controls.availabilityMode="none";
 const recovered=await(await f.dispatch()).json();assert.equal(recovered.status,"confirmed");assert.equal(recovered.id,first.id);
 assert.equal(f.controls.nativeCalls,1);
 const reconcile=await(await f.dispatch(f.request({action:"reconcile",operationId:first.id,accountScope:f.scope}))).json();
 assert.equal(reconcile.status,"confirmed");assert.equal(f.controls.nativeCalls,1);
});
test("real cancellation route derives exact source and confirms observed native cancellation",async t=>{
 const f=await fixture(t),input=await f.cancellation();
 const response=await f.dispatch(f.request({action:"cancel",...input}));assert.equal(response.status,200);
 assert.equal((await response.json()).status,"confirmed");
 assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_records").get().status,"cancelled");
});
test("unconfigured endpoint neither prepares nor executes; authorization and request limits precede provider work",async t=>{
 const f=await fixture(t);f.routeControls.configured=false;
 assert.equal((await f.dispatch()).status,503);assert.equal(f.controls.nativeCalls,0);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);
 const signedOut=await f.as(null,()=>f.route.POST(f.request()));assert.equal(signedOut.status,401);
 const foreign=await f.dispatch(f.request(undefined,{origin:"https://foreign.test"}));
 assert.equal(foreign.status,403);assert.equal(foreign.headers.get("cache-control"),"private, no-store");
 for(const [value,headers,query,status] of [
  [null,{},"",400],[{action:"rpc"},{},"",400],[{},{},"?nativeId=4",400],
  [{action:"read",operationId:"invalid",accountScope:f.scope},{},"",400],
  [{action:"read",operationId:"booking_op_"+"a".repeat(64),accountScope:f.scope,nativeId:1},{},"",400],
  [{action:"reserve",...f.selected},{"content-type":"text/plain"},"",400],
  [{action:"reserve",...f.selected},{"content-encoding":"gzip"},"",400],
  [{action:"reserve",body:"a".repeat(5000)},{},"",413]
 ])assert.equal((await f.dispatch(f.request(value,headers,query))).status,status);
 assert.equal(f.controls.nativeCalls,0);
});
test("cross-account and changed account scope cannot read or reconcile a durable reservation",async t=>{
 const f=await fixture(t),value=await(await f.dispatch()).json();
 for(const action of ["read","reconcile"]){
  const request=f.request({action,operationId:value.id,accountScope:f.scope});
  const user={accountUserId:"clerk:user_foreign",email:"foreign@fixture.test",provider:"clerk"};
  assert.equal((await f.as(user,()=>f.route.POST(request))).status,404);
  assert.equal((await f.dispatch(f.request({action,operationId:value.id,accountScope:"f".repeat(64)}))).status,409);
 }
 assert.equal(f.controls.nativeCalls,1);
});

test("cancellation-only native executor cannot advertise or execute reservations",async t=>{
 const f=await fixture(t);
 f.requestOptions.native.supportedKinds=["cancel"];
 const native=await load("lib/server/odoo-native-commerce.ts",{...f.deps,createInstructorBookingRequests:f.serviceModule.createInstructorBookingRequests});
 const composed=native.createTngoNativeCommerceInterface({db:f.db,bookingRequests:f.requestOptions});
 assert.equal(composed.capabilities.bookingReservations,"not_configured");
 assert.equal(composed.capabilities.bookingCancellations,"configured");
 assert.equal((await f.dispatch()).status,503);assert.equal(f.controls.nativeCalls,0);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);
 const input=await f.cancellation();
 assert.equal((await(await f.dispatch(f.request({action:"cancel",...input}))).json()).status,"confirmed");
 delete f.requestOptions.native.supportedKinds;
 assert.equal(native.createTngoNativeCommerceInterface({db:f.db,bookingRequests:f.requestOptions}).capabilities.bookingRequests,"not_configured");
});

test("operation completion preserves native request-pending-approval instead of claiming a booked session",async t=>{
 const f=await fixture(t);f.status("request");
 const response=await f.dispatch();assert.equal(response.status,200);
 const value=await response.json();assert.equal(value.status,"confirmed");assert.equal(value.bookingStatus,"request");
 assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_records").get().status,"request");
 f.status("booked");await f.observe();
 const current=await(await f.dispatch(f.request({action:"read",operationId:value.id,accountScope:f.scope}))).json();
 assert.equal(current.bookingStatus,"booked");assert.equal(f.controls.nativeCalls,1);
});
