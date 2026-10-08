import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { CommerceError } from "../../../../lib/domain/commerce-policy";
import { getInstructorBookings } from "../../../../lib/server/instructor-bookings";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
export async function GET(request:Request){
 const user=getCustomerContext()?.user;if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 if(new URL(request.url).search)return Response.json({code:"INVALID_QUERY"},{status:400,headers});
 try{return Response.json(await getInstructorBookings(getD1().withSession("first-primary"),user),{headers});}
 catch(e){return Response.json({code:e instanceof CommerceError?e.code:"BOOKINGS_UNAVAILABLE"},{status:e instanceof CommerceError?e.status:503,headers});}
}
