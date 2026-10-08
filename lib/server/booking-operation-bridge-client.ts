import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOfferingMapping,parseNativeBookingOperationReceipt,type NativeBookingOperationReceipt} from "../domain/booking-operations";
import {parseBookingMappingEvidence,type BookingMappingEvidence} from "../domain/booking-mappings";
import {bookingOperationBridgeId,parseBookingOperationClaim,parseBookingOperationObservation,type BookingOperationClaim} from "../domain/booking-operation-bridge";
import type {NativeBookingObservation} from "./odoo-appointment-reader";
import {sha256Hex} from "./crypto";
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys;
const mappingId=(v:unknown):v is string=>typeof v==="string"&&/^booking_mapping_[a-f0-9]{64}$/.test(v);
function fail(code="BOOKING_OPERATION_BRIDGE_RESPONSE_INVALID",status=503):never{throw new CommerceError(code,status);}
function projection(v:unknown,id:string){
 if(!exact(v,"bookingId bookingStatus canReconcile errorCode id kind status version")||v.id!==id||!["reserve","cancel"].includes(String(v.kind))
  ||v.status!=="confirmed"||!Number.isSafeInteger(v.version)||Number(v.version)<1||v.canReconcile!==false||v.errorCode!==null
  ||typeof v.bookingId!=="string"||!/^instructor_[a-f0-9]{64}$/.test(v.bookingId)||!["request","booked","attended","no_show","cancelled"].includes(String(v.bookingStatus)))fail();
 return structuredClone(v);
}
/** Fixed HTTPS commerce endpoint, bounded responses, no arbitrary Worker/native RPC. */
export function createBookingOperationBridgeClient(options:{origin:string;token:string;fetch?:typeof fetch;timeoutMs?:number}){
 if(typeof window!=="undefined"||!["https://tngo.tv","https://tngotv.com"].includes(options.origin)||!/^[a-f0-9]{64}$/.test(options.token)
  ||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>120000))fail("BOOKING_OPERATION_BRIDGE_CONFIGURATION_INVALID",500);
 const send=options.fetch??fetch,url=options.origin+"/api/internal/odoo/booking-operations";
 async function request(input:object){
  const body=JSON.stringify(input);if(new TextEncoder().encode(body).length>32768)fail("BOOKING_OPERATION_BRIDGE_INVALID",400);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??15000);
  try{
   const response=await send(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal,
    headers:{authorization:"Bearer "+options.token,"content-type":"application/json",accept:"application/json"},body});
   if(response.redirected||response.url&&response.url!==url)fail();
   const size=response.headers.get("content-length");
   if(!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")||!response.body||size!==null&&(!/^\d+$/.test(size)||Number(size)>65536))fail();
   const reader=response.body.getReader(),chunks:Uint8Array[]=[];let length=0;
   const cancel=()=>{void reader.cancel().catch(()=>{});};controller.signal.addEventListener("abort",cancel,{once:true});
   try{for(;;){const next=await reader.read();if(next.done)break;length+=next.value.byteLength;if(length>65536)fail();chunks.push(next.value);}}
   finally{controller.signal.removeEventListener("abort",cancel);await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(controller.signal.aborted)fail("BOOKING_OPERATION_BRIDGE_TIMEOUT");
   const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
   let value:unknown;try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{fail();}
   if(response.status!==200)fail("BOOKING_OPERATION_BRIDGE_HTTP_FAILED",response.status===409?409:503);
   return value;
  }catch(error){if(error instanceof CommerceError)throw error;fail(controller.signal.aborted?"BOOKING_OPERATION_BRIDGE_TIMEOUT":"BOOKING_OPERATION_BRIDGE_UNAVAILABLE");}
  finally{clearTimeout(timer);controller.abort();}
 }
 return {
  async readMapping(id:string){
   if(!mappingId(id))fail("BOOKING_OPERATION_BRIDGE_INVALID",400);
   const v=await request({operation:"mapping-read",mappingId:id});
   if(!exact(v,"mapping mappingId schemaVersion status version")||v.schemaVersion!==1||v.mappingId!==id||!Number.isSafeInteger(v.version)||Number(v.version)<1||!["pending","verified","revoked"].includes(String(v.status)))fail();
   const mapping=parseBookingOfferingMapping(v.mapping);
   if(id!=="booking_mapping_"+await sha256Hex(JSON.stringify(["tngo-booking-mapping-v1",mapping.customerAccountUserId,mapping.instructorChannelId])))fail();
   return {schemaVersion:1 as const,mappingId:id,version:v.version as number,status:v.status as "pending"|"verified"|"revoked",mapping};
  },
  async verifyMapping(id:string,expectedVersion:number,proof:BookingMappingEvidence){
   if(!mappingId(id)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail("BOOKING_OPERATION_BRIDGE_INVALID",400);
   const v=await request({operation:"mapping-verify",mappingId:id,expectedVersion,proof:parseBookingMappingEvidence(proof)});
   if(!exact(v,"accepted mappingId mappingRevision version")||v.accepted!==true||v.mappingId!==id||v.version!==expectedVersion+1||!Number.isSafeInteger(v.mappingRevision)||Number(v.mappingRevision)<1)fail();
   return v;
  },
  async pull(id:string){
   if(!bookingOperationBridgeId(id))fail("BOOKING_OPERATION_BRIDGE_INVALID",400);
   const v=await request({operation:"pull",operationId:id});
   if(exact(v,"retryAfterMs state")&&v.state==="busy"&&typeof v.retryAfterMs==="number"&&Number.isFinite(v.retryAfterMs)&&v.retryAfterMs>0&&v.retryAfterMs<=30000)return {state:"busy" as const,retryAfterMs:v.retryAfterMs};
   if(exact(v,"operation state")&&v.state==="complete")return {state:"complete" as const,operation:projection(v.operation,id)};
   if(!exact(v,"claim state")||v.state!=="claimed")fail();
   const claim=parseBookingOperationClaim(v.claim);
   if(claim.operationId!==id||claim.requestSha256!==await sha256Hex(JSON.stringify(claim.request)))fail();
   return {state:"claimed" as const,claim};
  },
  async confirm(input:{claim:BookingOperationClaim;receipt:NativeBookingOperationReceipt;observation:NativeBookingObservation}){
   const claim=parseBookingOperationClaim(input.claim),receipt=parseNativeBookingOperationReceipt(input.receipt,claim.request,claim.requestSha256),observation=parseBookingOperationObservation(input.observation);
   const v=await request({operation:"confirm",claim,receipt,observation});
   if(!exact(v,"accepted operation replayed")||v.accepted!==true||typeof v.replayed!=="boolean")fail();
   return {accepted:true as const,replayed:v.replayed,operation:projection(v.operation,claim.operationId)};
  }
 };
}
