import { CommerceError } from "../domain/commerce-policy";
import type { NativeAvailabilityQuery,NativeAvailabilityRead } from "./odoo-appointment-availability";
const ORIGIN="https://tngo-tv.odoo.com",MAX_BYTES=1048576;
/** Odoo databases this public read may target: production, or the isolated test copy. */
const ORIGINS=[ORIGIN,"https://tngo-tv-test-12102026.odoo.com"];
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
function query(q:NativeAvailabilityQuery){
 if(!object(q)||Object.keys(q).sort().join(" ")!=="assignmentId capacity month scheduleBasedOn typeId year"
  ||![q.typeId,q.assignmentId,q.capacity,q.month,q.year].every(v=>Number.isSafeInteger(v)&&v>0)
  ||q.capacity>100||q.month>12||q.year<2000||q.year>2200||!["users","resources"].includes(q.scheduleBasedOn)
  ||q.scheduleBasedOn==="users"&&q.capacity!==1)throw new CommerceError("APPOINTMENT_QUERY_INVALID",400);
}
/** Fixed public read route found in the installed Odoo appointment client. No bearer
 * credential, session cookie, invite token, native write method or arbitrary URL. */
export function createOdooAppointmentAvailabilityTransport(options:{fetch?:typeof fetch;timeoutMs?:number;origin?:string}={}):NativeAvailabilityRead{
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(Object.keys(options).some(k=>!["fetch","timeoutMs","origin"].includes(k))||options.origin!==undefined&&!ORIGINS.includes(options.origin)||options.fetch!==undefined&&typeof options.fetch!=="function"
  ||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))
  throw new CommerceError("APPOINTMENT_TRANSPORT_INVALID",500);
 const send=options.fetch??fetch;
 return async q=>{
  query(q);const endpoint=(options.origin??ORIGIN)+"/appointment/"+q.typeId+"/get_availability_data";
  const id="tngo-appointment-availability";
  const params={asked_capacity:q.capacity,asked_month:[q.month,q.year],timezone:"UTC",
   filter_appointment_type_ids:JSON.stringify([q.typeId]),filter_staff_user_ids:JSON.stringify(q.scheduleBasedOn==="users"?[q.assignmentId]:[]),
   filter_resource_ids:JSON.stringify(q.scheduleBasedOn==="resources"?[q.assignmentId]:[]),
   ...(q.scheduleBasedOn==="users"?{staff_user_id:q.assignmentId}:{resource_selected_id:q.assignmentId})};
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??8000);
  try{
   const r=await send(endpoint,{method:"POST",headers:{"content-type":"application/json","accept":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",method:"call",params,id}),
    // Workers fetch supports neither redirect:"error" nor credentials; a redirect is refused by the status check below and no cookie is ever sent.
    redirect:"manual",cache:"no-store",signal:controller.signal});
   if(r.redirected||r.url&&r.url!==endpoint||r.status!==200||!/^application\/json(?:;|$)/i.test(r.headers.get("content-type")??""))
    throw new CommerceError("NATIVE_AVAILABILITY_UNAVAILABLE",503);
   const declared=r.headers.get("content-length");
   if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX_BYTES)||!r.body)throw new CommerceError("NATIVE_AVAILABILITY_INVALID",503);
   const reader=r.body.getReader(),chunks:Uint8Array[]=[];let length=0;
   try{while(true){const{value,done}=await reader.read();if(done)break;
    length+=value.byteLength;if(length>MAX_BYTES)throw new CommerceError("NATIVE_AVAILABILITY_INVALID",503);chunks.push(value);}
   }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   const bytes=new Uint8Array(length);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
   let result:unknown;try{result=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{throw new CommerceError("NATIVE_AVAILABILITY_INVALID",503);}
   if(!object(result)||result.jsonrpc!=="2.0"||result.id!==id||"error" in result||!object(result.result))
    throw new CommerceError("NATIVE_AVAILABILITY_INVALID",503);
   return result.result;
  }catch(e){if(e instanceof CommerceError)throw e;throw new CommerceError(controller.signal.aborted?"NATIVE_AVAILABILITY_TIMEOUT":"NATIVE_AVAILABILITY_UNAVAILABLE",503);}
  finally{clearTimeout(timer);controller.abort();}
 };
}
