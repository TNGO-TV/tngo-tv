import assert from "node:assert/strict";
import {readFileSync,writeFileSync,statSync,existsSync} from "node:fs";
import {DatabaseSync,backup} from "node:sqlite";
import {createHash} from "node:crypto";
import ts from "typescript";
import {instructorBookingRequestFixture} from "../../../../tests/helpers/instructor-booking-request-fixture.mjs";
import {load} from "../../../../tests/helpers/studios-fixture.mjs";
import {readVpsApiKey} from "../../../../integrations/odoo-candidate/catalog-service/file-store.js";
const UUID="7b5caf59-f1b2-4360-ad45-d40e02741794",ORIGIN="https://tngo-tv-qa-20261009.odoo.com",APP="http://127.0.0.1:4179",realFetch=globalThis.fetch;
const dir=new URL("./",import.meta.url),sha=v=>createHash("sha256").update(v).digest("hex"),path=new URL("connected-la.sqlite",dir).pathname;
const receipt={controlledFixtureTimezone:"America/Los_Angeles unchanged",startedAt:new Date().toISOString(),origin:ORIGIN,uuid:UUID,identityMode:"Controlled synthetic Clerk ingress, no external account creation or login claim",phases:[],exchanges:[],nativeErrors:[]};
const save=()=>writeFileSync(new URL("connected-la.json",dir),JSON.stringify(receipt,null,2)+"\n");
const mark=(phase,value)=>{receipt.phases.push({phase,at:new Date().toISOString(),value});save();console.log(JSON.stringify({phase,value}));};
let httpTail=Promise.resolve(),lastDispatch=0;async function pacedFetch(...args){const result=httpTail.then(async()=>{const delay=Math.max(0,650-(Date.now()-lastDispatch));if(delay)await new Promise(resolve=>setTimeout(resolve,delay));lastDispatch=Date.now();return realFetch(...args);});httpTail=result.then(()=>{},()=>{});return result;}
const setup=JSON.parse(readFileSync(new URL("install-corrected.json",dir)));assert.equal(setup.completed,true);const nativeIds=new Set(),lineIds=new Set();
const key=await readVpsApiKey();let lastUuid=null,lastCheck=0,raw;
async function identity(){const res=await pacedFetch(ORIGIN+"/json/2/ir.config_parameter/get_param",{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify({key:"database.uuid",context:{allowed_company_ids:[1],website_id:1,active_test:false}}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(15000)});if(res.status!==200)throw Error("IDENTITY_HTTP_"+res.status);lastUuid=await res.json();if(lastUuid!==UUID)throw Error("UUID");lastCheck=Date.now();return lastUuid;}
const fetchNative=async(input,init)=>{assert.equal(new URL(String(input)).origin,ORIGIN);const res=await pacedFetch(input,init);if(res.status!==200){let err;try{err=await res.clone().json();}catch{}receipt.nativeErrors.push({url:String(input),status:res.status,name:err?.name,message:String(err?.message??"").split("\n")[0].slice(0,400)});save();}if(res.status===200){const data=await res.clone().json(),body=JSON.parse(init.body);if(String(input).endsWith("ir.actions.server/run")&&body.context?.tngo_booking?.request?.kind==="reserve"&&data.kind==="reserve"&&Number.isSafeInteger(data.nativeEventId))nativeIds.add(data.nativeEventId);if(data.event&&nativeIds.has(data.event.id)&&Array.isArray(data.event.booking_line_ids))data.event.booking_line_ids.forEach(id=>lineIds.add(id));}return res;};
const cleanup=[];
try{
 await identity();if(existsSync(path))throw Error("EXISTING_DATABASE_INSPECT_FIRST");receipt.attempt="Fresh new UUID, fixture XMLIDs, reviewed mapping and durable SQLite; no historical journal consulted or reconciled";save();
 const f=await instructorBookingRequestFixture({after:fn=>cleanup.push(fn),mock:{method(){}}}),deps={...f.deps,...f.service};
 for(const file of ["lib/server/odoo-booking-private-copy-profile.ts","lib/server/odoo-booking-fresh-copy-profile.ts","lib/domain/booking-payments.ts","lib/server/instructor-booking-payment-evidence.ts","lib/server/instructor-bookings.ts","lib/domain/booking-operations.ts","lib/server/instructor-booking-operations.ts","lib/server/odoo-appointment-reader.ts",
  "lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-cancellation.ts","lib/domain/booking-mappings.ts",
  "lib/server/instructor-booking-mappings.ts","lib/server/odoo-booking-json2.ts","lib/server/odoo-appointment-availability-transport.ts",
  "lib/server/odoo-booking-isolated-session.ts","lib/server/odoo-booking-isolated-json2.ts","lib/server/odoo-appointment-availability.ts","lib/server/instructor-booking-requests.ts",
  "lib/server/instructor-availability.ts","lib/server/odoo-native-commerce.ts","lib/server/booking-app-http.ts","lib/server/isolated-booking-app.ts","lib/server/odoo-booking-mapping-verifier.ts"])
  {
   const ast=ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest,true);
   const names=ast.statements.filter(ts.isImportDeclaration).flatMap(node=>node.importClause?.isTypeOnly?[]:(node.importClause?.namedBindings?.elements??[]).filter(v=>!v.isTypeOnly).map(v=>v.name.text));
   Object.assign(deps,await load(file,Object.fromEntries(names.filter(name=>name in deps).map(name=>[name,deps[name]]))));
  }
 await backup(f.raw,path);raw=new DatabaseSync(path);raw.exec("PRAGMA foreign_keys=ON");
 const dbIdentity={nativeDatabaseUuid:lastUuid,databasePath:path,device:statSync(path).dev,inode:statSync(path).ino,createdAt:new Date().toISOString(),kind:"Synthetic durable SQLite bound to authenticated replacement UUID"};
 writeFileSync(new URL("storage-binding-la.json",dir),JSON.stringify(dbIdentity,null,2)+"\n");
 class Statement{constructor(sql,args=[]){this.sql=sql;this.args=args;}bind(...args){return new Statement(this.sql,args);}async first(){return raw.prepare(this.sql).get(...this.args)??null;}async all(){return {success:true,results:raw.prepare(this.sql).all(...this.args)};}async run(){return {success:true,meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}};}}
 const db={prepare:sql=>new Statement(sql),async batch(statements){raw.exec("BEGIN IMMEDIATE");try{const result=[];for(const s of statements)result.push(await s.run());raw.exec("COMMIT");return result;}catch(e){raw.exec("ROLLBACK");throw e;}}};
 const neutralization={source:"Command authenticated new-copy preflight 2026-10-09T06:46Z",uuid:UUID,smtp:"invalid:1025 sink; custom server inactive; outgoing0",jobs:"92 crons; only internal autovacuum and Publisher Update Notification active; unchanged",payments:"26 company1 providers not live/unpublished; payment_stripe uninstalled",nativeExpiryParameter:"2026-10-13 06:34:14, observed configuration not lifetime guarantee"};writeFileSync(new URL("neutralization-attestation.json",dir),JSON.stringify(neutralization,null,2)+"\n");
 const binding={origin:ORIGIN,databaseIdentity:UUID,neutralizationReceiptSha256:sha(readFileSync(new URL("neutralization-attestation.json",dir))),accessScopeReceiptSha256:sha(readFileSync(new URL("install-corrected.json",dir))),validUntil:new Date(Date.now()+45*60000).toISOString()};
 const id=name=>setup.created.find(x=>x.name===name).res_id,descriptor=name=>{const a=setup.actions.find(x=>x.id===id(name));return {actionId:a.id,modelId:a.model_id[0],administratorGroupId:a.group_ids[0]};};
 const reservation=descriptor("reserve_test_booking"),cancellation=descriptor("cancel_test_booking");
 const mapping={...f.mapping,appointmentTypeId:setup.fixture.typeId,customerPartnerId:setup.fixture.customerId,assignmentId:setup.fixture.resourceId,scheduleBasedOn:"resources"};delete mapping.eventId;
 const allowed={website:[1],"appointment.type":[mapping.appointmentTypeId],"appointment.resource":[mapping.assignmentId],"res.partner":[mapping.customerPartnerId],"ir.actions.server":setup.actions.map(a=>a.id),"ir.model":[3714,3839]};
 async function scope(_binding,call){assert.equal(_binding.databaseIdentity,UUID);assert.equal(call.kind,"model");if(call.args.ids&&allowed[call.model])assert.ok(call.args.ids.every(id=>allowed[call.model].includes(id)));else if(call.model==="calendar.event"&&call.args.ids)assert.ok(call.args.ids.every(id=>nativeIds.has(id)));else if(call.model==="appointment.booking.line"&&call.args.ids)assert.ok(call.args.ids.every(id=>lineIds.has(id)));if(call.method==="run"&&call.args.context.active_model==="calendar.event")assert.ok(nativeIds.has(call.args.context.active_id));}
 const transportOptions={availabilityAction:descriptor("read_private_booking_slots"),eventSnapshotAction:descriptor("read_private_booking_event"),binding,getApiKey:async()=>key,fetch:fetchNative,assertDatabaseIdentity:identity,assertScope:scope,recordExchange:async e=>{receipt.exchanges.push(e);save();},reservation,cancellation,timeoutMs:15000};
 const repo=deps.createPrivateCopyInstructorBookingMappings({db},true);
 const reviewed=await repo.reviewed("owner@fixture.test",{expectedVersion:0,accountEmail:f.customer.email,mapping,reason:"Owner-authorized fresh 20261009 UUID and native XMLID-discovered fixture; connected Los Angeles acceptance"});
 const verifier=deps.createOdooBookingCopyMappingVerifier({getApiKey:async()=>key,fetch:fetchNative,reservation,cancellation,timeoutMs:15000},true);
 await identity();const proof=await verifier.verify(mapping);await identity();assert.equal(proof.reserveSupported,true);await repo.verify(reviewed.id,1,proof);mark("actual mapping verified",{mapping,evidence:proof});
 let user={...f.customer,displayName:"Synthetic connected learner",fullName:null};
 const options={...transportOptions,transportKind:"json2",appOrigin:APP,db,authenticate:async()=>({user,clerkSessionPresent:!!user}),assertEnvironment:async()=>{if(Date.now()-lastCheck>30000)await identity();const current=JSON.parse(readFileSync(new URL("storage-binding-la.json",dir),"utf8")),stat=statSync(path);assert.deepEqual(current,dbIdentity);assert.equal(stat.ino,current.inode);assert.equal(stat.dev,current.device);return {nativeDatabaseUuid:lastUuid,applicationDatabaseUuid:current.nativeDatabaseUuid};}};
 let app=deps.createFreshIsolatedBookingApp(options);
 async function call(route,body){const response=await app.handle(new Request(APP+route,{method:body===undefined?"GET":"POST",headers:{origin:APP,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})}));const value=await response.json();if(response.status!==200){mark("HTTP failure",{route,status:response.status,body:value});throw Error("APP_HTTP_"+response.status);}return value;}
 const query={startUtc:"2026-10-12T00:00:00.000Z",endUtc:"2026-10-13T00:00:00.000Z",timezone:"America/Los_Angeles"},avail=()=>call("/api/account/instructors/"+f.selected.instructorSlug+"/availability",{...query,capacity:1}),op=body=>call("/api/account/bookings/operations",body);
 const before=await avail();mark("availability before",before);assert.equal(before.canReserve,true);assert.ok(before.slots.length);
 const slot=before.slots.find(s=>s.startsAt==="2026-10-12T17:00:00.000Z"&&s.endsAt==="2026-10-12T18:00:00.000Z");assert.ok(slot);const selected={requestId:"fresh_booking_20261009_la_0708",accountScope:f.scope,instructorSlug:f.selected.instructorSlug,startsAt:slot.startsAt,endsAt:slot.endsAt,capacity:1,query};
 const reserved=await op({action:"reserve",...selected});mark("reserve",reserved);assert.equal(reserved.status,"confirmed");
 raw.close();raw=new DatabaseSync(path);app=deps.createFreshIsolatedBookingApp(options);
 const history=await call("/api/account/bookings");mark("persisted customer history",history);assert.equal(history.bookings.length,1);
 user={...f.user,displayName:"Synthetic connected instructor",fullName:null};mark("paired instructor history",await call("/api/academy-studio/bookings"));user={...f.customer,displayName:"Synthetic connected learner",fullName:null};
 const occupied=await avail();mark("availability reserved",occupied);assert.equal(occupied.slots.some(s=>s.startsAt===slot.startsAt&&s.endsAt===slot.endsAt),false);
 const replay=await op({action:"reserve",...selected});mark("reservation replay",replay);assert.equal(replay.id,reserved.id);
 const cancelled=await op({action:"cancel",requestId:"fresh_cancel_20261009_la_0708",accountScope:f.scope,bookingId:reserved.bookingId});mark("cancel",cancelled);assert.equal(cancelled.status,"confirmed");
 raw.close();raw=new DatabaseSync(path);app=deps.createFreshIsolatedBookingApp(options);mark("persisted cancelled customer history",await call("/api/account/bookings"));
 user={...f.user,displayName:"Synthetic connected instructor",fullName:null};mark("persisted cancelled instructor history",await call("/api/academy-studio/bookings"));user={...f.customer,displayName:"Synthetic connected learner",fullName:null};
 const restored=await avail();mark("native capacity restored",restored);assert.ok(restored.slots.some(s=>s.startsAt===slot.startsAt&&s.endsAt===slot.endsAt));
 receipt.journal=raw.prepare("SELECT * FROM instructor_booking_operations").all();receipt.bookings=raw.prepare("SELECT * FROM instructor_booking_records").all();receipt.completed=true;
}catch(e){receipt.failure={name:e.name,code:e.code??null,message:String(e.message).slice(0,1000)};console.log(JSON.stringify({failure:receipt.failure}));}
finally{try{receipt.uuidAfter=await identity();}catch(e){receipt.identityFailure=e.message;}if(raw){receipt.journal=raw.prepare("SELECT * FROM instructor_booking_operations").all();receipt.bookings=raw.prepare("SELECT * FROM instructor_booking_records").all();receipt.databaseIntegrity=raw.prepare("PRAGMA quick_check").get();}raw?.close();for(const fn of cleanup)fn();receipt.endedAt=new Date().toISOString();if(existsSync(path))receipt.databaseSha256=sha(readFileSync(path));save();}
