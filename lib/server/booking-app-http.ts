import {requireOdooEnabled} from './odoo-enabled';
import {getD1} from "../../db";
import {getCustomerContext} from "./customer-context";
import {requireSameOrigin} from "./request";
import {CommerceError} from "../domain/commerce-policy";
import {readOdooBridgeJson,OdooBridgeBodyError} from "./odoo-bridge-body";
import {createTngoNativeCommerceInterface} from "./odoo-native-commerce";
import {testSiteBookingComposition} from "./test-site-bookings";
import {workerSettings} from "./test-site-billing";
import {createInstructorAvailability} from "./instructor-availability";
import {getCustomerBookings,getInstructorBookings,requestBookingCancellation} from "./instructor-bookings";
export type BookingAppComposition={db:D1Database|D1DatabaseSession;native:ReturnType<typeof createTngoNativeCommerceInterface>;now?:()=>number};
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
const operationHeaders={...headers,"x-content-type-options":"nosniff"};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
/** The production routes and explicitly mounted isolated caller share these exact
 * boundaries. The default remains unconfigured; no environment or key discovery. */
export function createBookingAppHttp(compose:()=>BookingAppComposition|Promise<BookingAppComposition>=()=>{
 requireOdooEnabled();
 const db=getD1().withSession("first-primary");
 // Isolated test site only: free bookings against the Odoo test copy's Appointments.
 let test:BookingAppComposition|undefined;try{test=testSiteBookingComposition(workerSettings(),db);}catch{/* not configured */}
 if(test)return test;
 return {db,get native(){return createTngoNativeCommerceInterface({db});}};
}){
/** Only local identifiers and a prior account-scope token cross this public boundary. */
async function operationsPOST(request:Request){
 const user=getCustomerContext()?.user;
 if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers:operationHeaders});
 const denied=requireSameOrigin(request);
 if(denied){for(const [key,value]of Object.entries(operationHeaders))denied.headers.set(key,value);return denied;}
 try{
  if(new URL(request.url).search||request.headers.has("content-encoding"))throw new CommerceError("INVALID_BOOKING_REQUEST");
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))throw new CommerceError("JSON_REQUIRED");
  const value=await readOdooBridgeJson(request,4096);
  if(!object(value)||typeof value.action!=="string")throw new CommerceError("INVALID_BOOKING_REQUEST");
  const {action,...input}=value;
  if(!["reserve","cancel","read","reconcile"].includes(action))throw new CommerceError("INVALID_BOOKING_REQUEST");
  if(action==="read"||action==="reconcile"){
   if(Object.keys(input).sort().join(" ")!=="accountScope operationId"||typeof input.operationId!=="string"
    ||!/^booking_op_[a-f0-9]{64}$/.test(input.operationId)||typeof input.accountScope!=="string"
    ||! /^[a-f0-9]{64}$/.test(input.accountScope))throw new CommerceError("INVALID_BOOKING_REQUEST");
  }
  const service=(await compose()).native.bookings.requests;
  const result=action==="reserve"?await service.reserve(user,input):action==="cancel"?await service.cancel(user,input)
   :action==="read"?await service.get(user,input.operationId as string,input.accountScope as string)
   :await service.reconcile(user,input.operationId as string,input.accountScope as string);
  return Response.json(result,{headers:operationHeaders});
 }catch(error){
  return Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"BOOKING_REQUEST_UNAVAILABLE"},
   {status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?error.code==="PAYLOAD_TOO_LARGE"?413:400:503,headers:operationHeaders});
 }
}

async function availabilityPOST(request: Request, context: { params: Promise<{ slug: string }> }) {
 if (!getCustomerContext()?.user) return Response.json({ code: "ACCOUNT_REQUIRED" }, { status: 401, headers });
 const denied = requireSameOrigin(request);
 if (denied) { for (const [key,value] of Object.entries(headers)) denied.headers.set(key,value); return denied; }
 try {
  if (new URL(request.url).search) throw new CommerceError("AVAILABILITY_QUERY_INVALID");
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) throw new CommerceError("JSON_REQUIRED");
  const input = await readOdooBridgeJson(request, 2048);
  const {db,native,now} = await compose();
  // The native factory exposes its existing availability capability. A provider and
  // server-owned account/offering mappings must be installed before it returns slots.
  const service = createInstructorAvailability({ db, native: native.bookings.availability, canReserve: native.capabilities?.bookingReservations === "configured", readiness:native.bookings.readiness, now });
  return Response.json(await service.get((await context.params).slug, input), { headers });
 } catch (error) {
  return Response.json({ code: error instanceof CommerceError || error instanceof OdooBridgeBodyError ? error.code : "AVAILABILITY_UNAVAILABLE" },
   { status: error instanceof CommerceError ? error.status : error instanceof OdooBridgeBodyError ? error.code === "PAYLOAD_TOO_LARGE" ? 413 : 400 : 503, headers });
 }
}

const fail=(e:unknown)=>Response.json({code:e instanceof CommerceError||e instanceof OdooBridgeBodyError?e.code:"BOOKINGS_UNAVAILABLE"},
 {status:e instanceof CommerceError?e.status:e instanceof OdooBridgeBodyError?e.code==="PAYLOAD_TOO_LARGE"?413:400:503,headers});
async function bookingsGET(request:Request){
 const user=getCustomerContext()?.user;if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 if(new URL(request.url).search)return Response.json({code:"INVALID_QUERY"},{status:400,headers});
 try{return Response.json(await getCustomerBookings((await compose()).db,user),{headers});}catch(e){return fail(e);}
}
async function bookingsPOST(request:Request){
 const user=getCustomerContext()?.user;if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 const denied=requireSameOrigin(request);if(denied)return denied;
 if(new URL(request.url).search)return Response.json({code:"INVALID_QUERY"},{status:400,headers});
 try{
  const input=await readOdooBridgeJson(request,1024);
  if(!input||typeof input!=="object"||Array.isArray(input))throw new CommerceError("INVALID_BOOKING_REQUEST");
  const value=input as Record<string,unknown>;
  if(Object.keys(value).sort().join(" ")!=="action bookingId"||value.action!=="request_cancellation"||typeof value.bookingId!=="string")
   throw new CommerceError("INVALID_BOOKING_REQUEST");
  return Response.json(await requestBookingCancellation((await compose()).db,user,value.bookingId),{headers});
 }catch(e){return fail(e);}
}

async function instructorBookingsGET(request:Request){
 const user=getCustomerContext()?.user;if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 if(new URL(request.url).search)return Response.json({code:"INVALID_QUERY"},{status:400,headers});
 try{return Response.json(await getInstructorBookings((await compose()).db,user),{headers});}
 catch(e){return Response.json({code:e instanceof CommerceError?e.code:"BOOKINGS_UNAVAILABLE"},{status:e instanceof CommerceError?e.status:503,headers});}
}

return {operationsPOST,availabilityPOST,bookingsGET,bookingsPOST,instructorBookingsGET};
}
