import {CommerceError} from "../domain/commerce-policy";
import {BOOKING_PAYMENT_BRIDGE_MAX_BYTES,parseBookingPaymentBridgeRequest,parseBookingPaymentBridgeSource,
 type BookingPaymentBridgeObservation,type BookingPaymentBridgeProof,type BookingPaymentBridgeReceipt} from "../domain/booking-payment-bridge";
function fail(code:string,status=503):never{throw new CommerceError(code,status);}
const MAX=32768;
const errors=new Set(["BOOKING_BRIDGE_INVALID_REQUEST","BOOKING_NOT_FOUND","BOOKING_PAYMENT_NOT_REQUIRED","BOOKING_PAYMENT_SOURCE_CHANGED",
 "BOOKING_PAYMENT_SEQUENCE_CHANGED","BOOKING_PAYMENT_MAPPING_ALREADY_BOUND","BOOKING_PAYMENT_MAPPING_INVALID","BOOKING_PAYMENT_MAPPING_UNAVAILABLE",
 "BOOKING_PAYMENT_OBSERVATION_EXPIRED","BOOKING_PAYMENT_PROOF_MISMATCH","BOOKING_PAYMENT_PROOF_UNAVAILABLE","BOOKING_PAYMENT_CONTRACT_CHANGED",
 "BOOKING_PAYMENT_EVIDENCE_UNAVAILABLE","BOOKING_STRIPE_PAYMENT_UNVERIFIED","BOOKING_STRIPE_REFUND_UNVERIFIED","UNAUTHORIZED","NOT_CONFIGURED"]);
/** The dedicated commerce capability speaks one endpoint, never arbitrary app/native/provider RPC. */
export function createBookingPaymentBridgeClient(options:{origin:string;token:string;fetch?:typeof fetch;timeoutMs?:number}){
 if(typeof window!=="undefined"||!["https://tngo.tv","https://tngotv.com"].includes(options.origin)||!/^[a-f0-9]{64}$/.test(options.token)
  ||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>120000))fail("BOOKING_BRIDGE_CONFIGURATION_INVALID",500);
 const send=options.fetch??fetch,url=options.origin+"/api/internal/odoo/booking-payments";
 async function request(input:unknown){
  const canonical=parseBookingPaymentBridgeRequest(input),body=JSON.stringify(canonical);
  if(new TextEncoder().encode(body).length>BOOKING_PAYMENT_BRIDGE_MAX_BYTES)fail("BOOKING_BRIDGE_PAYLOAD_TOO_LARGE",400);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??15000);
  try{
   const r=await send(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal,
    headers:{authorization:"Bearer "+options.token,"content-type":"application/json",accept:"application/json"},body});
   if(r.redirected||r.url&&r.url!==url)fail("BOOKING_BRIDGE_REDIRECT_REJECTED");
   if(!/^application\/json(?:;|$)/i.test(r.headers.get("content-type")??"")||!r.body)fail("BOOKING_BRIDGE_RESPONSE_INVALID");
   const length=r.headers.get("content-length");
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX))fail("BOOKING_BRIDGE_RESPONSE_TOO_LARGE");
   const reader=r.body.getReader(),chunks:Uint8Array[]=[];let total=0;
   const cancel=()=>{void reader.cancel().catch(()=>{});};controller.signal.addEventListener("abort",cancel,{once:true});
   try{for(;;){const next=await reader.read();if(next.done)break;total+=next.value.length;if(total>MAX)fail("BOOKING_BRIDGE_RESPONSE_TOO_LARGE");chunks.push(next.value);}}
   finally{controller.signal.removeEventListener("abort",cancel);await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(controller.signal.aborted)fail("BOOKING_BRIDGE_TIMEOUT");
   const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
   let value:unknown;try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{fail("BOOKING_BRIDGE_RESPONSE_INVALID");}
   if(r.status!==200){
    const code=value&&typeof value==="object"&&"error"in value?((value as {error?:{code?:unknown}}).error?.code):value&&typeof value==="object"&&"code"in value?(value as {code:unknown}).code:null;
    fail(typeof code==="string"&&errors.has(code)?code:"BOOKING_BRIDGE_HTTP_FAILED",r.status===409?409:503);
   }
   return value;
  }catch(e){if(e instanceof CommerceError)throw e;fail(controller.signal.aborted?"BOOKING_BRIDGE_TIMEOUT":"BOOKING_BRIDGE_UNAVAILABLE");}
  finally{clearTimeout(timer);controller.abort();}
 }
 return {
  async read(bookingId:string){const v=parseBookingPaymentBridgeSource(await request({operation:"read",bookingId}));if(v.bookingId!==bookingId)fail("BOOKING_BRIDGE_RESPONSE_INVALID");return v;},
  async observe(input:BookingPaymentBridgeObservation):Promise<BookingPaymentBridgeReceipt>{
   const v=await request(input);
   if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).sort().join(" ")!=="accepted bookingId observationId replayed")fail("BOOKING_BRIDGE_RESPONSE_INVALID");
   const r=v as BookingPaymentBridgeReceipt;
   if(r.accepted!==true||r.bookingId!==input.bookingId||typeof r.replayed!=="boolean"||!/^booking_payment_observation_[a-f0-9]{64}$/.test(r.observationId))fail("BOOKING_BRIDGE_RESPONSE_INVALID");
   return r;
  },
  proof(input:BookingPaymentBridgeProof){return request(input);},
 };
}
