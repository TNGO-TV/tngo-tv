import {getD1} from "../../db";
import {requireStudioOwner} from "./studio";
import {CommerceError} from "../domain/commerce-policy";
import {OdooBridgeBodyError,readOdooBridgeJson} from "./odoo-bridge-body";
import type {createProtectedMerchandiseRefundRuntime} from "./merchandise-refund-runtime";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
type Runtime=Awaited<ReturnType<typeof createProtectedMerchandiseRefundRuntime>>;
/** Only trusted server composition can configure refund dispatch. Browser inputs
 * contain reviewed app identity and amounts, never native/provider selectors. */
export function createMerchandiseRefundHttp(compose?:(db:D1DatabaseSession,origin:string,account:string)=>Runtime|Promise<Runtime>,database:()=>D1DatabaseSession=()=>getD1().withSession("first-primary")){
 return async(request:Request)=>{
  try{
   if(request.method!=="POST")return Response.json({code:"METHOD_NOT_ALLOWED"},{status:405,headers:{...headers,allow:"POST"}});
   const auth=await requireStudioOwner(request,{sameOrigin:true});
   if(auth.response)return new Response(auth.response.body,{status:auth.response.status,headers:{...Object.fromEntries(auth.response.headers),...headers}});
   const url=new URL(request.url);
   if(url.search||request.headers.has("content-encoding")||!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))throw new CommerceError("REFUND_REQUEST_INVALID",400);
   const body=await readOdooBridgeJson(request,8192);
   if(!body||typeof body!=="object"||Array.isArray(body))throw new CommerceError("REFUND_REQUEST_INVALID",400);
   const action=(body as Record<string,unknown>).action;
   const keys=action==="begin"?"action accountUserId orderId expectedOrderVersion amountMinor requestId reason":action==="advance"?"action accountUserId operationId expectedVersion":action==="get"?"action accountUserId operationId":"";
   if(!keys||!exact(body,keys)||typeof body.accountUserId!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(body.accountUserId))throw new CommerceError("REFUND_REQUEST_INVALID",400);
   if(action!=="begin"&&(typeof body.operationId!=="string"||!/^merch_refund_[a-f0-9]{64}$/.test(body.operationId)))throw new CommerceError("REFUND_REQUEST_INVALID",400);
   if(!compose)throw new CommerceError("NATIVE_REFUND_NOT_CONFIGURED",503);
   const runtime=await compose(database(),url.origin,body.accountUserId);
   if(runtime.origin!==url.origin)throw new CommerceError("REFUND_ORIGIN_INVALID",400);
   let result;
   if(action==="begin"){const {action:_action,accountUserId,...input}=body;void _action;result=await runtime.refunds.begin(accountUserId as string,input);}
   else if(action==="get")result=await runtime.refunds.get(body.accountUserId,body.operationId as string);
   else result=await runtime.refunds.advance(body.accountUserId,body.operationId as string,body.expectedVersion as number);
   return Response.json(result,{headers});
  }catch(error){
   return Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"REFUND_UNAVAILABLE"},
    {status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?(error.code==="PAYLOAD_TOO_LARGE"?413:400):503,headers});
  }
 };
}
export const merchandiseRefundRequest=createMerchandiseRefundHttp();
