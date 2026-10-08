import assert from "node:assert/strict";
import test from "node:test";
import {load} from "./helpers/studios-fixture.mjs";
import {nativeInvoiceFixture} from "./support/odoo-native-invoice-fixture.mjs";
import {instructorBookingFixture} from "./support/instructor-booking-fixture.mjs";
const policy=await load("lib/domain/commerce-policy.ts");
const {createTngoOdooReadTransport}=await load("lib/server/odoo-native-read-transport.ts",policy);
const request={model:"website",method:"read",args:{ids:[1],fields:["id","company_id"],context:{allowed_company_ids:[1],website_id:1,active_test:false}}};
test("fixed native read transport retains safe method/context, redirection refusal and exact field response",async()=>{
 const calls=[],read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",fetch:async(url,init)=>{
  calls.push({url,init});return Response.json([{id:1,company_id:[1,"TNGo"]}]);}});
 assert.deepEqual(await read(request),[{id:1,company_id:[1,"TNGo"]}]);
 assert.equal(calls[0].url,"https://tngo-tv.odoo.com/json/2/website/read");
 assert.equal(calls[0].init.redirect,"error");assert.equal(calls[0].init.cache,"no-store");assert.equal(calls[0].init.credentials,"omit");
 assert.equal(calls[0].init.headers.authorization,"Bearer synthetic_fixture_key");
 assert.deepEqual(JSON.parse(calls[0].init.body),request.args);
});
test("nonallowlisted RPC, secret fields and alternate company/site/context fail before credential access",async()=>{
 let reads=0;
 const read=createTngoOdooReadTransport({getApiKey:async()=>{reads++;throw Error("not reached");}});
 for(const mutate of [
  r=>r.method="create",r=>r.model="res.users/search",r=>r.model="__proto__",r=>r.args.fields=["password"],
  r=>r.args.context.allowed_company_ids=[2],r=>r.args.context.website_id=2,r=>r.args.context.sudo=true,
  r=>r.args.context.active_test=true,r=>r.args.ids=[0],r=>r.args.ids=[1,1],r=>r.args.limit=1,
  r=>r.args.ids=Array.from({length:101},(_,i)=>i+1),r=>r.args.fields=["id","id"],r=>r.url="https://example.test",
  r=>r.method="calendar_get_available_slots",
 ]){const value=structuredClone(request);mutate(value);await assert.rejects(read(value),/ODOO_READ_NOT_ALLOWED/);}
 assert.equal(reads,0);
});
test("authentication, redirects and invalid bodies are not retried or exposed in errors",async()=>{
 for(const make of [
  ()=>Response.json({secret:"do-not-copy-provider-body"},{status:401}),
  ()=>new Response("do-not-copy-provider-body",{status:302,headers:{location:"https://other.test"}}),
  ()=>new Response("do-not-copy-provider-body",{headers:{"content-type":"text/html"}}),
  ()=>Response.json({error:"do-not-copy-provider-body"}),
  ()=>Response.json([{id:1,company_id:1,password:"do-not-copy-provider-body"}]),
  ()=>Response.json([{id:2,company_id:1}]),
  ()=>Response.json([{id:1}]),
 ]){let count=0;const read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",fetch:async()=>{count++;return make();}});
  await assert.rejects(read(request),e=>{assert.ok(!e.message.includes("do-not-copy"));assert.ok(!e.message.includes("fixture_key"));return /^ODOO_READ_/.test(e.code);});assert.equal(count,1);}
});
test("provider retry is bounded and each failed stream is discarded",async()=>{
 let calls=0;const read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",fetch:async()=>{
  calls++;return calls===1?new Response("unavailable",{status:503}):Response.json([{id:1,company_id:1}]);}});
 assert.deepEqual(await read(request),[{id:1,company_id:1}]);assert.equal(calls,2);
 calls=0;const failed=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",fetch:async()=>{calls++;throw Error("provider diagnostic with secret");}});
 await assert.rejects(failed(request),/ODOO_READ_PROVIDER_UNAVAILABLE/);assert.equal(calls,2);
});
test("declared and streamed oversize responses are bounded and aborted",async()=>{
 for(const headers of [{"content-length":"262145"},{}]){
  const read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",fetch:async()=>new Response(" ".repeat(262145),
   {headers:{"content-type":"application/json",...headers}})});
  await assert.rejects(read(request),/ODOO_READ_RESPONSE_TOO_LARGE/);
 }
});
test("timeout and credential failure do not expose transport or credential details",async()=>{
 let calls=0;
 const read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",timeoutMs:100,fetch:async(_url,init)=>{
  calls++;return new Promise((_,reject)=>init.signal.addEventListener("abort",()=>reject(Error("diagnostic secret")),{once:true}));}});
 await assert.rejects(read(request),/ODOO_READ_TIMEOUT/);assert.equal(calls,1);
 const absent=createTngoOdooReadTransport({getApiKey:async()=>{throw Error("private-store-path");}});
 await assert.rejects(absent(request),e=>e.message==="ODOO_READ_CREDENTIAL_UNAVAILABLE");
});
test("actual invoice adapter composes through bounded HTTP transport with synthetic provider bodies",async t=>{
 const f=await nativeInvoiceFixture(t),calls=[];
 const read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",fetch:async(url,init)=>{
  const model=new URL(url).pathname.split("/").at(-2),body=JSON.parse(init.body);calls.push(model);
  return Response.json(body.ids.map(id=>{const row=f.native.get(model+":"+id);return row?Object.fromEntries(body.fields.map(key=>[key,row[key]])):null;}).filter(Boolean));
 }});
 const reader=f.deps.createNativeCreatorInvoiceReader({...f.options,read});
 await f.deps.observeNativeCreatorInvoice(f.db,reader,f.remote.invoice.id);
 assert.equal((await f.history()).records[0].native.reconciliation,"matched");
 assert.ok(calls.includes("account.move"));assert.ok(calls.includes("account.move.line"));
});
test("actual Appointment adapter composes through bounded HTTP transport without reserve or cancel",async t=>{
 const f=await instructorBookingFixture(t);
 const read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",fetch:async(url,init)=>{
  const model=new URL(url).pathname.split("/").at(-2),body=JSON.parse(init.body);
  return Response.json(body.ids.map(id=>{const row=f.native.get(model+":"+id);return row?Object.fromEntries(body.fields.map(key=>[key,row[key]])):null;}).filter(Boolean));
 }});
 const adapter=await load("lib/server/odoo-appointment-reader.ts",f.deps);
 const reader=adapter.createOdooAppointmentReader({read,mappings:{get:async()=>f.mapping}});
 await f.service.observeInstructorBooking(f.db,reader,51);
 assert.equal((await f.state()).bookings[0].status,"booked");
 assert.equal(reader.reserve,undefined);assert.equal(reader.cancel,undefined);
});

test("a redirected or substituted response URL never becomes a trusted native read",async()=>{
 for(const changed of [{url:"https://other.test/result"},{redirected:true}]){
  const response=Response.json([{id:1,company_id:1}]);
  for(const [key,value]of Object.entries(changed))Object.defineProperty(response,key,{value});
  const read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",fetch:async()=>response});
  await assert.rejects(read(request),/ODOO_READ_REDIRECT_REJECTED/);
 }
});
test("a stalled response stream is aborted by the same bounded transport deadline",async()=>{
 const read=createTngoOdooReadTransport({getApiKey:async()=>"synthetic_fixture_key",timeoutMs:100,fetch:async(_url,init)=>{
  const body=new ReadableStream({start(controller){
   controller.enqueue(new TextEncoder().encode("["));
   init.signal.addEventListener("abort",()=>controller.error(Error("synthetic aborted body")),{once:true});
  }});
  return new Response(body,{headers:{"content-type":"application/json"}});
 }});
 await assert.rejects(read(request),/ODOO_READ_TIMEOUT/);
});
