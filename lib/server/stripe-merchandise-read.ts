import {CommerceError} from "../domain/commerce-policy";
import type {MerchandiseStripeRead} from "./merchandise-payment-proof";
const ORIGIN="https://api.stripe.com",MAX_BYTES=262144;
const PATH=/^\/v1\/(?:account|balance|payment_intents\/pi_[A-Za-z0-9]{1,180}|charges\/ch_[A-Za-z0-9]{1,180}|refunds\/re_[A-Za-z0-9]{1,180}|refunds\?charge=ch_[A-Za-z0-9]{1,180}&limit=21)$/;
/** Protected test-key GET transport. No runtime key loader or activation is installed. */
export function createMerchandiseStripeRead(options:{getTestKey:()=>Promise<string>;fetch?:typeof fetch}):MerchandiseStripeRead{
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!options||typeof options.getTestKey!=="function")throw new CommerceError("MERCHANDISE_STRIPE_CONFIGURATION_INVALID",500);
 const send=options.fetch??fetch;
 return async path=>{
  if(typeof path!=="string"||!PATH.test(path))throw new CommerceError("MERCHANDISE_STRIPE_PATH_INVALID",400);
  let key:string;try{key=await options.getTestKey();}catch{throw new CommerceError("MERCHANDISE_STRIPE_CREDENTIAL_UNAVAILABLE",503);}
  if(!/^(?:sk|rk)_test_[A-Za-z0-9]+$/.test(key))throw new CommerceError("MERCHANDISE_STRIPE_TEST_KEY_REQUIRED",503);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000),url=ORIGIN+path;
  try{
   const response=await send(url,{method:"GET",headers:{authorization:"Bearer "+key,accept:"application/json"},redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal});
   if(response.redirected||response.url&&response.url!==url||response.status!==200||!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")||!response.body)throw new CommerceError("MERCHANDISE_STRIPE_READ_UNAVAILABLE",503);
   const size=response.headers.get("content-length");
   if(size!==null&&(!/^\d+$/.test(size)||Number(size)>MAX_BYTES))throw new CommerceError("MERCHANDISE_STRIPE_RESPONSE_INVALID",503);
   const reader=response.body.getReader(),chunks:Uint8Array[]=[];let length=0;
   try{for(;;){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>MAX_BYTES)throw new CommerceError("MERCHANDISE_STRIPE_RESPONSE_INVALID",503);chunks.push(part.value);}}
   finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
   if(!value||typeof value!=="object"||Array.isArray(value))throw new CommerceError("MERCHANDISE_STRIPE_RESPONSE_INVALID",503);
   return value;
  }catch(error){if(error instanceof CommerceError)throw error;throw new CommerceError("MERCHANDISE_STRIPE_READ_UNAVAILABLE",503);}
  finally{clearTimeout(timer);controller.abort();}
 };
}
