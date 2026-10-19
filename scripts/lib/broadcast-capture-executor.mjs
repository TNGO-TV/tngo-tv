import { spawn } from "node:child_process";
import { open, lstat, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createPrivateBroadcastSpoolReader } from "./broadcast-capture-spool.mjs";

const SCRIPT=fileURLToPath(new URL("../capture-broadcast-original.py",import.meta.url));
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const canonical=value=>{
 if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
 if(value&&typeof value==="object")return "{"+Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+":"+canonical(v)).join(",")+"}";
 return JSON.stringify(value);
};
function reject(){throw Error("CAPTURE_EXECUTOR_INVALID");}

/**
 * Trusted VPS composition: actual private spool -> actual coordinator -> local
 * sink. Inputs are server-owned streams/adapters, never browser URLs or keys.
 * This starts no RTMPS listener and does not activate any existing broadcast.
 */
export async function executeSupervisedBroadcastCapture({
 coordinator, claim, spoolRoot, source, openSink, signal,
 pythonExecutable="python3", heartbeatMs=15_000, operationTimeoutMs=20_000,
}){
 if(!coordinator||typeof coordinator.heartbeat!=="function"||typeof coordinator.acceptReceipt!=="function"
   ||!claim||!UUID.test(claim.sessionId)||claim.replayed!==false||claim.status!=="reserved"
   ||!Number.isSafeInteger(claim.version)||claim.receiptIndex!==0||claim.retainedBytes!==0
   ||!source||typeof source.pipe!=="function"||typeof source.destroy!=="function"||typeof openSink!=="function"
   ||typeof spoolRoot!=="string"||!path.isAbsolute(spoolRoot)
   ||typeof pythonExecutable!=="string"||!pythonExecutable||signal?.aborted
   ||!Number.isSafeInteger(heartbeatMs)||heartbeatMs<10||heartbeatMs>20_000
   ||!Number.isSafeInteger(operationTimeoutMs)||operationTimeoutMs<50||operationTimeoutMs>30_000)reject();
 const context=claim.context;
 if(!context||context.sourceSessionId!==claim.sessionId||context.eventId!==claim.eventId
   ||context.eventVersion!==claim.eventVersion||context.organizationId!=="org_tngo"
   ||context.channelId!=="channel_tngo_originals"||context.sourceKind!=="encoder_ingress")reject();
 // Observe source failure from the first await onward. A source can fail while
 // the supervisor is still authorising, syncing its context or spawning Python;
 // an error emitted before a listener exists would escape as an uncaught
 // exception carrying the source's private diagnostic and leave no teardown.
 let sourceFailed=false,stopReady=false;
 const sourceError=()=>{sourceFailed=true;if(stopReady)stop();};
 source.on("error",sourceError);
 let directory;
 try{
  directory=path.resolve(spoolRoot);const stats=await lstat(directory);
  if(!stats.isDirectory()||stats.isSymbolicLink()||(stats.mode&0o077)!==0
    ||(typeof process.getuid==="function"&&stats.uid!==process.getuid())||await realpath(directory)!==directory)reject();
 }catch(error){source.removeListener("error",sourceError);throw error;}
 const stored={id:claim.sessionId,organization_id:context.organizationId,channel_id:context.channelId,event_id:context.eventId,
   source_event_version:context.eventVersion,provider_input_id:context.providerInputId,container:context.container,
   context_sha256:digest(canonical(context))};
 const storage=createPrivateBroadcastSpoolReader(directory);
 const controller=new AbortController();
 let latest=claim,child,sink,failed=false,terminal=false,ownsAttempt=false,notification=0,pendingSegment=null;
 let serial=Promise.resolve(),timer,killTimer,stdinError,abortListener;
 const mutation=()=>({sessionId:claim.sessionId,version:latest.version,eventVersion:latest.eventVersion});
 const bounded=async operation=>{
  let deadline;
  try{return await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error("CAPTURE_EXECUTOR_TIMEOUT")),operationTimeoutMs);})]);}
  finally{clearTimeout(deadline);}
 };
 const ensureRunning=()=>{if(failed||sourceFailed||signal?.aborted)throw Error("CAPTURE_EXECUTOR_INTERRUPTED");};
 const stop=()=>{
  if(failed)return;
  failed=true;controller.abort();clearInterval(timer);
  source.unpipe?.(child?.stdin);source.destroy();
  if(child){child.stdin.destroy();child.stdio[4]?.destroy();child.kill("SIGTERM");killTimer=setTimeout(()=>child.kill("SIGKILL"),1000);killTimer.unref();}
 };
 stopReady=true;
 const enqueue=operation=>{
  serial=serial.then(async()=>{ensureRunning();await operation();});
  serial.catch(stop);
  return serial;
 };
 async function heartbeat(){
  if(terminal)return;
  latest=await bounded(()=>coordinator.heartbeat(mutation()));
  ensureRunning();
 }
 async function dispatch(message){
  if(!message||typeof message!=="object"||Array.isArray(message)||message.notification!==notification+1
    ||!Number.isSafeInteger(message.notification))reject();
  notification=message.notification;
  if(message.phase==="receipt"){
   if(Object.keys(message).sort().join(",")!=="notification,phase,receiptIndex,receiptSha256"
     ||message.receiptIndex!==latest.receiptIndex+1||pendingSegment?.forwarded===false)reject();
   latest=await bounded(()=>coordinator.acceptReceipt({...mutation(),receiptIndex:message.receiptIndex}));
   ensureRunning();
   if(latest.receiptHeadSha256!==message.receiptSha256||latest.receiptIndex!==message.receiptIndex)reject();
   const row=JSON.parse((await storage.readReceipt(stored,message.receiptIndex)).toString("utf8"));
   if(row.receiptSha256!==message.receiptSha256)reject();
   if(row.kind==="original_segment")pendingSegment={...row,forwarded:false};
   else if(row.kind==="forward_acknowledged"){
    if(!pendingSegment?.forwarded||row.sequence!==pendingSegment.sequence)reject();
    pendingSegment=null;
   }else if(row.kind==="source_eof"){if(pendingSegment)reject();terminal=true;clearInterval(timer);}
   else if(row.kind!=="capture_started")reject();
  }else if(message.phase==="forward"){
   if(Object.keys(message).sort().join(",")!=="byteSize,notification,phase,sha256"||!pendingSegment||pendingSegment.forwarded
     ||message.byteSize!==pendingSegment.byteSize||message.sha256!==pendingSegment.sha256)reject();
   const bytes=await storage.readSegment(stored,pendingSegment.file);
   if(bytes.length!==message.byteSize||digest(bytes)!==message.sha256)reject();
   await heartbeat();
   if(!sink){
    sink=await bounded(async()=>{
     const opened=await openSink(Object.freeze({...context}),{signal:controller.signal});
     if(failed){try{await opened?.abort();}catch{}throw Error("CAPTURE_EXECUTOR_INTERRUPTED");}
     return opened;
    });
    ensureRunning();
    if(!sink||typeof sink.write!=="function"||typeof sink.close!=="function"||typeof sink.abort!=="function")reject();
    // Opening a transport can outlive authority. Recheck immediately before write.
    await heartbeat();
   }
   ensureRunning();
   await bounded(()=>sink.write(bytes,{signal:controller.signal}));
   ensureRunning();
   pendingSegment.forwarded=true;
  }else reject();
  ensureRunning();
  const response=Buffer.from(JSON.stringify({notification,accepted:true})+"\n");
  await bounded(()=>new Promise((resolve,reject)=>child.stdio[4].write(response,error=>error?reject(error):resolve())));
 }
 try{
  await heartbeat();
  // Exclusive context creation and Python's exclusive session directory prevent
  // a stale reservation from starting another process or replaying old bytes.
  const contextPath=path.join(directory,claim.sessionId+".supervisor-context.json");
  const handle=await open(contextPath,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  ownsAttempt=true;
  try{await handle.writeFile(canonical(context)+"\n");await handle.sync();}finally{await handle.close();}
  const parent=await open(directory,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
  try{await parent.sync();}finally{await parent.close();}
  ensureRunning();
  child=spawn(pythonExecutable,["-B",SCRIPT,"capture","--directory",path.join(directory,claim.sessionId),"--context",contextPath,"--supervised"],
    {stdio:["pipe","ignore","pipe","pipe","pipe"],env:{PATH:process.env.PATH,LANG:"C.UTF-8",PYTHONDONTWRITEBYTECODE:"1"}});
  const exited=new Promise(resolve=>{child.once("error",()=>{stop();resolve({code:null});});child.once("close",(code,signal)=>resolve({code,signal}));});
  child.stdio[4].on("error",stop);
  let stderrBytes=0,buffered=Buffer.alloc(0);
  child.stderr.on("data",data=>{stderrBytes+=data.length;if(stderrBytes>16384)stop();});
  child.stdio[3].on("data",data=>{
   if(failed)return;
   buffered=Buffer.concat([buffered,data]);
   if(buffered.length>8192){stop();return;}
   for(;;){
    const index=buffered.indexOf(10);if(index<0)break;
    const line=buffered.subarray(0,index);buffered=buffered.subarray(index+1);
    if(line.length>4096){stop();return;}
    let value;
    try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(line));}catch{stop();return;}
    enqueue(()=>dispatch(value));
   }
  });
  child.stdio[3].on("error",stop);
  stdinError=()=>stop();abortListener=()=>stop();
  child.stdin.on("error",stdinError);signal?.addEventListener("abort",abortListener,{once:true});
  timer=setInterval(()=>{if(!terminal&&!failed)enqueue(heartbeat);},heartbeatMs);
  timer.unref();
  // A source already torn down without an error event would never reach EOF.
  if(source.destroyed)stop();
  ensureRunning();source.pipe(child.stdin);
  const result=await exited;
  clearTimeout(killTimer);
  await serial;
  ensureRunning();
  if(result.code!==0||!terminal||buffered.length||latest.status!=="source_eof"||pendingSegment)reject();
  if(sink)await bounded(()=>sink.close());
  ensureRunning();
  return {...latest,executor:"supervised_private_spool",sourceEofObserved:true,
    verificationScope:"recorded_stream_bytes",broadcastCoverage:"unverified",providerDeliveryVerified:false,
    secondCloudCopyVerified:false};
 }catch{
  stop();
  if(sink)try{await bounded(()=>sink.abort());}catch{/* A failed sink never grants replay. */}
  try{
   if(!ownsAttempt)throw Error("CAPTURE_ATTEMPT_NOT_OWNED");
   const state=await bounded(()=>coordinator.inspect(claim.sessionId));
   if(["reserved","capturing"].includes(state.status)){
    latest=state;
    await bounded(()=>coordinator.interrupt(mutation()));
   }
  }catch{/* Stored bytes remain independently recoverable after authority loss. */}
  throw Error("CAPTURE_EXECUTOR_INTERRUPTED");
 }finally{
  clearInterval(timer);
  // Keep escalation to SIGKILL alive until child close; an early failure must
  // not leave a recorder process waiting on input or its private control pipe.
  if(child)child.once("close",()=>clearTimeout(killTimer));
  source.removeListener("error",sourceError);
  // Retain the harmless stdin error handler until process teardown completes.
  if(abortListener)signal?.removeEventListener("abort",abortListener);
 }
}
