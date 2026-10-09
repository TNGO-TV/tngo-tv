import {getD1} from "../../db";
import {getCustomerContext} from "./customer-context";
import {requireSameOrigin} from "./request";
import {OdooBridgeBodyError,readOdooBridgeJson} from "./odoo-bridge-body";
import {CommerceError} from "../domain/commerce-policy";
import type {createMerchandisePayments} from "./merchandise-payments";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
/** Runtime composition is supplied only by trusted server configuration, never request fields. */
export function createMerchandisePaymentHttp(compose?:(db:D1DatabaseSession,origin:string)=>ReturnType<typeof createMerchandisePayments>|Promise<ReturnType<typeof createMerchandisePayments>>,database:()=>D1DatabaseSession=()=>getD1().withSession("first-primary")){
 return async(request:Request,orderId:string)=>{
  const context=getCustomerContext(),user=context?.user;
  if(!context?.clerkSessionPresent||!user||user.provider!=="clerk")return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
  try{
   const url=new URL(request.url);
   if(request.method!=="POST"||url.search||request.headers.has("content-encoding")||!/^merch_[a-f0-9]{64}$/.test(orderId))throw new CommerceError("PAYMENT_REQUEST_INVALID",400);
   const denied=requireSameOrigin(request);if(denied){for(const [k,v] of Object.entries(headers))denied.headers.set(k,v);return denied;}
   if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))throw new CommerceError("JSON_REQUIRED",400);
   const input=await readOdooBridgeJson(request,8192);
   if(!compose)throw new CommerceError("NATIVE_CHECKOUT_NOT_CONFIGURED",503);
   const service=await compose(database(),url.origin);
   if(service.origin!==url.origin)throw new CommerceError("PAYMENT_ORIGIN_INVALID",400);
   return Response.json(await service.execute(user.accountUserId,orderId,input),{headers});
  }catch(error){
   return Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"PAYMENT_UNAVAILABLE"},
    {status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?(error.code==="PAYLOAD_TOO_LARGE"?413:400):503,headers});
  }
 };
}
