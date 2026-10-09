import assert from "node:assert/strict";
import { creatorSubscriptionFixture } from "./creator-subscription-fixture.mjs";
import { load } from "../helpers/studios-fixture.mjs";
export async function instructorBookingFixture(t){
 const f=await creatorSubscriptionFixture(t);
 f.raw.prepare("UPDATE channels SET channel_type='instructor' WHERE id=?").run(f.channelId);
 const customer={accountUserId:"clerk:user_learnerbooking",email:"learner@booking.test",provider:"clerk"};
 const nativeDate=ms=>new Date(ms).toISOString().slice(0,19).replace("T"," ");
 const now=Date.now(),start=nativeDate(now-7200000),end=nativeDate(now-3600000),write=nativeDate(now-1800000);
 const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,eventId:51,appointmentTypeId:31,customerPartnerId:41,
 customerAccountUserId:customer.accountUserId,instructorChannelId:f.channelId,scheduleBasedOn:"users",assignmentId:21,mappingRevision:1};
 const native=new Map([
 ["website:1",{id:1,company_id:[1,"Company"]}],
 ["appointment.type:31",{id:31,active:true,website_id:[1,"Website"],schedule_based_on:"users",staff_user_ids:[21],resource_ids:[],
 has_payment_step:false,write_date:write}],
 ["res.users:21",{id:21,active:true,company_id:[1,"Company"]}],
 ["res.partner:41",{id:41,active:true,company_id:false}],
 ["calendar.event:51",{id:51,active:true,appointment_type_id:[31,"Type"],appointment_booker_id:[41,"Booker"],appointment_status:"booked",
 start,stop:end,booking_line_ids:[61],write_date:write}],
 ["appointment.booking.line:61",{id:61,calendar_event_id:[51,"Event"],appointment_type_id:[31,"Type"],
 appointment_user_id:[21,"Instructor"],appointment_resource_id:false,capacity_reserved:1}],
 ]);
 const controls={mapping,beforeRead:null,onRead:null,unavailable:false},nativeCalls=[];
 const {createOdooAppointmentReader}=await load("lib/server/odoo-appointment-reader.ts",{
 sha256Hex:f.deps.sha256Hex,CommerceError:f.deps.CommerceError});
 const source=createOdooAppointmentReader({read:async input=>{
  nativeCalls.push(input);controls.onRead?.(input);assert.equal(input.method,"read");assert.deepEqual(input.args.context,{allowed_company_ids:[1],website_id:1,active_test:false});
  if(controls.unavailable)throw Error("Synthetic native outage");
  if(controls.beforeRead){const hook=controls.beforeRead;controls.beforeRead=null;hook(input);}
  return input.args.ids.map(id=>structuredClone(native.get(input.model+":"+id))).filter(Boolean);
 },mappings:{get:async()=>controls.mapping}});
 const paymentDomain=await load("lib/domain/booking-payments.ts",f.deps);
 const paymentEvidence=await load("lib/server/instructor-booking-payment-evidence.ts",{...f.deps,...paymentDomain});
 const service=await load("lib/server/instructor-bookings.ts",{...paymentEvidence,
 CommerceError:f.deps.CommerceError,PLATFORM_RATE_BASIS_POINTS:f.deps.PLATFORM_RATE_BASIS_POINTS,
 sha256Hex:f.deps.sha256Hex,getCustomerContext:f.deps.getCustomerContext});
 const dependencies={...service,getD1:()=>f.db,getCustomerContext:f.deps.getCustomerContext,requireSameOrigin:f.deps.requireSameOrigin,
 CommerceError:f.deps.CommerceError,OdooBridgeBodyError:f.deps.OdooBridgeBodyError,readOdooBridgeJson:f.deps.readOdooBridgeJson};
 Object.assign(dependencies,await load("lib/server/booking-app-http.ts",dependencies));
 const routes={customer:await load("app/api/account/bookings/route.ts",dependencies),
 instructor:await load("app/api/academy-studio/bookings/route.ts",dependencies)};
 const request=(body,origin="https://tngo.tv",query="")=>new Request("https://tngo.tv/api/account/bookings"+query,{
 method:body===undefined?"GET":"POST",headers:{origin,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const observe=()=>service.observeInstructorBooking(f.db,source,51);
 const asCustomer=fn=>f.as(customer,fn);
 const state=()=>asCustomer(async()=>f.body(await routes.customer.GET(request())));
 async function measurement(bookingId,overrides={}){
  const value={provider:"cloudflare_stream",measurementId:"provider_meter_1",sourceVersion:1,bookingId,quantityBytes:123456,
   periodStart:new Date(start.replace(" ","T")+"Z").toISOString(),periodEnd:new Date(end.replace(" ","T")+"Z").toISOString(),
   observedAt:new Date().toISOString(),...overrides};
  value.sourceSha256=await service.bookingMeasurementSha256(value);return value;
 }
 const usage=m=>service.observeInstructorBookingUsage(f.db,{get:async()=>m},m.measurementId);
 function status(value){
  const event=native.get("calendar.event:51");
  event.appointment_status=value;event.write_date=nativeDate(Date.parse(event.write_date.replace(" ","T")+"Z")+1000);
  if(value==="cancelled")event.active=false;
 }
 return {...f,customer,native,mapping,controls,nativeCalls,source,service,routes,request,observe,asCustomer,state,measurement,usage,status};
}
