import {FRESH_BOOKING_COPY} from "./odoo-booking-fresh-copy-profile";
import {PRIVATE_COPY_CANCELLATION_SHA256} from "./odoo-booking-private-copy-profile";
import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOperationRequest,parseNativeBookingOperationReceipt,type BookingOperationRequest,type NativeBookingOperationReceipt} from "../domain/booking-operations";
import {sha256Hex} from "./crypto";
import type {NativeBookingObservation} from "./odoo-appointment-reader";
import type {NativeBookingExecutor} from "./instructor-booking-operations";
export const ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256="3a7689f77b7dba334c74d787fa3fe832f011184ec8ce204ce52e55df75b2c91d";
export type OnlineBookingCancellationDescriptor={actionId:number;modelId:number;administratorGroupId:number};
export type OnlineBookingCancellationRpc=(model:"ir.model.data"|"ir.actions.server"|"ir.model"|"calendar.event",method:"read"|"search_read"|"run",args:Record<string,unknown>)=>Promise<unknown>;
type Row=Record<string,unknown>;
const object=(value:unknown):value is Row=>!!value&&typeof value==="object"&&!Array.isArray(value);
const positive=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>0;
const keys=(value:Row)=>Object.keys(value).sort().join(" ");
const stable=(value:unknown):string=>JSON.stringify(value,(_key,item)=>object(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
const ref=(value:unknown)=>positive(value)?value:Array.isArray(value)&&positive(value[0])?value[0]:null;
const CONTEXT={allowed_company_ids:[1],website_id:1,active_test:false,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true,mail_notify_force_send:false,calendar_no_mail:true};
function fail(code:string):never{throw new CommerceError(code,409);}
function descriptor(value:OnlineBookingCancellationDescriptor){
 if(!object(value)||keys(value)!=="actionId administratorGroupId modelId"||!Object.values(value).every(positive))fail("NATIVE_BOOKING_ACTION_NOT_CONFIGURED");
 return Object.freeze({...value});
}
/** Installed, owner-configured XML action only. No generic action runner, credential
 * loader, event mapping creation, automatic reservation, or SaaS activation. */
type ActionOptions={
 rpc:OnlineBookingCancellationRpc;descriptor:OnlineBookingCancellationDescriptor;
 source:{get(eventId:number):Promise<NativeBookingObservation|null>};
};
export function createOdooOnlineBookingCancellation(options:ActionOptions){return createAction(options,ONLINE_BOOKING_CANCELLATION_SOURCE_SHA256);}
export function createOdooPrivateCopyBookingCancellation(options:ActionOptions,freshCopy=false){return createAction(options,freshCopy?FRESH_BOOKING_COPY.cancellationSha256:PRIVATE_COPY_CANCELLATION_SHA256,freshCopy?FRESH_BOOKING_COPY.module:"tngo_booking_operations_online");}
function createAction(options:ActionOptions,sourceSha256:string,actionModule="tngo_booking_operations_online"):NativeBookingExecutor & {readonly supportedKinds:readonly ["cancel"]}{
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const fixed=descriptor(options.descriptor),{rpc,source}=options;
 if(typeof rpc!=="function"||typeof source?.get!=="function")fail("NATIVE_BOOKING_ACTION_NOT_CONFIGURED");
 async function capture(input:BookingOperationRequest,sha:string){
  if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
  const request=parseBookingOperationRequest(input);
  if(request.kind!=="cancel"||!/^([a-f0-9]{64})$/.test(sha)||await sha256Hex(JSON.stringify(request))!==sha)fail("NATIVE_BOOKING_REQUEST_INVALID");
  return request;
 }
 async function read(model:Parameters<OnlineBookingCancellationRpc>[0],id:number,fields:string[]){
  const result=await rpc(model,"read",{ids:[id],fields,context:structuredClone(CONTEXT)});
  if(!Array.isArray(result)||result.length!==1||!object(result[0])||result[0].id!==id||fields.some(field=>!Object.hasOwn(result[0],field)))fail("NATIVE_BOOKING_RESPONSE_INVALID");
  return result[0] as Row;
 }
 async function external(module:string,name:string,model:string,id:number){
  const result=await rpc("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name],["model","=",model]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(CONTEXT)});
  if(!Array.isArray(result)||result.length!==1||!object(result[0])||result[0].res_id!==id||result[0].model!==model)fail("NATIVE_BOOKING_ACTION_CHANGED");
 }
 async function evidence(){
  await external(actionModule,"cancel_test_booking","ir.actions.server",fixed.actionId);
  await external("base","group_system","res.groups",fixed.administratorGroupId);
  await external("calendar","model_calendar_event","ir.model",fixed.modelId);
  const action=await read("ir.actions.server",fixed.actionId,["model_id","state","group_ids","code","website_published","binding_model_id","write_date"]);
  const model=await read("ir.model",fixed.modelId,["model"]);
  if(ref(action.model_id)!==fixed.modelId||model.model!=="calendar.event"||action.state!=="code"
   ||JSON.stringify(action.group_ids)!==JSON.stringify([fixed.administratorGroupId])||action.website_published!==false||action.binding_model_id!==false
   ||typeof action.write_date!=="string"||typeof action.code!=="string"||await sha256Hex(action.code.trim())!==sourceSha256)fail("NATIVE_BOOKING_ACTION_CHANGED");
  return JSON.stringify(action);
 }
 async function current(request:BookingOperationRequest){
  const result=await source.get(request.nativeEventId!),m=request.mapping;
  if(!result||result.organizationId!=="org_tngo"||result.companyId!==1||result.websiteId!==1
   ||result.nativeEventId!==request.nativeEventId||result.nativeTypeId!==m.appointmentTypeId||result.nativePartnerId!==m.customerPartnerId
   ||result.customerAccountUserId!==request.accountUserId||result.instructorChannelId!==m.instructorChannelId
   ||result.assignmentId!==m.assignmentId||result.scheduleBasedOn!==m.scheduleBasedOn||result.mappingRevision!==m.mappingRevision
   ||result.startsAt!==request.startsAt||result.endsAt!==request.endsAt||!["request","booked","cancelled"].includes(result.status))fail("NATIVE_BOOKING_SCOPE_CHANGED");
  return result;
 }
 async function marker(request:BookingOperationRequest){
  const result=await read("calendar.event",request.nativeEventId!,["x_tngo_booking_test","x_tngo_booking_cancellation","write_date"]);
  if(result.x_tngo_booking_test!==true||typeof result.write_date!=="string")fail("NATIVE_BOOKING_SCOPE_CHANGED");
  return result;
 }
 async function receipt(request:BookingOperationRequest,sha:string):Promise<NativeBookingOperationReceipt|null>{
  const before=await current(request),row=await marker(request),value=row.x_tngo_booking_cancellation;
  let result:NativeBookingOperationReceipt|null=null;
  if(value!==false&&value!==null){
   if(!object(value)||keys(value)!=="request requestSha256 result"||value.requestSha256!==sha
    ||stable(parseBookingOperationRequest(value.request))!==stable(request))fail("NATIVE_BOOKING_RECEIPT_CONFLICT");
   result=parseNativeBookingOperationReceipt(value.result,request,sha);
   if(before.status!=="cancelled")fail("NATIVE_BOOKING_RECEIPT_CONFLICT");
  }
  const after=await current(request),fresh=await marker(request);
  // observedAt is the read timestamp, not native evidence; compare its source fingerprint.
  if(before.sourceSha256!==after.sourceSha256||before.sourceUpdatedAt!==after.sourceUpdatedAt||JSON.stringify(row)!==JSON.stringify(fresh))fail("NATIVE_BOOKING_SOURCE_CHANGED");
  return result;
 }
 return {
  supportedKinds:["cancel"],
  async lookup(input,sha){
   const request=await capture(input,sha),proof=await evidence(),found=await receipt(request,sha);
   if(await evidence()!==proof)fail("NATIVE_BOOKING_ACTION_CHANGED");
   return found;
  },
  async execute(input,sha){
   const request=await capture(input,sha),proof=await evidence();
   const previous=await receipt(request,sha);
   if(previous){if(await evidence()!==proof)fail("NATIVE_BOOKING_ACTION_CHANGED");return previous;}
   const before=await current(request);
   if(before.sourceSha256!==request.nativeSourceSha256||before.sourceUpdatedAt!==request.nativeRevision)fail("NATIVE_BOOKING_SOURCE_CHANGED");
   if(await evidence()!==proof)fail("NATIVE_BOOKING_ACTION_CHANGED");
   const result=await rpc("ir.actions.server","run",{ids:[fixed.actionId],context:{...structuredClone(CONTEXT),
    active_model:"calendar.event",active_id:request.nativeEventId,active_ids:[request.nativeEventId],tngo_booking:{request,requestSha256:sha}}});
   const parsed=parseNativeBookingOperationReceipt(result,request,sha);
   // A success-shaped method reply alone never proves the native transaction's receipt.
   const stored=await receipt(request,sha);
   if(!stored||stable(stored)!==stable(parsed))fail("NATIVE_BOOKING_RECEIPT_MISSING");
   if(await evidence()!==proof)fail("NATIVE_BOOKING_ACTION_CHANGED");
   return stored;
  }
 };
}
