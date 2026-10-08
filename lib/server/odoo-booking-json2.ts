import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOperationRequest,parseNativeBookingOperationReceipt} from "../domain/booking-operations";
import {sha256Hex} from "./crypto";
import type {AppointmentReader} from "./odoo-appointment-reader";
import type {OnlineBookingCancellationDescriptor,OnlineBookingCancellationRpc} from "./odoo-online-booking-cancellation";
import type {OnlineBookingReservationRpc} from "./odoo-online-booking-reservation";
type Row=Record<string,unknown>;
type Rpc=(model:string,method:string,args:Record<string,unknown>)=>Promise<unknown>;
const ORIGIN="https://tngo-tv.odoo.com";
const READ_CONTEXT={allowed_company_ids:[1],website_id:1,active_test:false};
const ACTION_CONTEXT={...READ_CONTEXT,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true,mail_notify_force_send:false,calendar_no_mail:true};
const FIELDS:Record<string,readonly string[]>={
 "website":["id","company_id"],
 "appointment.type":["id","active","website_id","website_published","schedule_based_on","staff_user_ids","resource_ids","manage_capacity","has_payment_step","write_date","question_ids","max_bookings","appointment_duration","min_schedule_hours","max_schedule_days"],
 "res.users":["id","active","company_id"],
 "appointment.resource":["id","active","company_id","capacity","shareable"],
 "res.partner":["id","active","company_id"],
 "calendar.event":["id","active","appointment_type_id","appointment_booker_id","appointment_status","start","stop","booking_line_ids","write_date",
  "x_tngo_booking_test","x_tngo_booking_request_key","x_tngo_booking_reservation","x_tngo_booking_cancellation"],
 "appointment.booking.line":["id","calendar_event_id","appointment_type_id","appointment_user_id","appointment_resource_id","capacity_reserved"],
 "ir.actions.server":["id","model_id","state","group_ids","code","website_published","binding_model_id","write_date"],
 "ir.model":["id","model"],
 "ir.model.data":["id","res_id","model"],
};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string)=>object(v)&&Object.keys(v).sort().join(" ")===keys;
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ids=(v:unknown,max=100):v is number[]=>Array.isArray(v)&&v.length>0&&v.length<=max&&v.every(positive)&&new Set(v).size===v.length;
const stable=(v:unknown):string=>JSON.stringify(v,(_key,item)=>object(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
function deny():never{throw new CommerceError("ODOO_BOOKING_OPERATION_NOT_ALLOWED",400);}
function descriptor(v:unknown):Readonly<OnlineBookingCancellationDescriptor>{
 if(!exact(v,"actionId administratorGroupId modelId")||!Object.values(v as Row).every(positive))deny();
 return Object.freeze({...v as OnlineBookingCancellationDescriptor});
}
/** One closed booking transport. No generic ORM create/write, arbitrary native action,
 * configurable host, secret discovery, implicit retry or live activation. */
export function createOdooBookingJson2(options:{
 getApiKey:()=>Promise<string>;fetch?:typeof fetch;timeoutMs?:number;
 cancellation?:OnlineBookingCancellationDescriptor;reservation?:OnlineBookingCancellationDescriptor;
}):{rpc:OnlineBookingCancellationRpc&OnlineBookingReservationRpc;read:AppointmentReader}{
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!options||typeof options.getApiKey!=="function"||Object.keys(options).some(k=>!["getApiKey","fetch","timeoutMs","cancellation","reservation"].includes(k))
  ||options.fetch!==undefined&&typeof options.fetch!=="function"||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))deny();
 const fixed={cancellation:options.cancellation===undefined?undefined:descriptor(options.cancellation),reservation:options.reservation===undefined?undefined:descriptor(options.reservation)};
 if(fixed.cancellation&&fixed.reservation&&(fixed.cancellation.actionId===fixed.reservation.actionId||fixed.cancellation.modelId===fixed.reservation.modelId
  ||fixed.cancellation.administratorGroupId!==fixed.reservation.administratorGroupId))deny();
 const descriptors=Object.values(fixed).filter((v):v is Readonly<OnlineBookingCancellationDescriptor>=>!!v);
 const send=options.fetch??fetch,getKey=options.getApiKey,timeout=options.timeoutMs??8000;
 async function validate(model:string,method:string,args:Row){
  if(!Object.hasOwn(FIELDS,model)||!object(args)||!object(args.context))deny();
  const captured=structuredClone(args),context=captured.context as Row;
  if(method==="run"){
   if(model!=="ir.actions.server"||!exact(captured,"context ids")||!ids(captured.ids,1)
    ||!exact(context,"active_id active_ids active_model active_test allowed_company_ids calendar_no_mail mail_create_nolog mail_create_nosubscribe mail_notify_force_send tngo_booking tracking_disable website_id")
    ||!exact(context.tngo_booking,"request requestSha256"))deny();
   const payload=context.tngo_booking as Row,request=parseBookingOperationRequest(payload.request);
   if(typeof payload.requestSha256!=="string"||!/^[a-f0-9]{64}$/.test(payload.requestSha256)||await sha256Hex(JSON.stringify(request))!==payload.requestSha256)deny();
   const selected=request.kind==="cancel"?fixed.cancellation:fixed.reservation;
   const modelName=request.kind==="cancel"?"calendar.event":"appointment.type";
   const activeId=request.kind==="cancel"?request.nativeEventId:request.mapping.appointmentTypeId;
   const base=Object.fromEntries(Object.entries(context).filter(([k])=>!["active_id","active_ids","active_model","tngo_booking"].includes(k)));
   if(!selected||captured.ids[0]!==selected.actionId||context.active_model!==modelName||context.active_id!==activeId
    ||stable(context.active_ids)!==stable([activeId])||stable(base)!==stable(ACTION_CONTEXT)||JSON.stringify(payload).length>16000)deny();
   return captured;
  }
  if(!["read","search_read"].includes(method)||![stable(READ_CONTEXT),stable(ACTION_CONTEXT)].includes(stable(context)))deny();
  if(!exact(captured,method==="read"?"context fields ids":"context domain fields limit order"))deny();
  const fields=captured.fields;
  if(!Array.isArray(fields)||fields.length<1||fields.length>24||new Set(fields).size!==fields.length||fields.some(k=>typeof k!=="string"||!FIELDS[model].includes(k)))deny();
  if(method==="read"){
   if(!ids(captured.ids))deny();
   const selectedIds=captured.ids;
   if(model==="ir.actions.server"&&(selectedIds.length!==1||!descriptors.some(d=>d.actionId===selectedIds[0])))deny();
   if(model==="ir.model"&&(selectedIds.length!==1||!descriptors.some(d=>d.modelId===selectedIds[0])))deny();
   if(model==="ir.model.data")deny();
   if(fields.some(k=>(k as string).startsWith("x_tngo_booking_"))&&!descriptors.length)deny();
  }else{
   if(captured.limit!==2||captured.order!=="id asc")deny();
   if(model==="calendar.event"){
    const domain=captured.domain;
    if(!fixed.reservation||!Array.isArray(domain)||domain.length!==1||!Array.isArray(domain[0])||domain[0].length!==3
     ||domain[0][0]!=="x_tngo_booking_request_key"||domain[0][1]!=="="||typeof domain[0][2]!=="string"
     ||!/^tngo:booking:operation:[a-f0-9]{64}$/.test(domain[0][2]))deny();
   }else if(model==="ir.model.data"){
    const allowed=[
     ...(fixed.reservation?[["tngo_booking_operations_online","reserve_test_booking","ir.actions.server"],["appointment","model_appointment_type","ir.model"]]:[]),
     ...(fixed.cancellation?[["tngo_booking_operations_online","cancel_test_booking","ir.actions.server"],["calendar","model_calendar_event","ir.model"]]:[]),
     ...(descriptors.length?[["base","group_system","res.groups"]]:[])
    ];
    if(!allowed.some(([moduleName,name,target])=>stable(captured.domain)===stable([["module","=",moduleName],["name","=",name],["model","=",target]])))deny();
   }else deny();
  }
  return captured;
 }
 const rpc:Rpc=async(model,method,args)=>{
  if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
  const body=await validate(model,method,args),endpoint=ORIGIN+"/json/2/"+model+"/"+method;
  let key:string;try{key=await getKey();}catch{throw new CommerceError("ODOO_BOOKING_CREDENTIAL_UNAVAILABLE",503);}
  if(typeof key!=="string"||!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key))throw new CommerceError("ODOO_BOOKING_CREDENTIAL_UNAVAILABLE",503);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout),maximum=262144;
  try{
   const response=await send(endpoint,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},
    body:JSON.stringify(body),redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal});
   if(response.redirected||response.url&&response.url!==endpoint||response.status!==200){
    await response.body?.cancel().catch(()=>{});
    throw new CommerceError(response.status===401||response.status===403?"ODOO_BOOKING_AUTH_UNAVAILABLE":"ODOO_BOOKING_NATIVE_UNAVAILABLE",503);
   }
   const length=response.headers.get("content-length");
   if(!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")||!response.body
    ||length!==null&&(!/^\d+$/.test(length)||Number(length)>maximum))throw new CommerceError("ODOO_BOOKING_RESPONSE_INVALID",503);
   const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
   try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>maximum)throw new CommerceError("ODOO_BOOKING_RESPONSE_INVALID",503);chunks.push(part.value);}}
   finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const value:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
   if(method==="run"){
    const payload=(body.context as Row).tngo_booking as Row;
    return parseNativeBookingOperationReceipt(value,parseBookingOperationRequest(payload.request),payload.requestSha256 as string);
   }
   const selected=body.ids as number[]|undefined,fields=body.fields as string[];
   if(!Array.isArray(value)||value.length>(selected?.length??2)||value.some(row=>!object(row)||!positive(row.id)
    ||selected&&!selected.includes(row.id)||Object.keys(row).some(k=>k!=="id"&&!fields.includes(k))||fields.some(k=>!Object.hasOwn(row,k)))
    ||new Set(value.map(row=>row.id)).size!==value.length)throw new CommerceError("ODOO_BOOKING_RESPONSE_INVALID",503);
   return value;
  }catch(error){if(error instanceof CommerceError)throw error;throw new CommerceError(controller.signal.aborted?"ODOO_BOOKING_TIMEOUT":"ODOO_BOOKING_NATIVE_UNAVAILABLE",503);}
  finally{clearTimeout(timer);controller.abort();}
 };
 return {rpc,read:async request=>{
  if(request.method!=="read")deny();
  return rpc(request.model,request.method,request.args);
 }};
}
