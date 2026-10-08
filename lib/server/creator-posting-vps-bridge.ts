import {CommerceError} from "../domain/commerce-policy";
import {parseCreatorPostingDescriptor,parseCreatorPostingBridgeInput,creatorPostingDescriptorHash,exactCreatorObject,type CreatorPostingBridgeInput,type CreatorPostingDescriptor} from "../domain/creator-posting-bridge";
import {creatorPostingCanonical,validateCreatorNativePostingResult} from "./creator-native-posting";
import {createCreatorPostingBridgeClient} from "./creator-posting-bridge-client";
import {createCreatorNativePostingTransport} from "./creator-native-posting-transport";
import {sha256Hex} from "./crypto";
type Store={transaction<T>(fn:(tx:{read():Promise<unknown>;write(value:unknown):Promise<void>})=>Promise<T>):Promise<T>};
type Confirmation=Extract<CreatorPostingBridgeInput,{operation:"confirm"}>;
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
/** Explicit single-invoice dispatcher; no listener or schedule is enabled.
 * Protected descriptor and Odoo key stay on the VPS. The Worker owns source and paired receipts. */
export function createCreatorPostingVpsBridge(options:{origin:string;client:ReturnType<typeof createCreatorPostingBridgeClient>;
 descriptor:()=>Promise<CreatorPostingDescriptor>;journal:Store;getApiKey:()=>Promise<string>;nativeFetch?:typeof fetch}){
 if(typeof window!=="undefined"||!["https://tngo.tv","https://tngotv.com"].includes(options.origin))fail("CREATOR_BRIDGE_CONFIGURATION_INVALID",500);
 return {async run(invoiceId:string){
  parseCreatorPostingBridgeInput({operation:"read",invoiceId});
  const outcome=await options.journal.transaction(async tx=>{
   try{
    const descriptor=parseCreatorPostingDescriptor(await options.descriptor()),descriptorSha256=await creatorPostingDescriptorHash(descriptor);
    const native=createCreatorNativePostingTransport({getApiKey:options.getApiKey,actionId:descriptor.actionId,fetch:options.nativeFetch});
    await native.verifyDescriptor(descriptor);
    const prepared=await options.client.prepare(invoiceId,descriptor);
    const raw=await tx.read(),state=raw??{schemaVersion:1,origin:options.origin,invoiceId,requestSha256:prepared.request.requestSha256,descriptorSha256,pending:null};
    if(!exactCreatorObject(state,"descriptorSha256 invoiceId origin pending requestSha256 schemaVersion")||state.schemaVersion!==1||state.origin!==options.origin
     ||state.invoiceId!==invoiceId||state.requestSha256!==prepared.request.requestSha256||state.descriptorSha256!==descriptorSha256)fail("CREATOR_BRIDGE_JOURNAL_CONFLICT",503);
    let pending:Confirmation|null=null;
    if(state.pending!==null){const p=parseCreatorPostingBridgeInput(state.pending);
     if(p.operation!=="confirm"||p.invoiceId!==invoiceId||p.requestSha256!==state.requestSha256||p.descriptorSha256!==descriptorSha256)fail("CREATOR_BRIDGE_JOURNAL_CONFLICT",503);pending=p;}
    const request=prepared.request;
    let observation=await native.observe(request);
    if(pending){
     if(!observation.result||!same(pending.result,observation.result))fail("CREATOR_POSTING_NATIVE_CHANGED");
    }else{
     if(!observation.result){
      if(prepared.disposition!=="create_or_recover")fail("CREATOR_POSTING_SOURCE_CHANGED");
      const current=await options.client.read(invoiceId);
      if(!same(current,prepared)||!same(await options.descriptor(),descriptor))fail("CREATOR_POSTING_SOURCE_CHANGED");
      await native.verifyDescriptor(descriptor);
      // Durable operation identity precedes dispatch. Native guarded transaction handles
      // concurrency/rollback; an ambiguous response is recovered with the same request.
      await tx.write(state);
      const result=validateCreatorNativePostingResult(await native.post(request),request);
      observation=await native.observe(request);
      if(!observation.result||!same(observation.result,result))fail("CREATOR_POSTING_NATIVE_CHANGED");
     }
     if(!same(await options.descriptor(),descriptor))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED");
     const configProof=await native.verifyDescriptor(descriptor);
     const current=await options.client.read(invoiceId);
     if(current.request.requestSha256!==request.requestSha256||!same(current.descriptor,descriptor))fail("CREATOR_POSTING_SCOPE_CHANGED");
     pending={operation:"confirm",invoiceId,requestSha256:request.requestSha256,descriptorSha256,result:observation.result,
      nativeEvidenceSha256:await sha256Hex(creatorPostingCanonical({configuration:configProof.evidenceSha256,invoice:observation.evidenceSha256})),
      observedAt:new Date().toISOString()};
     await tx.write({...state,pending});
    }
    if(!same(await options.descriptor(),descriptor))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED");
    const finalConfig=await native.verifyDescriptor(descriptor),finalNative=await native.observe(request);
    if(!finalNative.result||!same(finalNative.result,pending.result)||finalNative.evidenceSha256!==observation.evidenceSha256)fail("CREATOR_POSTING_NATIVE_CHANGED");
    // Invoice observation awaits multiple native reads. Recheck the protected
    // action/configuration after those reads, rather than letting an earlier
    // descriptor proof authorize a confirmation after its revocation.
    const finalAuthority=await native.verifyDescriptor(descriptor);
    if(finalAuthority.evidenceSha256!==finalConfig.evidenceSha256||!same(await options.descriptor(),descriptor))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED");
    // A receipt that never reached the Worker may outlive the observation window.
    // Refresh its attestation only after current native reads; exact committed
    // acknowledgements retain their original timestamp and recovery identity.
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
