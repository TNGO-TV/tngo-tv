import {CommerceError} from "../domain/commerce-policy";
import {bookingMappingCanonical} from "../domain/booking-mappings";
import {bookingOperationBridgeId,parseBookingOperationClaim,parseBookingOperationObservation,type BookingOperationClaim} from "../domain/booking-operation-bridge";
import {parseNativeBookingOperationReceipt,type NativeBookingOperationReceipt} from "../domain/booking-operations";
import {createBookingOperationBridgeClient} from "./booking-operation-bridge-client";
import {createOdooBookingMappingVerifier} from "./odoo-booking-mapping-verifier";
import {createOdooOnlineBookingExecutor} from "./odoo-online-booking-executor";
import {createOdooAppointmentReader,type NativeBookingObservation} from "./odoo-appointment-reader";
import {sha256Hex} from "./crypto";
type Store={transaction<T>(fn:(tx:{read():Promise<unknown>;write(value:unknown):Promise<void>})=>Promise<T>):Promise<T>};
type Transport=Parameters<typeof createOdooOnlineBookingExecutor>[0];
type Pending={claim:BookingOperationClaim;receipt:NativeBookingOperationReceipt;observation:NativeBookingObservation};
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys;
function fail(code:string):never{throw new CommerceError(code,409);}
/** One explicit protected operation. Reuses native fixed actions and existing private journal; no daemon/schedule/listener is started. */
export function createBookingOperationVpsBridge(options:{origin:string;client:ReturnType<typeof createBookingOperationBridgeClient>;journal:Store;
 getApiKey:Transport["getApiKey"];nativeFetch?:typeof fetch;reservation?:Transport["reservation"];cancellation?:Transport["cancellation"];now?:()=>number}){
 if(typeof window!=="undefined"||!["https://tngo.tv","https://tngotv.com"].includes(options.origin))fail("BOOKING_OPERATION_BRIDGE_CONFIGURATION_INVALID");
 const transport={getApiKey:options.getApiKey,fetch:options.nativeFetch,reservation:options.reservation,cancellation:options.cancellation};
 const verifier=createOdooBookingMappingVerifier({...transport,now:options.now});
 return {async run(operationId:string,mappingId:string){
  if(!bookingOperationBridgeId(operationId)||!/^booking_mapping_[a-f0-9]{64}$/.test(mappingId))fail("BOOKING_OPERATION_BRIDGE_INVALID");
  const result=await options.journal.transaction(async tx=>{
   try{
    const saved=await tx.read(),state=saved??{schemaVersion:1,origin:options.origin,operationId,mappingId,pending:null};
    if(!exact(state,"mappingId operationId origin pending schemaVersion")||state.schemaVersion!==1||state.origin!==options.origin||state.operationId!==operationId||state.mappingId!==mappingId)fail("BOOKING_OPERATION_JOURNAL_INVALID");
    const selected=await options.client.readMapping(mappingId);
    if(selected.status==="revoked")fail("BOOKING_AUTHORITY_CHANGED");
    const proof=await verifier.verify(selected.mapping);
    await options.client.verifyMapping(mappingId,selected.version,proof);
    let pending:Pending;
    if(state.pending!==null){
     if(!exact(state.pending,"claim observation receipt"))fail("BOOKING_OPERATION_JOURNAL_INVALID");
     const claim=parseBookingOperationClaim(state.pending.claim);
     pending={claim,receipt:parseNativeBookingOperationReceipt(state.pending.receipt,claim.request,claim.requestSha256),observation:parseBookingOperationObservation(state.pending.observation)};
     if(claim.operationId!==operationId||claim.requestSha256!==await sha256Hex(JSON.stringify(claim.request))||bookingMappingCanonical(claim.request.mapping)!==bookingMappingCanonical(selected.mapping))fail("BOOKING_OPERATION_JOURNAL_CONFLICT");
    }else{
     const pulled=await options.client.pull(operationId);
     if(pulled.state!=="claimed")return {value:{ok:true,state:pulled.state}};
     const claim=pulled.claim,request=claim.request;
     if(bookingMappingCanonical(request.mapping)!==bookingMappingCanonical(selected.mapping))fail("BOOKING_AUTHORITY_CHANGED");
     const current=async(account:string,channel:string)=>{
      const fresh=await options.client.readMapping(mappingId);
      if(fresh.status!=="verified"||account!==request.accountUserId||channel!==request.mapping.instructorChannelId||bookingMappingCanonical(fresh.mapping)!==bookingMappingCanonical(request.mapping))fail("BOOKING_AUTHORITY_CHANGED");
      return fresh.mapping;
     };
     const executor=createOdooOnlineBookingExecutor({...transport,mappings:{get:current},now:options.now});
     // Every claimed attempt starts with exact native lookup; only the pinned idempotent action can recover a missing receipt.
     let receipt=await executor.native.lookup(request,claim.requestSha256);
     if(!receipt)receipt=await executor.native.recoverClaimed!(request,claim.requestSha256);
     const reader=createOdooAppointmentReader({read:executor.read,now:options.now,mappings:{get:async eventId=>{
      if(eventId!==receipt!.nativeEventId)fail("BOOKING_OBSERVATION_INVALID");
      return {...await current(request.accountUserId,request.mapping.instructorChannelId),eventId};
     }}});
     const observation=await reader.get(receipt.nativeEventId);if(!observation)fail("BOOKING_OBSERVATION_INVALID");
     await current(request.accountUserId,request.mapping.instructorChannelId);
     pending={claim,receipt,observation};
     await tx.write({...state,pending});
    }
    if(state.pending!==null){
     const request=pending.claim.request;
     const current=async(account:string,channel:string)=>{
      const fresh=await options.client.readMapping(mappingId);
      if(fresh.status!=="verified"||account!==request.accountUserId||channel!==request.mapping.instructorChannelId||bookingMappingCanonical(fresh.mapping)!==bookingMappingCanonical(request.mapping))fail("BOOKING_AUTHORITY_CHANGED");
      return fresh.mapping;
     };
     const executor=createOdooOnlineBookingExecutor({...transport,mappings:{get:current},now:options.now});
     const reader=createOdooAppointmentReader({read:executor.read,now:options.now,mappings:{get:async eventId=>{
      if(eventId!==pending.receipt.nativeEventId)fail("BOOKING_OBSERVATION_INVALID");
      return {...await current(request.accountUserId,request.mapping.instructorChannelId),eventId};
     }}});
     const fresh=await reader.get(pending.receipt.nativeEventId);if(!fresh)fail("BOOKING_OBSERVATION_INVALID");
     pending={...pending,observation:fresh};await tx.write({...state,pending});
    }
    const receipt=await options.client.confirm(pending);
    await tx.write({...state,pending:null});
    return {value:{ok:true,state:"confirmed",bookingStatus:receipt.operation.bookingStatus,replayed:receipt.replayed}};
   }catch(error){return {error};}
  });
  if("error"in result)throw result.error;return result.value;
 }};
}
