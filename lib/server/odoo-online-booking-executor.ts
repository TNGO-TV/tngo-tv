import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOfferingMapping,parseBookingOperationRequest,type BookingOperationRequest} from "../domain/booking-operations";
import {createOdooBookingJson2} from "./odoo-booking-json2";
import {createOdooOnlineBookingCancellation} from "./odoo-online-booking-cancellation";
import {createOdooOnlineBookingReservation} from "./odoo-online-booking-reservation";
import {createOdooAppointmentReader} from "./odoo-appointment-reader";
import type {AppointmentOfferingMapping} from "./odoo-appointment-availability";
import type {NativeBookingExecutor} from "./instructor-booking-operations";
type TransportOptions=Parameters<typeof createOdooBookingJson2>[0];
type Mappings={get(accountUserId:string,instructorChannelId:string):Promise<AppointmentOfferingMapping|null>};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const stable=(v:unknown):string=>JSON.stringify(v,(_k,item)=>object(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
/** Composes the fixed Online actions with the existing native observer. The server
 * supplies protected credentials/mappings/descriptors; public inputs cannot do so.
 * Configuration is not a claim of installed Enterprise execution acceptance. */
export function createOdooOnlineBookingExecutor(options:TransportOptions&{mappings:Mappings;now?:()=>number}){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!options||typeof options.mappings?.get!=="function"||options.now!==undefined&&typeof options.now!=="function"
  ||Object.keys(options).some(k=>!["getApiKey","fetch","timeoutMs","cancellation","reservation","mappings","now"].includes(k)))
  throw new CommerceError("NATIVE_BOOKING_ACTION_NOT_CONFIGURED",503);
 const {mappings,now,...transportOptions}=options;
 const currentMapping=mappings.get.bind(mappings);
 const fixed={reservation:transportOptions.reservation===undefined?undefined:structuredClone(transportOptions.reservation),
  cancellation:transportOptions.cancellation===undefined?undefined:structuredClone(transportOptions.cancellation)};
 const transport=createOdooBookingJson2({...transportOptions,...fixed});
 const supportedKinds=Object.freeze([...(fixed.reservation?["reserve" as const]:[]),...(fixed.cancellation?["cancel" as const]:[])]);
 async function authority(request:BookingOperationRequest){
  const value=await currentMapping(request.accountUserId,request.mapping.instructorChannelId);
  if(!value||stable(parseBookingOfferingMapping(value))!==stable(request.mapping))throw new CommerceError("BOOKING_AUTHORITY_CHANGED",409);
 }
 function source(request:BookingOperationRequest,eventId:number){
  return createOdooAppointmentReader({read:transport.read,now,mappings:{get:async id=>{
   if(id!==eventId)throw new CommerceError("NATIVE_BOOKING_SCOPE_CHANGED",409);
   await authority(request);return {...request.mapping,eventId};
  }}}).get(eventId);
 }
 async function dispatch(method:"lookup"|"execute",input:BookingOperationRequest,sha:string){
  const request=parseBookingOperationRequest(input);
  if(!supportedKinds.includes(request.kind))throw new CommerceError("NATIVE_BOOKING_KIND_NOT_CONFIGURED",503);
  await authority(request);
  const executor=request.kind==="reserve"
   ?createOdooOnlineBookingReservation({rpc:transport.rpc,descriptor:fixed.reservation!,mappings:{get:currentMapping},source})
   :createOdooOnlineBookingCancellation({rpc:transport.rpc,descriptor:fixed.cancellation!,source:{get:id=>source(request,id)}});
  const result=await executor[method](request,sha);
  await authority(request);
  return result;
 }
 async function execute(request:BookingOperationRequest,sha:string){
  const result=await dispatch("execute",request,sha);
  if(!result)throw new CommerceError("NATIVE_BOOKING_RECEIPT_MISSING",503);
  return result;
 }
 const native:NativeBookingExecutor=Object.freeze({supportedKinds,
  lookup:(request:BookingOperationRequest,sha:string)=>dispatch("lookup",request,sha),
  execute,
  // This is not generic retry permission: dispatch pins the installed action bytes
  // and exact request, and the native action locks/replays its immutable operation.
  recoverClaimed:execute});
 return Object.freeze({native,read:transport.read});
}
