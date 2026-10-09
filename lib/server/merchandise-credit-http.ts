import {getD1} from "../../db";
import {requireStudioOwner} from "./studio";
import {CommerceError} from "../domain/commerce-policy";
import {OdooBridgeBodyError,readOdooBridgeJson} from "./odoo-bridge-body";
import type {createProtectedMerchandiseRefundRuntime} from "./merchandise-refund-runtime";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
type Runtime=Awaited<ReturnType<typeof createProtectedMerchandiseRefundRuntime>>;
/** Explicit owner allocation and draft approval; every native selector stays in
 * retained server journals. The default exported route remains unconfigured. */
export function createMerchandiseCreditHttp(compose?:(db:D1DatabaseSession,origin:string,account:string)=>Runtime|Promise<Runtime>,database:()=>D1DatabaseSession=()=>getD1().withSession("first-primary")){
 return async(request:Request)=>{
  try{
   if(request.method!=="POST")return Response.json({code:"METHOD_NOT_ALLOWED"},{status:405,headers:{...headers,allow:"POST"}});
   const auth=await requireStudioOwner(request,{sameOrigin:true});
   if(auth.response)return new Response(auth.response.body,{status:auth.response.status,headers:{...Object.fromEntries(auth.response.headers),...headers}});
   const url=new URL(request.url);
   if(url.search||request.headers.has("content-encoding")||!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))throw new CommerceError("CREDIT_REQUEST_INVALID",400);
   const body=await readOdooBridgeJson(request,8192);
   if(!body||typeof body!=="object"||Array.isArray(body))throw new CommerceError("CREDIT_REQUEST_INVALID",400);
   const action=(body as Record<string,unknown>).action;
   const keys=action==="preview"?"action accountUserId refundOperationId expectedRefundVersion":action==="begin"?"action accountUserId refundOperationId expectedRefundVersion requestId reason allocation":action==="get"?"action accountUserId creditOperationId":(action==="advance"||action==="finalize")?"action accountUserId creditOperationId expectedVersion":action==="reviewDraft"?"action accountUserId creditOperationId expectedVersion snapshotSha256 requestId reason reviewed":"";
   if(!keys||!exact(body,keys)||typeof body.accountUserId!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(body.accountUserId))throw new CommerceError("CREDIT_REQUEST_INVALID",400);
   if(action==="preview"||action==="begin"){
    if(typeof body.refundOperationId!=="string"||!/^merch_refund_[a-f0-9]{64}$/.test(body.refundOperationId)||!positive(body.expectedRefundVersion))throw new CommerceError("CREDIT_REQUEST_INVALID",400);
   }else if(typeof body.creditOperationId!=="string"||!/^merch_credit_[a-f0-9]{64}$/.test(body.creditOperationId)||action!=="get"&&!positive(body.expectedVersion))throw new CommerceError("CREDIT_REQUEST_INVALID",400);
   if(!compose)throw new CommerceError("NATIVE_CREDIT_NOT_CONFIGURED",503);
   const runtime=await compose(database(),url.origin,body.accountUserId);
   if(runtime.origin!==url.origin)throw new CommerceError("CREDIT_ORIGIN_INVALID",400);
   if(!runtime.credits)throw new CommerceError("NATIVE_CREDIT_NOT_CONFIGURED",503);
   const account=body.accountUserId;let result;
   if(action==="preview")result=await runtime.credits.preview(account,body.refundOperationId as string,body.expectedRefundVersion as number);
   else if(action==="begin")result=await runtime.credits.begin(account,body.refundOperationId as string,body.expectedRefundVersion as number,{requestId:body.requestId,reason:body.reason,allocation:body.allocation});
   else if(action==="get")result=await runtime.credits.get(account,body.creditOperationId as string);
   else if(action==="reviewDraft")result=await runtime.credits.reviewDraft(account,body.creditOperationId as string,body.expectedVersion as number,{snapshotSha256:body.snapshotSha256,requestId:body.requestId,reason:body.reason,reviewed:body.reviewed});
   else if(action==="finalize")result=await runtime.credits.finalize(account,body.creditOperationId as string,body.expectedVersion as number);
   else result=await runtime.credits.advance(account,body.creditOperationId as string,body.expectedVersion as number);
   return Response.json(result,{headers});
  }catch(error){
   return Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"CREDIT_UNAVAILABLE"},{status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?(error.code==="PAYLOAD_TOO_LARGE"?413:400):503,headers});
  }
 };
}
export const merchandiseCreditRequest=createMerchandiseCreditHttp();
