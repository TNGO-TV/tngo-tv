import {FRESH_BOOKING_COPY} from "./odoo-booking-fresh-copy-profile";
import {PRIVATE_COPY_RESERVATION_SHA256} from "./odoo-booking-private-copy-profile";
import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOfferingMapping,parseBookingOperationRequest,parseNativeBookingOperationReceipt,type BookingOperationRequest} from "../domain/booking-operations";
import {sha256Hex} from "./crypto";
import type {NativeBookingExecutor} from "./instructor-booking-operations";
import type {NativeBookingObservation} from "./odoo-appointment-reader";
import type {AppointmentOfferingMapping} from "./odoo-appointment-availability";
import type {OnlineBookingCancellationDescriptor} from "./odoo-online-booking-cancellation";
export const ONLINE_BOOKING_RESERVATION_SOURCE_SHA256="ad29ce59b7cca5edf2ce08747febdfeacc89682b2e55f9fa499ee183a30a7b2d";
export type OnlineBookingReservationRpc=(model:"ir.model.data"|"ir.actions.server"|"ir.model"|"calendar.event",method:"read"|"search_read"|"run",args:Record<string,unknown>)=>Promise<unknown>;
type Row=Record<string,unknown>;
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const keys=(v:Row)=>Object.keys(v).sort().join(" ");
const stable=(v:unknown):string=>JSON.stringify(v,(_key,item)=>object(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
const ref=(v:unknown)=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
const CONTEXT={allowed_company_ids:[1],website_id:1,active_test:false,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true,mail_notify_force_send:false,calendar_no_mail:true};
function fail(code:string):never{throw new CommerceError(code,409);}
/** Exact server-owned reservation request/action. This does not make a generic
 * calendar create available or assume installed Online/Enterprise acceptance. */
type ActionOptions={
 rpc:OnlineBookingReservationRpc;descriptor:OnlineBookingCancellationDescriptor;
 mappings:{get(accountUserId:string,instructorChannelId:string):Promise<AppointmentOfferingMapping|null>};
 source(request:BookingOperationRequest,eventId:number):Promise<NativeBookingObservation|null>;
};
export function createOdooOnlineBookingReservation(options:ActionOptions){return createAction(options,ONLINE_BOOKING_RESERVATION_SOURCE_SHA256);}
export function createOdooPrivateCopyBookingReservation(options:ActionOptions,freshCopy=false){return createAction(options,freshCopy?FRESH_BOOKING_COPY.reservationSha256:PRIVATE_COPY_RESERVATION_SHA256,freshCopy?FRESH_BOOKING_COPY.module:"tngo_booking_operations_online",freshCopy);}
function createAction(options:ActionOptions,sourceSha256:string,actionModule="tngo_booking_operations_online",freshCopy=false):NativeBookingExecutor & {readonly supportedKinds:readonly ["reserve"]}{
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const {rpc}=options,value=options.descriptor;
 if(!object(value)||keys(value)!=="actionId administratorGroupId modelId"||!Object.values(value).every(positive)
  ||typeof rpc!=="function"||typeof options.mappings?.get!=="function"||typeof options.source!=="function")fail("NATIVE_BOOKING_ACTION_NOT_CONFIGURED");
 const fixed=Object.freeze({...value});
 async function authority(request:BookingOperationRequest){
  const raw=await options.mappings.get(request.accountUserId,request.mapping.instructorChannelId);
  if(!raw||stable(parseBookingOfferingMapping(raw))!==stable(request.mapping))fail("BOOKING_AUTHORITY_CHANGED");
 }
 async function capture(input:BookingOperationRequest,sha:string){
  if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
  const r=parseBookingOperationRequest(input);
  if(r.kind!=="reserve"||!/^[a-f0-9]{64}$/.test(sha)||await sha256Hex(JSON.stringify(r))!==sha)fail("NATIVE_BOOKING_REQUEST_INVALID");
  await authority(r);return r;
 }
 async function one(model:Parameters<OnlineBookingReservationRpc>[0],id:number,fields:string[]){
  const rows=await rpc(model,"read",{ids:[id],fields,context:structuredClone(CONTEXT)});
  if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].id!==id||fields.some(k=>!Object.hasOwn(rows[0],k)))fail("NATIVE_BOOKING_RESPONSE_INVALID");
  return rows[0] as Row;
 }
 async function xmlid(module:string,name:string,model:string,id:number){
  const rows=await rpc("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name],["model","=",model]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(CONTEXT)});
  if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].res_id!==id||rows[0].model!==model)fail("NATIVE_BOOKING_ACTION_CHANGED");
 }
 async function evidence(){
  await xmlid(actionModule,"reserve_test_booking","ir.actions.server",fixed.actionId);
  await xmlid("base","group_system","res.groups",fixed.administratorGroupId);
  await xmlid("appointment","model_appointment_type","ir.model",fixed.modelId);
  const action=await one("ir.actions.server",fixed.actionId,["model_id","state","group_ids","code","website_published","binding_model_id","write_date"]);
  const model=await one("ir.model",fixed.modelId,["model"]);
  if(ref(action.model_id)!==fixed.modelId||model.model!=="appointment.type"||action.state!=="code"||stable(action.group_ids)!==stable([fixed.administratorGroupId])
   ||action.website_published!==false||action.binding_model_id!==false||typeof action.write_date!=="string"||typeof action.code!=="string"
   ||await sha256Hex(action.code.trim())!==sourceSha256)fail("NATIVE_BOOKING_ACTION_CHANGED");
  return stable(action);
 }
 async function rows(request:BookingOperationRequest){
  const result=await rpc("calendar.event","search_read",{domain:[["x_tngo_booking_request_key","=",request.operationKey]],
   fields:["id","x_tngo_booking_test","x_tngo_booking_request_key","x_tngo_booking_reservation","write_date"],limit:2,order:"id asc",context:structuredClone(CONTEXT)});
  if(!Array.isArray(result)||result.length>1||result.some(row=>!object(row)||!positive(row.id)||row.x_tngo_booking_test!==true
   ||row.x_tngo_booking_request_key!==request.operationKey||typeof row.write_date!=="string"))fail("NATIVE_BOOKING_RECEIPT_CONFLICT");
  return result as Row[];
 }
 function current(value:NativeBookingObservation|null,request:BookingOperationRequest,eventId:number){
  const m=request.mapping;
  if(!value||value.schemaVersion!==1||value.organizationId!=="org_tngo"||value.companyId!==1||value.websiteId!==1
   ||value.nativeEventId!==eventId||value.nativeTypeId!==m.appointmentTypeId||value.nativePartnerId!==m.customerPartnerId
   ||value.customerAccountUserId!==request.accountUserId||value.instructorChannelId!==m.instructorChannelId||value.mappingRevision!==m.mappingRevision
   ||value.assignmentId!==m.assignmentId||value.scheduleBasedOn!==m.scheduleBasedOn||value.startsAt!==request.startsAt||value.endsAt!==request.endsAt
   ||!["request","booked"].includes(value.status))fail("NATIVE_BOOKING_SCOPE_CHANGED");
  return value;
 }
 async function receipt(request:BookingOperationRequest,sha:string){
  const found=await rows(request);
  if(!found.length){await authority(request);return null;}
  const row=found[0],stored=row.x_tngo_booking_reservation;
  if(!object(stored)||keys(stored)!=="request requestSha256 result"||stored.requestSha256!==sha
   ||stable(parseBookingOperationRequest(stored.request))!==stable(request))fail("NATIVE_BOOKING_RECEIPT_CONFLICT");
  const parsed=parseNativeBookingOperationReceipt(stored.result,request,sha);
  if(parsed.nativeEventId!==row.id)fail("NATIVE_BOOKING_RECEIPT_CONFLICT");
  const before=current(await options.source(request,parsed.nativeEventId),request,parsed.nativeEventId);
  const fresh=await rows(request),after=current(await options.source(request,parsed.nativeEventId),request,parsed.nativeEventId);
  if(stable(fresh)!==stable(found)||before.sourceSha256!==after.sourceSha256||before.sourceUpdatedAt!==after.sourceUpdatedAt)fail("NATIVE_BOOKING_SOURCE_CHANGED");
  await authority(request);return parsed;
 }
 return {
  supportedKinds:["reserve"],
  async lookup(input,sha){
   const request=await capture(input,sha),proof=await evidence(),found=await receipt(request,sha);
   if(await evidence()!==proof)fail("NATIVE_BOOKING_ACTION_CHANGED");
   return found;
  },
  async execute(input,sha){
   const request=await capture(input,sha),proof=await evidence(),previous=await receipt(request,sha);
   if(previous){if(await evidence()!==proof)fail("NATIVE_BOOKING_ACTION_CHANGED");return previous;}
   await authority(request);if(await evidence()!==proof)fail("NATIVE_BOOKING_ACTION_CHANGED");
   const result=await rpc("ir.actions.server","run",{ids:[fixed.actionId],context:{...structuredClone(CONTEXT),active_test:freshCopy,
    active_model:"appointment.type",active_id:request.mapping.appointmentTypeId,active_ids:[request.mapping.appointmentTypeId],
    tngo_booking:{request,requestSha256:sha}}});
   const parsed=parseNativeBookingOperationReceipt(result,request,sha),saved=await receipt(request,sha);
   if(!saved||stable(saved)!==stable(parsed))fail("NATIVE_BOOKING_RECEIPT_MISSING");
   if(await evidence()!==proof)fail("NATIVE_BOOKING_ACTION_CHANGED");
   return saved;
  }
 };
}
