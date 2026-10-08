import {getD1} from "../../../../../db";
import {requireStudioOwner} from "../../../../../lib/server/studio";
import {CommerceError} from "../../../../../lib/domain/commerce-policy";
import {OdooBridgeBodyError,readOdooBridgeJson} from "../../../../../lib/server/odoo-bridge-body";
import {createInstructorBookingMappings} from "../../../../../lib/server/instructor-booking-mappings";
type Context={params:Promise<{mappingId:string}>};
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
const fail=(error:unknown)=>Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"BOOKING_MAPPING_UNAVAILABLE"},
 {status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?error.code==="PAYLOAD_TOO_LARGE"?413:400:503,headers});
function privateReply(response:Response){return new Response(response.body,{status:response.status,headers:{...Object.fromEntries(response.headers),...headers}});}
async function id(request:Request,context:Context){
 const value=(await context.params).mappingId;
 if(!/^booking_mapping_[a-f0-9]{64}$/.test(value)||new URL(request.url).search)throw new CommerceError("BOOKING_MAPPING_NOT_FOUND",404);
 return value;
}
export async function GET(request:Request,context:Context){
 const auth=await requireStudioOwner(request);if(auth.response)return privateReply(auth.response);
 try{
  const mappingId=await id(request,context),db=getD1().withSession("first-primary");
  const result=await createInstructorBookingMappings({db}).snapshot(mappingId);
  const fresh=await requireStudioOwner(request);if(fresh.response)return privateReply(fresh.response);
  if(fresh.actor!==auth.actor)throw new CommerceError("BOOKING_MAPPING_OWNER_REQUIRED",403);
  return Response.json(result,{headers});
 }catch(error){return fail(error);}
}
export async function PATCH(request:Request,context:Context){
 const auth=await requireStudioOwner(request,{sameOrigin:true});if(auth.response)return privateReply(auth.response);
 try{
  const mappingId=await id(request,context);
  if(request.headers.has("content-encoding")||!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))
   throw new CommerceError("BOOKING_MAPPING_INVALID",400);
  const input:unknown=await readOdooBridgeJson(request,2048);
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).sort().join(" ")!=="action expectedVersion reason")
   throw new CommerceError("BOOKING_MAPPING_INVALID",400);
  const body=input as {action:unknown;expectedVersion:number;reason:string};
  if(body.action!=="revoke")throw new CommerceError("BOOKING_MAPPING_INVALID",400);
  const db=getD1().withSession("first-primary");
  return Response.json({mapping:await createInstructorBookingMappings({db}).revoke(auth.actor,mappingId,body.expectedVersion,body.reason)},{headers});
 }catch(error){return fail(error);}
}
