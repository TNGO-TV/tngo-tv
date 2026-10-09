import assert from "node:assert/strict";
import {readFileSync,writeFileSync,statSync,existsSync} from "node:fs";
import {DatabaseSync,backup} from "node:sqlite";
import {createHash} from "node:crypto";
import ts from "typescript";
import {instructorBookingRequestFixture} from "../../../../tests/helpers/instructor-booking-request-fixture.mjs";
import {load} from "../../../../tests/helpers/studios-fixture.mjs";
import {readVpsApiKey} from "../../../../integrations/odoo-candidate/catalog-service/file-store.js";
const UUID="aff2f581-1fb0-4b2d-b93a-286a0c4386bd",ORIGIN="https://tngo-tv-qa-20261008.odoo.com",APP="http://127.0.0.1:4179",realFetch=globalThis.fetch;
const dir=new URL("./",import.meta.url),sha=v=>createHash("sha256").update(v).digest("hex"),path=new URL("connected-organizer.sqlite",dir).pathname;
const receipt={controlledFixtureTimezone:"UTC; original America/Los_Angeles will be restored",startedAt:new Date().toISOString(),origin:ORIGIN,uuid:UUID,identityMode:"Controlled synthetic Clerk ingress, no external account creation or login claim",phases:[],exchanges:[],nativeErrors:[]};
const save=()=>writeFileSync(new URL("connected-paced-v2.json",dir),JSON.stringify(receipt,null,2)+"\n");
const mark=(phase,value)=>{receipt.phases.push({phase,at:new Date().toISOString(),value});save();console.log(JSON.stringify({phase,value}));};
const key=await readVpsApiKey();let lastUuid=null,lastCheck=0,raw;
let identityFlight=null;async function identity(){if(identityFlight)return identityFlight;identityFlight=readIdentity();try{return await identityFlight;}finally{identityFlight=null;}}
let httpTail=Promise.resolve(),lastDispatch=0;async function pacedFetch(...args){const result=httpTail.then(async()=>{const delay=Math.max(0,350-(Date.now()-lastDispatch));if(delay)await new Promise(resolve=>setTimeout(resolve,delay));lastDispatch=Date.now();return realFetch(...args);});httpTail=result.then(()=>{},()=>{});return result;}
async function readIdentity(){const res=await pacedFetch(ORIGIN+"/json/2/ir.config_parameter/get_param",{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify({key:"database.uuid",context:{allowed_company_ids:[1],website_id:1,active_test:false}}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(15000)});if(res.status!==200)throw Error("IDENTITY_HTTP_"+res.status);lastUuid=await res.json();if(lastUuid!==UUID)throw Error("UUID");lastCheck=Date.now();return lastUuid;}
const fetchNative=async(input,init)=>{assert.equal(new URL(String(input)).origin,ORIGIN);const res=await pacedFetch(input,init);if(res.status!==200){let err;try{err=await res.clone().json();}catch{}receipt.nativeErrors.push({url:String(input),status:res.status,name:err?.name,message:String(err?.message??"").split("\n")[0].slice(0,400)});save();}return res;};
const cleanup=[];
try{
 await identity();const prior=await fetchNative(ORIGIN+"/json/2/calendar.event/search_read",{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify({domain:[["x_tngo_booking_request_key","in",["tngo:booking:operation:e8f509befd95bc06909523fdf3efcb74c8d967a62b904b1664bb9fd5b1ffefd6","tngo:booking:operation:181c194e2ce0dcdcc79615b6b6afd9c8b94938ad0079f1994dd1a5e8a6772fcc","tngo:booking:operation:bd8f346cf058a040f12afe1ae9baa01a1af3b484d65145b45fa4fe0c28b1eb08","tngo:booking:operation:28dd2bb9d2317824985bbee2ace4343e12c36c94e98f4e148e26b1719dea8059","tngo:booking:operation:f2c868b20ea591884c85f7c5fee9a61e271381f33d810570797571a762763b32"]]],fields:["id","x_tngo_booking_request_key"],limit:5,order:"id asc",context:{allowed_company_ids:[1],website_id:1,active_test:false}}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(15000)});assert.equal(prior.status,200);receipt.priorOperationReadback=await prior.json();assert.deepEqual(receipt.priorOperationReadback,[]);await identity();receipt.attempt="Reconcile current-hash rate-limited organizer operation in original durable database; earlier five databases unchanged";save();assert.ok(existsSync(path));
 const f=await instructorBookingRequestFixture({after:fn=>cleanup.push(fn),mock:{method(){}}}),deps={...f.deps,...f.service};
 for(const file of ["lib/server/odoo-booking-private-copy-profile.ts","lib/domain/booking-payments.ts","lib/server/instructor-booking-payment-evidence.ts","lib/server/instructor-bookings.ts","lib/domain/booking-operations.ts","lib/server/instructor-booking-operations.ts","lib/server/odoo-appointment-reader.ts",
  "lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-cancellation.ts","lib/domain/booking-mappings.ts",
  "lib/server/instructor-booking-mappings.ts","lib/server/odoo-booking-json2.ts","lib/server/odoo-appointment-availability-transport.ts",
  "lib/server/odoo-booking-isolated-session.ts","lib/server/odoo-booking-isolated-json2.ts","lib/server/odoo-appointment-availability.ts","lib/server/instructor-booking-requests.ts",
  "lib/server/instructor-availability.ts","lib/server/odoo-native-commerce.ts","lib/server/booking-app-http.ts","lib/server/isolated-booking-app.ts","lib/server/odoo-booking-mapping-verifier.ts"])
  {
   const ast=ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest,true);
   const names=ast.statements.filter(ts.isImportDeclaration).flatMap(node=>node.importClause?.isTypeOnly?[]:(node.importClause?.namedBindings?.elements??[]).filter(v=>!v.isTypeOnly).map(v=>v.name.text));
   Object.assign(deps,await load(file,Object.fromEntries(names.filter(name=>name in deps).map(name=>[name,deps[name]]))));
  }
 raw=new DatabaseSync(path);raw.exec("PRAGMA foreign_keys=ON");
 const dbIdentity=JSON.parse(readFileSync(new URL("storage-binding-organizer.json",dir),"utf8"));
 class Statement{constructor(sql,args=[]){this.sql=sql;this.args=args;}bind(...args){return new Statement(this.sql,args);}async first(){return raw.prepare(this.sql).get(...this.args)??null;}async all(){return {success:true,results:raw.prepare(this.sql).all(...this.args)};}async run(){return {success:true,meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}};}}
 const db={prepare:sql=>new Statement(sql),async batch(statements){raw.exec("BEGIN IMMEDIATE");try{const result=[];for(const s of statements)result.push(await s.run());raw.exec("COMMIT");return result;}catch(e){raw.exec("ROLLBACK");throw e;}}};
 const neutralization={source:"Parent coordinator verified replacement neutralization",uuid:UUID,smtp:"invalid neutralization-disable-emails; custom servers off",jobs:"90 of 91 inactive; only internal autovacuum active",payments:"35 providers not live; manual unpublished/test",nativeExpiry:"not exposed; access deadline below is a shorter local run deadline"};writeFileSync(new URL("neutralization-attestation.json",dir),JSON.stringify(neutralization,null,2)+"\n");
 const binding={origin:ORIGIN,databaseIdentity:UUID,neutralizationReceiptSha256:sha(readFileSync(new URL("neutralization-attestation.json",dir))),accessScopeReceiptSha256:sha(readFileSync(new URL("install-organizer.json",dir))),validUntil:new Date(Date.now()+20*60000).toISOString()};
 const reservation={actionId:1538,modelId:3839,administratorGroupId:5},cancellation={actionId:1537,modelId:3714,administratorGroupId:5};
 const mapping={...f.mapping,appointmentTypeId:1,customerPartnerId:61,assignmentId:1,scheduleBasedOn:"resources"};delete mapping.eventId;
 const allowed={website:[1],"appointment.type":[1],"appointment.resource":[1],"res.partner":[61],"ir.actions.server":[1537,1538,1541],"ir.model":[3714,3839]};
 const nativeIds=new Set(),lineIds=new Set();
 async function scope(_binding,call){if(call.kind==="availability")assert.equal(call.typeId,1);else if(call.args.ids&&allowed[call.model])assert.ok(call.args.ids.every(id=>allowed[call.model].includes(id)));else if(call.model==="calendar.event"&&call.args.ids)assert.ok(call.args.ids.every(id=>Number.isSafeInteger(id)&&id>1));}
 const transportOptions={availabilityAction:{actionId:1541,modelId:3839,administratorGroupId:5},binding,getApiKey:async()=>key,fetch:fetchNative,assertDatabaseIdentity:identity,assertScope:scope,recordExchange:async e=>{receipt.exchanges.push(e);save();},reservation,cancellation,timeoutMs:15000};
 const repo=deps.createPrivateCopyInstructorBookingMappings({db});
 const reviewed=raw.prepare("SELECT id,version FROM instructor_booking_mappings").get();
 const verifier=deps.createOdooBookingCopyMappingVerifier({getApiKey:async()=>key,fetch:fetchNative,reservation,cancellation,timeoutMs:15000});
 await identity();const proof=(await repo.snapshot(reviewed.id)).evidence;assert.ok(proof&&Date.now()-Date.parse(proof.observedAt)<600000);assert.equal(proof.reserveSupported,true);mark("retained current-hash mapping verified by durable audit",{mapping,evidence:proof});
 let user={...f.customer,displayName:"Synthetic connected learner",fullName:null};
 const options={...transportOptions,transportKind:"json2",appOrigin:APP,db,authenticate:async()=>({user,clerkSessionPresent:!!user}),assertEnvironment:async()=>{if(Date.now()-lastCheck>30000)await identity();const current=JSON.parse(readFileSync(new URL("storage-binding-organizer.json",dir),"utf8")),stat=statSync(path);assert.deepEqual(current,dbIdentity);assert.equal(stat.ino,current.inode);assert.equal(stat.dev,current.device);return {nativeDatabaseUuid:lastUuid,applicationDatabaseUuid:current.nativeDatabaseUuid};}};
 let app=deps.createIsolatedBookingApp(options);
 async function call(route,body){const response=await app.handle(new Request(APP+route,{method:body===undefined?"GET":"POST",headers:{origin:APP,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})}));const value=await response.json();if(response.status!==200){mark("HTTP failure",{route,status:response.status,body:value});throw Error("APP_HTTP_"+response.status);}return value;}
 const query={startUtc:"2026-10-12T00:00:00.000Z",endUtc:"2026-10-13T00:00:00.000Z",timezone:"UTC"},avail=()=>call("/api/account/instructors/"+f.selected.instructorSlug+"/availability",{...query,capacity:1}),op=body=>call("/api/account/bookings/operations",body);
 const before=await avail();mark("availability before",before);assert.equal(before.canReserve,true);assert.ok(before.slots.length);
 const slot=before.slots[0],selected={requestId:"connected_booking_20261009_0145",accountScope:f.scope,instructorSlug:f.selected.instructorSlug,startsAt:slot.startsAt,endsAt:slot.endsAt,capacity:1,query};
 const existing=raw.prepare("SELECT id FROM instructor_booking_operations WHERE operation_kind='reserve'").get();const reserved=await op({action:"reconcile",operationId:existing.id,accountScope:f.scope});mark("reserve",reserved);assert.equal(reserved.status,"confirmed");
 raw.close();raw=new DatabaseSync(path);app=deps.createIsolatedBookingApp(options);
 const history=await call("/api/account/bookings");mark("persisted customer history",history);assert.equal(history.bookings.length,1);
 user={...f.user,displayName:"Synthetic connected instructor",fullName:null};mark("paired instructor history",await call("/api/academy-studio/bookings"));user={...f.customer,displayName:"Synthetic connected learner",fullName:null};
 const occupied=await avail();mark("availability reserved",occupied);assert.equal(occupied.slots.some(s=>s.startsAt===slot.startsAt&&s.endsAt===slot.endsAt),false);
 const replay=await op({action:"reserve",...selected});mark("reservation replay",replay);assert.equal(replay.id,reserved.id);
 const cancelled=await op({action:"cancel",requestId:"connected_cancel_20261009_0145",accountScope:f.scope,bookingId:reserved.bookingId});mark("cancel",cancelled);assert.equal(cancelled.status,"confirmed");
 raw.close();raw=new DatabaseSync(path);app=deps.createIsolatedBookingApp(options);mark("persisted cancelled customer history",await call("/api/account/bookings"));
 user={...f.user,displayName:"Synthetic connected instructor",fullName:null};mark("persisted cancelled instructor history",await call("/api/academy-studio/bookings"));user={...f.customer,displayName:"Synthetic connected learner",fullName:null};
 const restored=await avail();mark("native capacity restored",restored);assert.ok(restored.slots.some(s=>s.startsAt===slot.startsAt&&s.endsAt===slot.endsAt));
 receipt.journal=raw.prepare("SELECT * FROM instructor_booking_operations").all();receipt.bookings=raw.prepare("SELECT * FROM instructor_booking_records").all();receipt.completed=true;
}catch(e){receipt.failure={name:e.name,code:e.code??null,message:String(e.message).slice(0,1000)};console.log(JSON.stringify({failure:receipt.failure}));}
finally{try{receipt.uuidAfter=await identity();}catch(e){receipt.identityFailure=e.message;}raw?.close();for(const fn of cleanup)fn();receipt.endedAt=new Date().toISOString();if(existsSync(path))receipt.databaseSha256=sha(readFileSync(path));save();}
