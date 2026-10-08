import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { requireSameOrigin } from "../../../../lib/server/request";
import { CommerceError } from "../../../../lib/domain/commerce-policy";
import { readOdooBridgeJson, OdooBridgeBodyError } from "../../../../lib/server/odoo-bridge-body";
import { getCreatorSubscriptionBilling, startCreatorSubscription, refreshCreatorSubscription, cancelCreatorSubscription } from "../../../../lib/server/creator-subscriptions";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
function failure(error:unknown) {
 const code=error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"SUBSCRIPTION_UNAVAILABLE";
 const status=error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?error.code==="PAYLOAD_TOO_LARGE"?413:400:503;
 return Response.json({code},{status,headers});
}
export async function GET(request:Request) {
 const user=getCustomerContext()?.user;
 if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 if(new URL(request.url).search)return Response.json({code:"INVALID_SUBSCRIPTION_QUERY"},{status:400,headers});
 try{return Response.json(await getCreatorSubscriptionBilling(getD1().withSession("first-primary"),user),{headers});}
 catch(error){return failure(error);}
}
export async function POST(request:Request) {
 const user=getCustomerContext()?.user;
 if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 const denied=requireSameOrigin(request);if(denied)return denied;
 if(new URL(request.url).search)return Response.json({code:"INVALID_SUBSCRIPTION_QUERY"},{status:400,headers});
 try{
  const input=await readOdooBridgeJson(request,2048);
  if(!input||typeof input!=="object"||Array.isArray(input))throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
  const value=input as Record<string,unknown>,db=getD1().withSession("first-primary");
  if(value.action==="start")return Response.json(await startCreatorSubscription(db,user,input),{headers});
  if(Object.keys(value).sort().join(" ")!=="action subscriptionId"||typeof value.subscriptionId!=="string")throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
  if(value.action==="refresh")return Response.json(await refreshCreatorSubscription(db,user,value.subscriptionId),{headers});
  if(value.action==="cancel")return Response.json(await cancelCreatorSubscription(db,user,value.subscriptionId),{headers});
  throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
 }catch(error){return failure(error);}
}
