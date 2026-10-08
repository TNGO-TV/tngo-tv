import assert from "node:assert/strict";
import test from "node:test";
import {instructorBookingFixture} from "./support/instructor-booking-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
test("server composition runs actual native booking and measured-usage adapters without enabling reservations",async t=>{
 const f=await instructorBookingFixture(t);
 const appointment=await load("lib/server/odoo-appointment-reader.ts",f.deps);
 const composer=await load("lib/server/odoo-native-commerce.ts",{...f.deps,...f.service,...appointment,
  createNativeCreatorInvoiceReader:()=>{throw Error("Unexpected invoice initialization");},
  observeNativeCreatorInvoice:()=>{throw Error("Unexpected invoice operation");}});
 let measured=null;
 const api=composer.createTngoNativeCommerceInterface({db:f.db,appointments:{
  read:async request=>{
   assert.equal(request.method,"read");assert.deepEqual(request.args.context,{allowed_company_ids:[1],website_id:1,active_test:false});
   return request.args.ids.map(id=>structuredClone(f.native.get(request.model+":"+id))).filter(Boolean);
  },mappings:{get:async()=>f.mapping}},measurements:{get:async()=>measured}});
 const booking=await api.bookings.observe(51);measured=await f.measurement(booking.id);
 await api.bookings.observeUsage(measured.measurementId);
 assert.equal((await f.state()).bookings[0].measuredBytes,123456);
 assert.equal(api.capabilities.reservation,"native_atomic_contract_unverified");
 assert.equal(api.capabilities.remoteCancellation,"not_enabled");assert.equal(api.capabilities.dataTariff,null);
 assert.equal(api.bookings.reserve,undefined);assert.equal(api.bookings.cancel,undefined);
});
