import {spawn} from "node:child_process";
import {PassThrough} from "node:stream";

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

/** Server-owned, copy-only private reader. Never accepts browser/source URLs.
 * stdout EOF is not successful source completion until the native process has
 * exited successfully with nonempty output. Errors intentionally omit URLs,
 * arguments, credentials and native stderr.
 */
export function createBroadcastIngressReader({
 sessionId,readerPassword,rtspPort,signal,captureDurationSeconds,
 ffmpegExecutable="ffmpeg",spawnProcess=spawn,
}){
 if(!UUID.test(sessionId)||typeof readerPassword!=="string"||!/^[a-f0-9]{64}$/.test(readerPassword)
   ||!Number.isSafeInteger(rtspPort)||rtspPort<1024||rtspPort>65535||signal?.aborted
   ||typeof ffmpegExecutable!=="string"||!ffmpegExecutable||typeof spawnProcess!=="function"
   ||(captureDurationSeconds!==undefined&&(!Number.isSafeInteger(captureDurationSeconds)||captureDurationSeconds<1||captureDurationSeconds>60)))
  throw Error("CAPTURE_READER_INVALID");
 const source=new PassThrough({highWaterMark:65536});
 // A caller may attach its executor after spawn; retain only a generic failure.
 source.on("error",()=>{});
 const url="rtsp://capture:"+readerPassword+"@127.0.0.1:"+rtspPort+"/"+sessionId;
 const args=["-hide_banner","-loglevel","error","-nostdin","-threads","1","-rtsp_transport","tcp","-i",url,
   ...(captureDurationSeconds===undefined?[]:["-t",String(captureDurationSeconds)]),
   "-map","0:v:0","-map","0:a:0?","-c:v","copy","-c:a","copy","-f","flv","pipe:1"];
 let child,killTimer,bytes=0,stderrBytes=0,settled=false,stopping=false,resolveClosed;
 const closed=new Promise(resolve=>{resolveClosed=resolve;});
 const stop=()=>{
  if(stopping||settled)return;
  stopping=true;child?.kill("SIGTERM");
  killTimer=setTimeout(()=>child?.kill("SIGKILL"),1000);killTimer.unref();
 };
 const failed=()=>{source.destroy(Error("CAPTURE_READER_FAILED"));stop();};
 const finished=(code)=>{
  if(settled)return;
  settled=true;clearTimeout(killTimer);signal?.removeEventListener("abort",failed);
  const success=code===0&&bytes>0&&!stopping&&!signal?.aborted;
  if(success)source.end();else source.destroy(Error("CAPTURE_READER_FAILED"));
  resolveClosed({success,bytes});
 };
 try{
  child=spawnProcess(ffmpegExecutable,args,{stdio:["ignore","pipe","pipe"],env:{PATH:process.env.PATH,LANG:"C.UTF-8"}});
  child.once("error",()=>{failed();finished(null);});
  child.once("close",finished);
  child.stdout.on("data",chunk=>{bytes+=chunk.length;});
  child.stdout.on("error",failed);
  child.stderr.on("data",chunk=>{stderrBytes+=chunk.length;if(stderrBytes>16384)failed();});
  child.stderr.on("error",failed);
  child.stdout.pipe(source,{end:false});
  source.once("close",()=>{if(!settled)stop();});
  signal?.addEventListener("abort",failed,{once:true});
  if(signal?.aborted)failed();
 }catch{failed();finished(null);}
 return {source,closed,stop};
}
