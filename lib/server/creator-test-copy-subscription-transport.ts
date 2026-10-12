import {CommerceError} from "../domain/commerce-policy";
import {CREATOR_TEST_COPY_RECURRING_FIELDS,type CreatorRecurringRead} from "./creator-test-copy-subscription-reader";
import {creatorPostingCanonical} from "./creator-native-posting";
const ORIGIN="https://tngo-tv-test-12102026.odoo.com",CONTEXT={allowed_company_ids:[1],website_id:1,active_test:false};
function fail(code:string,status=503):never{throw new CommerceError(code,status);}
/** Isolated QA-copy reads only. Requires existing authorized credentials after neutralization audit.
 * Deliberately separate from production transport: no origin override or URL rewriting. */
export function createCreatorTestCopySubscriptionTransport(options:{getApiKey:()=>Promise<string>;fetch?:typeof fetch;timeoutMs?:number}){
 if(typeof window!=="undefined"||!options||typeof options.getApiKey!=="function"||Object.keys(options).some(k=>!["getApiKey","fetch","timeoutMs"].includes(k))
  ||options.fetch!==undefined&&typeof options.fetch!=="function"
  ||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))fail("CREATOR_RECURRING_TRANSPORT_INVALID",500);
 const getApiKey=options.getApiKey,fetchNative=options.fetch??fetch,timeoutMs=options.timeoutMs;
 return Object.freeze({async read(request:CreatorRecurringRead):Promise<unknown>{
  let input:CreatorRecurringRead;try{input=structuredClone(request);}catch{fail("CREATOR_RECURRING_OPERATION_NOT_ALLOWED",400);}
  if(!input||Object.keys(input).sort().join(" ")!=="args method model"||!Object.hasOwn(CREATOR_TEST_COPY_RECURRING_FIELDS,input.model)||input.method!=="read"
   ||!input.args||Object.keys(input.args).sort().join(" ")!=="context fields ids"||!Array.isArray(input.args.ids)||input.args.ids.length!==1||!Number.isSafeInteger(input.args.ids[0])||input.args.ids[0]<1
   ||creatorPostingCanonical(input.args.context)!==creatorPostingCanonical(CONTEXT)||creatorPostingCanonical(input.args.fields)!==creatorPostingCanonical(CREATOR_TEST_COPY_RECURRING_FIELDS[input.model])
   ||input.model==="website"&&input.args.ids[0]!==1)fail("CREATOR_RECURRING_OPERATION_NOT_ALLOWED",400);
  let key:string;try{key=await getApiKey();}catch{fail("CREATOR_RECURRING_CREDENTIAL_UNAVAILABLE");}
  if(typeof key!=="string"||!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key))fail("CREATOR_RECURRING_CREDENTIAL_UNAVAILABLE");
  const url=ORIGIN+"/json/2/"+input.model+"/read",controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs??8000);
  try{
   const r=await fetchNative(url,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(input.args),redirect:"error",cache:"no-store",credentials:"omit",signal:controller.signal});
   if(r.redirected||r.url&&r.url!==url)fail("CREATOR_RECURRING_REDIRECT_REJECTED");
   if(r.status!==200){await r.body?.cancel().catch(()=>{});fail(r.status===401||r.status===403?"CREATOR_RECURRING_AUTH_UNAVAILABLE":"CREATOR_RECURRING_NATIVE_UNAVAILABLE");}
   if(!/^application\/json(?:;|$)/i.test(r.headers.get("content-type")??"")||!r.body)fail("CREATOR_RECURRING_RESPONSE_INVALID");
   const length=r.headers.get("content-length");if(length!==null&&(!/^\d+$/.test(length)||Number(length)>32768))fail("CREATOR_RECURRING_RESPONSE_TOO_LARGE");
   const reader=r.body.getReader(),chunks:Uint8Array[]=[];let size=0;
   const cancel=()=>{void reader.cancel().catch(()=>{});};controller.signal.addEventListener("abort",cancel,{once:true});
   try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>32768)fail("CREATOR_RECURRING_RESPONSE_TOO_LARGE");chunks.push(next.value);}}
   finally{controller.signal.removeEventListener("abort",cancel);await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(controller.signal.aborted)fail("CREATOR_RECURRING_TIMEOUT");
   const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
   try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{fail("CREATOR_RECURRING_RESPONSE_INVALID");}
  }catch(e){if(e instanceof CommerceError)throw e;fail(controller.signal.aborted?"CREATOR_RECURRING_TIMEOUT":"CREATOR_RECURRING_NATIVE_UNAVAILABLE");}
  finally{clearTimeout(timer);controller.abort();}
 }});
}
