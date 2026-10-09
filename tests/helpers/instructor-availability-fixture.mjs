import {studiosFixture,load,insert} from "./studios-fixture.mjs";
export async function instructorAvailabilityFixture(){
 const f=await studiosFixture();
 const control={now:Date.parse("2026-10-08T00:00:00.000Z"),user:{accountUserId:"clerk:user_availability",email:"availability@fixture.test",provider:"clerk"},configured:true,mode:"available",afterRead:null,calls:0};
 const channel="availability_instructor",slug="availability-instructor";
 insert(f.raw,"channels",{id:channel,organization_id:"org_tngo",slug,name:"Private instructor name",channel_type:"instructor",verification_status:"verified",publishing_status:"active",version:1});
 insert(f.raw,"channel_studio_workspaces",{channel_id:channel,organization_id:"org_tngo",status:"active",template_key:"standard_channel_v1",template_version:1,terms_version:"channel_media_terms_v1",created_by:f.auth.actor,updated_by:f.auth.actor,version:1});
 insert(f.raw,"academy_instructor_profiles",{channel_id:channel,organization_id:"org_tngo",display_name:"Reviewed Instructor",created_by:f.auth.actor,updated_by:f.auth.actor});
 f.raw.prepare("UPDATE academy_instructor_profiles SET verification_status='verified',verification_evidence_json='{}',verification_evidence_sha256=?,verified_by=?,verified_at=CURRENT_TIMESTAMP,status='active',version=2 WHERE channel_id=?").run("1".repeat(64),f.auth.actor,channel);
 const deps={...f.deps,...await load("lib/domain/commerce-policy.ts"),getCustomerContext:()=>({user:control.user})};
 const adapter=await load("lib/server/odoo-appointment-availability.ts",deps);
 const base={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,appointmentTypeId:31,customerPartnerId:41,customerAccountUserId:"clerk:user_availability",instructorChannelId:channel,scheduleBasedOn:"users",assignmentId:21,mappingRevision:1};
 const rows={"website:1":{id:1,company_id:1},"appointment.type:31":{id:31,active:true,website_id:1,website_published:true,schedule_based_on:"users",staff_user_ids:[21],resource_ids:[],manage_capacity:false,has_payment_step:false,write_date:"2026-10-08 00:00:00"},"res.users:21":{id:21,active:true,company_id:1},"res.partner:41":{id:41,active:true,company_id:false}};
 const native=adapter.createOdooAppointmentAvailability({now:()=>control.now,mappings:{get:async(account,id)=>account===base.customerAccountUserId&&id===channel?base:null},
  read:async q=>q.args.ids.map(id=>structuredClone(rows[q.model+":"+id])).filter(Boolean),
  availability:async()=>{control.calls++;control.afterRead?.();if(control.mode==="outage")throw Error("private remote token must not escape");return control.mode==="none"?{}:{slots:[{weeks:[[{slots:[{url_parameters:"date_time=2026-11-01+12%3A00%3A00&duration=1",available_staff_users:[{id:21,name:"Private staff name"}]}]}]]}]};}});
 const serviceModule=await load("lib/server/instructor-availability.ts",deps);
 const wrappedNative=async(account,input)=>{if(!control.configured)throw new deps.CommerceError("APPOINTMENT_AVAILABILITY_UNAVAILABLE",503);return native.get(account,input);};
 const service=serviceModule.createInstructorAvailability({db:f.db,native:wrappedNative,now:()=>control.now});
 const body=await load("lib/server/odoo-bridge-body.ts");
 const dependencies={...deps,...body,
  createInstructorAvailability:options=>serviceModule.createInstructorAvailability({...options,now:()=>control.now}),
  createTngoNativeCommerceInterface:()=>({bookings:{availability:wrappedNative}})};
 Object.assign(dependencies,await load("lib/server/booking-app-http.ts",dependencies));
 const route=await load("app/api/account/instructors/[slug]/availability/route.ts",dependencies);
 const input={startUtc:"2026-11-01T00:00:00.000Z",endUtc:"2026-11-08T00:00:00.000Z",timezone:"UTC",capacity:1};
 const request=(value=input,extra={})=>new Request("http://fixture.test/api/account/instructors/"+slug+"/availability",{method:"POST",headers:{"content-type":"application/json",origin:"http://fixture.test",...extra},body:JSON.stringify(value)});
 const dispatch=(req=request(),selected=slug)=>route.POST(req,{params:Promise.resolve({slug:selected})});
 return {...f,control,channel,slug,deps,serviceModule,service,native,rows,input,request,dispatch};
}
