import {CommerceError} from "../domain/commerce-policy";
import {parseCreatorSettlementDescriptor,parseCreatorSettlementBridgeInput,creatorSettlementDescriptorHash,validateCreatorSettlementResult,type CreatorSettlementBridgeInput,type CreatorSettlementDescriptor} from "../domain/creator-settlement-bridge";
import {exactCreatorObject} from "../domain/creator-posting-bridge";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createCreatorSettlementBridgeClient} from "./creator-settlement-bridge-client";
import {createCreatorNativeSettlementTransport} from "./creator-native-settlement-transport";
import {sha256Hex} from "./crypto";
type Store={transaction<T>(fn:(tx:{read():Promise<unknown>;write(value:unknown):Promise<void>})=>Promise<T>):Promise<T>};
type Confirmation=Extract<CreatorSettlementBridgeInput,{operation:"confirm"}>;
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
/** Single-invoice test settlement; protected credentials and crash journal stay on VPS.
 * No listener, timer, provider payment or production activation is installed. */
export function createCreatorSettlementVpsBridge(options:{origin:string;client:ReturnType<typeof createCreatorSettlementBridgeClient>;
 descriptor:()=>Promise<CreatorSettlementDescriptor>;journal:Store;getApiKey:()=>Promise<string>;nativeFetch?:typeof fetch}){
 if(typeof window!=="undefined"||!["https://tngo.tv","https://tngotv.com"].includes(options.origin))fail("CREATOR_SETTLEMENT_BRIDGE_CONFIGURATION_INVALID",500);
 return {async run(invoiceId:string){
  parseCreatorSettlementBridgeInput({operation:"read",invoiceId});
  const outcome=await options.journal.transaction(async tx=>{
   try{
    const descriptor=parseCreatorSettlementDescriptor(await options.descriptor()),descriptorSha256=await creatorSettlementDescriptorHash(descriptor);
    const raw=await tx.read();let pending:Confirmation|null=null;
    if(raw!==null){
     if(!exactCreatorObject(raw,"descriptorSha256 invoiceId origin pending requestSha256 schemaVersion")||raw.schemaVersion!==1||raw.origin!==options.origin
      ||raw.invoiceId!==invoiceId||raw.descriptorSha256!==descriptorSha256||typeof raw.requestSha256!=="string"||!/^[a-f0-9]{64}$/.test(raw.requestSha256))fail("CREATOR_SETTLEMENT_BRIDGE_JOURNAL_CONFLICT",503);
     if(raw.pending!==null){const p=parseCreatorSettlementBridgeInput(raw.pending);
      if(p.operation!=="confirm"||p.invoiceId!==invoiceId||p.requestSha256!==raw.requestSha256||p.descriptorSha256!==descriptorSha256)fail("CREATOR_SETTLEMENT_BRIDGE_JOURNAL_CONFLICT",503);pending=p;}
    }
    // Recover a persisted acknowledgement by its immutable request, even if prepare
    // would now advance to a newer cumulative refund after a lost HTTP reply.
    const prepared=pending?await options.client.read(invoiceId,pending.requestSha256):await options.client.prepare(invoiceId,descriptor);
    if(!same(prepared.descriptor,descriptor))fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
    if(raw&&raw.requestSha256!==prepared.request.requestSha256){
     const previous=await options.client.read(invoiceId,raw.requestSha256 as string);
     if(!previous.confirmation)fail("CREATOR_SETTLEMENT_BRIDGE_JOURNAL_CONFLICT",503);
    }
    const state={schemaVersion:1,origin:options.origin,invoiceId,requestSha256:prepared.request.requestSha256,descriptorSha256,pending:null};
    const native=createCreatorNativeSettlementTransport({getApiKey:options.getApiKey,actionId:descriptor.actionId,postingActionId:prepared.posting.descriptor.actionId,fetch:options.nativeFetch});
    await native.verifyDescriptor(descriptor,prepared.posting.descriptor);
    const request=prepared.request;
    let observation=await native.observe(request,prepared.posting);
    if(pending){
     if(!observation.result||!same(pending.result,observation.result))fail("CREATOR_SETTLEMENT_NATIVE_CHANGED");
    }else{
     if(!observation.result){
      if(prepared.disposition!=="settle_or_recover")fail("CREATOR_SETTLEMENT_SOURCE_CHANGED");
      const current=await options.client.read(invoiceId,request.requestSha256);
      if(!same(current,prepared)||!same(await options.descriptor(),descriptor))fail("CREATOR_SETTLEMENT_SOURCE_CHANGED");
      await native.verifyDescriptor(descriptor,prepared.posting.descriptor);
      await tx.write(state);
      const result=validateCreatorSettlementResult(await native.post(request),request);
      observation=await native.observe(request,prepared.posting);
      if(!observation.result||!same(observation.result,result))fail("CREATOR_SETTLEMENT_NATIVE_CHANGED");
     }
     if(!same(await options.descriptor(),descriptor))fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
     const configProof=await native.verifyDescriptor(descriptor,prepared.posting.descriptor);
     const current=await options.client.read(invoiceId,request.requestSha256);
     if(!same(current.request,request)||!same(current.descriptor,descriptor)||!same(current.posting,prepared.posting))fail("CREATOR_SETTLEMENT_SOURCE_CHANGED");
     pending={operation:"confirm",invoiceId,requestSha256:request.requestSha256,descriptorSha256,result:observation.result,
      nativeEvidenceSha256:await sha256Hex(creatorPostingCanonical({configuration:configProof.evidenceSha256,invoice:observation.evidenceSha256})),observedAt:new Date().toISOString()};
     await tx.write({...state,pending});
    }
    if(!same(await options.descriptor(),descriptor))fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
    const finalConfig=await native.verifyDescriptor(descriptor,prepared.posting.descriptor),finalNative=await native.observe(request,prepared.posting);
    if(!finalNative.result||!same(finalNative.result,pending.result)||finalNative.evidenceSha256!==observation.evidenceSha256)fail("CREATOR_SETTLEMENT_NATIVE_CHANGED");
    const finalAuthority=await native.verifyDescriptor(descriptor,prepared.posting.descriptor);
    if(finalAuthority.evidenceSha256!==finalConfig.evidenceSha256||!same(await options.descriptor(),descriptor))fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
    if(!prepared.confirmation&&Math.abs(Date.now()-Date.parse(pending.observedAt))>900000){
     pending={...pending,nativeEvidenceSha256:await sha256Hex(creatorPostingCanonical({configuration:finalAuthority.evidenceSha256,invoice:finalNative.evidenceSha256})),observedAt:new Date().toISOString()};
     await tx.write({...state,pending});
    }
    const receipt=await options.client.confirm(pending);
    await tx.write({...state,pending:null});
    return {value:{ok:true,status:receipt.status,replayed:receipt.replayed}};
   }catch(error){return {error};}
  });
  if("error"in outcome)throw outcome.error;return outcome.value;
 }};
}
