import {instructorBookingFixture} from "../support/instructor-booking-fixture.mjs";
import {load,insert} from "./studios-fixture.mjs";
export async function instructorBookingRequestFixture(t){
 const f=await instructorBookingFixture(t);
 insert(f.raw,"organization_memberships",{id:"booking-fixture-owner",organization_id:"org_tngo",user_email:"owner@fixture.test",role:"owner",status:"active"});
 insert(f.raw,"academy_instructor_profiles",{channel_id:f.channelId,organization_id:"org_tngo",display_name:"Reviewed instructor",created_by:"owner@fixture.test",updated_by:"owner@fixture.test"});
 f.raw.prepare("UPDATE academy_instructor_profiles SET verification_status='verified',verification_evidence_json='{}',verification_evidence_sha256=?,verified_by=?,verified_at=CURRENT_TIMESTAMP,status='active',version=2 WHERE channel_id=?").run("1".repeat(64),"owner@fixture.test",f.channelId);
 const {eventId,...mapping}=f.mapping;void eventId;
 const controls={mapping:structuredClone(mapping),nativeCalls:0,availabilityCalls:0,availabilityMode:"available",onAvailability:null,onRead:null,loseAck:false};
 const now=Date.now(),day=new Date(now+10*86400000);day.setUTCHours(0,0,0,0);
 const start=new Date(day.getTime()+12*3600000),end=new Date(start.getTime()+3600000);
 const event=f.native.get("calendar.event:51");event.start=start.toISOString().slice(0,19).replace("T"," ");event.stop=end.toISOString().slice(0,19).replace("T"," ");
 Object.assign(f.native.get("appointment.type:31"),{website_published:true,manage_capacity:false});
 const read=async query=>{controls.onRead?.(query);return query.args.ids.map(id=>structuredClone(f.native.get(query.model+":"+id))).filter(Boolean);};
 const mappings={get:async(account,channel)=>account===f.customer.accountUserId&&channel===f.channelId?controls.mapping:null};
 const deps={...f.deps,...f.service};
 Object.assign(deps,await load("lib/domain/booking-operations.ts",deps));
 Object.assign(deps,await load("lib/server/instructor-booking-operations.ts",deps));
 Object.assign(deps,await load("lib/server/odoo-appointment-reader.ts",deps));
 const availabilityModule=await load("lib/server/odoo-appointment-availability.ts",deps);
 const availability=availabilityModule.createOdooAppointmentAvailability({read,mappings,now:()=>now,availability:async()=>{
  controls.availabilityCalls++;controls.onAvailability?.();
  return controls.availabilityMode==="none"?{}:{slots:[{weeks:[[{slots:[{url_parameters:"date_time="+encodeURIComponent(event.start)+"&duration=1",available_staff_users:[{id:21}]}]}]]}]};
 }});
 const receipts=new Map();
 const executor={supportedKinds:["reserve","cancel"],lookup:async request=>structuredClone(receipts.get(request.operationKey)??null),
  execute:async(request,sha)=>{controls.nativeCalls++;if(request.kind==="cancel")f.status("cancelled");
   const receipt={schemaVersion:1,operationKey:request.operationKey,requestSha256:sha,kind:request.kind,nativeEventId:51,status:request.kind==="cancel"?"cancelled":f.native.get("calendar.event:51").appointment_status,mode:"test"};
   receipts.set(request.operationKey,receipt);if(controls.loseAck)throw Error("synthetic lost reply");return receipt;}};
 const serviceModule=await load("lib/server/instructor-booking-requests.ts",Object.fromEntries(["CommerceError","parseBookingOfferingMapping","parseBookingOperationRequest","getCustomerContext","createInstructorBookingOperations","bookingOperationIdentity","instructorBookingAccountScope","createOdooAppointmentReader","getCommittedInstructorBooking","observeInstructorBooking"].map(name=>[name,deps[name]])));
 const service=serviceModule.createInstructorBookingRequests({db:f.db,read,availability,mappings,native:executor,now:()=>now});
 const slug=f.raw.prepare("SELECT slug FROM channels WHERE id=?").get(f.channelId).slug;
 const scope=await deps.instructorBookingAccountScope(f.customer.accountUserId,f.channelId,1);
 const selected={requestId:"selected_booking_0001",accountScope:scope,instructorSlug:slug,startsAt:start.toISOString(),endsAt:end.toISOString(),capacity:1,
  query:{startUtc:day.toISOString(),endUtc:new Date(day.getTime()+2*86400000).toISOString(),timezone:"UTC"}};
 const reserve=(input=selected)=>f.asCustomer(()=>service.prepareReservation(f.customer,input));
 const cancel=input=>f.asCustomer(()=>service.prepareCancellation(f.customer,input));
 const advance=id=>f.asCustomer(()=>service.advance(f.customer,id,scope));
 const cancellation=async()=>({requestId:"cancel_booking_0001",accountScope:scope,bookingId:(await f.observe()).id});
 return {...f,controls,service,serviceModule,requestOptions:{read,availability,mappings,native:executor,now:()=>now},selected,reserve,cancel,advance,cancellation,scope,receipts};
}
