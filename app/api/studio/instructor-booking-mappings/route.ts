import {getD1} from "../../../../db";
import {requireStudioOwner} from "../../../../lib/server/studio";
import {CommerceError} from "../../../../lib/domain/commerce-policy";
import {OdooBridgeBodyError,readOdooBridgeJson} from "../../../../lib/server/odoo-bridge-body";
import {createInstructorBookingMappings} from "../../../../lib/server/instructor-booking-mappings";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
const fail=(error:unknown)=>Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"BOOKING_MAPPING_UNAVAILABLE"},
 {status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?error.code==="PAYLOAD_TOO_LARGE"?413:400:503,headers});
function privateReply(response:Response){return new Response(response.body,{status:response.status,headers:{...Object.fromEntries(response.headers),...headers}});}
export async function POST(request:Request){
 const auth=await requireStudioOwner(request,{sameOrigin:true});if(auth.response)return privateReply(auth.response);
 try{
  if(new URL(request.url).search||request.headers.has("content-encoding")||!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))
   throw new CommerceError("BOOKING_MAPPING_INVALID",400);
  const input=await readOdooBridgeJson(request,8192),db=getD1().withSession("first-primary");
  const mapping=await createInstructorBookingMappings({db}).reviewed(auth.actor,input);
  return Response.json({mapping},{headers});
 }catch(error){return fail(error);}
}
