import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {creatorPostingCanonical} from "./creator-native-posting";
import {CREATOR_TEST_COPY_UUID} from "./creator-test-copy-application";
import {createCreatorTestCopyHttp} from "./creator-test-copy-http";
import {createCreatorTestCopyNativeOwnership} from "./creator-test-copy-native-ownership";
type Database=D1Database|D1DatabaseSession;
const NATIVE="https://tngo-tv-test-12102026.odoo.com";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
export type CreatorTestCopyPrivateBinding={runtimeId:string;origin:string;accountUserId:string;expiresAt:string};
type Options={db:Database;binding:CreatorTestCopyPrivateBinding;getApiKey:()=>Promise<string>;fetch?:typeof fetch;timeoutMs?:number};
/** Apply only to a fresh, dedicated local acceptance database in the trusted setup step.
 * No default migration, provisioning endpoint, or request-time schema creation. */
export const CREATOR_TEST_COPY_PRIVATE_SCHEMA=`CREATE TABLE creator_test_copy_private_binding(
 id INTEGER PRIMARY KEY CHECK(id=1),runtime_id TEXT NOT NULL,application_origin TEXT NOT NULL,
 database_uuid TEXT NOT NULL,native_origin TEXT NOT NULL,company_id INTEGER NOT NULL CHECK(company_id=1),
 website_id INTEGER NOT NULL CHECK(website_id=1),account_user_id TEXT NOT NULL,expires_at TEXT NOT NULL);
 CREATE TRIGGER creator_copy_private_no_update BEFORE UPDATE ON creator_test_copy_private_binding BEGIN SELECT RAISE(ABORT,'immutable private binding'); END;
 CREATE TRIGGER creator_copy_private_no_delete BEFORE DELETE ON creator_test_copy_private_binding BEGIN SELECT RAISE(ABORT,'immutable private binding'); END;`;
function fail(code:string,status=503):never{throw new CommerceError(code,status);}
/** Mount once in the selected private server AFTER normal Clerk authentication.
 * Captures trusted inputs; never discovers credentials, trusts request identity headers,
 * provisions mappings, changes shared routes, or falls back to production bindings. */
export function createCreatorTestCopyBootstrap(options:Options){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 if(!options||!options.db||typeof options.db.prepare!=="function"||typeof options.db.batch!=="function"
  ||typeof options.getApiKey!=="function"||options.fetch!==undefined&&typeof options.fetch!=="function"
  ||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))fail("CREATOR_PRIVATE_CONFIGURATION_INVALID");
 const db=options.db,binding=Object.freeze({...options.binding}),getApiKey=options.getApiKey,send=options.fetch??fetch,timeout=options.timeoutMs??8000;
 let url:URL;try{url=new URL(binding.origin);}catch{fail("CREATOR_PRIVATE_CONFIGURATION_INVALID");}
 if(url.protocol!=="https:"||url.origin!==binding.origin||url.username||url.password
  ||["tngo.tv","tngotv.com","tngo-tv.zenas-capetown.chatgpt.site","tngo-tv-test-12102026.odoo.com"].includes(url.hostname)
  ||typeof binding.runtimeId!=="string"||!/^creator_private_[A-Za-z0-9_-]{16,100}$/.test(binding.runtimeId)
  ||typeof binding.accountUserId!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(binding.accountUserId)
  ||typeof binding.expiresAt!=="string"||!Number.isFinite(Date.parse(binding.expiresAt))||new Date(binding.expiresAt).toISOString()!==binding.expiresAt)fail("CREATOR_PRIVATE_CONFIGURATION_INVALID");
 const ownership=createCreatorTestCopyNativeOwnership({db});
 async function local(){
  if(Date.now()>=Date.parse(binding.expiresAt))fail("CREATOR_PRIVATE_BINDING_EXPIRED");
  let rows;try{rows=(await db.prepare("SELECT * FROM creator_test_copy_private_binding LIMIT 2").all<Record<string,unknown>>()).results;}catch{fail("CREATOR_PRIVATE_BINDING_UNAVAILABLE");}
  const row=rows?.[0];if(rows?.length!==1||!row||row.id!==1||row.runtime_id!==binding.runtimeId||row.application_origin!==binding.origin
   ||row.database_uuid!==CREATOR_TEST_COPY_UUID||row.native_origin!==NATIVE||row.company_id!==1||row.website_id!==1
   ||row.account_user_id!==binding.accountUserId||row.expires_at!==binding.expiresAt)fail("CREATOR_PRIVATE_BINDING_CHANGED");
 }
 async function nativeIdentity(check:()=>Promise<void>){
  const key=await getApiKey();await check();if(typeof key!=="string"||!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key))fail("CREATOR_PRIVATE_NATIVE_UNAVAILABLE");
  const target=NATIVE+"/json/2/ir.config_parameter/get_param",controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  try{
   const response=await send(target,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({key:"database.uuid",context:{allowed_company_ids:[1],website_id:1,active_test:false}}),redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal});
   if(response.status!==200||response.redirected||response.url!==target||!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")||!response.body){await response.body?.cancel().catch(()=>{});fail("CREATOR_PRIVATE_NATIVE_UNAVAILABLE");}
   const length=response.headers.get("content-length");if(length!==null&&(!/^\d+$/.test(length)||Number(length)>256)){await response.body.cancel().catch(()=>{});fail("CREATOR_PRIVATE_NATIVE_UNAVAILABLE");}
   const reader=response.body.getReader(),parts:Uint8Array[]=[];let size=0;
   const cancel=()=>{void reader.cancel().catch(()=>{});};controller.signal.addEventListener("abort",cancel,{once:true});
   try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>256)fail("CREATOR_PRIVATE_NATIVE_UNAVAILABLE");parts.push(next.value);}}
   finally{controller.signal.removeEventListener("abort",cancel);await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(controller.signal.aborted)fail("CREATOR_PRIVATE_NATIVE_UNAVAILABLE");
   const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
   if(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))!==CREATOR_TEST_COPY_UUID)fail("CREATOR_PRIVATE_NATIVE_IDENTITY_CHANGED");
  }catch(error){if(error instanceof CommerceError)throw error;fail("CREATOR_PRIVATE_NATIVE_UNAVAILABLE");}
  finally{clearTimeout(timer);controller.abort();}
 }
 return Object.freeze({origin:binding.origin,async dispatch(request:Request){
  try{
   if(new URL(request.url).origin!==binding.origin||request.method==="POST"&&request.headers.get("origin")!==binding.origin)fail("ORIGIN_FORBIDDEN",403);
   const context=getCustomerContext(),identity=creatorPostingCanonical(context?.user??null);
   const session=()=>{const current=getCustomerContext();if(!current?.clerkSessionPresent||current.user?.provider!=="clerk"||creatorPostingCanonical(current.user)!==identity)fail("ACCOUNT_REQUIRED",401);
    if(current.user.accountUserId!==binding.accountUserId)fail("CREATOR_COPY_OWNERSHIP_REQUIRED",403);};
   session();await local();session();const approved=await ownership.capture(binding.accountUserId);
   let verifiedAt=0;
   const authority=async(actual:Database,force=false)=>{if(actual!==db)fail("CREATOR_PRIVATE_BINDING_CHANGED");session();await local();await approved.assertCurrent();session();
    if(force||Date.now()-verifiedAt>=5000){await nativeIdentity(async()=>{session();await local();await approved.assertCurrent();session();});verifiedAt=Date.now();}
    session();await local();await approved.assertCurrent();session();return {applicationDatabaseUuid:CREATOR_TEST_COPY_UUID,nativeDatabaseUuid:CREATOR_TEST_COPY_UUID};};
   await authority(db,true);
   const dispatch=createCreatorTestCopyHttp({db,origin:binding.origin,getApiKey,fetch:send,timeoutMs:timeout,assertEnvironment:authority,invoiceMappings:{get:async()=>null}});
   const response=await dispatch(request);
   try{await authority(db,true);}catch(error){await response.body?.cancel().catch(()=>{});throw error;}
   return response;
  }catch(error){return Response.json({code:error instanceof CommerceError?error.code:"CREATOR_PRIVATE_UNAVAILABLE"},{status:error instanceof CommerceError?error.status:503,headers});}
 }});
}
