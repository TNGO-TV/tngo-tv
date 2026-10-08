import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { requireSameOrigin } from "../../../../lib/server/request";
import { CommerceError } from "../../../../lib/domain/commerce-policy";
import { readOdooBridgeJson, OdooBridgeBodyError } from "../../../../lib/server/odoo-bridge-body";
import { getCustomerBookings, requestBookingCancellation } from "../../../../lib/server/instructor-bookings";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
const fail=(e:unknown)=>Response.json({code:e instanceof CommerceError||e instanceof OdooBridgeBodyError?e.code:"BOOKINGS_UNAVAILABLE"},
 {status:e instanceof CommerceError?e.status:e instanceof OdooBridgeBodyError?e.code==="PAYLOAD_TOO_LARGE"?413:400:503,headers});
export async function GET(request:Request){
 const user=getCustomerContext()?.user;if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 if(new URL(request.url).search)return Response.json({code:"INVALID_QUERY"},{status:400,headers});
 try{return Response.json(await getCustomerBookings(getD1().withSession("first-primary"),user),{headers});}catch(e){return fail(e);}
}
export async function POST(request:Request){
 const user=getCustomerContext()?.user;if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 const denied=requireSameOrigin(request);if(denied)return denied;
 if(new URL(request.url).search)return Response.json({code:"INVALID_QUERY"},{status:400,headers});
 try{
  const input=await readOdooBridgeJson(request,1024);
  if(!input||typeof input!=="object"||Array.isArray(input))throw new CommerceError("INVALID_BOOKING_REQUEST");
  const value=input as Record<string,unknown>;
  if(Object.keys(value).sort().join(" ")!=="action bookingId"||value.action!=="request_cancellation"||typeof value.bookingId!=="string")
   throw new CommerceError("INVALID_BOOKING_REQUEST");
  return Response.json(await requestBookingCancellation(getD1().withSession("first-primary"),user,value.bookingId),{headers});
 }catch(e){return fail(e);}
}
