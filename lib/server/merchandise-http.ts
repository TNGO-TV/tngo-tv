import { getD1 } from "../../db";
import { getCustomerContext } from "./customer-context";
import { requireSameOrigin } from "./request";
import { OdooBridgeBodyError, readOdooBridgeJson } from "./odoo-bridge-body";
import { CommerceError } from "../domain/commerce-policy";
import { createMerchandiseCommerce } from "./merchandise-commerce";
export const merchandiseHeaders={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
export async function merchandiseRequest(request:Request,callback:(service:ReturnType<typeof createMerchandiseCommerce>,account:string,input:unknown)=>Promise<unknown>){
 const user=getCustomerContext()?.user;
 if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers:merchandiseHeaders});
 if(new URL(request.url).search)return Response.json({code:"INVALID_MERCHANDISE_QUERY"},{status:400,headers:merchandiseHeaders});
 try{
  let input:unknown=null;
  if(request.method!=="GET"){
   const denied=requireSameOrigin(request);if(denied)return denied;
   if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))throw new CommerceError("JSON_REQUIRED");
   input=await readOdooBridgeJson(request,16384);
  }
  // No live/native transport is installed here. Configuration requires a separate reviewed bridge.
  const result=await callback(createMerchandiseCommerce({db:getD1().withSession("first-primary")}),user.accountUserId,input);
  if(result instanceof Response){for(const [name,value] of Object.entries(merchandiseHeaders))result.headers.set(name,value);return result;}
  return Response.json(result,{headers:merchandiseHeaders});
 }catch(error){
  const status=error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?(error.code==="PAYLOAD_TOO_LARGE"?413:400):503;
  return Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"MERCHANDISE_UNAVAILABLE"},{status,headers:merchandiseHeaders});
 }
}
