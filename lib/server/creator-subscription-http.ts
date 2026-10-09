import { getD1 } from "../../db";
import { getCustomerContext } from "./customer-context";
import { requireSameOrigin } from "./request";
import { CommerceError } from "../domain/commerce-policy";
import { readOdooBridgeJson, OdooBridgeBodyError } from "./odoo-bridge-body";
import { getCreatorSubscriptionBilling, startCreatorSubscription, refreshCreatorSubscription, cancelCreatorSubscription } from "./creator-subscriptions";
import type {createCreatorTestCopyApplication} from "./creator-test-copy-application";
type Application=Awaited<ReturnType<typeof createCreatorTestCopyApplication>>;
type Options={getDatabase?:()=>D1DatabaseSession;compose?:(db:D1DatabaseSession,origin:string)=>Promise<Application>};
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
function failure(error:unknown) {
 const code=error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"SUBSCRIPTION_UNAVAILABLE";
 const status=error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?error.code==="PAYLOAD_TOO_LARGE"?413:400:503;
 return Response.json({code},{status,headers});
}
export function createCreatorSubscriptionHttp(options:Options={}){
 const database=options.getDatabase??(()=>getD1().withSession("first-primary")),compose=options.compose;
 async function GET(request:Request) {
 const user=getCustomerContext()?.user;
 if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 if(new URL(request.url).search)return Response.json({code:"INVALID_SUBSCRIPTION_QUERY"},{status:400,headers});
 try{const db=database();if(compose){const runtime=await compose(db,new URL(request.url).origin);if(runtime.origin!==new URL(request.url).origin)throw new CommerceError("ORIGIN_FORBIDDEN",403);return Response.json(await runtime.subscriptionBilling(),{headers});}
  return Response.json(await getCreatorSubscriptionBilling(db,user),{headers});}
 catch(error){return failure(error);}
}
async function POST(request:Request) {
 const user=getCustomerContext()?.user;
 if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 const denied=requireSameOrigin(request);if(denied)return denied;
 if(new URL(request.url).search)return Response.json({code:"INVALID_SUBSCRIPTION_QUERY"},{status:400,headers});
 try{
  const input=await readOdooBridgeJson(request,2048);
  if(!input||typeof input!=="object"||Array.isArray(input))throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
  const value=input as Record<string,unknown>,db=database();
  if(value.action==="observe_native_billing"&&compose){
   if(Object.keys(value).join(" ")!=="action")throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
   const runtime=await compose(db,new URL(request.url).origin);if(runtime.origin!==new URL(request.url).origin)throw new CommerceError("ORIGIN_FORBIDDEN",403);
   return Response.json(await runtime.observeNativeBilling(),{headers});
  }
  if(value.action==="observe_native"&&compose){
   if(Object.keys(value).sort().join(" ")!=="action expectedRevision subscriptionId"||typeof value.subscriptionId!=="string"||!Number.isSafeInteger(value.expectedRevision)||Number(value.expectedRevision)<1)throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
   const runtime=await compose(db,new URL(request.url).origin);if(runtime.origin!==new URL(request.url).origin)throw new CommerceError("ORIGIN_FORBIDDEN",403);
   return Response.json(await runtime.observeSubscription(value.subscriptionId,Number(value.expectedRevision)),{headers});
  }
  if(compose)throw new CommerceError("SUBSCRIPTION_ACTION_NOT_CONFIGURED",503);
  if(value.action==="start")return Response.json(await startCreatorSubscription(db,user,input),{headers});
  if(Object.keys(value).sort().join(" ")!=="action subscriptionId"||typeof value.subscriptionId!=="string")throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
  if(value.action==="refresh")return Response.json(await refreshCreatorSubscription(db,user,value.subscriptionId),{headers});
  if(value.action==="cancel")return Response.json(await cancelCreatorSubscription(db,user,value.subscriptionId),{headers});
  throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
 }catch(error){return failure(error);}
}

 return {GET,POST};
}
