import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {createOdooBookingJson2} from "./odoo-booking-json2";
import {createOdooAppointmentAvailabilityTransport} from "./odoo-appointment-availability-transport";
export const APPOINTMENT_TEST_COPY_ORIGIN="https://tngo-tv-qa-20261008.odoo.com";
// Local adapter marker only: not a credential, never sent to the session executor.
const LOCAL_MARKER="isolated-session-validation-only";
type Row=Record<string,unknown>;
export type AppointmentCopyBinding={origin:typeof APPOINTMENT_TEST_COPY_ORIGIN|"https://tngo-tv-test-12102026.odoo.com";databaseIdentity:string;neutralizationReceiptSha256:string;accessScopeReceiptSha256:string;validUntil:string};
export type AppointmentSessionCall={kind:"model";model:string;method:string;args:Row}|{kind:"availability";typeId:number;params:Row};
export type AppointmentSessionPost=(input:{url:string;body:string;signal:AbortSignal;maximumBytes:number})=>Promise<{destinationUrl:string;databaseIdentity:string;status:number;contentType:string;redirected:boolean;body:string}>;
export type AppointmentSessionEvidence={protocol:"odoo-session-jsonrpc";origin:string;databaseIdentity:string;destinationUrl:string;logicalUrl:string;kind:"model"|"availability";model:string|null;method:string;requestSha256:string;responseSha256:string;neutralizationReceiptSha256:string;accessScopeReceiptSha256:string;observedAt:string};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
function fail(code="APPOINTMENT_COPY_SESSION_INVALID"):never{throw new CommerceError(code,503);}
/** Additive test-only protocol composition. No network, key/cookie loader, browser
 * discovery or production fallback. The caller supplies an already approved
 * session executor and per-call authority over exact synthetic fixture IDs. */
export function createOdooBookingIsolatedSession(options:{binding:AppointmentCopyBinding;sessionPost:AppointmentSessionPost;assertScope:(binding:Readonly<AppointmentCopyBinding>,call:AppointmentSessionCall)=>Promise<void>;recordExchange:(evidence:AppointmentSessionEvidence)=>Promise<void>;reservation?:Parameters<typeof createOdooBookingJson2>[0]["reservation"];cancellation?:Parameters<typeof createOdooBookingJson2>[0]["cancellation"];timeoutMs?:number;now?:()=>number}){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 if(!options||Object.keys(options).some(k=>!["binding","sessionPost","assertScope","recordExchange","reservation","cancellation","timeoutMs","now"].includes(k))||!exact(options.binding,"origin databaseIdentity neutralizationReceiptSha256 accessScopeReceiptSha256 validUntil")||options.binding.origin!==APPOINTMENT_TEST_COPY_ORIGIN||typeof options.binding.databaseIdentity!=="string"||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(options.binding.databaseIdentity)||![options.binding.neutralizationReceiptSha256,options.binding.accessScopeReceiptSha256].every(v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v))||typeof options.binding.validUntil!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(options.binding.validUntil)||!Number.isFinite(Date.parse(options.binding.validUntil))||new Date(options.binding.validUntil).toISOString()!==options.binding.validUntil||typeof options.sessionPost!=="function"||typeof options.assertScope!=="function"||typeof options.recordExchange!=="function"||options.now!==undefined&&typeof options.now!=="function")fail("APPOINTMENT_COPY_NOT_CONFIGURED");
 const binding=Object.freeze(structuredClone(options.binding)),post=options.sessionPost,authorize=options.assertScope,record=options.recordExchange,now=options.now??Date.now;
 const descriptors={reservation:options.reservation===undefined?undefined:structuredClone(options.reservation),cancellation:options.cancellation===undefined?undefined:structuredClone(options.cancellation)};
 const clock=()=>{const value=now();if(!Number.isSafeInteger(value)||value<=0||value>=Date.parse(binding.validUntil))fail("APPOINTMENT_COPY_ACCESS_EXPIRED");return value;};
 clock();
 const send:typeof fetch=async(input,init)=>{
  const logicalUrl=typeof input==="string"?input:input instanceof URL?input.href:input.url;
  if(!init||init.method!=="POST"||!["error","manual"].includes(String(init.redirect))||![undefined,"omit"].includes(init.credentials)||init.cache!=="no-store"||typeof init.body!=="string"||!init.signal)fail();
  const signal=init.signal;clock();if(signal.aborted)fail("APPOINTMENT_COPY_TIMEOUT");
  async function bounded<T>(effect:()=>Promise<T>):Promise<T>{
   if(signal.aborted)fail("APPOINTMENT_COPY_TIMEOUT");let cancel:()=>void=()=>{};
   try{return await Promise.race([Promise.resolve().then(effect),new Promise<never>((_,reject)=>{cancel=()=>reject(new CommerceError("APPOINTMENT_COPY_TIMEOUT",503));signal.addEventListener("abort",cancel,{once:true});if(signal.aborted)cancel();})]);}
   finally{signal.removeEventListener("abort",cancel);}
  }
  let incoming:unknown;try{incoming=JSON.parse(init.body);}catch{fail();}
  const modelRoute=/^https:\/\/tngo-tv\.odoo\.com\/json\/2\/([a-z][a-z0-9_.]*)\/(read|search_read|run)$/.exec(logicalUrl);
  const availabilityRoute=/^https:\/\/tngo-tv\.odoo\.com\/appointment\/([1-9][0-9]*)\/get_availability_data$/.exec(logicalUrl);
  let call:AppointmentSessionCall,body:Row,destinationUrl:string;
  const headers=new Headers(init.headers);
  if(modelRoute){
   if(headers.get("authorization")!=="Bearer "+LOCAL_MARKER||!object(incoming))fail();
   const [,model,method]=modelRoute,args=structuredClone(incoming),kwargs={...args};delete kwargs.ids;
   call={kind:"model",model,method,args};
   body={jsonrpc:"2.0",method:"call",id:crypto.randomUUID(),params:{model,method,args:method==="read"||method==="run"?[args.ids]:[],kwargs}};
   destinationUrl=binding.origin+"/web/dataset/call_kw";
  }else if(availabilityRoute){
   if(headers.has("authorization")||!exact(incoming,"jsonrpc method params id")||incoming.jsonrpc!=="2.0"||incoming.method!=="call"||!object(incoming.params))fail();
   call={kind:"availability",typeId:Number(availabilityRoute[1]),params:structuredClone(incoming.params)};body=structuredClone(incoming);
   destinationUrl=binding.origin+"/appointment/"+availabilityRoute[1]+"/get_availability_data";
  }else fail();
  // The original transport has already enforced its closed model/method/field/
  // domain/action/request contract. This callback additionally binds fixture IDs,
  // the parent's scope receipt, and the continuing existing session authority.
  await bounded(()=>authorize(binding,structuredClone(call)));clock();if(signal.aborted)fail("APPOINTMENT_COPY_TIMEOUT");
  const encoded=JSON.stringify(body),maximumBytes=call.kind==="model"?262144:1048576;
  let abort:()=>void=()=>{};
  try{
   const aborted=new Promise<never>((_,reject)=>{abort=()=>reject(new CommerceError("APPOINTMENT_COPY_TIMEOUT",503));signal.addEventListener("abort",abort,{once:true});if(signal.aborted)abort();});
   const result=structuredClone(await Promise.race([Promise.resolve().then(()=>post({url:destinationUrl,body:encoded,signal,maximumBytes})),aborted]));
   clock();
   if(!exact(result,"destinationUrl databaseIdentity status contentType redirected body")||result.destinationUrl!==destinationUrl||result.databaseIdentity!==binding.databaseIdentity||result.redirected!==false||result.status!==200||typeof result.contentType!=="string"||!/^application\/json(?:;|$)/i.test(result.contentType)||typeof result.body!=="string"||new TextEncoder().encode(result.body).byteLength>maximumBytes)fail();
   let payload:unknown;try{payload=JSON.parse(result.body);}catch{fail();}
   if(!exact(payload,"jsonrpc id result")||payload.jsonrpc!=="2.0"||payload.id!==body.id)fail();
   await bounded(()=>authorize(binding,structuredClone(call)));clock();if(signal.aborted)fail("APPOINTMENT_COPY_TIMEOUT");
   await bounded(async()=>record({protocol:"odoo-session-jsonrpc",origin:binding.origin,databaseIdentity:binding.databaseIdentity,destinationUrl,logicalUrl,kind:call.kind,model:call.kind==="model"?call.model:null,method:call.kind==="model"?call.method:"get_availability_data",requestSha256:await sha256Hex(encoded),responseSha256:await sha256Hex(result.body),neutralizationReceiptSha256:binding.neutralizationReceiptSha256,accessScopeReceiptSha256:binding.accessScopeReceiptSha256,observedAt:new Date(clock()).toISOString()}));
   clock();if(signal.aborted)fail("APPOINTMENT_COPY_TIMEOUT");
   return Response.json(call.kind==="model"?payload.result:payload);
  }catch(error){if(error instanceof CommerceError)throw error;fail("APPOINTMENT_COPY_SESSION_UNAVAILABLE");}
  finally{signal.removeEventListener("abort",abort);}
 };
 const transport=createOdooBookingJson2({getApiKey:async()=>LOCAL_MARKER,fetch:send,timeoutMs:options.timeoutMs,...descriptors});
 const availability=createOdooAppointmentAvailabilityTransport({fetch:send,timeoutMs:options.timeoutMs});
 return Object.freeze({rpc:transport.rpc,read:transport.read,availability,binding});
}
