import {load} from "./studios-fixture.mjs";
import {instructorBookingRouteFixture} from "./instructor-booking-route-fixture.mjs";
export async function queuedBookingRouteFixture(t){
 const f=await instructorBookingRouteFixture(t),deps={...f.deps};
 for(const file of ["lib/domain/booking-payments.ts","lib/server/instructor-booking-payment-evidence.ts","lib/server/instructor-bookings.ts","lib/domain/booking-operations.ts","lib/domain/booking-operation-bridge.ts","lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-cancellation.ts","lib/domain/booking-mappings.ts","lib/server/instructor-booking-mappings.ts","lib/server/instructor-booking-operations.ts","lib/server/booking-operation-bridge.ts"])
  Object.assign(deps,await load(file,deps));
 const clock={now:Date.now()},repo=deps.createInstructorBookingMappings({db:f.db,now:()=>clock.now});
 const mapping=structuredClone(f.controls.mapping),review=await repo.reviewed("owner@fixture.test",{accountEmail:f.customer.email,expectedVersion:0,mapping,reason:"Reviewed native booking test identity"});
 const proof={schemaVersion:1,mappingSha256:await deps.bookingMappingSha256(mapping),observedAt:new Date(clock.now).toISOString(),nativeSourceSha256:"a".repeat(64),
  policy:{offeringActive:true,websitePublished:true,scheduleBasedOn:"users",assignmentIds:[21],manageCapacity:false,hasPaymentStep:false,questionCount:0,maxBookings:0,durationMinutes:60,minScheduleHours:1,maxScheduleDays:30,assignmentCapacity:1,shareable:false},
  reservationActionSha256:deps.ONLINE_BOOKING_RESERVATION_SOURCE_SHA256,cancellationActionSha256:deps.ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256,reserveSupported:true,cancelSupported:true};
 await repo.verify(review.id,1,proof);
 const bridge=deps.createBookingOperationBridgeService({db:f.db,now:()=>clock.now});
 delete f.requestOptions.native;
 Object.assign(f.requestOptions,{execution:{kind:"protected_vps"},mappings:repo,now:()=>clock.now});
 const composed=await load("lib/server/odoo-native-commerce.ts",{...deps,createInstructorBookingRequests:f.serviceModule.createInstructorBookingRequests});
 return {...f,deps,clock,repo,review,proof,bridge,composed};
}
