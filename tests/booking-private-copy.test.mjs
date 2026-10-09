import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load} from "./helpers/studios-fixture.mjs";
const deps={};
for(const file of ["lib/domain/commerce-policy.ts","lib/server/crypto.ts","lib/server/odoo-booking-private-copy-profile.ts","lib/domain/booking-operations.ts","lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-cancellation.ts","lib/domain/booking-mappings.ts","lib/server/odoo-booking-json2.ts","lib/server/odoo-appointment-availability-transport.ts","lib/server/odoo-booking-isolated-session.ts","lib/server/odoo-booking-isolated-json2.ts"])Object.assign(deps,await load(file,deps));
const origin="https://tngo-tv-qa-20261008.odoo.com",uuid="aff2f581-1fb0-4b2d-b93a-286a0c4386bd",context={allowed_company_ids:[1],website_id:1,active_test:false};
const proof={schemaVersion:1,mappingSha256:"a".repeat(64),nativeSourceSha256:"b".repeat(64),observedAt:new Date().toISOString(),policy:{offeringActive:true,websitePublished:false,scheduleBasedOn:"resources",assignmentIds:[1],manageCapacity:false,hasPaymentStep:false,questionCount:0,maxBookings:1,durationMinutes:60,minScheduleHours:1,maxScheduleDays:31,assignmentCapacity:1,shareable:false},reservationActionSha256:deps.PRIVATE_COPY_RESERVATION_SHA256,cancellationActionSha256:deps.PRIVATE_COPY_CANCELLATION_SHA256,reserveSupported:true,cancelSupported:true};
test("private evidence cannot activate production readiness and rejects publication or expanded booking policies",()=>{
 assert.equal(deps.parsePrivateCopyBookingMappingEvidence(proof).reserveSupported,true);assert.throws(()=>deps.parseBookingMappingEvidence(proof));
 for(const change of [{websitePublished:true},{maxBookings:2},{assignmentCapacity:2},{shareable:true},{assignmentIds:[2]},{manageCapacity:true},{hasPaymentStep:true}])assert.throws(()=>deps.parsePrivateCopyBookingMappingEvidence({...proof,policy:{...proof.policy,...change}}));
});
test("production JSON2 never accepts the private native availability method",async()=>{
 let calls=0;const t=deps.createOdooBookingJson2({getApiKey:async()=>"synthetic",fetch:async()=>{calls++;throw Error("network");}});
 await assert.rejects(t.rpc("appointment.type","calendar_get_available_slots",{ids:[1],start_utc:"2026-10-01 00:00:00",end_utc:"2026-11-01 00:00:00",context}));assert.equal(calls,0);
});
test("private fixed-copy transport verifies UUID before reads and refuses changed identity and expanded type",async()=>{
 let calls=0,identity=uuid;const options={binding:{origin,databaseIdentity:uuid,neutralizationReceiptSha256:"a".repeat(64),accessScopeReceiptSha256:"b".repeat(64),validUntil:new Date(Date.now()+60000).toISOString()},getApiKey:async()=>"synthetic",assertDatabaseIdentity:async()=>identity,assertScope:async()=>{},recordExchange:async()=>{},fetch:async(input)=>{calls++;const response=Response.json([]);Object.defineProperty(response,"url",{value:String(input)});return response;}};
 const t=deps.createOdooBookingIsolatedJson2(options);identity="wrong-copy";await assert.rejects(t.read({model:"website",method:"read",args:{ids:[1],fields:["id","company_id"],context}}));assert.equal(calls,0);
 identity=uuid;await assert.rejects(t.availability({typeId:2,assignmentId:1,scheduleBasedOn:"resources",capacity:1,month:10,year:2026}));assert.equal(calls,0);
 await assert.rejects(t.availability({typeId:1,assignmentId:1,scheduleBasedOn:"resources",capacity:1,month:10,year:2026}));assert.equal(calls,0);
});

test("copy availability verifies the exact read-only action before and after returning lossless UTC instants",async()=>{
 const code=readFileSync("integrations/odoo/online/tngo_booking_operations_private_copy/actions/read_slots.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();let changed=false,runs=0;
 const send=async(url,init)=>{assert.equal(new URL(url).origin,origin);const args=JSON.parse(init.body);let result;
  if(url.endsWith("ir.model.data/search_read"))result=[{id:190001,res_id:1541,model:"ir.actions.server"}];
  else if(url.endsWith("ir.actions.server/read"))result=[{id:1541,model_id:[3839,"Appointment Type"],state:"code",group_ids:[5],code:changed?"changed":code,website_published:false,binding_model_id:false,write_date:"2026-10-09 01:36:20"}];
  else if(url.endsWith("ir.actions.server/run")){runs++;assert.deepEqual(args.ids,[1541]);assert.equal(args.context.tngo_booking_availability.startUtc,"2026-10-01 00:00:00");result={schemaVersion:1,databaseIdentity:uuid,typeId:1,assignmentId:1,capacity:1,slots:[{startsAt:"2026-10-12T10:00:00.000Z",endsAt:"2026-10-12T11:00:00.000Z",capacity:1}]};}
  else throw Error("unexpected route");return Response.json(result);
 };
 const t=deps.createOdooBookingCopyJson2({getApiKey:async()=>"synthetic",fetch:send,availabilityAction:{actionId:1541,modelId:3839,administratorGroupId:5}});
 const result=await t.privateAvailability("2026-10-01 00:00:00","2026-11-01 00:00:00");assert.equal(result.slots[0].startsAt,"2026-10-12T10:00:00.000Z");assert.equal(runs,1);
 changed=true;await assert.rejects(t.privateAvailability("2026-10-01 00:00:00","2026-11-01 00:00:00"));assert.equal(runs,1);
 assert.throws(()=>deps.createOdooBookingJson2({getApiKey:async()=>"synthetic",fetch:send,availabilityAction:{actionId:1541,modelId:3839,administratorGroupId:5}}));
});
