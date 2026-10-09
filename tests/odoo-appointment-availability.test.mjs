import assert from "node:assert/strict";
import test from "node:test";
import {load} from "./helpers/studios-fixture.mjs";
const deps={...await load("lib/domain/commerce-policy.ts"),...await load("lib/server/crypto.ts")};
const {createOdooAppointmentAvailability:create}=await load("lib/server/odoo-appointment-availability.ts",deps);
const {createOdooAppointmentAvailabilityTransport:transport}=await load("lib/server/odoo-appointment-availability-transport.ts",deps);
const {createTngoOdooReadTransport}=await load("lib/server/odoo-native-read-transport.ts",deps);
const ACCOUNT="clerk:user_appointmentbuyer",CHANNEL="instructor_channel";
function fixture(mode="users"){
 const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,appointmentTypeId:31,customerPartnerId:41,
  customerAccountUserId:ACCOUNT,instructorChannelId:CHANNEL,scheduleBasedOn:mode,assignmentId:21,mappingRevision:1};
 const rows={
  "website:1":{id:1,company_id:1},
  "appointment.type:31":{id:31,active:true,website_id:1,website_published:true,schedule_based_on:mode,staff_user_ids:mode==="users"?[21]:[],
   resource_ids:mode==="resources"?[21]:[],manage_capacity:mode==="resources",has_payment_step:false,write_date:"2026-10-08 00:00:00"},
  [(mode==="users"?"res.users":"appointment.resource")+":21"]:{id:21,active:true,company_id:1,...(mode==="resources"?{capacity:3}:{})},
  "res.partner:41":{id:41,active:true,company_id:false},
 };
 const input={instructorChannelId:CHANNEL,startUtc:"2026-10-09T00:00:00.000Z",endUtc:"2026-10-10T00:00:00.000Z",timezone:"America/Los_Angeles",capacity:1};
 const calls=[],control={mapping,now:Date.parse("2026-10-08T00:00:00.000Z"),afterRead:null};
 function slot(date="2026-10-09 12:00:00",duration="1"){
  return {url_parameters:new URLSearchParams({date_time:date,duration}).toString(),
   [mode==="users"?"available_staff_users":"available_resources"]:[{id:21,name:"Native private display name",...(mode==="resources"?{capacity:3}:{})}]};
 }
 const result={slots:[{weeks:[[{slots:[slot()]}]]}]};
 const read=async q=>{assert.equal(q.method,"read");assert.deepEqual(q.args.context,{allowed_company_ids:[1],website_id:1,active_test:false});
  return q.args.ids.map(id=>structuredClone(rows[q.model+":"+id])).filter(Boolean);};
 const options={read,availability:async q=>{calls.push(q);control.afterRead?.(q);return structuredClone(result);},
  mappings:{get:async(a,c)=>{assert.equal(a,ACCOUNT);assert.equal(c,CHANNEL);return control.mapping;}},now:()=>control.now};
 return {mapping,rows,input,calls,control,slot,result,options,get:(v=input)=>create(options).get(ACCOUNT,v)};
}
test("actual native client-shaped availability becomes scoped UTC observations, never reservation or pricing",async()=>{
 const f=fixture(),r=await f.get();assert.equal(r.status,"available");assert.deepEqual(r.slots,[{startsAt:"2026-10-09T12:00:00.000Z",endsAt:"2026-10-09T13:00:00.000Z",capacity:1}]);
 assert.equal(r.reservation,"native_atomic_contract_unverified");assert.equal(r.grossMinor,null);assert.equal(r.dataChargeMinor,null);
 assert.equal(r.timezone,"America/Los_Angeles");assert.match(r.sourceSha256,/^[a-f0-9]{64}$/);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].assignmentId,21);
 assert.ok(!JSON.stringify(r).includes("Native private"));assert.ok(!JSON.stringify(r).includes("url_parameters"));
});
test("current resource capacity and individual slot remaining capacity both constrain availability",async()=>{
 const f=fixture("resources");f.input.capacity=2;
 assert.equal((await f.get()).slots[0].capacity,2);
 f.result.slots[0].weeks[0][0].slots[0].available_resources[0].capacity=1;
 assert.equal((await f.get()).status,"none");
 f.input.capacity=4;await assert.rejects(f.get(),{code:"APPOINTMENT_CAPACITY_UNAVAILABLE"});
});
test("another account, tenant, site, instructor or mapping revision cannot supply offering authority",async()=>{
 for(const [key,value]of [["customerAccountUserId","clerk:user_other"],["companyId",2],["websiteId",2],["instructorChannelId","other"],["mappingRevision",0],["assignmentId",0]]){
  const f=fixture();f.mapping[key]=value;await assert.rejects(f.get(),{code:"NATIVE_AVAILABILITY_MAPPING_INVALID"});assert.equal(f.calls.length,0);
 }
 const f=fixture();f.control.mapping=null;await assert.rejects(f.get(),{code:"APPOINTMENT_OFFERING_UNAVAILABLE"});
});
test("unpublished inactive foreign or detached native authority is rejected before public availability",async()=>{
 for(const mutate of [
  f=>f.rows["website:1"].company_id=2,f=>f.rows["appointment.type:31"].website_id=2,
  f=>f.rows["appointment.type:31"].website_published=false,f=>f.rows["appointment.type:31"].active=false,
  f=>f.rows["appointment.type:31"].staff_user_ids=[],f=>f.rows["res.users:21"].company_id=2,
  f=>f.rows["res.users:21"].active=false,f=>f.rows["res.partner:41"].company_id=2,f=>f.rows["res.partner:41"].active=false,
 ]){
  const f=fixture();mutate(f);await assert.rejects(f.get(),{code:"NATIVE_AVAILABILITY_SCOPE_CHANGED"});assert.equal(f.calls.length,0);
 }
});
test("source or mapping revocation during calendar retrieval invalidates the entire observation",async()=>{
 for(const mutate of [
  f=>f.rows["res.users:21"].active=false,f=>f.control.mapping=null,
  f=>f.mapping.mappingRevision++,f=>f.rows["appointment.type:31"].write_date="2026-10-08 00:00:01",
  f=>f.rows["res.partner:41"].active=false,f=>f.rows["website:1"].company_id=2,
 ]){
  const f=fixture();f.control.afterRead=()=>mutate(f);await assert.rejects(f.get(),e=>["NATIVE_AVAILABILITY_SCOPE_CHANGED","NATIVE_AVAILABILITY_SOURCE_CHANGED"].includes(e.code));
 }
});
test("date windows timezone capacity and unknown client fields are bounded before native reads",async()=>{
 for(const change of [
  {startUtc:"2026-10-07T00:00:00.000Z"},{endUtc:"2026-10-09T00:00:00.000Z"},{endUtc:"2026-11-10T00:00:00.000Z"},
  {startUtc:"2028-10-09T00:00:00.000Z",endUtc:"2028-10-10T00:00:00.000Z"},{startUtc:"2026-10-09T00:00:00Z"},
  {timezone:"No/Such_Zone"},{capacity:0},{capacity:101},{capacity:1.5},{appointmentTypeId:999},{instructorChannelId:"../other"},
 ]){
  const f=fixture();await assert.rejects(f.get({...f.input,...change}),e=>/^APPOINTMENT_(QUERY|WINDOW)_INVALID$/.test(e.code));assert.equal(f.calls.length,0);
 }
 const f=fixture();await assert.rejects(f.get({...f.input,capacity:2}),{code:"APPOINTMENT_CAPACITY_UNAVAILABLE"});
});
test("UTC retrieval preserves both repeated local times over daylight-saving fall back",async()=>{
 const f=fixture();f.input={...f.input,startUtc:"2026-11-01T00:00:00.000Z",endUtc:"2026-11-02T00:00:00.000Z",timezone:"America/New_York"};
 f.result.slots[0].weeks[0][0].slots=[f.slot("2026-11-01 05:30:00","0.25"),f.slot("2026-11-01 06:30:00","0.25")];
 const r=await f.get(f.input);assert.equal(r.slots.length,2);
 const format=new Intl.DateTimeFormat("en-US",{timeZone:r.timezone,hour:"numeric",minute:"2-digit"});
 assert.equal(format.format(new Date(r.slots[0].startsAt)),format.format(new Date(r.slots[1].startsAt)));
 assert.notEqual(r.slots[0].startsAt,r.slots[1].startsAt);
});
test("cross-month responses deduplicate native calendar padding and exclude out-of-window slots",async()=>{
 const f=fixture();f.input.startUtc="2026-10-31T00:00:00.000Z";f.input.endUtc="2026-11-02T00:00:00.000Z";
 f.result.slots[0].weeks[0][0].slots=[f.slot("2026-10-30 12:00:00"),f.slot("2026-10-31 12:00:00"),f.slot("2026-11-01 12:00:00"),f.slot("2026-11-03 12:00:00")];
 const r=await f.get();assert.equal(r.slots.length,2);assert.deepEqual(f.calls.map(c=>c.month),[10,11]);
});
test("empty native eligibility response is none, and conflicting native slot parameters fail closed",async()=>{
 const f=fixture();f.options.availability=async()=>({});assert.equal((await f.get()).status,"none");
 for(const params of [
  "date_time=2026-02-30+12%3A00%3A00&duration=1","date_time=2026-10-09+12%3A00%3A00&duration=NaN",
  "date_time=2026-10-09+12%3A00%3A00&duration=1&duration=2","date_time=2026-10-09+12%3A00%3A00&duration=1&timezone=America/New_York",
  "date_time=2026-10-09+12%3A00%3A00&duration=1&staff_user_id=999","date_time=2026-10-09+12%3A00%3A00&duration=1&access_token=secret",
 ]){
  const f=fixture();f.result.slots[0].weeks[0][0].slots[0].url_parameters=params;await assert.rejects(f.get(),{code:"NATIVE_AVAILABILITY_INVALID"});
 }
});
test("malformed or excessive native slot responses never produce partial accepted calendars",async()=>{
 for(const mutate of [
  f=>f.result.slots=Array(14).fill({weeks:[]}),
  f=>f.result.slots[0].weeks=Array(7).fill([]),
  f=>f.result.slots[0].weeks[0][0].slots=Array(201).fill(f.slot()),
  f=>f.result.slots[0].weeks[0][0].slots[0].available_staff_users=[{id:21},{id:21}],
 ]){
  const f=fixture();mutate(f);await assert.rejects(f.get(),{code:"NATIVE_AVAILABILITY_INVALID"});
 }
});
test("actual bounded private read transport composes with exact inspected availability fields",async()=>{
 const f=fixture();
 f.options.read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_key",fetch:async(url,init)=>{
  const model=new URL(url).pathname.split("/").at(-2),q=JSON.parse(init.body);
  return Response.json(q.ids.map(id=>Object.fromEntries(q.fields.map(k=>[k,f.rows[model+":"+id][k]]))));
 }});
 assert.equal((await f.get()).slots.length,1);
});
const q={typeId:31,assignmentId:21,scheduleBasedOn:"users",capacity:1,month:10,year:2026};
test("public transport calls only observed native availability route with fixed UTC and owned filters",async()=>{
 let call;const read=transport({fetch:async(url,init)=>{call={url,init};return Response.json({jsonrpc:"2.0",id:"tngo-appointment-availability",result:{slots:[]}});}});
 assert.deepEqual(await read(q),{slots:[]});assert.equal(call.url,"https://tngo-tv.odoo.com/appointment/31/get_availability_data");
 const b=JSON.parse(call.init.body);assert.equal(b.params.timezone,"UTC");assert.equal(b.params.filter_staff_user_ids,"[21]");
 assert.deepEqual(b.params.asked_month,[10,2026]);assert.equal(call.init.credentials,undefined);assert.equal(call.init.redirect,"manual");
 assert.equal(call.init.headers.authorization,undefined);assert.equal(call.init.headers.cookie,undefined);
 assert.equal(b.params.invite_token,undefined);
});
test("public transport rejects arbitrary routes, invalid scope and unexpected configuration before fetch",async()=>{
 let count=0;const read=transport({fetch:async()=>{count++;throw Error("must not call");}});
 for(const change of [{typeId:0},{typeId:"31/cancel"},{capacity:2},{month:13},{year:3000},{url:"https://evil.test"},{scheduleBasedOn:"other"}])
  await assert.rejects(read({...q,...change}),{code:"APPOINTMENT_QUERY_INVALID"});
 assert.equal(count,0);assert.throws(()=>transport({getApiKey:()=>null}),{code:"APPOINTMENT_TRANSPORT_INVALID"});
});
test("public provider errors redirects wrong RPC identities and oversize bodies are scrubbed without retry",async()=>{
 for(const response of [
  ()=>new Response("private diagnostic",{status:503}),()=>new Response("",{status:302}),
  ()=>new Response("private diagnostic",{headers:{"content-type":"text/html"}}),
  ()=>Response.json({jsonrpc:"2.0",id:"wrong",result:{}}),
  ()=>Response.json({jsonrpc:"2.0",id:"tngo-appointment-availability",error:{data:"private diagnostic"}}),
  ()=>new Response(" ".repeat(1048577),{headers:{"content-type":"application/json"}}),
 ]){
  let calls=0;await assert.rejects(transport({fetch:async()=>{calls++;return response();}})(q),e=>/^NATIVE_AVAILABILITY_/.test(e.code)&&!e.message.includes("private"));assert.equal(calls,1);
 }
});
test("public availability timeout cancels an unreadable provider response",async()=>{
 const read=transport({timeoutMs:100,fetch:async(_url,init)=>new Response(new ReadableStream({start(c){
  c.enqueue(new TextEncoder().encode("{"));init.signal.addEventListener("abort",()=>c.error(Error("private provider failure")),{once:true});
 }}),{headers:{"content-type":"application/json"}})});
 await assert.rejects(read(q),{code:"NATIVE_AVAILABILITY_TIMEOUT"});
});

test("native commerce composition exposes observed availability only when explicitly configured",async()=>{
 const {createTngoNativeCommerceInterface}=await load("lib/server/odoo-native-commerce.ts",{...deps,createOdooAppointmentAvailability:create});
 const f=fixture(),inert=createTngoNativeCommerceInterface({db:{}});
 assert.equal(inert.capabilities.bookingAvailability,"not_configured");
 assert.throws(()=>inert.bookings.availability(ACCOUNT,f.input),{code:"APPOINTMENT_AVAILABILITY_UNAVAILABLE"});
 const api=createTngoNativeCommerceInterface({db:{},availability:f.options});
 assert.equal(api.capabilities.bookingAvailability,"configured");assert.equal((await api.bookings.availability(ACCOUNT,f.input)).slots.length,1);
 assert.equal(api.capabilities.reservation,"native_atomic_contract_unverified");assert.equal(api.capabilities.remoteCancellation,"not_enabled");
 assert.equal(api.bookings.reserve,undefined);assert.equal(api.bookings.cancel,undefined);
});
