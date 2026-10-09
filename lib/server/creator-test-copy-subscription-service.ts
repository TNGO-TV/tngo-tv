import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createCreatorRecurringMappings} from "./creator-native-subscription-mappings";
import {createCreatorTestCopySubscriptionReader,type CreatorRecurringRead} from "./creator-test-copy-subscription-reader";
import {observeNativeCreatorSubscription} from "./creator-native-subscription-observation";
type Database=D1Database|D1DatabaseSession;
const stable=creatorPostingCanonical;
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
/** Scoped server composition only. Callers supply the closed native reader; no default
 * credential, native action, public route, membership or recurring billing is enabled. */
export function createCreatorTestCopySubscriptionService({db,read}:{db:Database;read:(r:CreatorRecurringRead)=>Promise<unknown>}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const mappings=createCreatorRecurringMappings({db});
 async function observe(subscriptionId:string,expectedRevision:number,asOwner:boolean){
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)fail("CREATOR_MAPPING_INVALID",400);
  const context=getCustomerContext(),identity=context?.user?structuredClone(context.user):null;
  if(!identity||identity.provider!=="clerk")fail("ACCOUNT_REQUIRED",401);
  const owner=asOwner?await mappings.owner():null;
  const initial=await mappings.current(subscriptionId);
  if(!initial)fail("CREATOR_MAPPING_REQUIRED",404);
  if(initial.receipt.revision!==expectedRevision)fail("CREATOR_MAPPING_CHANGED");
  if(!asOwner&&initial.source.accountUserId!==identity.accountUserId)fail("CREATOR_MAPPING_ACCOUNT_REQUIRED",403);
  function assertIdentity(){if(stable(getCustomerContext()?.user)!==stable(identity)||asOwner&&getCustomerContext()?.canUseOwnerMembership!==true)fail("CREATOR_MAPPING_ACCOUNT_CHANGED",403);}
  const guards=()=>[mappings.guard(subscriptionId,initial.snapshot),...(owner?[mappings.ownerGuard(owner.email)]:[])];
  const guardedDb={prepare:db.prepare.bind(db),batch:async<T=unknown>(statements:D1PreparedStatement[])=>{
   assertIdentity();let result:D1Result<T>[];try{result=await db.batch<T>([...guards(),...statements,...guards()]);}catch(e){if(e instanceof CommerceError)throw e;fail("CREATOR_MAPPING_CHANGED");}assertIdentity();return result.slice(guards().length,-guards().length);
  }} as Database;
  const reader=createCreatorTestCopySubscriptionReader({read,mappings:{async get(id:string){
   assertIdentity();const current=await mappings.current(id);
   if(!current||current.snapshot!==initial.snapshot)fail("CREATOR_MAPPING_CHANGED");return current.receipt.mapping;
  }}});
  const result=await observeNativeCreatorSubscription(guardedDb,reader,subscriptionId);
  assertIdentity();try{await db.batch(guards());}catch{fail("CREATOR_MAPPING_CHANGED");}
  const latest=await mappings.current(subscriptionId);
  if(!latest||latest.snapshot!==initial.snapshot)fail("CREATOR_MAPPING_CHANGED");
  assertIdentity();return result;
 }
 return {provision:mappings.provision,revoke:mappings.revoke,inspect:mappings.inspect,
  observeOwner:(subscriptionId:string,revision:number)=>observe(subscriptionId,revision,true),
  observeAccount:(subscriptionId:string,revision:number)=>observe(subscriptionId,revision,false)};
}
