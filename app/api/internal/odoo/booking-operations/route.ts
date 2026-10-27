import {odooEnabled,odooDisabledResponse} from '../../../../../lib/server/odoo-enabled';
import {env} from "cloudflare:workers";
import {getD1} from "../../../../../db";
import {CommerceError} from "../../../../../lib/domain/commerce-policy";
import {validOdooBridgeAuthorization} from "../../../../../lib/server/odoo-bridge-auth";
import {OdooBridgeBodyError,readOdooBridgeJson} from "../../../../../lib/server/odoo-bridge-body";
import {createBookingOperationBridgeService} from "../../../../../lib/server/booking-operation-bridge";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
const fail=(code:string,status:number)=>Response.json({code},{status,headers});
export async function POST(request:Request){
 if(!odooEnabled())return odooDisabledResponse();
 const token=env.TNGO_ODOO_COMMERCE_TOKEN;
 if(!/^[a-f0-9]{64}$/.test(token??"")||token===env.TNGO_ODOO_CRM_TOKEN||token===env.TNGO_ODOO_CATALOG_TOKEN)return fail("BOOKING_OPERATION_BRIDGE_UNAVAILABLE",503);
 if(!validOdooBridgeAuthorization(request,token))return fail("UNAUTHORIZED",401);
 if(request.headers.has("origin")||request.headers.has("content-encoding")||new URL(request.url).search)return fail("BOOKING_OPERATION_BRIDGE_INVALID",400);
 try{
  const body=await readOdooBridgeJson(request,32768);
  return Response.json(await createBookingOperationBridgeService({db:getD1().withSession("first-primary")}).handle(body),{headers});
 }catch(error){
  if(error instanceof OdooBridgeBodyError)return fail(error.code,error.code==="PAYLOAD_TOO_LARGE"?413:400);
  if(error instanceof CommerceError)return fail(error.code,error.status);
  return fail("BOOKING_OPERATION_BRIDGE_UNAVAILABLE",503);
 }
}
