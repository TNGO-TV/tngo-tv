import test from "node:test";
import assert from "node:assert/strict";
import {instructorBookingFixture} from "./support/instructor-booking-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await instructorBookingFixture(t);
 const domain=await load("lib/domain/booking-operations.ts",f.deps);
 const service=await load("lib/server/instructor-booking-operations.ts",{...f.deps,...f.service,...domain});
 const {eventId,...mapping}=f.mapping;void eventId;
 const native=f.native.get("calendar.event:51");
 native.start=new Date(Date.now()+3600000).toISOString().slice(0,19).replace("T"," ");
 native.stop=new Date(Date.now()+7200000).toISOString().slice(0,19).replace("T"," ");
 const startsAt=new Date(Date.parse(native.start.replace(" ","T")+"Z")).toISOString();
 const endsAt=new Date(Date.parse(native.stop.replace(" ","T")+"Z")).toISOString();
 const requestId="booking-operation-fixture-001";
 const request={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",
  operationKey:await service.bookingOperationIdentity(f.customer.accountUserId,requestId),kind:"reserve",accountUserId:f.customer.accountUserId,
  accountScope:await service.instructorBookingAccountScope(f.customer.accountUserId,f.channelId,1),requestId,mapping,
  startsAt,endsAt,capacity:1,bookingId:null,nativeEventId:null,nativeSourceSha256:null,nativeRevision:null,availabilitySourceSha256:"a".repeat(64)};
 const state={clockOffset:0,interruptAfterClaim:false,interruptAfterRecoveryClaim:false,authority:true,executeError:false,loseAck:false,observeError:false,foreignObservation:false,missingReceipt:false,unconfigured:false};
 let calls=0,lookups=0;
 const receipts=new Map();
 const executor={
  lookup:async(r,sha)=>{assert.match(sha,/^[a-f0-9]{64}$/);lookups++;return state.missingReceipt?null:structuredClone(receipts.get(r.operationKey)??null);},
  execute:async(r,sha)=>{
   calls++;
   if(state.executeError)throw Error("Synthetic native unavailable");
   const receipt={schemaVersion:1,operationKey:r.operationKey,requestSha256:sha,kind:r.kind,nativeEventId:51,status:r.kind==="cancel"?"cancelled":"booked",mode:"test"};
   if(r.kind==="cancel")f.status("cancelled");
   receipts.set(r.operationKey,receipt);
   if(state.loseAck)throw Error("Synthetic response loss after native commit");
   return structuredClone(receipt);
  }
 };
 const journal=service.createInstructorBookingOperations({db:f.db,native:executor,now:()=>Date.now()+state.clockOffset,
  assertCurrentAuthority:async(r)=>{assert.equal(r.accountUserId,f.customer.accountUserId);if(state.interruptAfterClaim&&f.raw.prepare("SELECT status FROM instructor_booking_operations").get()?.status==="executing")throw Error("Synthetic worker interruption before native dispatch");if(state.interruptAfterRecoveryClaim&&f.raw.prepare("SELECT error_code FROM instructor_booking_operations").get()?.error_code==="NATIVE_BOOKING_RECOVERY_PENDING")throw Error("Synthetic recovery interruption before native dispatch");if(!state.authority)throw new f.deps.CommerceError("BOOKING_AUTHORITY_CHANGED",409);},
  observeReceipt:async()=>{
   if(state.observeError)throw Error("Synthetic observation outage");
   if(state.foreignObservation)return {bookingId:"instructor_"+"a".repeat(64)};
   return {bookingId:(await f.observe()).id};
  }});
 const prepare=(r=request)=>f.asCustomer(()=>journal.prepare(f.customer,r));
 const advance=(id,scope=request.accountScope)=>f.asCustomer(()=>journal.advance(f.customer,id,scope));
 const get=(id,scope=request.accountScope)=>f.asCustomer(()=>journal.get(f.customer,id,scope));
 return {...f,...domain,...service,journal,executor,state,receipts,request,prepare,advance,get,calls:()=>calls,lookups:()=>lookups};
}
test("scoped reservation records native evidence and requires exact audited current completion",async t=>{
 const f=await fixture(t),prepared=await f.prepare();
 assert.equal(prepared.status,"prepared");assert.equal(f.calls(),0);
 const result=await f.advance(prepared.id);
 assert.equal(result.status,"confirmed");assert.match(result.bookingId,/^instructor_[a-f0-9]{64}$/);
 assert.equal(f.calls(),1);assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,1);
 assert.deepEqual(await f.get(prepared.id),result);
 assert.deepEqual(await f.advance(prepared.id),result);assert.equal(f.calls(),1);
 const json=JSON.stringify(result);for(const word of ["nativeEventId","customerPartnerId","requestSha256","mapping","email"])assert.ok(!json.includes(word));
});
test("lost initial insert acknowledgement remains prepared and later executes once",async t=>{
 const f=await fixture(t),original=f.db.prepare;let lost=false;
 f.db.prepare=sql=>{
  const s=original(sql);if(!sql.startsWith("INSERT INTO instructor_booking_operations"))return s;
  return {bind(...args){const b=s.bind(...args);return {async run(){const result=await b.run();if(!lost){lost=true;throw Error("Lost initial insert acknowledgement");}return result;}};}};
 };
 const p=await f.prepare();assert.equal(p.status,"prepared");
 assert.equal((await f.prepare()).id,p.id);assert.equal((await f.advance(p.id)).status,"confirmed");assert.equal(f.calls(),1);
});
test("lost atomic claim acknowledgement reconciles the exact claim and executes once",async t=>{
 const f=await fixture(t),p=await f.prepare();f.control.failAfterCommit=true;
 assert.equal((await f.advance(p.id)).status,"confirmed");assert.equal(f.calls(),1);
});
test("lost native acknowledgement reconciles stored receipt without repeating native mutation",async t=>{
 const f=await fixture(t),p=await f.prepare();f.state.loseAck=true;
 assert.equal((await f.advance(p.id)).status,"outcome_unknown");
 assert.equal((await f.advance(p.id)).status,"confirmed");
 assert.equal(f.calls(),1);assert.equal(f.lookups(),1);
});
test("missing native receipt remains ambiguous, never shows reserved or repeats mutation",async t=>{
 const f=await fixture(t),p=await f.prepare();f.state.executeError=true;
 const first=await f.advance(p.id);assert.equal(first.status,"outcome_unknown");assert.equal(first.bookingId,null);
 assert.deepEqual(await f.advance(p.id),first);assert.equal(f.calls(),1);
});
test("post-native observation outage can reconcile against the exact receipt",async t=>{
 const f=await fixture(t),p=await f.prepare();f.state.observeError=true;
 await assert.rejects(f.advance(p.id));assert.equal(f.calls(),1);
 f.state.observeError=false;assert.equal((await f.advance(p.id)).status,"confirmed");assert.equal(f.calls(),1);
});
test("wrong account, stale account scope, payload substitution and unavailable authority never mutate natively",async t=>{
 const f=await fixture(t),p=await f.prepare();
 await assert.rejects(f.advance(p.id,"b".repeat(64)),e=>e.code==="BOOKING_ACCOUNT_CHANGED");
 await assert.rejects(f.as({accountUserId:"clerk:user_other",email:"other@test.test"},()=>f.journal.advance({accountUserId:"clerk:user_other",email:"other@test.test"},p.id,f.request.accountScope)),e=>e.code==="BOOKING_OPERATION_NOT_FOUND");
 await assert.rejects(f.prepare({...f.request,capacity:2}),e=>e.code==="BOOKING_OPERATION_INVALID");
 await assert.rejects(f.prepare({...f.request,availabilitySourceSha256:"b".repeat(64)}),e=>e.code==="BOOKING_OPERATION_CONFLICT");
 f.state.authority=false;await assert.rejects(f.advance(p.id),e=>e.code==="BOOKING_AUTHORITY_CHANGED");assert.equal(f.calls(),0);
});
test("workspace withdrawal blocks a reservation claim before native execution",async t=>{
 const f=await fixture(t),p=await f.prepare();
 f.raw.prepare("UPDATE channels SET publishing_status='draft' WHERE id=?").run(f.channelId);
 await assert.rejects(f.advance(p.id),e=>e.code==="BOOKING_OPERATION_CHANGED");assert.equal(f.calls(),0);
 assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"prepared");
});
test("ignored outbox or audit rows roll back claims without native execution",async t=>{
 for(const table of ["audit_events","outbox_events"]){
  await t.test(table,async t=>{
   const f=await fixture(t),p=await f.prepare();
   f.raw.exec(`CREATE TRIGGER ignore_booking_receipt BEFORE INSERT ON ${table} WHEN NEW.id LIKE 'booking_operation_event_%' BEGIN SELECT RAISE(IGNORE); END;`);
   await assert.rejects(f.advance(p.id),e=>e.code==="BOOKING_OPERATION_CHANGED");assert.equal(f.calls(),0);
   assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"prepared");
  });
 }
});
test("terminal result refuses missing or substituted paired audit evidence",async t=>{
 const f=await fixture(t),p=await f.prepare();await f.advance(p.id);
 f.raw.prepare("DELETE FROM outbox_events WHERE aggregate_type='instructor_booking_operation'").run();
 await assert.rejects(f.get(p.id),e=>e.code==="BOOKING_OPERATION_RECEIPT_MISSING");
});
test("a claimed competing operation is not adopted after normal batch return",async t=>{
 const f=await fixture(t),p=await f.prepare();
 const original=f.db.batch;let intercept=true;
 f.db.batch=async statements=>{
  const result=await original(statements);
  if(intercept){intercept=false;f.raw.prepare("UPDATE instructor_booking_operations SET status='outcome_unknown',version=version+1 WHERE id=?").run(p.id);}
  return result;
 };
 await assert.rejects(f.advance(p.id),e=>e.code==="BOOKING_OPERATION_CHANGED");assert.equal(f.calls(),0);
});
test("fabricated observer completion cannot replace actual committed native evidence",async t=>{
 const f=await fixture(t),p=await f.prepare();f.state.foreignObservation=true;
 await assert.rejects(f.advance(p.id),e=>e.code==="BOOKING_OBSERVATION_INVALID");assert.equal((await f.get(p.id)).status,"executing");
});
test("native receipt scope and action substitution never complete the operation",async t=>{
 const f=await fixture(t),p=await f.prepare();f.state.loseAck=true;await f.advance(p.id);
 const receipt=f.receipts.get(f.request.operationKey);receipt.nativeEventId=999;
 await assert.rejects(f.advance(p.id),e=>e.code==="BOOKING_OBSERVATION_INVALID");assert.equal(f.calls(),1);
});
test("owned cancellation reconciles native cancelled evidence and replays, even after public withdrawal",async t=>{
 const f=await fixture(t),booking=await f.observe(),source=await f.source.get(51);
 const key="booking-cancellation-fixture-001";
 const request={...f.request,kind:"cancel",requestId:key,operationKey:await f.bookingOperationIdentity(f.customer.accountUserId,key),
  bookingId:booking.id,nativeEventId:51,nativeSourceSha256:source.sourceSha256,nativeRevision:source.sourceUpdatedAt,availabilitySourceSha256:null};
 f.raw.prepare("UPDATE channels SET publishing_status='draft' WHERE id=?").run(f.channelId);
 const p=await f.prepare(request),outcome=await f.advance(p.id);
 assert.equal(outcome.status,"confirmed");assert.equal(outcome.bookingId,booking.id);
 assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_records WHERE id=?").get(booking.id).status,"cancelled");
 assert.deepEqual(await f.advance(p.id),outcome);assert.equal(f.calls(),1);
});
test("journal migration prevents scope rewrites, deletion, terminal regression and dishonest outcomes",async t=>{
 const f=await fixture(t),p=await f.prepare();
 assert.throws(()=>f.raw.prepare("UPDATE instructor_booking_operations SET account_user_id='clerk:user_other',version=2 WHERE id=?").run(p.id));
 assert.throws(()=>f.raw.prepare("DELETE FROM instructor_booking_operations WHERE id=?").run(p.id));
 assert.throws(()=>f.raw.prepare("UPDATE instructor_booking_operations SET status='confirmed',version=2,claim_token=?,outcome_json='{}' WHERE id=?").run(crypto.randomUUID(),p.id));
 await f.advance(p.id);
 assert.throws(()=>f.raw.prepare("UPDATE instructor_booking_operations SET status='executing',version=version+1,outcome_json=NULL WHERE id=?").run(p.id));
});

test("cancellation native identity, mapping, period and source are bound to the audited owned booking",async t=>{
 for(const [label,change] of [
  ["event",r=>r.nativeEventId=999],["type",r=>r.mapping.appointmentTypeId=999],["partner",r=>r.mapping.customerPartnerId=999],
  ["assignment",r=>r.mapping.assignmentId=999],["revision",r=>r.nativeRevision=new Date(Date.parse(r.nativeRevision)+1000).toISOString()],
  ["source",r=>r.nativeSourceSha256="b".repeat(64)],["period",r=>r.endsAt=new Date(Date.parse(r.endsAt)+60000).toISOString()],
 ]){
  await t.test(label,async t=>{
   const f=await fixture(t),booking=await f.observe(),source=await f.source.get(51),requestId="booking-cancel-scope-fixture";
   const r={...f.request,mapping:{...f.request.mapping},kind:"cancel",requestId,
    operationKey:await f.bookingOperationIdentity(f.customer.accountUserId,requestId),bookingId:booking.id,nativeEventId:51,
    nativeSourceSha256:source.sourceSha256,nativeRevision:source.sourceUpdatedAt,availabilitySourceSha256:null};
   change(r);await assert.rejects(f.prepare(r),e=>e.code==="BOOKING_CANCELLATION_SCOPE_CHANGED");
   assert.equal(f.calls(),0);assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,0);
  });
 }
});

test("new reservation cannot claim an expired slot",async t=>{
 const f=await fixture(t),r={...f.request,startsAt:new Date(Date.now()-7200000).toISOString(),endsAt:new Date(Date.now()-3600000).toISOString()};
 await assert.rejects(f.prepare(r),e=>e.code==="BOOKING_SLOT_EXPIRED");assert.equal(f.calls(),0);
});

test("concurrent same-claim reconciliation cannot append two completion receipts",async t=>{
 const f=await fixture(t),operation=await f.prepare();f.state.loseAck=true;
 await f.advance(operation.id);await f.observe();
 let arrived=0,release;const barrier=new Promise(resolve=>release=resolve),batch=f.db.batch;
 f.db.batch=async statements=>{
  if(statements[0].sql.startsWith("UPDATE instructor_booking_operations")&&statements[0].args[0]==="confirmed"){
   if(++arrived===2)release();await barrier;
  }
  return batch(statements);
 };
 const results=await Promise.allSettled([f.advance(operation.id),f.advance(operation.id)]);
 assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
 assert.equal(results.find(r=>r.status==="rejected").reason.code,"BOOKING_OPERATION_CHANGED");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='instructor_booking_operation' AND json_extract(payload_json,'$.status')='confirmed'").get().n,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM outbox_events WHERE aggregate_type='instructor_booking_operation' AND json_extract(payload_json,'$.status')='confirmed'").get().n,1);
 assert.equal(f.calls(),1);assert.equal((await f.get(operation.id)).status,"confirmed");
});
test("an executing booking operation cannot omit its native execution claim",async t=>{
 const f=await fixture(t),operation=await f.prepare();
 assert.throws(()=>f.raw.prepare("UPDATE instructor_booking_operations SET status='executing',version=version+1 WHERE id=?").run(operation.id));
 assert.equal((await f.get(operation.id)).status,"prepared");
});

test("authority lost during native observation cannot commit a completion receipt and later recovery does not execute twice",async t=>{
 const f=await fixture(t),operation=await f.prepare();
 f.controls.onRead=input=>{if(input.model==="calendar.event")f.state.authority=false;};
 await assert.rejects(f.advance(operation.id),{code:"BOOKING_AUTHORITY_CHANGED"});
 assert.equal((await f.get(operation.id)).status,"executing");assert.equal(f.calls(),1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='instructor_booking_operation' AND json_extract(payload_json,'$.status')='confirmed'").get().n,0);
 f.controls.onRead=null;f.state.authority=true;
 assert.equal((await f.advance(operation.id)).status,"confirmed");assert.equal(f.calls(),1);assert.equal(f.lookups(),1);
});

test("fixed-action recovery resumes a stale claim interrupted before native dispatch",async t=>{
 const f=await fixture(t),p=await f.prepare();
 f.state.interruptAfterClaim=true;await assert.rejects(f.advance(p.id),/Synthetic worker interruption/);
 const before=f.raw.prepare("SELECT * FROM instructor_booking_operations").get();
 assert.equal(before.status,"executing");assert.equal(f.calls(),0);
 let recoveries=0;f.executor.recoverClaimed=async(r,sha)=>{recoveries++;assert.equal(JSON.stringify(r),before.request_json);assert.equal(sha,before.request_sha256);return f.executor.execute(r,sha);};
 f.state.interruptAfterClaim=false;
 assert.equal((await f.advance(p.id)).status,"executing");assert.equal(recoveries,0);
 f.state.clockOffset=31000;
 assert.equal((await f.advance(p.id)).status,"confirmed");assert.equal(recoveries,1);assert.equal(f.calls(),1);
 const after=f.raw.prepare("SELECT * FROM instructor_booking_operations").get();
 assert.equal(after.claim_token,before.claim_token);assert.equal(after.request_json,before.request_json);assert.equal(after.request_sha256,before.request_sha256);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='instructor.booking.operation'").get().n,3);
});
test("legacy stale claims remain lookup-only with no implicit native mutation",async t=>{
 const f=await fixture(t),p=await f.prepare();f.state.interruptAfterClaim=true;
 await assert.rejects(f.advance(p.id));f.state.interruptAfterClaim=false;f.state.clockOffset=60000;
 assert.equal((await f.advance(p.id)).status,"executing");assert.equal(f.calls(),0);
});
test("concurrent fixed-action claim recovery creates one native effect and one completion receipt",async t=>{
 const f=await fixture(t),p=await f.prepare();f.state.interruptAfterClaim=true;await assert.rejects(f.advance(p.id));
 f.state.interruptAfterClaim=false;f.state.clockOffset=31000;let recoveries=0;
 f.executor.recoverClaimed=async(r,sha)=>{recoveries++;return f.executor.execute(r,sha);};
 const results=await Promise.allSettled([f.advance(p.id),f.advance(p.id)]);
 assert.ok(results.some(r=>r.status==="fulfilled"&&r.value.status==="confirmed"));
 assert.equal(recoveries,1);assert.equal(f.calls(),1);assert.equal(f.receipts.size,1);
 const audit=f.raw.prepare("SELECT payload_json FROM audit_events WHERE action='instructor.booking.operation'").all().map(r=>JSON.parse(r.payload_json));
 assert.equal(audit.filter(a=>a.status==="confirmed").length,1);
 assert.equal(audit.filter(a=>a.error==="NATIVE_BOOKING_RECOVERY_PENDING").length,1);
});
test("fixed-action recovery lost acknowledgement reconciles without another native effect",async t=>{
 const f=await fixture(t),p=await f.prepare();f.state.interruptAfterClaim=true;await assert.rejects(f.advance(p.id));
 f.state.interruptAfterClaim=false;f.state.clockOffset=31000;f.state.loseAck=true;
 let recoveries=0;f.executor.recoverClaimed=async(r,sha)=>{recoveries++;return f.executor.execute(r,sha);};
 assert.equal((await f.advance(p.id)).status,"outcome_unknown");
 assert.equal((await f.advance(p.id)).status,"confirmed");assert.equal(f.calls(),1);assert.equal(recoveries,1);
});
test("revoked authority or ignored recovery audit prevents fixed-action redispatch",async t=>{
 for(const mode of ["authority","audit"])await t.test(mode,async t=>{
  const f=await fixture(t),p=await f.prepare();f.state.interruptAfterClaim=true;await assert.rejects(f.advance(p.id));
  f.state.interruptAfterClaim=false;f.state.clockOffset=31000;let recoveries=0;
  f.executor.recoverClaimed=async(r,sha)=>{recoveries++;return f.executor.execute(r,sha);};
  if(mode==="authority")f.state.authority=false;
  else f.raw.exec("CREATE TRIGGER ignore_recovery_audit BEFORE INSERT ON audit_events WHEN NEW.payload_json LIKE '%NATIVE_BOOKING_RECOVERY_PENDING%' BEGIN SELECT RAISE(IGNORE); END;");
  await assert.rejects(f.advance(p.id));assert.equal(recoveries,0);assert.equal(f.calls(),0);
  assert.equal(f.raw.prepare("SELECT status FROM instructor_booking_operations").get().status,"executing");
 });
});

test("authority or account revoked during an empty receipt lookup cannot expose a pending operation",async t=>{
 for(const mode of ["authority","account"])await t.test(mode,async t=>{
  const f=await fixture(t),p=await f.prepare();f.state.executeError=true;await f.advance(p.id);
  f.executor.lookup=async()=>{
   if(mode==="authority")f.state.authority=false;
   else f.deps.getCustomerContext().user={accountUserId:"clerk:user_other",email:"other@fixture.test",provider:"clerk"};
   return null;
  };
  await assert.rejects(f.advance(p.id),e=>e.code===(mode==="authority"?"BOOKING_AUTHORITY_CHANGED":"ACCOUNT_REQUIRED"));
  assert.equal(f.calls(),1);
 });
});

test("interrupted recovery claim retains its lease and later safely resumes the same request",async t=>{
 const f=await fixture(t),p=await f.prepare();f.state.interruptAfterClaim=true;await assert.rejects(f.advance(p.id));
 f.state.interruptAfterClaim=false;f.state.clockOffset=31000;f.state.interruptAfterRecoveryClaim=true;
 let recoveries=0;f.executor.recoverClaimed=async(r,sha)=>{recoveries++;return f.executor.execute(r,sha);};
 await assert.rejects(f.advance(p.id),/Synthetic recovery interruption/);
 assert.equal(f.raw.prepare("SELECT error_code FROM instructor_booking_operations").get().error_code,"NATIVE_BOOKING_RECOVERY_PENDING");
 f.state.interruptAfterRecoveryClaim=false;
 assert.equal((await f.advance(p.id)).status,"outcome_unknown");assert.equal(recoveries,0);assert.equal(f.calls(),0);
 f.state.clockOffset=62000;
 assert.equal((await f.advance(p.id)).status,"confirmed");assert.equal(recoveries,1);assert.equal(f.calls(),1);
});
