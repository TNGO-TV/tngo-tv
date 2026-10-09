import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load} from "./helpers/studios-fixture.mjs";
const deps={};
for(const file of ["lib/domain/commerce-policy.ts","lib/server/crypto.ts","lib/server/odoo-booking-private-copy-profile.ts","lib/server/odoo-booking-fresh-copy-profile.ts","lib/domain/booking-operations.ts","lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-cancellation.ts","lib/domain/booking-mappings.ts","lib/server/odoo-booking-json2.ts","lib/server/odoo-appointment-availability-transport.ts","lib/server/odoo-booking-isolated-session.ts","lib/server/odoo-booking-isolated-json2.ts","lib/server/odoo-appointment-reader.ts"])Object.assign(deps,await load(file,deps));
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

const snapshotCode=readFileSync("integrations/odoo/online/tngo_booking_operations_private_copy/actions/read_event.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
const eventFields=["id","active","appointment_type_id","appointment_booker_id","appointment_status","start","stop","booking_line_ids","write_date"];
const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,appointmentTypeId:1,customerPartnerId:61,customerAccountUserId:"clerk:user_revision",instructorChannelId:"revision_instructor",scheduleBasedOn:"resources",assignmentId:1,mappingRevision:1};
function revisionFixture(){
 const state={runs:0,code:snapshotCode,afterRunCode:null,revision:"2026-10-09 01:46:37.123456",secondRevision:null,identity:uuid,eventId:3};
 const event=()=>({id:state.eventId,active:true,appointment_type_id:[1,"Type"],appointment_booker_id:[61,"Customer"],appointment_status:"booked",start:"2026-10-12 10:00:00",stop:"2026-10-12 11:00:00",booking_line_ids:[4],write_date:state.revision});
 const rows={"website":{id:1,company_id:[1,"Company"]},"appointment.type":{id:1,active:true,website_id:[1,"Site"],schedule_based_on:"resources",staff_user_ids:[],resource_ids:[1],has_payment_step:false,write_date:"2026-10-09 01:00:00"},"appointment.resource":{id:1,active:true,company_id:[1,"Company"]},"res.partner":{id:61,active:true,company_id:false},"appointment.booking.line":{id:4,calendar_event_id:[3,"Event"],appointment_type_id:[1,"Type"],appointment_user_id:false,appointment_resource_id:[1,"Resource"],capacity_reserved:1}};
 const send=async(url,init)=>{
  assert.equal(new URL(url).origin,origin);const args=JSON.parse(init.body);let result;
  if(url.endsWith("ir.model.data/search_read")){assert.equal(args.domain[1][2],"read_private_booking_event");result=[{id:190002,res_id:1600,model:"ir.actions.server"}];}
  else if(url.endsWith("ir.actions.server/read"))result=[{id:1600,model_id:[3714,"Event"],state:"code",group_ids:[5],code:state.code,website_published:false,binding_model_id:false,write_date:"2026-10-09 07:00:00"}];
  else if(url.endsWith("ir.actions.server/run")){
   state.runs++;assert.deepEqual(args.ids,[1600]);assert.equal(args.context.active_id,3);assert.equal(args.context.tngo_booking_event_snapshot,true);
   if(state.runs>1&&state.secondRevision)state.revision=state.secondRevision;
   result={schemaVersion:1,databaseIdentity:state.identity,event:event()};if(state.afterRunCode)state.code=state.afterRunCode;
  }else {const model=new URL(url).pathname.split("/")[3];assert.notEqual(model,"calendar.event","must never fall back to raw event read");const row=rows[model];assert.ok(row);result=[Object.fromEntries(args.fields.map(k=>[k,row[k]]))];}
  return Response.json(result);
 };
 const options={getApiKey:async()=>"synthetic",fetch:send,eventSnapshotAction:{actionId:1600,modelId:3714,administratorGroupId:5}};
 const transport=deps.createOdooBookingCopyJson2(options);
 const reader=deps.createOdooAppointmentReader({read:transport.read,now:()=>Date.parse("2026-10-09T08:00:00.000Z"),mappings:{get:async()=>({...mapping,eventId:3})}});
 return {state,options,transport,reader,read:()=>transport.read({model:"calendar.event",method:"read",args:{ids:[3],fields:eventFields,context}})};
}
test("precise private snapshot survives the shared reader and cancellation request without invented zero fractions",async()=>{
 for(const fraction of ["000000","000001","123456","999999"]){
  const f=revisionFixture();f.state.revision="2026-10-09 01:46:37."+fraction;
  const [raw]=await f.read();assert.equal(raw.write_date,f.state.revision);
  const source=await f.reader.get(3);assert.equal(source.sourceUpdatedAt,"2026-10-09T01:46:37."+fraction.slice(0,3)+"Z");
  const request=deps.parseBookingOperationRequest({schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",kind:"cancel",operationKey:"tngo:booking:operation:"+"a".repeat(64),accountUserId:mapping.customerAccountUserId,accountScope:"b".repeat(64),requestId:"revision_request_0001",mapping,startsAt:source.startsAt,endsAt:source.endsAt,capacity:1,bookingId:"instructor_"+"c".repeat(64),nativeEventId:3,nativeSourceSha256:source.sourceSha256,nativeRevision:source.sourceUpdatedAt,availabilitySourceSha256:null});
  assert.equal(request.nativeRevision,source.sourceUpdatedAt);
 }
});
test("precise snapshot rejects helper drift, wrong identity/event, missing precision and absent descriptor",async()=>{
 for(const change of [{code:"changed"},{afterRunCode:"changed"},{identity:"other-copy"},{eventId:4},{revision:"2026-10-09 01:46:37"}]){
  const f=revisionFixture();Object.assign(f.state,change);await assert.rejects(f.read());if(change.code)assert.equal(f.state.runs,0);
 }
 const f=revisionFixture();assert.throws(()=>deps.createOdooBookingJson2(f.options));
 const missing={...f.options};delete missing.eventSnapshotAction;
 const t=deps.createOdooBookingCopyJson2(missing);await assert.rejects(t.read({model:"calendar.event",method:"read",args:{ids:[3],fields:eventFields,context}}));assert.equal(f.state.runs,0);
 assert.throws(()=>deps.createOdooBookingCopyJson2({...f.options,cancellation:f.options.eventSnapshotAction}));
});
test("a native revision change within one second is still rejected during a shared booking observation",async()=>{
 const f=revisionFixture();f.state.secondRevision="2026-10-09 01:46:37.124456";
 await assert.rejects(f.reader.get(3),e=>e.code==="NATIVE_BOOKING_SOURCE_CHANGED");assert.equal(f.state.runs,2);
});

test("fresh copy has a separate UUID/hash/fixture profile and cannot accept old private evidence",()=>{
 const p=deps.FRESH_BOOKING_COPY;assert.equal(p.uuid,"7b5caf59-f1b2-4360-ad45-d40e02741794");assert.deepEqual([p.typeId,p.resourceId,p.customerId],[3,3,63]);
 const fresh={...proof,policy:{...proof.policy,assignmentIds:[p.resourceId]},reservationActionSha256:p.reservationSha256,cancellationActionSha256:p.cancellationSha256};
 assert.equal(deps.parsePrivateCopyBookingMappingEvidence(fresh,true).reserveSupported,true);
 assert.throws(()=>deps.parsePrivateCopyBookingMappingEvidence(fresh));assert.throws(()=>deps.parsePrivateCopyBookingMappingEvidence(proof,true));assert.throws(()=>deps.parseBookingMappingEvidence(fresh));
});
test("fresh isolated caller rejects old origin or UUID before credential/network access",()=>{
 let calls=0;const p=deps.FRESH_BOOKING_COPY,options={binding:{origin:p.origin,databaseIdentity:p.uuid,neutralizationReceiptSha256:"a".repeat(64),accessScopeReceiptSha256:"b".repeat(64),validUntil:new Date(Date.now()+60000).toISOString()},getApiKey:async()=>{calls++;return "synthetic";},assertDatabaseIdentity:async()=>p.uuid,assertScope:async()=>{},recordExchange:async()=>{},fetch:async()=>{calls++;throw Error("network");}};
 assert.ok(deps.createOdooBookingFreshIsolatedJson2(options));
 for(const change of [{origin},{databaseIdentity:uuid}])assert.throws(()=>deps.createOdooBookingFreshIsolatedJson2({...options,binding:{...options.binding,...change}}));
 assert.throws(()=>deps.createOdooBookingIsolatedJson2(options));assert.equal(calls,0);
});

test("fresh availability excludes archived cancelled events while historical profile remains unchanged",async()=>{
 const p=deps.FRESH_BOOKING_COPY,code=readFileSync("integrations/odoo/online/tngo_booking_operations_copy_20261009/actions/read_slots.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();let runs=0;
 const send=async(url,init)=>{assert.equal(new URL(url).origin,p.origin);const args=JSON.parse(init.body);let value;
  if(url.endsWith("ir.model.data/search_read")){assert.equal(args.domain[0][2],p.module);value=[{id:190003,res_id:1547,model:"ir.actions.server"}];}
  else if(url.endsWith("ir.actions.server/read")){assert.equal(args.context.active_test,false);value=[{id:1547,model_id:[3839,"Type"],state:"code",group_ids:[5],code,website_published:false,binding_model_id:false,write_date:"2026-10-09 07:05:00"}];}
  else{assert.ok(url.endsWith("ir.actions.server/run"));assert.equal(args.context.active_test,true);assert.equal(args.context.active_id,p.typeId);runs++;value={schemaVersion:1,databaseIdentity:p.uuid,typeId:p.typeId,assignmentId:p.resourceId,capacity:1,slots:[{startsAt:"2026-10-12T17:00:00.000Z",endsAt:"2026-10-12T18:00:00.000Z",capacity:1}]};}
  return Response.json(value);
 };
 const t=deps.createOdooBookingFreshCopyJson2({getApiKey:async()=>"synthetic",fetch:send,availabilityAction:{actionId:1547,modelId:3839,administratorGroupId:5}});
 assert.equal((await t.privateAvailability("2026-10-01 00:00:00","2026-11-01 00:00:00")).slots.length,1);assert.equal(runs,1);
 await assert.rejects(t.rpc("ir.actions.server","run",{ids:[1547],context:{...context,active_model:"appointment.type",active_id:p.typeId,active_ids:[p.typeId],tngo_booking_availability:{startUtc:"2026-10-01 00:00:00",endUtc:"2026-11-01 00:00:00"}}}));assert.equal(runs,1);
});
