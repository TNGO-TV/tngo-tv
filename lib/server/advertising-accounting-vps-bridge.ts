import {CommerceError} from "../domain/commerce-policy";
import {parseAdvertisingBridgeRequest,parseAdvertisingSponsorMapping,type AdvertisingBridgeObservation,type AdvertisingBridgeSource} from "../domain/advertising-accounting-bridge";
import {createAdvertisingBridgeClient} from "./advertising-accounting-bridge-client";
import {createOdooAdvertisingReader} from "./odoo-advertising-reader";
import {createOdooAdvertisingTransport} from "./odoo-advertising-transport";
type Client=ReturnType<typeof createAdvertisingBridgeClient>;
type Mapping=ReturnType<typeof parseAdvertisingSponsorMapping>;
type Store={transaction<T>(fn:(tx:{read():Promise<unknown>;write(value:unknown):Promise<void>})=>Promise<T>):Promise<T>};
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const stable=(v:unknown)=>JSON.stringify(v);
function assertSource(a:AdvertisingBridgeSource,b:AdvertisingBridgeSource){if(stable(a)!==stable(b))fail("ADVERTISING_REQUEST_CHANGED");}
/** Odoo remains on the protected VPS; Worker supplies minimal Stripe proof. No native writes, scheduler or generic RPC. */
export function createAdvertisingVpsBridge(options:{origin:string;client:Client;mappings:{get(account:string,channel:string):Promise<Mapping|null>};journal:Store;getApiKey:()=>Promise<string>;nativeFetch?:typeof fetch}){
 if(typeof window!=="undefined"||!["https://tngo.tv","https://tngotv.com"].includes(options.origin))fail("ADVERTISING_BRIDGE_CONFIGURATION_INVALID",500);
 const client=options.client;
 return {async run(requestId:string){
  parseAdvertisingBridgeRequest({operation:"read",requestId});
  const outcome=await options.journal.transaction(async tx=>{
   try{
    const state=await tx.read()??{schemaVersion:1,origin:options.origin,requestId,pending:null};
    if(!state||typeof state!=="object"||Array.isArray(state)||Object.keys(state).sort().join(" ")!=="origin pending requestId schemaVersion")fail("ADVERTISING_BRIDGE_JOURNAL_INVALID",503);
    const journal=state as {schemaVersion:1;origin:string;requestId:string;pending:AdvertisingBridgeObservation|null};
    if(journal.schemaVersion!==1||journal.origin!==options.origin||journal.requestId!==requestId)fail("ADVERTISING_BRIDGE_JOURNAL_INVALID",503);
    let envelope=journal.pending;
    if(envelope!==null){
     const parsed=parseAdvertisingBridgeRequest(envelope);
     if(parsed.operation!=="observe"||parsed.requestId!==requestId)fail("ADVERTISING_BRIDGE_JOURNAL_CONFLICT");
     if(stable(await options.mappings.get(parsed.mapping.accountUserId,parsed.mapping.channelId))!==stable(parsed.mapping))fail("ADVERTISING_MAPPING_ALREADY_BOUND");
    }else{
     const source=await client.read(requestId);
     const current=await options.mappings.get(source.source.sponsorAccountUserId,source.source.sponsorChannelId);
     if(!current)fail("ADVERTISING_SPONSOR_MAPPING_REQUIRED");const mapping=parseAdvertisingSponsorMapping(current);
     let intentId:string|null=null;const refunds=new Set<string>();
     const stripeRead=async(path:string)=>{
      const match=/^\/v1\/(payment_intents|charges|refunds)\/((?:pi|ch|re)_[A-Za-z0-9]{1,180})$/.exec(path);
      if(!match||match[1]==="payment_intents"&&!match[2].startsWith("pi_")||match[1]==="charges"&&!match[2].startsWith("ch_")||match[1]==="refunds"&&!match[2].startsWith("re_"))fail("ADVERTISING_PROVIDER_PROOF_UNAVAILABLE",503);
      if(match[1]==="payment_intents"){if(intentId&&intentId!==match[2])fail("ADVERTISING_PROVIDER_PROOF_UNAVAILABLE",503);intentId=match[2];}
      if(!intentId)fail("ADVERTISING_PROVIDER_PROOF_UNAVAILABLE",503);if(match[1]==="refunds")refunds.add(match[2]);
      const proof=await client.proof({operation:"payment-proof",requestId,requestSha256:source.requestSha256,mapping,
       providerProofRefs:{paymentIntentId:intentId,refundIds:match[1]==="refunds"?[match[2]]:[]}});
      if(!proof||typeof proof!=="object"||Array.isArray(proof)||Object.keys(proof).sort().join(" ")!=="charge intent refunds")fail("ADVERTISING_BRIDGE_RESPONSE_INVALID",503);
      const p=proof as {intent:{id:string};charge:{id:string};refunds:{id:string}[]};
      const result=match[1]==="payment_intents"?p.intent:match[1]==="charges"?p.charge:Array.isArray(p.refunds)&&p.refunds.length===1?p.refunds[0]:null;
      if(!result||result.id!==match[2])fail("ADVERTISING_BRIDGE_RESPONSE_INVALID",503);return result;
     };
     const reader=createOdooAdvertisingReader({read:createOdooAdvertisingTransport({getApiKey:options.getApiKey,fetch:options.nativeFetch}),
      sponsorMappings:{get:async(account,channel)=>{assertSource(await client.read(requestId),source);return options.mappings.get(account,channel);}},stripeRead});
     const result=await reader.get(source.source,source.nativeOrderId);
     assertSource(await client.read(requestId),source);
     envelope={operation:"observe",requestId,requestSha256:source.requestSha256,...result,
      providerProofRefs:result.observation.paidMinor>0&&intentId?{paymentIntentId:intentId,refundIds:[...refunds].sort()}:null};
     parseAdvertisingBridgeRequest(envelope);await tx.write({...journal,pending:envelope});
    }
    const receipt=await client.observe(envelope);
    await tx.write({...journal,pending:null});
    return {value:{ok:true,replayed:receipt.replayed}};
   }catch(error){return {error};}
  });
  if("error"in outcome)throw outcome.error;return outcome.value;
 }};
}
