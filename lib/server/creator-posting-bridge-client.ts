import {CommerceError} from "../domain/commerce-policy";
import {CREATOR_POSTING_BRIDGE_MAX_BYTES,parseCreatorPostingBridgeInput,parseCreatorPostingSnapshot,exactCreatorObject,type CreatorPostingDescriptor,type CreatorPostingBridgeInput} from "../domain/creator-posting-bridge";
import {creatorPostingCanonical} from "./creator-native-posting";
function fail(code:string,status=503):never{throw new CommerceError(code,status);}
const MAX=32768;
const errors=new Set(["CREATOR_BRIDGE_INVALID_REQUEST","CREATOR_INVOICE_NOT_FOUND","CREATOR_POSTING_NOT_PREPARED","CREATOR_POSTING_SOURCE_CHANGED","CREATOR_POSTING_SCOPE_CHANGED","CREATOR_POSTING_DESCRIPTOR_CHANGED","CREATOR_POSTING_RECEIPT_UNAVAILABLE","CREATOR_POSTING_SAVE_UNAVAILABLE","CREATOR_POSTING_OBSERVATION_EXPIRED","UNAUTHORIZED","NOT_CONFIGURED"]);
/** The dedicated commerce capability speaks one endpoint, never arbitrary app/native/provider RPC. */
export function createCreatorPostingBridgeClient(options:{origin:string;token:string;fetch?:typeof fetch;timeoutMs?:number}){
 if(typeof window!=="undefined"||!["https://tngo.tv","https://tngotv.com"].includes(options.origin)||!/^[a-f0-9]{64}$/.test(options.token)
  ||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>120000))fail("CREATOR_BRIDGE_CONFIGURATION_INVALID",500);
 const send=options.fetch??fetch,url=options.origin+"/api/internal/odoo/creator-invoices";
 async function request(input:unknown){
  const canonical=parseCreatorPostingBridgeInput(input),body=JSON.stringify(canonical);
  if(new TextEncoder().encode(body).length>CREATOR_POSTING_BRIDGE_MAX_BYTES)fail("CREATOR_BRIDGE_PAYLOAD_TOO_LARGE",400);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??15000);
  try{
   const r=await send(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal,
    headers:{authorization:"Bearer "+options.token,"content-type":"application/json",accept:"application/json"},body});
   if(r.redirected||r.url&&r.url!==url)fail("CREATOR_BRIDGE_REDIRECT_REJECTED");
   if(!/^application\/json(?:;|$)/i.test(r.headers.get("content-type")??"")||!r.body)fail("CREATOR_BRIDGE_RESPONSE_INVALID");
   const length=r.headers.get("content-length");
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX))fail("CREATOR_BRIDGE_RESPONSE_TOO_LARGE");
   const reader=r.body.getReader(),chunks:Uint8Array[]=[];let total=0;
   const cancel=()=>{void reader.cancel().catch(()=>{});};controller.signal.addEventListener("abort",cancel,{once:true});
   try{for(;;){const next=await reader.read();if(next.done)break;total+=next.value.length;if(total>MAX)fail("CREATOR_BRIDGE_RESPONSE_TOO_LARGE");chunks.push(next.value);}}
   finally{controller.signal.removeEventListener("abort",cancel);await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(controller.signal.aborted)fail("CREATOR_BRIDGE_TIMEOUT");
   const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
   let value:unknown;try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{fail("CREATOR_BRIDGE_RESPONSE_INVALID");}
   if(r.status!==200){
    const code=value&&typeof value==="object"&&"error"in value?((value as {error?:{code?:unknown}}).error?.code):value&&typeof value==="object"&&"code"in value?(value as {code:unknown}).code:null;
    fail(typeof code==="string"&&errors.has(code)?code:"CREATOR_BRIDGE_HTTP_FAILED",r.status===409?409:503);
   }
   return value;
  }catch(e){if(e instanceof CommerceError)throw e;fail(controller.signal.aborted?"CREATOR_BRIDGE_TIMEOUT":"CREATOR_BRIDGE_UNAVAILABLE");}
  finally{clearTimeout(timer);controller.abort();}
 }
 return {
  async prepare(invoiceId:string,descriptor:CreatorPostingDescriptor){const v=await parseCreatorPostingSnapshot(await request({operation:"prepare",invoiceId,descriptor}));if(v.invoiceId!==invoiceId||creatorPostingCanonical(v.descriptor)!==creatorPostingCanonical(descriptor))fail("CREATOR_BRIDGE_RESPONSE_INVALID");return v;},
  async read(invoiceId:string){const v=await parseCreatorPostingSnapshot(await request({operation:"read",invoiceId}));if(v.invoiceId!==invoiceId)fail("CREATOR_BRIDGE_RESPONSE_INVALID");return v;},
  async confirm(input:Extract<CreatorPostingBridgeInput,{operation:"confirm"}>){
   const v=await request(input);
   if(!exactCreatorObject(v,"accepted invoiceId replayed requestSha256 result status")||v.accepted!==true||v.invoiceId!==input.invoiceId
    ||v.requestSha256!==input.requestSha256||typeof v.replayed!=="boolean"||!["posted","source_changed"].includes(String(v.status))
    ||creatorPostingCanonical(v.result)!==creatorPostingCanonical(input.result))fail("CREATOR_BRIDGE_RESPONSE_INVALID");
   return v as {accepted:true;invoiceId:string;replayed:boolean;requestSha256:string;result:typeof input.result;status:"posted"|"source_changed"};
  },
 };
}
