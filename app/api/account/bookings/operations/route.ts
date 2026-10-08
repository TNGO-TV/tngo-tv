import {getD1} from "../../../../../db";
import {getCustomerContext} from "../../../../../lib/server/customer-context";
import {requireSameOrigin} from "../../../../../lib/server/request";
import {CommerceError} from "../../../../../lib/domain/commerce-policy";
import {readOdooBridgeJson,OdooBridgeBodyError} from "../../../../../lib/server/odoo-bridge-body";
import {createTngoNativeCommerceInterface} from "../../../../../lib/server/odoo-native-commerce";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
/** Only local identifiers and a prior account-scope token cross this public boundary. */
export async function POST(request:Request){
 const user=getCustomerContext()?.user;
 if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 const denied=requireSameOrigin(request);
 if(denied){for(const [key,value]of Object.entries(headers))denied.headers.set(key,value);return denied;}
 try{
  if(new URL(request.url).search||request.headers.has("content-encoding"))throw new CommerceError("INVALID_BOOKING_REQUEST");
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))throw new CommerceError("JSON_REQUIRED");
  const value=await readOdooBridgeJson(request,4096);
  if(!object(value)||typeof value.action!=="string")throw new CommerceError("INVALID_BOOKING_REQUEST");
  const {action,...input}=value;
  if(!["reserve","cancel","read","reconcile"].includes(action))throw new CommerceError("INVALID_BOOKING_REQUEST");
  if(action==="read"||action==="reconcile"){
   if(Object.keys(input).sort().join(" ")!=="accountScope operationId"||typeof input.operationId!=="string"
    ||!/^booking_op_[a-f0-9]{64}$/.test(input.operationId)||typeof input.accountScope!=="string"
    ||! /^[a-f0-9]{64}$/.test(input.accountScope))throw new CommerceError("INVALID_BOOKING_REQUEST");
  }
  const service=createTngoNativeCommerceInterface({db:getD1().withSession("first-primary")}).bookings.requests;
  const result=action==="reserve"?await service.reserve(user,input):action==="cancel"?await service.cancel(user,input)
   :action==="read"?await service.get(user,input.operationId as string,input.accountScope as string)
   :await service.reconcile(user,input.operationId as string,input.accountScope as string);
  return Response.json(result,{headers});
 }catch(error){
  return Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"BOOKING_REQUEST_UNAVAILABLE"},
   {status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?error.code==="PAYLOAD_TOO_LARGE"?413:400:503,headers});
 }
}
