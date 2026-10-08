import { CommerceError } from "../domain/commerce-policy";
import { getCustomerContext } from "./customer-context";
import { requireStudioOwner } from "./studio";
import { requireSameOrigin } from "./request";
import { OdooBridgeBodyError, readOdooBridgeJson } from "./odoo-bridge-body";
import { createAdvertisingAccountingService } from "./advertising-accounting";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
function failure(error:unknown){
 const known=error instanceof CommerceError||error instanceof OdooBridgeBodyError;
 return Response.json({code:known?error.code:"ADVERTISING_ACCOUNTING_UNAVAILABLE"},
  {status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?error.code==="PAYLOAD_TOO_LARGE"?413:400:503,headers});
}
/** Actual route composition accepts only a trusted server reader, never transport or mapping from an HTTP body. */
export function createAdvertisingAccountingHttp(options:Parameters<typeof createAdvertisingAccountingService>[0]){
 const service=createAdvertisingAccountingService(options);
 async function identity(request:Request,owner=false,write=false){
  const user=getCustomerContext()?.user;
  if(!user)throw new CommerceError("ADVERTISING_ACCOUNT_REQUIRED",401);
  if(new URL(request.url).search)throw new CommerceError("ADVERTISING_QUERY_INVALID",400);
  if(owner){const access=await requireStudioOwner(request,{sameOrigin:write});if(access.response)return {response:access.response};}
  else if(write){const denied=requireSameOrigin(request);if(denied)return {response:denied};}
  return {user};
 }
 return {
  async ownerGet(request:Request){try{
   const auth=await identity(request,true);if(auth.response)return auth.response;
   return Response.json(await service.ownerDashboard(auth.user!),{headers});
  }catch(e){return failure(e);}},
  async ownerPost(request:Request){try{
   const auth=await identity(request,true,true);if(auth.response)return auth.response;
   const body=await readOdooBridgeJson(request,2048);
   if(!body||typeof body!=="object"||Array.isArray(body))throw new CommerceError("ADVERTISING_REQUEST_INVALID");
   const {action,...input}=body as Record<string,unknown>;
   const result=action==="link"?await service.link(auth.user!,input)
    :action==="prepare"?await service.prepare(auth.user!,input)
    :action==="reconcile"&&Object.keys(input).join("")==="contractId"&&typeof input.contractId==="string"
     ?await service.reconcile(auth.user!,input.contractId):null;
   if(!result)throw new CommerceError("ADVERTISING_REQUEST_INVALID");
   return Response.json(result,{headers});
  }catch(e){return failure(e);}},
  async sponsorGet(request:Request){try{
   const auth=await identity(request);if(auth.response)return auth.response;
   return Response.json(await service.sponsorDashboard(auth.user!),{headers});
  }catch(e){return failure(e);}},
 };
}
