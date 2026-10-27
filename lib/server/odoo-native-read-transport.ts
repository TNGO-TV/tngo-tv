import {requireOdooEnabled} from './odoo-enabled';
import { CommerceError } from "../domain/commerce-policy";
import type { AppointmentRead } from "./odoo-appointment-reader";
import type { NativeInvoiceRead } from "./odoo-native-invoice-reader";
const ORIGIN="https://tngo-tv.odoo.com";
const MAX_BYTES=262144;
const FIELDS:Record<string,readonly string[]>={
 website:["id","company_id"],
 "appointment.type":["id","active","website_id","schedule_based_on","staff_user_ids","resource_ids","has_payment_step","write_date","website_published","manage_capacity"],
 "calendar.event":["id","active","appointment_type_id","appointment_booker_id","appointment_status","start","stop","booking_line_ids","write_date"],
 "appointment.booking.line":["id","calendar_event_id","appointment_type_id","appointment_user_id","appointment_resource_id","capacity_reserved"],
 "res.users":["id","active","company_id"],
 "appointment.resource":["id","active","company_id","capacity"],
 "res.partner":["id","active","company_id"],
 "product.product":["id","company_id"],
 "res.currency":["id","name","rounding","decimal_places"],
 "account.move":["id","company_id","website_id","partner_id","currency_id","move_type","state","payment_state","name","ref",
  "invoice_line_ids","amount_total","amount_residual","amount_tax","write_date","reversed_entry_id"],
 "account.move.line":["id","move_id","company_id","partner_id","currency_id","product_id","quantity","price_unit",
  "price_subtotal","price_total","display_type","tax_ids","write_date"],
};
type Read=AppointmentRead|NativeInvoiceRead;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string)=>object(v)&&Object.keys(v).sort().join(" ")===keys;
function validate(request:Read){
 if(!exact(request,"args method model")||request.method!=="read"||typeof request.model!=="string"
  ||!Object.hasOwn(FIELDS,request.model)||!exact(request.args,"context fields ids"))throw new CommerceError("ODOO_READ_NOT_ALLOWED",400);
 const args=request.args,fields=args.fields;
 if(!Array.isArray(args.ids)||args.ids.length<1||args.ids.length>100||args.ids.some(id=>!Number.isSafeInteger(id)||id<1)
  ||new Set(args.ids).size!==args.ids.length||!Array.isArray(fields)||fields.length<1||fields.length>32
  ||new Set(fields).size!==fields.length||fields.some(field=>!FIELDS[request.model].includes(field))
  ||!exact(args.context,"active_test allowed_company_ids website_id")||args.context.active_test!==false
  ||args.context.website_id!==1||!Array.isArray(args.context.allowed_company_ids)
  ||args.context.allowed_company_ids.length!==1||args.context.allowed_company_ids[0]!==1)
  throw new CommerceError("ODOO_READ_NOT_ALLOWED",400);
 return {model:request.model,ids:[...args.ids],fields:[...fields]};
}
/** In-memory credential callback supplied by trusted server composition. This function
 * does not read env/files, create credentials, configure a runtime or activate a job.
 * Closed read-only JSON2 operations; no arbitrary URL, model, method or context. */
export function createTngoOdooReadTransport(options:{
 getApiKey:()=>Promise<string>;fetch?:typeof fetch;timeoutMs?:number;
}){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!options||Object.keys(options).some(key=>!["getApiKey","fetch","timeoutMs"].includes(key))
  ||typeof options.getApiKey!=="function"||(options.fetch!==undefined&&typeof options.fetch!=="function")
  ||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))
  throw new CommerceError("ODOO_READ_CONFIGURATION_INVALID",500);
 const send=options.fetch??fetch;
 return async function read(request:Read):Promise<unknown>{
  if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
  const validated=validate(request),endpoint=ORIGIN+"/json/2/"+validated.model+"/read";
  let key:string;
  try{key=await options.getApiKey();}catch{throw new CommerceError("ODOO_READ_CREDENTIAL_UNAVAILABLE",503);}
  if(typeof key!=="string"||!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key))throw new CommerceError("ODOO_READ_CREDENTIAL_UNAVAILABLE",503);
  const body=JSON.stringify({ids:validated.ids,fields:validated.fields,context:{allowed_company_ids:[1],website_id:1,active_test:false}});
  for(let attempt=0;attempt<2;attempt++){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??8000);
   try{
    requireOdooEnabled();
   const response=await send(endpoint,{method:"POST",headers:{"authorization":"Bearer "+key,"content-type":"application/json","accept":"application/json"},
     body,redirect:"error",cache:"no-store",credentials:"omit",signal:controller.signal});
    if(response.redirected||response.url&&response.url!==endpoint)throw new CommerceError("ODOO_READ_REDIRECT_REJECTED",503);
    if(response.status!==200){
     await response.body?.cancel().catch(()=>{});
     if([429,502,503,504].includes(response.status)&&attempt===0)continue;
     throw new CommerceError(response.status===401||response.status===403?"ODOO_READ_AUTH_UNAVAILABLE":"ODOO_READ_PROVIDER_UNAVAILABLE",503);
    }
    if(!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??""))throw new CommerceError("ODOO_READ_RESPONSE_INVALID",503);
    const length=response.headers.get("content-length");
    if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))throw new CommerceError("ODOO_READ_RESPONSE_TOO_LARGE",503);
    if(!response.body)throw new CommerceError("ODOO_READ_RESPONSE_INVALID",503);
    const stream=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
    try{
     while(true){const {done,value}=await stream.read();if(done)break;
      total+=value.byteLength;if(total>MAX_BYTES)throw new CommerceError("ODOO_READ_RESPONSE_TOO_LARGE",503);chunks.push(value);}
    }finally{await stream.cancel().catch(()=>{});stream.releaseLock();}
    const bytes=new Uint8Array(total);let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    let value:unknown;try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}
    catch{throw new CommerceError("ODOO_READ_RESPONSE_INVALID",503);}
    if(!Array.isArray(value)||value.length>validated.ids.length
     ||value.some(row=>!object(row)||!Number.isSafeInteger(row.id)||!validated.ids.includes(Number(row.id))
      ||Object.keys(row).some(field=>field!=="id"&&!validated.fields.includes(field))
      ||validated.fields.some(field=>!Object.hasOwn(row,field)))
     ||new Set(value.map(row=>row.id)).size!==value.length)throw new CommerceError("ODOO_READ_RESPONSE_INVALID",503);
    return value;
   }catch(error){
    if(error instanceof CommerceError)throw error;
    if(attempt===0&&!controller.signal.aborted)continue;
    throw new CommerceError(controller.signal.aborted?"ODOO_READ_TIMEOUT":"ODOO_READ_PROVIDER_UNAVAILABLE",503);
   }finally{clearTimeout(timer);controller.abort();}
  }
  throw new CommerceError("ODOO_READ_PROVIDER_UNAVAILABLE",503);
 };
}
