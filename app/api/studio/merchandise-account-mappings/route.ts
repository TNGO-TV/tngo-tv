import {getD1} from "../../../../db";
import {requireStudioOwner} from "../../../../lib/server/studio";
import {CommerceError} from "../../../../lib/domain/commerce-policy";
import {readOdooBridgeJson,OdooBridgeBodyError} from "../../../../lib/server/odoo-bridge-body";
import {createMerchandiseAccountMappings} from "../../../../lib/server/merchandise-account-mappings";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
/** Owner-only reviewed mappings; no native action, credential or billing activation. */
export async function POST(request:Request){
 const auth=await requireStudioOwner(request,{sameOrigin:true});
 if(auth.response)return new Response(auth.response.body,{status:auth.response.status,headers:{...Object.fromEntries(auth.response.headers),...headers}});
 try{
  if(new URL(request.url).search||request.headers.has("content-encoding")||!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))throw new CommerceError("MERCHANDISE_MAPPING_INVALID",400);
  const body=await readOdooBridgeJson(request,8192);
  if(!body||typeof body!=="object"||Array.isArray(body))throw new CommerceError("MERCHANDISE_MAPPING_INVALID",400);
  const {action,...input}=body as Record<string,unknown>;
  if(typeof action!=="string"||!["provision","revoke","inspect"].includes(action))throw new CommerceError("MERCHANDISE_MAPPING_INVALID",400);
  if(action==="inspect"&&(Object.keys(input).join(" ")!=="accountUserId"||typeof input.accountUserId!=="string"))throw new CommerceError("MERCHANDISE_MAPPING_INVALID",400);
  const mappings=createMerchandiseAccountMappings({db:getD1().withSession("first-primary")});
  const result=action==="provision"?await mappings.provision(input):action==="revoke"?await mappings.revoke(input):await mappings.inspect(input.accountUserId as string);
  return Response.json(result,{headers});
 }catch(error){
  const known=error instanceof CommerceError||error instanceof OdooBridgeBodyError;
  return Response.json({code:known?error.code:"MERCHANDISE_MAPPING_UNAVAILABLE"},{status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?error.code==="PAYLOAD_TOO_LARGE"?413:400:503,headers});
 }
}
