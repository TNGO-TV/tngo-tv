import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {instructorBookingRequestFixture} from "./helpers/instructor-booking-request-fixture.mjs";
async function fixture(t){
 const f=await instructorBookingRequestFixture(t),deps={...f.deps};
 for(const path of ["lib/domain/booking-operations.ts","lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-cancellation.ts",
  "lib/domain/booking-mappings.ts","lib/server/instructor-booking-mappings.ts"])Object.assign(deps,await load(path,deps));
 const clock={now:Date.now()},repo=deps.createInstructorBookingMappings({db:f.db,now:()=>clock.now});
 const mapping=structuredClone(await f.requestOptions.mappings.get(f.customer.accountUserId,f.channelId));
 const input={expectedVersion:0,accountEmail:f.customer.email,mapping,reason:"Reviewed exact native customer and Instructor mapping"};
 const review=(value=input,actor="owner@fixture.test")=>repo.reviewed(actor,value);
 const proof=async mapping=>({schemaVersion:1,mappingSha256:await deps.bookingMappingSha256(mapping),observedAt:new Date(clock.now).toISOString(),nativeSourceSha256:"a".repeat(64),
  policy:{offeringActive:true,websitePublished:true,scheduleBasedOn:"users",assignmentIds:[21],manageCapacity:false,hasPaymentStep:false,questionCount:0,maxBookings:0,
   durationMinutes:60,minScheduleHours:1,maxScheduleDays:30,assignmentCapacity:1,shareable:false},
  reservationActionSha256:deps.ONLINE_BOOKING_RESERVATION_SOURCE_SHA256,cancellationActionSha256:deps.ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256,
  reserveSupported:true,cancelSupported:true});
 const get=()=>f.asCustomer(()=>repo.get(f.customer.accountUserId,f.channelId));
 const readiness=()=>f.asCustomer(()=>repo.readiness(f.customer.accountUserId,f.channelId));
 return {...f,deps,repo,clock,mapping,input,review,proof,get,readiness};
}
const rejects=(p,code)=>assert.rejects(p,e=>e.code===code);
test("owner reviewed mapping becomes usable only after exact fresh native proof and retains stable mapping revision",async t=>{
 const f=await fixture(t),row=await f.review();
 assert.equal(row.status,"pending");assert.equal(row.version,1);assert.equal(await f.get(),null);
 const verified=await f.repo.verify(row.id,1,await f.proof(f.mapping));
 assert.equal(verified.version,2);assert.equal(verified.mapping_revision,1);
 assert.deepEqual(await f.get(),f.mapping);assert.deepEqual(await f.readiness(),{reserve:true,cancel:true});
 const fresh=await f.repo.verify(row.id,2,await f.proof(f.mapping));
 assert.equal(fresh.version,3);assert.equal(fresh.mapping_revision,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='instructor.booking.mapping'").get().n,3);
});
test("unsupported native policy can be read but never advertises reservation readiness",async t=>{
 for(const mode of ["payment","questions","multiple","maxBookings","missingAction"])await t.test(mode,async t=>{
  const f=await fixture(t),row=await f.review(),proof=await f.proof(f.mapping);
  if(mode==="payment")proof.policy.hasPaymentStep=true;
  if(mode==="questions")proof.policy.questionCount=1;
  if(mode==="multiple")proof.policy.assignmentIds.push(22);
  if(mode==="maxBookings")proof.policy.maxBookings=1;
  if(mode==="missingAction")proof.reservationActionSha256=null;
  proof.reserveSupported=false;
  await f.repo.verify(row.id,1,proof);
  assert.deepEqual(await f.get(),f.mapping);assert.deepEqual(await f.readiness(),{reserve:false,cancel:true});
 });
});
test("customer and native identity substitution, proof forgery, expiry and stale version cannot verify",async t=>{
 for(const mode of ["mapping","assignment","policy","source","expired","version"])await t.test(mode,async t=>{
  const f=await fixture(t),row=await f.review(),proof=await f.proof(f.mapping);
  if(mode==="mapping")proof.mappingSha256="f".repeat(64);
  if(mode==="assignment")proof.policy.assignmentIds=[999];
  if(mode==="policy"){proof.policy.hasPaymentStep=true;proof.reserveSupported=true;}
  if(mode==="source")proof.reservationActionSha256="f".repeat(64);
  if(mode==="expired")proof.observedAt=new Date(f.clock.now-61000).toISOString();
  await assert.rejects(f.repo.verify(row.id,mode==="version"?2:1,proof));
  assert.equal((await f.repo.snapshot(row.id)).row.status,"pending");assert.equal(await f.get(),null);
 });
});
test("mapping changes require owner CAS, increment account scope revision and invalidate proof",async t=>{
 const f=await fixture(t),row=await f.review();await f.repo.verify(row.id,1,await f.proof(f.mapping));
 await rejects(f.review({...f.input,expectedVersion:1,mapping:{...f.mapping,mappingRevision:2}}),"BOOKING_MAPPING_CHANGED");
 const updated=await f.review({...f.input,expectedVersion:2,mapping:{...f.mapping,customerPartnerId:42,mappingRevision:2}});
 assert.equal(updated.mapping_revision,2);assert.equal(updated.status,"pending");assert.equal(await f.get(),null);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='instructor.booking.mapping'").get().n,3);
 await rejects(f.repo.verify(row.id,3,await f.proof(f.mapping)),"BOOKING_MAPPING_CHANGED");
});
test("revocation retains history, invalidates readiness and cannot be revived by an old native proof",async t=>{
 const f=await fixture(t),row=await f.review();await f.repo.verify(row.id,1,await f.proof(f.mapping));
 const revoked=await f.repo.revoke("owner@fixture.test",row.id,2,"Customer mapping no longer authorized");
 assert.equal(revoked.status,"revoked");assert.equal(revoked.mapping_revision,2);
 assert.equal(await f.get(),null);assert.deepEqual(await f.readiness(),{reserve:false,cancel:false});
 await rejects(f.repo.verify(row.id,3,await f.proof(f.mapping)),"BOOKING_MAPPING_CHANGED");
 assert.throws(()=>f.raw.prepare("DELETE FROM instructor_booking_mappings").run());
});
test("readiness expires without silently changing the stored owner-reviewed mapping",async t=>{
 const f=await fixture(t),row=await f.review();await f.repo.verify(row.id,1,await f.proof(f.mapping));
 f.clock.now+=600001;assert.equal(await f.get(),null);assert.deepEqual(await f.readiness(),{reserve:false,cancel:false});
 assert.equal((await f.repo.snapshot(row.id)).row.status,"verified");
});
test("current authenticated account and exact reviewed email are required for mapping reads",async t=>{
 const f=await fixture(t),row=await f.review();await f.repo.verify(row.id,1,await f.proof(f.mapping));
 await rejects(f.repo.get(f.customer.accountUserId,f.channelId),"ACCOUNT_REQUIRED");
 await f.as({accountUserId:"clerk:user_other",email:"other@fixture.test",provider:"clerk"},()=>rejects(f.repo.get(f.customer.accountUserId,f.channelId),"ACCOUNT_REQUIRED"));
 await f.as({...f.customer,email:"changed@fixture.test"},()=>rejects(f.repo.get(f.customer.accountUserId,f.channelId),"BOOKING_ACCOUNT_CHANGED"));
});
test("non-owner, owner revocation race and ignored audit/outbox cannot save a mapping",async t=>{
 for(const mode of ["notOwner","revoked","audit","outbox"])await t.test(mode,async t=>{
  const f=await fixture(t);
  if(mode==="notOwner"){await rejects(f.review(f.input,"other@fixture.test"),"BOOKING_MAPPING_OWNER_REQUIRED");return;}
  if(mode==="revoked"){const original=f.db.batch;f.db.batch=async statements=>{f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE user_email='owner@fixture.test'").run();return original(statements);};}
  if(mode==="audit"||mode==="outbox")f.raw.exec("CREATE TRIGGER ignore_mapping_receipt BEFORE INSERT ON "+(mode==="audit"?"audit_events":"outbox_events")+" WHEN NEW.id LIKE 'booking_mapping_event_%' BEGIN SELECT RAISE(IGNORE); END;");
  await assert.rejects(f.review());assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_mappings").get().n,0);
 });
});
test("native verification receipt failure rolls back readiness and version",async t=>{
 const f=await fixture(t),row=await f.review();
 f.raw.exec("CREATE TRIGGER ignore_verify_receipt BEFORE INSERT ON outbox_events WHEN NEW.payload_json LIKE '%verified%' BEGIN SELECT RAISE(IGNORE); END;");
 await assert.rejects(f.repo.verify(row.id,1,await f.proof(f.mapping)));
 assert.equal(f.raw.prepare("SELECT version FROM instructor_booking_mappings").get().version,1);assert.equal(await f.get(),null);
});
test("another account cannot share the native customer identity across Instructor bindings",async t=>{
 const f=await fixture(t);await f.review();
 await assert.rejects(f.review({...f.input,accountEmail:"other@fixture.test",mapping:{...f.mapping,customerAccountUserId:"clerk:user_other"}}));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_mappings").get().n,1);
});
test("missing current audit evidence prevents mapping use or native verification",async t=>{
 const f=await fixture(t),row=await f.review();
 f.raw.prepare("DELETE FROM outbox_events WHERE aggregate_type='instructor_booking_mapping'").run();
 await rejects(f.repo.snapshot(row.id),"BOOKING_MAPPING_RECEIPT_MISSING");
 await rejects(f.repo.verify(row.id,1,await f.proof(f.mapping)),"BOOKING_MAPPING_RECEIPT_MISSING");
});
test("lost batch acknowledgement reconciles only the exact saved mapping receipt",async t=>{
 const f=await fixture(t);f.control.failAfterCommit=true;
 const row=await f.review();assert.equal(row.status,"pending");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_mappings").get().n,1);
});
test("mapping JSON null fields and scope rewrites are rejected by migration constraints",async t=>{
 const f=await fixture(t);await f.review();
 for(const sql of [
  "UPDATE instructor_booking_mappings SET version=version+1,mapping_revision=mapping_revision+1,mapping_json='{}'",
  "UPDATE instructor_booking_mappings SET version=version+1,mapping_revision=mapping_revision+1,account_user_id='clerk:user_other'",
  "UPDATE instructor_booking_mappings SET version=version+1,mapping_revision=mapping_revision+1,company_id=2",
 ])assert.throws(()=>f.raw.exec(sql));
});

test("actual owner mapping routes enforce Clerk owner identity, same origin, bounded input and private responses",async t=>{
 const f=await fixture(t);
 const owner={accountUserId:"clerk:user_ownerfixture",email:"owner@fixture.test",provider:"clerk"};
 const studio=await load("lib/server/studio.ts",f.deps);
 const dependencies={...f.deps,...studio,createInstructorBookingMappings:f.deps.createInstructorBookingMappings};
 const collection=await load("app/api/studio/instructor-booking-mappings/route.ts",dependencies);
 const detail=await load("app/api/studio/instructor-booking-mappings/[mappingId]/route.ts",dependencies);
 const asOwner=fn=>f.deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 const request=(body,method="POST",origin="https://tngo.tv",suffix="")=>new Request("https://tngo.tv/api/studio/instructor-booking-mappings"+suffix,
  {method,headers:{origin,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const unauth=await collection.POST(request(f.input));assert.equal(unauth.status,401);assert.equal(unauth.headers.get("cache-control"),"private, no-store");
 assert.equal((await f.asCustomer(()=>collection.POST(request(f.input)))).status,403);
 assert.equal((await asOwner(()=>collection.POST(request(f.input,"POST","https://foreign.test")))).status,403);
 assert.equal((await asOwner(()=>collection.POST(request({...f.input,proof:{verified:true}})))).status,400);
 const saved=await asOwner(()=>collection.POST(request(f.input)));assert.equal(saved.status,200,await saved.clone().text());
 const value=await saved.json(),id=value.mapping.id,context={params:Promise.resolve({mappingId:id})};
 const found=await asOwner(()=>detail.GET(request(undefined,"GET","https://tngo.tv","/"+id),context));
 assert.equal(found.status,200);assert.equal((await found.json()).row.status,"pending");
 assert.equal((await f.asCustomer(()=>detail.GET(request(undefined,"GET","https://tngo.tv","/"+id),context))).status,403);
 const invalid=await asOwner(()=>detail.PATCH(request({action:"verify",expectedVersion:1,reason:"Browser must not verify native readiness"},"PATCH","https://tngo.tv","/"+id),context));
 assert.equal(invalid.status,400);
 const revoked=await asOwner(()=>detail.PATCH(request({action:"revoke",expectedVersion:1,reason:"Owner withdrew incorrect customer mapping"},"PATCH","https://tngo.tv","/"+id),context));
 assert.equal(revoked.status,200);assert.equal((await revoked.json()).mapping.status,"revoked");
 const oversized=await asOwner(()=>collection.POST(request({...f.input,reason:"x".repeat(9000)})));
 assert.equal(oversized.status,413);
});


test("withdrawn Instructor cannot receive a revised offering, but owner can revoke its existing mapping",async t=>{
 const f=await fixture(t),row=await f.review();
 f.raw.prepare("UPDATE channels SET verification_status='unverified' WHERE id=?").run(f.channelId);
 await assert.rejects(f.review({...f.input,expectedVersion:1,mapping:{...f.mapping,mappingRevision:2}}));
 f.raw.prepare("UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?").run(f.channelId);
 const revoked=await f.repo.revoke("owner@fixture.test",row.id,1,"Withdrawn Instructor mapping revoked");
 assert.equal(revoked.status,"revoked");
});
test("withdrawn Instructor disables reservation readiness while preserving scoped cancellation",async t=>{
 const f=await fixture(t),row=await f.review();await f.repo.verify(row.id,1,await f.proof(f.mapping));
 f.raw.prepare("UPDATE channels SET verification_status='unverified' WHERE id=?").run(f.channelId);
 assert.deepEqual(await f.readiness(),{reserve:false,cancel:true});
});
test("revocation during mapping receipt verification cannot return stale trusted mapping",async t=>{
 const f=await fixture(t),row=await f.review();await f.repo.verify(row.id,1,await f.proof(f.mapping));
 const prepare=f.db.prepare.bind(f.db);let changed=false;
 f.db.prepare=sql=>{
  const statement=prepare(sql);const bind=statement.bind.bind(statement);
  statement.bind=(...args)=>{const bound=bind(...args);const first=bound.first.bind(bound);
   bound.first=async()=>{const result=await first();if(!changed&&sql.includes("SELECT a.id FROM audit_events")){
    changed=true;await f.repo.revoke("owner@fixture.test",row.id,2,"Mapping withdrawn during trusted read");
   }return result;};return bound;
  };return statement;
 };
 await rejects(f.get(),"BOOKING_MAPPING_CHANGED");
});

test("actual mapping GET withholds private mapping when owner is revoked during snapshot",async t=>{
 const f=await fixture(t),row=await f.review();
 const studio=await load("lib/server/studio.ts",f.deps);
 const detail=await load("app/api/studio/instructor-booking-mappings/[mappingId]/route.ts",{...f.deps,...studio,
  createInstructorBookingMappings:options=>{const repo=f.deps.createInstructorBookingMappings(options);return {...repo,snapshot:async id=>{
   const saved=await repo.snapshot(id);
   f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE user_email='owner@fixture.test'").run();return saved;
  }};}
 });
 const result=await f.deps.withCustomerContext({user:{accountUserId:"clerk:user_ownerfixture",email:"owner@fixture.test",provider:"clerk"},clerkSessionPresent:true,canUseOwnerMembership:true},
  ()=>detail.GET(new Request("https://tngo.tv/api/studio/instructor-booking-mappings/"+row.id),{params:Promise.resolve({mappingId:row.id})}));
 assert.equal(result.status,403);assert.ok(!(await result.text()).includes(f.customer.email));
 assert.equal(result.headers.get("cache-control"),"private, no-store");
});
