import {createBroadcastCaptureClient} from "./broadcast-capture-client.mjs";
import {executeSupervisedBroadcastCapture} from "./broadcast-capture-executor.mjs";

/** Single-session VPS runtime composition. The existing trusted native ingress
 * supplies source; the custody-bound native provider adapter supplies openSink.
 * No listener/service installation or credential provisioning occurs here. */
export function createBroadcastCaptureRuntime({token,claim,spoolRoot,fetcher=fetch}){
 const coordinator=createBroadcastCaptureClient({token,claim,spoolRoot,fetcher,startOnFirstSegment:true});
 const controller=new AbortController();let started=false;
 return {coordinator,stop:()=>controller.abort(),async run({source,openSink,signal}){
  if(started||signal?.aborted||controller.signal.aborted)throw Error("CAPTURE_RUNTIME_ALREADY_USED");
  started=true;
  const cancel=()=>controller.abort();signal?.addEventListener("abort",cancel,{once:true});
  try{return await executeSupervisedBroadcastCapture({coordinator,claim,spoolRoot,source,openSink,signal:controller.signal});}
  finally{signal?.removeEventListener("abort",cancel);controller.abort();}
 }};
}
