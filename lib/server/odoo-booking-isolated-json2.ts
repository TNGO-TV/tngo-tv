import {FRESH_BOOKING_COPY} from "./odoo-booking-fresh-copy-profile";
import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {createOdooBookingCopyJson2,createOdooBookingFreshCopyJson2} from "./odoo-booking-json2";
import type {NativeAvailabilityRead} from "./odoo-appointment-availability";
import {APPOINTMENT_TEST_COPY_ORIGIN,type AppointmentCopyBinding,type AppointmentSessionCall} from "./odoo-booking-isolated-session";
type Json2Options=Parameters<typeof createOdooBookingCopyJson2>[0];
export type AppointmentCopyExchange={protocol:"odoo-json2"|"odoo-public-jsonrpc";origin:string;databaseIdentity:string;destinationUrl:string;requestSha256:string;responseSha256:string;observedAt:string};
export type IsolatedBookingJson2Options=Json2Options&{binding:AppointmentCopyBinding;assertDatabaseIdentity:()=>Promise<string>;assertScope:(binding:Readonly<AppointmentCopyBinding>,call:AppointmentSessionCall)=>Promise<void>;recordExchange:(proof:AppointmentCopyExchange)=>Promise<void>;now?:()=>number};
function fail(code="APPOINTMENT_COPY_JSON2_INVALID"):never{throw new CommerceError(code,503);}
/** Genuine fixed-copy JSON2 and public availability. Never translates a production
 * URL, creates a browser session, discovers secrets, or accepts an arbitrary host. */
export function createOdooBookingIsolatedJson2(options:IsolatedBookingJson2Options){return createIsolatedJson2(options,false); }
export function createOdooBookingFreshIsolatedJson2(options:IsolatedBookingJson2Options){return createIsolatedJson2(options,true); }
function createIsolatedJson2(options:IsolatedBookingJson2Options,freshCopy:boolean){
 const origin=freshCopy?FRESH_BOOKING_COPY.origin:APPOINTMENT_TEST_COPY_ORIGIN,uuid=freshCopy?FRESH_BOOKING_COPY.uuid:"aff2f581-1fb0-4b2d-b93a-286a0c4386bd",typeId=freshCopy?FRESH_BOOKING_COPY.typeId:1,resourceId=freshCopy?FRESH_BOOKING_COPY.resourceId:1;
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 if(!options||Object.keys(options).some(k=>!["getApiKey","fetch","timeoutMs","reservation","cancellation","availabilityAction","eventSnapshotAction","binding","assertDatabaseIdentity","assertScope","recordExchange","now"].includes(k))
  ||!options.binding||Object.keys(options.binding).sort().join(" ")!=="accessScopeReceiptSha256 databaseIdentity neutralizationReceiptSha256 origin validUntil"
  ||options.binding.origin!==origin||options.binding.databaseIdentity!==uuid
  ||![options.binding.accessScopeReceiptSha256,options.binding.neutralizationReceiptSha256].every(v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v))
  ||typeof options.binding.validUntil!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(options.binding.validUntil)||!Number.isFinite(Date.parse(options.binding.validUntil))
  ||typeof options.assertDatabaseIdentity!=="function"||typeof options.assertScope!=="function"||typeof options.recordExchange!=="function"||options.now!==undefined&&typeof options.now!=="function")fail();
 const binding=Object.freeze(structuredClone(options.binding)),now=options.now??Date.now,send=options.fetch??fetch;
 const clock=()=>{const stamp=now();if(!Number.isSafeInteger(stamp)||stamp<=0||stamp>=Date.parse(binding.validUntil))fail("APPOINTMENT_COPY_ACCESS_EXPIRED");return stamp;};clock();
 const guarded:typeof fetch=async(input,init)=>{
  const url=typeof input==="string"?input:input instanceof URL?input.href:input.url;
  if(new URL(url).origin!==origin)fail();
  const routeUrl=url.replace(origin,APPOINTMENT_TEST_COPY_ORIGIN);
  const model=/^https:\/\/tngo-tv-qa-20261008\.odoo\.com\/json\/2\/([a-z][a-z0-9_.]*)\/(read|search_read|run|calendar_get_available_slots)$/.exec(routeUrl);
  const available=/^https:\/\/tngo-tv-qa-20261008\.odoo\.com\/appointment\/([1-9][0-9]*)\/get_availability_data$/.exec(routeUrl);
  if(!init||init.method!=="POST"||!["error","manual"].includes(String(init.redirect))||![undefined,"omit"].includes(init.credentials)||init.cache!=="no-store"||typeof init.body!=="string"||!init.signal||!model&&!available)fail();
  const incoming=JSON.parse(init.body),call:AppointmentSessionCall=model?{kind:"model",model:model[1],method:model[2],args:incoming}:{kind:"availability",typeId:Number(available![1]),params:incoming.params};
  async function authorize(){clock();if(init!.signal!.aborted)fail("APPOINTMENT_COPY_TIMEOUT");if(await options.assertDatabaseIdentity()!==binding.databaseIdentity)fail("APPOINTMENT_COPY_IDENTITY_CHANGED");await options.assertScope(binding,structuredClone(call));clock();if(init!.signal!.aborted)fail("APPOINTMENT_COPY_TIMEOUT");}
  await authorize();const response=await send(input,init),maximum=model?262144:1048576;
  if(response.redirected||response.url!==url||response.status!==200||!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")||!response.body)fail("APPOINTMENT_COPY_NATIVE_UNAVAILABLE");
  const chunks:Uint8Array[]=[];let size=0;const reader=response.body.getReader();
  try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>maximum)fail();chunks.push(part.value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes);await authorize();
  await options.recordExchange({protocol:model?"odoo-json2":"odoo-public-jsonrpc",origin:binding.origin,databaseIdentity:binding.databaseIdentity,destinationUrl:url,requestSha256:await sha256Hex(init.body),responseSha256:await sha256Hex(raw),observedAt:new Date(clock()).toISOString()});
  clock();return new Response(raw,{status:200,headers:{"content-type":"application/json"}});
 };
 const transport=(freshCopy?createOdooBookingFreshCopyJson2:createOdooBookingCopyJson2)({getApiKey:options.getApiKey,fetch:guarded,timeoutMs:options.timeoutMs,reservation:options.reservation,cancellation:options.cancellation,availabilityAction:options.availabilityAction,eventSnapshotAction:options.eventSnapshotAction});
 const availability:NativeAvailabilityRead=async q=>{
  if(q.typeId!==typeId||q.assignmentId!==resourceId||q.scheduleBasedOn!=="resources"||q.capacity!==1||!Number.isSafeInteger(q.month)||q.month<1||q.month>12||!Number.isSafeInteger(q.year)||q.year<2026||q.year>2027)fail();
  const start=new Date(Date.UTC(q.year,q.month-1,1)),end=new Date(Date.UTC(q.year,q.month,1)),stamp=(v:Date)=>v.toISOString().slice(0,19).replace("T"," ");
  const result=await transport.privateAvailability(stamp(start),stamp(end)) as {slots:{startsAt:string;endsAt:string;capacity:1}[]};
  const slots=result.slots.map(s=>{
   const a=Date.parse(s.startsAt),b=Date.parse(s.endsAt);if(a<start.getTime()||b>end.getTime())fail();
   return {url_parameters:new URLSearchParams({date_time:s.startsAt.slice(0,19).replace("T"," "),duration:String((b-a)/3600000),timezone:"UTC",asked_capacity:"1",resource_selected_id:String(resourceId)}).toString(),available_resources:[{id:resourceId,capacity:1}]};
  });
  return {slots:[{weeks:[[{slots}]]}]};
 };
 return Object.freeze({...transport,binding,availability});
}
