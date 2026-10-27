import {requireOdooEnabled} from './odoo-enabled';
import {FRESH_BOOKING_COPY} from "./odoo-booking-fresh-copy-profile";
import {PRIVATE_COPY_AVAILABILITY_SHA256,PRIVATE_COPY_EVENT_SNAPSHOT_SHA256} from "./odoo-booking-private-copy-profile";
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
 "appointment.type":["id","active","website_id","website_published","schedule_based_on","staff_user_ids","resource_ids","manage_capacity","has_payment_step","write_date","question_ids","max_bookings","appointment_duration","min_schedule_hours","max_schedule_days","appointment_tz"],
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
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys;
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
type BookingJson2Options={
 getApiKey:()=>Promise<string>;fetch?:typeof fetch;timeoutMs?:number;
 cancellation?:OnlineBookingCancellationDescriptor;reservation?:OnlineBookingCancellationDescriptor;availabilityAction?:OnlineBookingCancellationDescriptor;eventSnapshotAction?:OnlineBookingCancellationDescriptor;
};
export function createOdooBookingJson2(options:BookingJson2Options){const {rpc,read}=createBookingJson2(options,ORIGIN);return {rpc,read};}
/** Explicit isolated-copy factory; shares the exact closed production contract. */
export function createOdooBookingCopyJson2(options:BookingJson2Options){return createBookingJson2(options,"https://tngo-tv-qa-20261008.odoo.com");}
export function createOdooBookingFreshCopyJson2(options:BookingJson2Options){return createBookingJson2(options,FRESH_BOOKING_COPY.origin,true); }
function createBookingJson2(options:BookingJson2Options,origin:string,freshCopy=false):{rpc:OnlineBookingCancellationRpc&OnlineBookingReservationRpc;read:AppointmentReader;privateAvailability:(startUtc:string,endUtc:string)=>Promise<unknown>}{
 const copyUuid=freshCopy?FRESH_BOOKING_COPY.uuid:"aff2f581-1fb0-4b2d-b93a-286a0c4386bd",copyModule=freshCopy?FRESH_BOOKING_COPY.module:"tngo_booking_operations_private_copy",actionModule=freshCopy?FRESH_BOOKING_COPY.module:"tngo_booking_operations_online",typeId=freshCopy?FRESH_BOOKING_COPY.typeId:1,resourceId=freshCopy?FRESH_BOOKING_COPY.resourceId:1;
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!options||typeof options.getApiKey!=="function"||Object.keys(options).some(k=>!["getApiKey","fetch","timeoutMs","cancellation","reservation","availabilityAction","eventSnapshotAction"].includes(k))
  ||options.fetch!==undefined&&typeof options.fetch!=="function"||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))deny();
 if((options.availabilityAction!==undefined||options.eventSnapshotAction!==undefined)&&origin===ORIGIN)deny();
 const fixed={eventSnapshot:options.eventSnapshotAction===undefined?undefined:descriptor(options.eventSnapshotAction),availability:options.availabilityAction===undefined?undefined:descriptor(options.availabilityAction),cancellation:options.cancellation===undefined?undefined:descriptor(options.cancellation),reservation:options.reservation===undefined?undefined:descriptor(options.reservation)};
 if(fixed.cancellation&&fixed.reservation&&(fixed.cancellation.actionId===fixed.reservation.actionId||fixed.cancellation.modelId===fixed.reservation.modelId
  ||fixed.cancellation.administratorGroupId!==fixed.reservation.administratorGroupId))deny();
 if(fixed.eventSnapshot&&(fixed.eventSnapshot.modelId!==3714||fixed.eventSnapshot.administratorGroupId!==5))deny();
 const descriptors=Object.values(fixed).filter((v):v is Readonly<OnlineBookingCancellationDescriptor>=>!!v);
 if(new Set(descriptors.map(d=>d.actionId)).size!==descriptors.length)deny();
 const send=options.fetch??fetch,getKey=options.getApiKey,timeout=options.timeoutMs??8000;
 async function validate(model:string,method:string,args:Row){
  if(!Object.hasOwn(FIELDS,model)||!object(args)||!object(args.context))deny();
  const captured=structuredClone(args),context=captured.context as Row;
  if(method==="run"&&fixed.eventSnapshot&&stable(captured.ids)===stable([fixed.eventSnapshot.actionId])){
   if(model!=="ir.actions.server"||!exact(captured,"context ids")||!exact(context,"active_id active_ids active_model active_test allowed_company_ids tngo_booking_event_snapshot website_id")
    ||context.active_model!=="calendar.event"||!positive(context.active_id)||stable(context.active_ids)!==stable([context.active_id])
    ||stable(context.allowed_company_ids)!=="[1]"||context.website_id!==1||context.active_test!==false||context.tngo_booking_event_snapshot!==true)deny();
   return captured;
  }
  if(method==="run"&&fixed.availability&&stable(captured.ids)===stable([fixed.availability.actionId])){
   if(model!=="ir.actions.server"||!exact(captured,"context ids")||!exact(context,"active_id active_ids active_model active_test allowed_company_ids tngo_booking_availability website_id")||context.active_model!=="appointment.type"||context.active_id!==typeId||stable(context.active_ids)!==stable([typeId])||stable(context.allowed_company_ids)!=="[1]"||context.website_id!==1||context.active_test!==(freshCopy?true:false)||!exact(context.tngo_booking_availability,"endUtc startUtc"))deny();
   const {startUtc,endUtc}=context.tngo_booking_availability as Row;
   if(typeof startUtc!=="string"||typeof endUtc!=="string"||!/^\d{4}-\d\d-\d\d 00:00:00$/.test(startUtc)||!/^\d{4}-\d\d-\d\d 00:00:00$/.test(endUtc))deny();
   const a=Date.parse(startUtc.replace(" ","T")+"Z"),b=Date.parse(endUtc.replace(" ","T")+"Z");if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a||b-a>31*86400000)deny();return captured;
  }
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
    ||stable(context.active_ids)!==stable([activeId])||stable(base)!==stable({...ACTION_CONTEXT,active_test:freshCopy&&request.kind==="reserve"})||JSON.stringify(payload).length>16000)deny();
   return captured;
  }
  if(!["read","search_read"].includes(method)||![stable(READ_CONTEXT),stable(ACTION_CONTEXT)].includes(stable(context)))deny();
  if(!exact(captured,method==="read"?"context fields ids":"context domain fields limit order"))deny();
  const fields=captured.fields;
  if(!Array.isArray(fields)||fields.length<1||fields.length>24||new Set(fields).size!==fields.length||fields.some(k=>typeof k!=="string"||!FIELDS[model].includes(k)))deny();
  if(origin===ORIGIN&&fields.includes("appointment_tz"))deny();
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
    const allowed=[...(fixed.eventSnapshot?[[copyModule,"read_private_booking_event","ir.actions.server"]]:[]),...(fixed.availability?[[copyModule,"read_private_booking_slots","ir.actions.server"]]:[]),
     ...(fixed.reservation?[[actionModule,"reserve_test_booking","ir.actions.server"],["appointment","model_appointment_type","ir.model"]]:[]),
     ...(fixed.cancellation?[[actionModule,"cancel_test_booking","ir.actions.server"],["calendar","model_calendar_event","ir.model"]]:[]),
     ...(descriptors.length?[["base","group_system","res.groups"]]:[])
    ];
    if(!allowed.some(([moduleName,name,target])=>stable(captured.domain)===stable([["module","=",moduleName],["name","=",name],["model","=",target]])))deny();
   }else deny();
  }
  return captured;
 }
 const rpc:Rpc=async(model,method,args)=>{
  if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
  const body=await validate(model,method,args),endpoint=origin+"/json/2/"+model+"/"+method;
  let key:string;try{key=await getKey();}catch{throw new CommerceError("ODOO_BOOKING_CREDENTIAL_UNAVAILABLE",503);}
  if(typeof key!=="string"||!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key))throw new CommerceError("ODOO_BOOKING_CREDENTIAL_UNAVAILABLE",503);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout),maximum=262144;
  try{
   requireOdooEnabled();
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
   if(method==="run"&&Object.hasOwn(body.context as Row,"tngo_booking_event_snapshot")){
    if(!exact(value,"databaseIdentity event schemaVersion")||value.schemaVersion!==1||value.databaseIdentity!==copyUuid
     ||!exact(value.event,"active appointment_booker_id appointment_status appointment_type_id booking_line_ids id start stop write_date")
     ||value.event.id!==(body.context as Row).active_id||typeof value.event.write_date!=="string"||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{6}$/.test(value.event.write_date))throw new CommerceError("ODOO_BOOKING_RESPONSE_INVALID",503);
    return value.event;
   }
   if(method==="run"&&Object.hasOwn(body.context as Row,"tngo_booking_availability")){
    if(!exact(value,"assignmentId capacity databaseIdentity schemaVersion slots typeId")||value.schemaVersion!==1||value.databaseIdentity!==copyUuid||value.typeId!==typeId||value.assignmentId!==resourceId||value.capacity!==1||!Array.isArray(value.slots)||value.slots.length>5000||value.slots.some(v=>!exact(v,"capacity endsAt startsAt")||v.capacity!==1||typeof v.startsAt!=="string"||typeof v.endsAt!=="string"||!Number.isFinite(Date.parse(v.startsAt))||new Date(v.startsAt).toISOString()!==v.startsAt||!Number.isFinite(Date.parse(v.endsAt))||new Date(v.endsAt).toISOString()!==v.endsAt||v.endsAt<=v.startsAt))throw new CommerceError("ODOO_BOOKING_RESPONSE_INVALID",503);return value;
   }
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
 return {rpc,privateAvailability:async(startUtc,endUtc)=>{
  const configured=fixed.availability;if(!configured||configured.modelId!==3839||configured.administratorGroupId!==5)deny();const d=configured;
  async function proof(){
   const found=await rpc("ir.model.data","search_read",{domain:[["module","=",copyModule],["name","=","read_private_booking_slots"],["model","=","ir.actions.server"]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(READ_CONTEXT)}) as Row[];
   if(found.length!==1||found[0].res_id!==d.actionId||found[0].model!=="ir.actions.server")deny();
   const rows=await rpc("ir.actions.server","read",{ids:[d.actionId],fields:["model_id","state","group_ids","code","website_published","binding_model_id","write_date"],context:structuredClone(READ_CONTEXT)}) as Row[];
   const row=rows[0];if(rows.length!==1||!row||!Array.isArray(row.model_id)||row.model_id[0]!==d.modelId||row.state!=="code"||stable(row.group_ids)!=="[5]"||row.website_published!==false||row.binding_model_id!==false||typeof row.code!=="string"||await sha256Hex(row.code.trim())!==(freshCopy?FRESH_BOOKING_COPY.availabilitySha256:PRIVATE_COPY_AVAILABILITY_SHA256))deny();return stable(row);
  }
  const before=await proof(),value=await rpc("ir.actions.server","run",{ids:[d.actionId],context:{...structuredClone(READ_CONTEXT),active_test:freshCopy?true:false,active_model:"appointment.type",active_id:typeId,active_ids:[typeId],tngo_booking_availability:{startUtc,endUtc}}});if(await proof()!==before)deny();return value;
 },read:async request=>{
  if(request.method!=="read")deny();
  if(origin!==ORIGIN&&request.model==="calendar.event"&&request.args.fields?.includes("write_date")){
   // A raw JSON2 read is lossy even if its output happens to end in whole seconds.
   // Require the separately reviewed read-only helper; never silently fall back.
   const d=fixed.eventSnapshot;
   if(!d||d.modelId!==3714||d.administratorGroupId!==5||!ids(request.args.ids,1)
    ||stable(request.args.context)!==stable(READ_CONTEXT)||!Array.isArray(request.args.fields)
    ||[...request.args.fields].sort().join(" ")!=="active appointment_booker_id appointment_status appointment_type_id booking_line_ids id start stop write_date")deny();
   async function proof(){
    const found=await rpc("ir.model.data","search_read",{domain:[["module","=",copyModule],["name","=","read_private_booking_event"],["model","=","ir.actions.server"]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(READ_CONTEXT)}) as Row[];
    if(found.length!==1||found[0].res_id!==d!.actionId||found[0].model!=="ir.actions.server")deny();
    const rows=await rpc("ir.actions.server","read",{ids:[d!.actionId],fields:["model_id","state","group_ids","code","website_published","binding_model_id","write_date"],context:structuredClone(READ_CONTEXT)}) as Row[];
    const row=rows[0];if(rows.length!==1||!row||!Array.isArray(row.model_id)||row.model_id[0]!==d!.modelId||row.state!=="code"||stable(row.group_ids)!=="[5]"||row.website_published!==false||row.binding_model_id!==false||typeof row.code!=="string"||await sha256Hex(row.code.trim())!==(freshCopy?FRESH_BOOKING_COPY.eventSnapshotSha256:PRIVATE_COPY_EVENT_SNAPSHOT_SHA256))deny();return stable(row);
   }
   const eventId=request.args.ids[0],before=await proof();
   const event=await rpc("ir.actions.server","run",{ids:[d.actionId],context:{...structuredClone(READ_CONTEXT),active_model:"calendar.event",active_id:eventId,active_ids:[eventId],tngo_booking_event_snapshot:true}});
   if(await proof()!==before)deny();return [event];
  }
  return rpc(request.model,request.method,request.args);
 }};
}
