import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createCreatorTestCopySubscriptionTransport} from "./creator-test-copy-subscription-transport";
import {createCreatorTestCopySubscriptionService} from "./creator-test-copy-subscription-service";
type Database=D1Database|D1DatabaseSession;
export type CreatorTestCopyRuntimeOptions={db:Database;getApiKey:()=>Promise<string>;fetch?:typeof fetch;timeoutMs?:number};
function fail(code:string,status=403):never{throw new CommerceError(code,status);}
/** Protected QA-copy composition. Inject an isolated synthetic test DB only; existing
 * receipt identifiers do not distinguish native database origins. Never share production
 * mappings or observation storage. Credentials are injected by the server;
 * no discovery, native actions, mapping writes, access grants or public route are enabled. */
export function createCreatorTestCopyRuntime(options:CreatorTestCopyRuntimeOptions){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 if(!options||typeof options!=="object"||Object.keys(options).some(k=>!["db","getApiKey","fetch","timeoutMs"].includes(k))
  ||!options.db||typeof options.db.prepare!=="function"||typeof options.db.batch!=="function"||typeof options.getApiKey!=="function"
  ||options.fetch!==undefined&&typeof options.fetch!=="function"||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))fail("CREATOR_RECURRING_RUNTIME_INVALID",500);
 // Capture trusted dependencies once; later mutation of the caller's options has no effect.
 const db=options.db,getApiKey=options.getApiKey,fetchNative=options.fetch??fetch,timeoutMs=options.timeoutMs;
 async function observe(subscriptionId:string,revision:number,owner:boolean){
  if(typeof subscriptionId!=="string"||!/^creator_sub_[a-f0-9]{64}$/.test(subscriptionId)||!Number.isSafeInteger(revision)||revision<1)fail("CREATOR_MAPPING_INVALID",400);
  const context=getCustomerContext(),identity=context?.user?structuredClone(context.user):null;
  if(!context?.clerkSessionPresent||identity?.provider!=="clerk"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(identity.accountUserId))fail("ACCOUNT_REQUIRED",401);
  if(owner&&context.canUseOwnerMembership!==true)fail("CREATOR_MAPPING_OWNER_REQUIRED");
  function authority(){const current=getCustomerContext();
   if(!current?.clerkSessionPresent||creatorPostingCanonical(current.user)!==creatorPostingCanonical(identity)||owner&&current.canUseOwnerMembership!==true)fail("CREATOR_MAPPING_ACCOUNT_CHANGED");
  }
  const transport=createCreatorTestCopySubscriptionTransport({getApiKey:async()=>{authority();const key=await getApiKey();authority();return key;},fetch:async(input,init)=>{authority();const response=await fetchNative(input,init);try{authority();}catch(error){await response.body?.cancel().catch(()=>{});throw error;}return response;},...(timeoutMs===undefined?{}:{timeoutMs})});
  const guardedDb={prepare:db.prepare.bind(db),batch:async<T=unknown>(statements:D1PreparedStatement[])=>{authority();const result=await db.batch<T>(statements);authority();return result;}} as Database;
  const service=createCreatorTestCopySubscriptionService({db:guardedDb,read:async request=>{
   authority();const value=await transport.read(structuredClone(request));authority();return value;
  }});
  const result=await (owner?service.observeOwner(subscriptionId,revision):service.observeAccount(subscriptionId,revision));
  authority();return result;
 }
 return Object.freeze({observeOwner:(subscriptionId:string,revision:number)=>observe(subscriptionId,revision,true),observeAccount:(subscriptionId:string,revision:number)=>observe(subscriptionId,revision,false)});
}
