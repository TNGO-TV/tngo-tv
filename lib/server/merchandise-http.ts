import {odooEnabled,odooDisabledResponse} from './odoo-enabled';
import { getD1 } from "../../db";
import { getCustomerContext } from "./customer-context";
import { requireSameOrigin } from "./request";
import { OdooBridgeBodyError, readOdooBridgeJson } from "./odoo-bridge-body";
import { CommerceError } from "../domain/commerce-policy";
import { env } from "cloudflare:workers";
import { createMerchandiseCommerce } from "./merchandise-commerce";
import { isTestSiteOrigin } from "./clerk-customer";
import { ODOO_TEST_COPY, asMerchandiseGateway, createOdooClaims, createPinnedOdooCall, createShopStripe, createStripeOdooMerchandiseGateway } from "./merchandise-stripe-odoo";
export const merchandiseHeaders={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
export function createMerchandiseHttp(compose?:(db:D1DatabaseSession,origin:string)=>{origin:string;commerce:ReturnType<typeof createMerchandiseCommerce>}|Promise<{origin:string;commerce:ReturnType<typeof createMerchandiseCommerce>}>,database:()=>D1DatabaseSession=()=>getD1().withSession("first-primary")){
 return async function merchandiseRequest(request:Request,callback:(service:ReturnType<typeof createMerchandiseCommerce>,account:string,input:unknown)=>Promise<unknown>){
 if(!compose&&!odooEnabled())return odooDisabledResponse();
 const user=getCustomerContext()?.user;
 if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers:merchandiseHeaders});
 if(new URL(request.url).search)return Response.json({code:"INVALID_MERCHANDISE_QUERY"},{status:400,headers:merchandiseHeaders});
 try{
  let input:unknown=null;
  if(request.method!=="GET"){
   const denied=requireSameOrigin(request);if(denied){for(const [name,value] of Object.entries(merchandiseHeaders))denied.headers.set(name,value);return denied;}
   if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))throw new CommerceError("JSON_REQUIRED");
   input=await readOdooBridgeJson(request,16384);
  }
  const db=database(),origin=new URL(request.url).origin;
  const runtime=await compose?.(db,origin);
  if(runtime&&runtime.origin!==origin)throw new CommerceError("PAYMENT_ORIGIN_INVALID",400);
  const result=await callback(runtime?.commerce??createMerchandiseCommerce({db}),user.accountUserId,input);
  if(result instanceof Response){for(const [name,value] of Object.entries(merchandiseHeaders))result.headers.set(name,value);return result;}
  return Response.json(result,{headers:merchandiseHeaders});
 }catch(error){
  const status=error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?(error.code==="PAYLOAD_TOO_LARGE"?413:400):503;
  return Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"MERCHANDISE_UNAVAILABLE"},{status,headers:merchandiseHeaders});
 }
};
}
/**
 * Production stays unconfigured. Only the isolated test site (TNGO_ENVIRONMENT=test,
 * its exact workers.dev origin, Stripe TEST key) gets the Stripe-paid, Odoo-back-office
 * shop, and only against the pinned Odoo test copy.
 */
export function testSiteShopRuntime(source:Record<string,string|undefined>,origin:string,db:D1DatabaseSession){
 if(source.ODOO_ENABLED!=="true"||source.TNGO_ENVIRONMENT!=="test"||!isTestSiteOrigin(origin))return undefined;
 const odooKey=source.ODOO_TEST_COPY_API_KEY?.trim(),stripeKey=source.STRIPE_TEST_SECRET_KEY?.trim()??"";
 const pricelistId=Number(source.TNGO_SHOP_ODOO_PRICELIST_ID),carrierId=Number(source.TNGO_SHOP_ODOO_CARRIER_ID),journalId=Number(source.TNGO_SHOP_ODOO_JOURNAL_ID);
 if(!odooKey||!/^(?:sk|rk)_test_/.test(stripeKey)||![pricelistId,carrierId,journalId].every(value=>Number.isSafeInteger(value)&&value>0))return undefined;
 const gateway=createStripeOdooMerchandiseGateway({call:createPinnedOdooCall({...ODOO_TEST_COPY,apiKey:odooKey}),stripe:createShopStripe(stripeKey),config:{pricelistId,carrierId,journalId,returnOrigin:origin},claim:createOdooClaims(db)});
 return {origin,commerce:createMerchandiseCommerce({db,gateway:asMerchandiseGateway(gateway)})};
}
function workerSettings():Record<string,string|undefined>{
 // Unit-test harnesses load this module without the Worker environment.
 try{return env as unknown as Record<string,string|undefined>;}catch{return {};}
}
const enabledMerchandiseRequest=createMerchandiseHttp((db,origin)=>testSiteShopRuntime(workerSettings(),origin,db)??{origin,commerce:createMerchandiseCommerce({db})});

export const merchandiseRequest:typeof enabledMerchandiseRequest=(...args)=>odooEnabled()?enabledMerchandiseRequest(...args):Promise.resolve(odooDisabledResponse());
