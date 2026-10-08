import {mock} from "node:test";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const source=await readFile(resolve("tests/instructor-booking-operations.test.mjs"),"utf8");
let prefix=source.slice(0,source.indexOf('test("scoped reservation'));
prefix=prefix.replace('"./support/instructor-booking-fixture.mjs"',JSON.stringify(pathToFileURL(resolve("tests/support/instructor-booking-fixture.mjs")).href))
 .replace('"./helpers/studios-fixture.mjs"',JSON.stringify(pathToFileURL(resolve("tests/helpers/studios-fixture.mjs")).href));
const {fixture}=await import("data:text/javascript;base64,"+Buffer.from(prefix+"\nexport {fixture};").toString("base64"));
const cleanups=[],f=await fixture({mock,after:fn=>cleanups.push(fn)});
try{
 const operation=await f.prepare();f.state.loseAck=true;
 await f.advance(operation.id);await f.observe();
 let arrived=0,release;const barrier=new Promise(resolve=>release=resolve),batch=f.db.batch;
 f.db.batch=async statements=>{
  if(statements[0].sql.startsWith("UPDATE instructor_booking_operations")&&statements[0].args[0]==="confirmed"){
   if(++arrived===2)release();await barrier;
  }
  return batch(statements);
 };
 const results=await Promise.allSettled([f.advance(operation.id),f.advance(operation.id)]);
 const receipts=f.raw.prepare("SELECT payload_json FROM audit_events WHERE entity_type='instructor_booking_operation' AND json_extract(payload_json,'$.status')='confirmed'").all();
 console.log(JSON.stringify({concurrentResults:results.map(r=>({status:r.status,value:r.value,code:r.reason?.code})),confirmedReceipts:receipts.length,versions:receipts.map(r=>JSON.parse(r.payload_json).version),nativeExecutions:f.calls()},null,2));
 if(receipts.length!==1)process.exitCode=1;
}finally{for(const cleanup of cleanups)await cleanup();mock.restoreAll();}
