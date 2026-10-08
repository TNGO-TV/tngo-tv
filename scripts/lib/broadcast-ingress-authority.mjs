import {timingSafeEqual} from "node:crypto";
import {isIP} from "node:net";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const equal=(a,b)=>typeof a==="string"&&typeof b==="string"&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
/** A single capture-session authority for MediaMTX's private HTTP auth callback.
 * No public token issuance, provider input mutation or implicit reconnect.
 */
export function createBroadcastIngressAuthority({claim,coordinator,verifyPublisherCredential,readerPassword}){
 if(!UUID.test(claim?.sessionId)||claim.replayed!==false||typeof coordinator?.validateCurrent!=="function"
   ||typeof verifyPublisherCredential!=="function"||typeof readerPassword!=="string"||readerPassword.length<32||readerPassword.length>256)
  throw Error("CAPTURE_INGRESS_CONFIGURATION_INVALID");
 let publisher=null,reader=null,closed=false;
 async function current(){
  if(closed)throw Error("CAPTURE_INGRESS_CLOSED");
  const state=await coordinator.inspect(claim.sessionId);
  const result=await coordinator.validateCurrent({sessionId:state.sessionId,eventVersion:state.eventVersion});
  if(closed||result.eventId!==claim.eventId)throw Error("CAPTURE_INGRESS_CLOSED");
  return result;
 }
 async function authenticate(value){
  try{
   if(!value||typeof value!=="object"||Array.isArray(value)
    ||Object.keys(value).sort().join(",")!=="action,id,ip,password,path,protocol,query,token,user,userAgent"
    ||value.path!==claim.sessionId||!UUID.test(value.id)||!isIP(value.ip)
    ||![value.user,value.password,value.token,value.query,value.userAgent].every(v=>typeof v==="string"&&v.length<=1024)
    ||(value.token!==""&&!equal(value.token,value.password))||!["publish","read"].includes(value.action))return false;
   if(value.action==="publish"){
    if(value.protocol!=="rtmp"||value.user!=="encoder"||(publisher&&publisher!==value.id))return false;
    await current();
    if(await verifyPublisherCredential(value.password)!==true)return false;
    await current();
    // Recheck after awaits: simultaneous different publishers cannot both win.
    if(publisher&&publisher!==value.id)return false;
    publisher=value.id;
   }else{
    if(value.protocol!=="rtsp"||value.user!=="capture"||!equal(value.password,readerPassword)
      ||!["127.0.0.1","::1","::ffff:127.0.0.1"].includes(value.ip))return false;
    await current();
    // Native RTSP DESCRIBE authenticates a connection; SETUP authenticates
    // its different session UUID. The exact private reader credential and
    // native maxReaders:1 guard authority; retain the latest auth ID as evidence.
    reader=value.id;
   }
   return true;
  }catch{return false;}
 }
 async function handle(request,response){
  const deny=()=>{response.writeHead(401,{"cache-control":"no-store"});response.end();};
  if(request.method!=="POST"||request.url!=="/auth"||request.headers.origin!==undefined
    ||request.headers["content-encoding"]!==undefined||!/^application\/json(?:;|$)/i.test(request.headers["content-type"]??"")
    ||!["127.0.0.1","::1","::ffff:127.0.0.1"].includes(request.socket.remoteAddress)
    ||(request.headers["content-length"]!==undefined&&!/^\d{1,4}$/.test(request.headers["content-length"])))return deny();
  try{
   let total=0;const chunks=[];
   for await(const chunk of request){total+=chunk.length;if(total>4096)return deny();chunks.push(chunk);}
   const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
   const allowed=await authenticate(value);
   response.writeHead(allowed?200:401,{"cache-control":"no-store"});response.end();
  }catch{if(!response.headersSent)deny();else response.end();}
 }
 function watch(onLost,{intervalMs=5000}={}){
  if(typeof onLost!=="function"||!Number.isSafeInteger(intervalMs)||intervalMs<10||intervalMs>15000)
   throw Error("CAPTURE_INGRESS_CONFIGURATION_INVALID");
  let stopped=false,running=false;
  const timer=setInterval(async()=>{
   if(stopped||running)return;
   running=true;
   try{await current();}
   catch{
    stopped=true;closed=true;clearInterval(timer);
    try{await onLost();}catch{/* Authority is closed even when transport cleanup fails. */}
   }finally{running=false;}
  },intervalMs);
  timer.unref();
  return ()=>{stopped=true;clearInterval(timer);};
 }
 return {authenticate,handle,current,watch,close:()=>{closed=true;},snapshot:()=>({
  sessionId:claim.sessionId,publisherConnectionId:publisher,lastReaderAuthId:reader,closed,
  providerDeliveryVerified:false,broadcastCoverage:"unverified",
 })};
}

/** Exact-session listener configuration: RTMPS-only publish, one private local
 * RTSP reader, no arbitrary paths, built-in forwarding, side delivery or recording.
 * TLS material and listener addresses are trusted operator configuration.
 */
export function broadcastIngressConfiguration({sessionId,authPort,rtmpsPort,rtspPort,keyFile,certificateFile}){
 if(!UUID.test(sessionId)||![authPort,rtmpsPort,rtspPort].every(n=>Number.isSafeInteger(n)&&n>=1024&&n<=65535)
   ||new Set([authPort,rtmpsPort,rtspPort]).size!==3
   ||![keyFile,certificateFile].every(p=>typeof p==="string"&&p.startsWith("/")&&!p.includes("\n")&&!p.includes("\0")))
  throw Error("CAPTURE_INGRESS_CONFIGURATION_INVALID");
 return {
  logLevel:"error",logDestinations:["stdout"],dumpPackets:false,
  authMethod:"http",authHTTPAddress:"http://127.0.0.1:"+authPort+"/auth",authHTTPExclude:[],
  rtsp:true,rtspAddress:"127.0.0.1:"+rtspPort,rtspTransports:["tcp"],rtspEncryption:"no",
  rtmp:true,rtmpEncryption:"strict",rtmpsAddress:"127.0.0.1:"+rtmpsPort,rtmpServerKey:keyFile,rtmpServerCert:certificateFile,
  hls:false,webrtc:false,srt:false,moq:false,api:false,metrics:false,pprof:false,playback:false,
  pathDefaults:{source:"publisher",overridePublisher:false,maxReaders:1,record:false},
  paths:{[sessionId]:{source:"publisher",overridePublisher:false,maxReaders:1,record:false}},
 };
}
