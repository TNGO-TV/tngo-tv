import {AsyncLocalStorage} from "node:async_hooks";
import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {createReviewedMerchandiseRuntime} from "./merchandise-reviewed-runtime";
import {createProtectedMerchandiseRefundRuntime} from "./merchandise-refund-runtime";
import {createOdooTestCopyMerchandiseJson2} from "./odoo-merchandise-json2";
import {createMerchandiseHttp} from "./merchandise-http";
import {createMerchandisePaymentHttp} from "./merchandise-payment-http";
import {createMerchandiseRefundHttp} from "./merchandise-refund-http";
import {createMerchandiseCreditHttp} from "./merchandise-credit-http";
import {createMerchandiseCustomerRoutes} from "./merchandise-customer-routes";
export const MERCHANDISE_TEST_DATABASE_UUID="aff2f581-1fb0-4b2d-b93a-286a0c4386bd";
export const MERCHANDISE_TEST_APPLICATION_ORIGIN="https://tngo-tv-testing.zenas-capetown.chatgpt.site";
type CustomerOptions=Parameters<typeof createReviewedMerchandiseRuntime>[0];
type RefundOptions=Parameters<typeof createProtectedMerchandiseRefundRuntime>[0];
type Configuration=CustomerOptions["configuration"]&Pick<RefundOptions["configuration"],"refund"|"credit">;
export type MerchandiseIsolatedOptions={
 db:D1DatabaseSession;configuration:Configuration;
 getOdooKey:()=>Promise<string>;getStripeTestKey:()=>Promise<string>;creditLineKeySecret:Uint8Array;
 /** Must independently verify the authenticated native UUID and this bound DB's immutable scope.
  * Caller labels are not evidence. Also reject expired/revoked executor authority. No default. */
 assertEnvironment:(db:D1DatabaseSession)=>Promise<{nativeDatabaseUuid:string;applicationDatabaseUuid:string}>;
 fetch:typeof fetch;resolve:NonNullable<CustomerOptions["resolve"]>;
};
function fail(code="MERCHANDISE_ISOLATED_CONFIGURATION_INVALID",status=503):never{throw new CommerceError(code,status);}
/** Concrete app caller: same HTTP handlers/customer routes and protected journals as the app.
 * Uses only supplied existing authority; installs no native actions, keys, sessions or mappings. */
export function createIsolatedMerchandiseApplication(options:MerchandiseIsolatedOptions){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 if(!options||Object.keys(options).sort().join(" ")!=="assertEnvironment configuration creditLineKeySecret db fetch getOdooKey getStripeTestKey resolve"
  ||!options.db||typeof options.db.prepare!=="function"||typeof options.db.batch!=="function"
  ||typeof options.resolve!=="function"||typeof options.assertEnvironment!=="function"||typeof options.fetch!=="function"||typeof options.getOdooKey!=="function"||typeof options.getStripeTestKey!=="function"
  ||!options.configuration||options.configuration.origin!==MERCHANDISE_TEST_APPLICATION_ORIGIN||!options.configuration.credit
  ||!(options.creditLineKeySecret instanceof Uint8Array)||options.creditLineKeySecret.length!==32)fail();
 const identities=new AsyncLocalStorage<{user:unknown;owner:boolean}>();
 const raw=options.db,configuration=structuredClone(options.configuration),attest=options.assertEnvironment,send=options.fetch,resolve=options.resolve;
 const odooKey=options.getOdooKey,stripeKey=options.getStripeTestKey,creditSecret=options.creditLineKeySecret.slice();
 async function environment(){
  let proof;try{proof=await attest(raw);}catch{fail("MERCHANDISE_ISOLATED_AUTHORITY_UNAVAILABLE");}
  if(!proof||Object.keys(proof).sort().join(" ")!=="applicationDatabaseUuid nativeDatabaseUuid"||proof.nativeDatabaseUuid!==MERCHANDISE_TEST_DATABASE_UUID||proof.applicationDatabaseUuid!==MERCHANDISE_TEST_DATABASE_UUID)fail("MERCHANDISE_ISOLATED_DATABASE_CHANGED",409);
 }
 function session(){
  const context=getCustomerContext(),user=context?.user,captured=identities.getStore();
  if(!captured||!context?.clerkSessionPresent||user?.provider!=="clerk"||JSON.stringify(user)!==JSON.stringify(captured.user)||(context.canUseOwnerMembership===true)!==captured.owner)fail("ACCOUNT_REQUIRED",401);
 }
 const db={prepare:raw.prepare.bind(raw),batch:async<T=unknown>(statements:D1PreparedStatement[])=>{
  session();await environment();const result=await raw.batch<T>(statements);await environment();session();return result;
 }} as D1DatabaseSession;
 const protectedFetch:typeof fetch=async(input,init)=>{
  await environment();session();const response=await send(input,init);
  try{await environment();session();}catch(error){await response.body?.cancel().catch(()=>{});throw error;}return response;
 };
 const credential=(read:()=>Promise<string>)=>async()=>{await environment();session();const value=await read();await environment();session();return value;};
 const {refund,credit,...customerConfiguration}=configuration;
 const refundConfiguration={origin:configuration.origin,providerId:configuration.providerId,stripeAccountId:configuration.stripeAccountId,publishableKey:configuration.publishableKey,delivery:configuration.delivery,refund,credit};
 const dependencies={db,getOdooKey:credential(odooKey),getStripeTestKey:credential(stripeKey),fetch:protectedFetch};
 async function customer(bound:D1DatabaseSession,origin:string){
  if(bound!==db||origin!==configuration.origin)fail("MERCHANDISE_ISOLATED_BINDING_CHANGED",409);
  session();await environment();
  const runtime=await createReviewedMerchandiseRuntime({...dependencies,configuration:customerConfiguration,resolve:async lines=>{await environment();session();const result=await resolve(structuredClone(lines));await environment();session();return result;}},createOdooTestCopyMerchandiseJson2,"https://tngo-tv-qa-20261008.odoo.com");
  await environment();return runtime;
 }
 async function owner(bound:D1DatabaseSession,origin:string,accountUserId:string){
  if(bound!==db||origin!==configuration.origin)fail("MERCHANDISE_ISOLATED_BINDING_CHANGED",409);
  session();await environment();
  const runtime=await createProtectedMerchandiseRefundRuntime({...dependencies,accountUserId,configuration:refundConfiguration,creditLineKeySecret:creditSecret},createOdooTestCopyMerchandiseJson2);
  await environment();return runtime;
 }
 const database=()=>db;
 const routes=createMerchandiseCustomerRoutes(createMerchandiseHttp(customer,database));
 const payment=createMerchandisePaymentHttp(async(bound,origin)=>(await customer(bound,origin)).payments,database);
 const refundRequest=createMerchandiseRefundHttp(owner,database),creditRequest=createMerchandiseCreditHttp(owner,database);
 async function dispatch(request:Request):Promise<Response>{
  try{
   const url=new URL(request.url);
   if(url.origin!==configuration.origin)fail("MERCHANDISE_ISOLATED_ORIGIN_INVALID",400);
   // This caller consumes an already-authenticated server context; it cannot create a session.
   session();await environment();
   let response:Response;
   const match=/^\/api\/account\/merchandise\/orders\/(merch_[a-f0-9]{64})(?:\/(invoice|payment))?$/.exec(url.pathname);
   const call=(route:Record<string,(request:Request)=>Promise<Response>>)=>{
    const handler=Object.hasOwn(route,request.method)?route[request.method]:null;
    return handler?handler(request):Promise.resolve(Response.json({code:"METHOD_NOT_ALLOWED"},{status:405,headers:{allow:Object.keys(route).join(", ")}}));
   };
   if(url.pathname==="/api/account/merchandise/cart")response=await call(routes.cart);
   else if(url.pathname==="/api/account/merchandise/orders")response=await call(routes.orders);
   else if(url.pathname==="/api/studio/merchandise-refunds")response=await refundRequest(request);
   else if(url.pathname==="/api/studio/merchandise-credits")response=await creditRequest(request);
   else if(match){
    const context={params:Promise.resolve({orderId:match[1]})};
    if(match[2]==="payment")response=await payment(request,match[1]);
    else if(match[2]==="invoice")response=await call({POST:req=>routes.invoice.POST(req,context)});
    else response=await call({GET:req=>routes.order.GET(req,context),POST:req=>routes.order.POST(req,context)});
   }else response=Response.json({code:"NOT_FOUND"},{status:404});
   await environment();session();response.headers.set("cache-control","private, no-store");response.headers.set("referrer-policy","no-referrer");return response;
  }catch(error){return Response.json({code:error instanceof CommerceError?error.code:"MERCHANDISE_ISOLATED_UNAVAILABLE"},{status:error instanceof CommerceError?error.status:503,headers:{"cache-control":"private, no-store","referrer-policy":"no-referrer"}});}
 }
 return Object.freeze({fetch(request:Request):Promise<Response>{
  const context=getCustomerContext();
  return identities.run({user:context?.user?structuredClone(context.user):null,owner:context?.canUseOwnerMembership===true},()=>dispatch(request));
 }});
}
