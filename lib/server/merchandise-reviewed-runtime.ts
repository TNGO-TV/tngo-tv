import type {createOdooMerchandiseJson2} from "./odoo-merchandise-json2";
import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {createMerchandiseAccountMappings} from "./merchandise-account-mappings";
import {createProtectedMerchandiseRuntime} from "./merchandise-protected-runtime";
/** Captures one reviewed customer revision per request. Registry reads always use raw DB;
 * commerce writes assert its exact receipt before and after in the same atomic batch. */
export async function createReviewedMerchandiseRuntime(options:Omit<Parameters<typeof createProtectedMerchandiseRuntime>[0],"approvedAccount">,transportFactory?:typeof createOdooMerchandiseJson2,nativeOrigin?:Parameters<typeof createProtectedMerchandiseRuntime>[2]){
 const raw=options.db,send=options.fetch??fetch,identity=getCustomerContext()?.user?structuredClone(getCustomerContext()!.user!):null;
 function scope(){const c=getCustomerContext();if(!identity||!c?.clerkSessionPresent||identity.provider!=="clerk"||JSON.stringify(c.user)!==JSON.stringify(identity))throw new CommerceError("PAYMENT_ACCOUNT_REQUIRED",403);}
 scope();const mappings=createMerchandiseAccountMappings({db:raw}),captured=await mappings.capture(identity!.accountUserId);scope();
 async function check(){scope();try{await raw.batch([captured.guardStatement]);}catch{throw new CommerceError("MERCHANDISE_MAPPING_CHANGED",409);}scope();}
 const guardedDb={prepare:raw.prepare.bind(raw),batch:async<T=unknown>(statements:D1PreparedStatement[])=>{
  scope();let result:D1Result<T>[];
  try{result=await raw.batch<T>([captured.guardStatement,...statements,captured.guardStatement]);}catch(error){scope();await check();throw error;}
  scope();return result.slice(1,-1);
 }} as D1DatabaseSession;
 const guardedFetch:typeof fetch=async(input,init)=>{
  await check();const response=await send(input,init);
  try{await check();}catch(error){await response.body?.cancel().catch(()=>{});throw error;}return response;
 };
 const runtime=createProtectedMerchandiseRuntime({...options,db:guardedDb,fetch:guardedFetch,approvedAccount:async account=>{
  if(account!==identity!.accountUserId)throw new CommerceError("PAYMENT_ACCOUNT_REQUIRED",403);await check();return structuredClone(captured.approvedAccount);
 }},transportFactory,nativeOrigin);
 function guarded<T extends object>(service:T):T{
  return Object.fromEntries(Object.entries(service).map(([name,method])=>[name,typeof method!=="function"?method:async(...args:unknown[])=>{await check();const result=await Reflect.apply(method,service,args);await check();return result;}])) as T;
 }
 return {origin:runtime.origin,commerce:guarded(runtime.commerce),payments:guarded(runtime.payments)};
}
