import test from "node:test";
import assert from "node:assert/strict";
import {instructorBookingRequestFixture} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/helpers/instructor-booking-request-fixture.mjs";
test("native pending approval can complete the durable reservation operation",async t=>{
 const f=await instructorBookingRequestFixture(t);
 const native=f.requestOptions.native,execute=native.execute;
 native.execute=async(request,sha)=>{
  const receipt=await execute(request,sha);
  receipt.status="request";f.status("request");f.receipts.set(request.operationKey,structuredClone(receipt));
  return receipt;
 };
 const prepared=await f.reserve(),result=await f.advance(prepared.id);
 assert.equal(result.status,"confirmed");
 const nativeStatus=f.native.get("calendar.event:51").appointment_status;
 assert.equal(nativeStatus,"request");
 console.log(JSON.stringify({operationStatus:result.status,nativeStatus,bookingStatus:result.bookingStatus??null,bookingIdPresent:!!result.bookingId,nativeCalls:f.controls.nativeCalls}));
});
