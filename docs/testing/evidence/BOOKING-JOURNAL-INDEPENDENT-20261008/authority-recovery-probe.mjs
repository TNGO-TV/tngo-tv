import assert from "node:assert/strict";
import {mock} from "node:test";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const source=await readFile(resolve("tests/instructor-booking-operations.test.mjs"),"utf8");
let prefix=source.slice(0,source.indexOf('test("scoped reservation'));
prefix=prefix.replace('"./support/instructor-booking-fixture.mjs"',JSON.stringify(pathToFileURL(resolve("tests/support/instructor-booking-fixture.mjs")).href))
 .replace('"./helpers/studios-fixture.mjs"',JSON.stringify(pathToFileURL(resolve("tests/helpers/studios-fixture.mjs")).href))
 .replace('return {bookingId:(await f.observe()).id};','const observed={bookingId:(await f.observe()).id}; if(state.revokeAfterObserve)state.authority=false; return observed;');
const {fixture}=await import("data:text/javascript;base64,"+Buffer.from(prefix+"\nexport {fixture};").toString("base64"));
const cleanups=[],f=await fixture({mock,after:fn=>cleanups.push(fn)});
try{
 const op=await f.prepare();f.state.revokeAfterObserve=true;
 let result,error;try{result=await f.advance(op.id);}catch(e){error=e.code;}
 const receipts=f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE entity_type='instructor_booking_operation' AND json_extract(payload_json,'$.status')='confirmed'").get().n;
 console.log(JSON.stringify({currentAuthority:f.state.authority,result,error,confirmedReceipts:receipts,nativeExecutions:f.calls()},null,2));
 assert.equal(f.state.authority,false);
 assert.equal(error,"BOOKING_AUTHORITY_CHANGED");assert.equal(receipts,0);
 f.state.authority=true;f.state.revokeAfterObserve=false;
 const recovered=await f.advance(op.id);
 assert.equal(recovered.status,"confirmed");assert.equal(f.calls(),1);
 const completed=f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE entity_type='instructor_booking_operation' AND json_extract(payload_json,'$.status')='confirmed'").get().n;
 assert.equal(completed,1);
 console.log(JSON.stringify({recoveredAfterCurrentAuthorityRestored:recovered.status,nativeExecutions:f.calls(),confirmedReceipts:completed}));
}finally{for(const cleanup of cleanups)await cleanup();mock.restoreAll();}
