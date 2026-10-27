import {requireOdooEnabled} from './odoo-enabled';
import { CommerceError } from "../domain/commerce-policy";
import type { BookingPaymentNativeRequest } from "./odoo-booking-payment-reader";
const ORIGIN="https://tngo-tv.odoo.com",MAX_BYTES=262144;
const fields:Record<string,string[]>={
 "calendar.event":["id","appointment_type_id","appointment_booker_id","sale_order_line_ids","write_date"],
 "calendar.booking":["id","appointment_type_id","partner_id","product_id","calendar_event_id","account_move_id","order_line_id","start","stop","write_date"],
 "appointment.type":["id","website_id","has_payment_step","product_id","product_currency_id","write_date"],
 "website":["id","company_id"],"res.partner":["id","company_id","active"],"product.product":["id","company_id"],
 "res.currency":["id","name","rounding","decimal_places"],
 "sale.order":["id","company_id","website_id","partner_id","currency_id","client_order_ref","state","order_line","invoice_ids","amount_total","amount_tax","write_date"],
 "sale.order.line":["id","calendar_event_id","calendar_booking_ids","order_id","company_id","product_id","product_uom_qty","price_total","price_subtotal","display_type"],
 "account.move":["id","company_id","website_id","partner_id","currency_id","move_type","state","payment_state","amount_total","amount_tax","amount_residual","reversed_entry_id","invoice_line_ids","write_date"],
 "account.move.line":["id","move_id","company_id","partner_id","currency_id","product_id","quantity","price_total","price_subtotal","display_type","sale_line_ids"],
 "payment.transaction":["id","company_id","partner_id","currency_id","sale_order_ids","state","amount","provider_id","provider_reference","reference","operation","source_transaction_id","write_date"],
 "payment.provider":["id","company_id","active","code"],
};
const positive=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>0;
const object=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string)=>object(v)&&Object.keys(v).sort().join(" ")===keys;
function invalid():never{throw new CommerceError("BOOKING_PAYMENT_NATIVE_READ_NOT_ALLOWED",400);}
function validate(request:BookingPaymentNativeRequest){
 if(!exact(request,"args method model")||!Object.hasOwn(fields,request.model)||!["read","search_read"].includes(request.method))invalid();
 const a=request.args;
 if(!exact(a,request.method==="read"?"context fields ids":"context domain fields limit order")
  ||!exact(a.context,"active_test allowed_company_ids website_id")||a.context.active_test!==false||a.context.website_id!==1
  ||JSON.stringify(a.context.allowed_company_ids)!=="[1]"||!Array.isArray(a.fields)||a.fields.length<1||a.fields.length>24
  ||new Set(a.fields).size!==a.fields.length||a.fields.some(f=>!fields[request.model].includes(f)))invalid();
 if(request.method==="read"){
  if(!Array.isArray(a.ids)||a.ids.length<1||a.ids.length>100||a.ids.some(v=>!positive(v))||new Set(a.ids).size!==a.ids.length)invalid();
 }else{
  const d=a.domain;
  if(a.limit!==101||a.order!=="id asc"||!Array.isArray(d)||d.some(term=>!Array.isArray(term)||term.length!==3)
   ||JSON.stringify(d[0])!=='["company_id","=",1]'||d[1]?.[0]!=="partner_id"||d[1]?.[1]!=="="||!positive(d[1]?.[2]))invalid();
  const scope=d![2];
  if(request.model==="account.move"){
   if(d!.length!==3||scope?.[0]!=="reversed_entry_id"||scope[1]!=="="||!positive(scope[2]))invalid();
  }else if(request.model==="payment.transaction"){
   const order=d!.length===3&&scope?.[0]==="sale_order_ids"&&scope[1]==="in"&&Array.isArray(scope[2])&&scope[2].length===1&&positive(scope[2][0]);
   const refund=d!.length===4&&scope?.[0]==="source_transaction_id"&&scope[1]==="="&&positive(scope[2])&&JSON.stringify(d![3])==='["operation","=","refund"]';
   if(!order&&!refund)invalid();
  }else invalid();
 }
 return JSON.parse(JSON.stringify(a)) as BookingPaymentNativeRequest["args"];
}
/** Same protected JSON2 origin, fixed read-only fields/context, bounded native relations.
 * Credential callback remains in trusted server memory. No file/env credential loader, write or job activation. */
export function createBookingPaymentTransport(options:{getApiKey:()=>Promise<string>;fetch?:typeof fetch;timeoutMs?:number}){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!options||typeof options.getApiKey!=="function"||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))
  throw new CommerceError("BOOKING_PAYMENT_NATIVE_CONFIGURATION_INVALID",500);
 const send=options.fetch??fetch;
 return async(request:BookingPaymentNativeRequest):Promise<unknown>=>{
  const args=validate(request),url=ORIGIN+"/json/2/"+request.model+"/"+request.method;
  let key:string;try{key=await options.getApiKey();}catch{throw new CommerceError("BOOKING_PAYMENT_NATIVE_CREDENTIAL_UNAVAILABLE",503);}
  if(typeof key!=="string"||!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key))throw new CommerceError("BOOKING_PAYMENT_NATIVE_CREDENTIAL_UNAVAILABLE",503);
  for(let attempt=0;attempt<2;attempt++){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??8000);
   try{
    const response=await send(url,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},
     body:JSON.stringify(args),redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal});
    if(response.redirected||response.url&&response.url!==url)throw new CommerceError("BOOKING_PAYMENT_NATIVE_REDIRECT_REJECTED",503);
    if(response.status!==200){
     await response.body?.cancel().catch(()=>{});
     if(attempt===0&&[429,502,503,504].includes(response.status))continue;
     throw new CommerceError("BOOKING_PAYMENT_NATIVE_READ_UNAVAILABLE",503);
    }
    if(!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")||!response.body)throw new CommerceError("BOOKING_PAYMENT_NATIVE_RESPONSE_INVALID",503);
    const length=response.headers.get("content-length");
    if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))throw new CommerceError("BOOKING_PAYMENT_NATIVE_RESPONSE_TOO_LARGE",503);
    const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
    try{for(;;){const next=await reader.read();if(next.done)break;total+=next.value.byteLength;
     if(total>MAX_BYTES)throw new CommerceError("BOOKING_PAYMENT_NATIVE_RESPONSE_TOO_LARGE",503);chunks.push(next.value);}}
    finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    let value:unknown;try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{throw new CommerceError("BOOKING_PAYMENT_NATIVE_RESPONSE_INVALID",503);}
    if(!Array.isArray(value)||value.length>(request.method==="read"?args.ids!.length:101)||value.some(v=>!object(v)||!positive(v.id)
     ||Object.keys(v).some(k=>k!=="id"&&!args.fields.includes(k))||args.fields.some(k=>!Object.hasOwn(v,k))
     ||request.method==="read"&&!args.ids!.includes(Number(v.id)))||new Set(value.map(v=>v.id)).size!==value.length)
     throw new CommerceError("BOOKING_PAYMENT_NATIVE_RESPONSE_INVALID",503);
    return value;
   }catch(e){
    if(e instanceof CommerceError)throw e;
    if(attempt===0&&!controller.signal.aborted)continue;
    throw new CommerceError(controller.signal.aborted?"BOOKING_PAYMENT_NATIVE_TIMEOUT":"BOOKING_PAYMENT_NATIVE_READ_UNAVAILABLE",503);
   }finally{clearTimeout(timer);controller.abort();}
  }
  throw new CommerceError("BOOKING_PAYMENT_NATIVE_READ_UNAVAILABLE",503);
 };
}
