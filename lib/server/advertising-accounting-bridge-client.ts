import {CommerceError} from "../domain/commerce-policy";
import {ADVERTISING_BRIDGE_MAX_BYTES,parseAdvertisingBridgeRequest,parseAdvertisingBridgeSource,
 type AdvertisingBridgeObservation,type AdvertisingBridgeProof,type AdvertisingBridgeReceipt} from "../domain/advertising-accounting-bridge";
function fail(code:string,status=503):never{throw new CommerceError(code,status);}
const MAX=32768;
const errors=new Set(["ADVERTISING_BRIDGE_INVALID_REQUEST","ADVERTISING_REQUEST_NOT_FOUND","ADVERTISING_REQUEST_EVIDENCE_UNAVAILABLE","ADVERTISING_OWNER_REQUIRED",
 "ADVERTISING_REQUEST_CHANGED","ADVERTISING_OBSERVATION_CHANGED","ADVERTISING_MAPPING_ALREADY_BOUND","ADVERTISING_MAPPING_UNAVAILABLE",
 "ADVERTISING_REVIEW_CHANGED","ADVERTISING_REVIEW_REQUIRED","ADVERTISING_SPONSOR_UNAVAILABLE","ADVERTISING_OBSERVATION_EXPIRED",
 "ADVERTISING_PROVIDER_PROOF_UNAVAILABLE","ADVERTISING_PROVIDER_PROOF_MISMATCH","ADVERTISING_REQUEST_RECEIPT_CONFLICT","UNAUTHORIZED","NOT_CONFIGURED"]);
/** The dedicated commerce capability speaks one endpoint, never arbitrary app/native/provider RPC. */
export function createAdvertisingBridgeClient(options:{origin:string;token:string;fetch?:typeof fetch;timeoutMs?:number}){
 if(typeof window!=="undefined"||!["https://tngo.tv","https://tngotv.com"].includes(options.origin)||!/^[a-f0-9]{64}$/.test(options.token)
  ||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>120000))fail("ADVERTISING_BRIDGE_CONFIGURATION_INVALID",500);
 const send=options.fetch??fetch,url=options.origin+"/api/internal/odoo/advertising-accounting";
 async function request(input:unknown){
  const canonical=parseAdvertisingBridgeRequest(input),body=JSON.stringify(canonical);
  if(new TextEncoder().encode(body).length>ADVERTISING_BRIDGE_MAX_BYTES)fail("ADVERTISING_BRIDGE_PAYLOAD_TOO_LARGE",400);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??15000);
  try{
   const r=await send(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal,
    headers:{authorization:"Bearer "+options.token,"content-type":"application/json",accept:"application/json"},body});
   if(r.redirected||r.url&&r.url!==url)fail("ADVERTISING_BRIDGE_REDIRECT_REJECTED");
   if(!/^application\/json(?:;|$)/i.test(r.headers.get("content-type")??"")||!r.body)fail("ADVERTISING_BRIDGE_RESPONSE_INVALID");
   const length=r.headers.get("content-length");
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX))fail("ADVERTISING_BRIDGE_RESPONSE_TOO_LARGE");
   const reader=r.body.getReader(),chunks:Uint8Array[]=[];let total=0;
   const cancel=()=>{void reader.cancel().catch(()=>{});};controller.signal.addEventListener("abort",cancel,{once:true});
   try{for(;;){const next=await reader.read();if(next.done)break;total+=next.value.length;if(total>MAX)fail("ADVERTISING_BRIDGE_RESPONSE_TOO_LARGE");chunks.push(next.value);}}
   finally{controller.signal.removeEventListener("abort",cancel);await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(controller.signal.aborted)fail("ADVERTISING_BRIDGE_TIMEOUT");
   const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
   let value:unknown;try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{fail("ADVERTISING_BRIDGE_RESPONSE_INVALID");}
   if(r.status!==200){
    const code=value&&typeof value==="object"&&"error"in value?((value as {error?:{code?:unknown}}).error?.code):value&&typeof value==="object"&&"code"in value?(value as {code:unknown}).code:null;
    fail(typeof code==="string"&&errors.has(code)?code:"ADVERTISING_BRIDGE_HTTP_FAILED",r.status===409?409:503);
   }
   return value;
  }catch(e){if(e instanceof CommerceError)throw e;fail(controller.signal.aborted?"ADVERTISING_BRIDGE_TIMEOUT":"ADVERTISING_BRIDGE_UNAVAILABLE");}
  finally{clearTimeout(timer);controller.abort();}
 }
 return {
  async read(requestId:string){const v=parseAdvertisingBridgeSource(await request({operation:"read",requestId}));if(v.requestId!==requestId)fail("ADVERTISING_BRIDGE_RESPONSE_INVALID");return v;},
  async observe(input:AdvertisingBridgeObservation):Promise<AdvertisingBridgeReceipt>{
   const v=await request(input);
   if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).sort().join(" ")!=="accepted contractId observationId replayed requestId")fail("ADVERTISING_BRIDGE_RESPONSE_INVALID");
   const r=v as AdvertisingBridgeReceipt;
   if(r.accepted!==true||r.requestId!==input.requestId||!/^ad_contract_[a-f0-9]{64}$/.test(r.contractId)||typeof r.replayed!=="boolean"||!/^ad_observation_[a-f0-9]{64}$/.test(r.observationId))fail("ADVERTISING_BRIDGE_RESPONSE_INVALID");
   return r;
  },
  proof(input:AdvertisingBridgeProof){return request(input);},
 };
}
