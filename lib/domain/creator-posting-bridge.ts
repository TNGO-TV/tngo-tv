import {CommerceError} from "./commerce-policy";
import {creatorPostingCanonical,validateCreatorNativePostingRequest,validateCreatorNativePostingResult,type CreatorNativePostingConfig,type CreatorNativePostingRequest,type CreatorNativePostingResult} from "../server/creator-native-posting";
import {sha256Hex} from "../server/crypto";
export const CREATOR_POSTING_ACTION_SHA256="2a94c1579475603297673cbfaf563409dacdd2d16cb7defd1faa1e50bb19d7f7";
export const CREATOR_POSTING_BRIDGE_MAX_BYTES=32768;
export type CreatorPostingDescriptor={schemaVersion:1;actionId:number;actionCodeSha256:string;config:CreatorNativePostingConfig};
export type CreatorPostingBridgeInput={operation:"prepare";invoiceId:string;descriptor:CreatorPostingDescriptor}
 |{operation:"read";invoiceId:string}
 |{operation:"confirm";invoiceId:string;requestSha256:string;descriptorSha256:string;result:CreatorNativePostingResult;nativeEvidenceSha256:string;observedAt:string};
export type CreatorPostingBridgeSnapshot={schemaVersion:1;invoiceId:string;descriptor:CreatorPostingDescriptor;request:CreatorNativePostingRequest;
 currentSourceSha256:string;disposition:"create_or_recover"|"lookup_only";confirmation:CreatorNativePostingResult|null};
export const exactCreatorObject=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys;
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const positive=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>0;
function fail():never{throw new CommerceError("CREATOR_BRIDGE_INVALID_REQUEST",400);}
export function parseCreatorPostingDescriptor(v:unknown):CreatorPostingDescriptor{
 if(!exactCreatorObject(v,"actionCodeSha256 actionId config schemaVersion")||v.schemaVersion!==1||!positive(v.actionId)||v.actionCodeSha256!==CREATOR_POSTING_ACTION_SHA256)fail();
 const c=v.config;
 if(!exactCreatorObject(c,"companyId currencyId enabled incomeAccountId journalId mode productId receivableAccountId revision schemaVersion taxIds websiteId")
  ||c.schemaVersion!==1||c.enabled!==true||c.mode!=="test"||c.companyId!==1||c.websiteId!==1
  ||![c.revision,c.currencyId,c.productId,c.journalId,c.incomeAccountId,c.receivableAccountId].every(positive)
  ||!Array.isArray(c.taxIds)||c.taxIds.length!==0)fail();
 return structuredClone(v) as unknown as CreatorPostingDescriptor;
}
export function parseCreatorPostingBridgeInput(v:unknown):CreatorPostingBridgeInput{
 if(!v||typeof v!=="object"||Array.isArray(v)||JSON.stringify(v).length>CREATOR_POSTING_BRIDGE_MAX_BYTES)fail();
 const i=v as Record<string,unknown>;
 if(typeof i.invoiceId!=="string"||!/^in_[A-Za-z0-9_]{1,180}$/.test(i.invoiceId))fail();
 if(i.operation==="read"&&exactCreatorObject(i,"invoiceId operation"))return i as unknown as CreatorPostingBridgeInput;
 if(i.operation==="prepare"&&exactCreatorObject(i,"descriptor invoiceId operation"))return {...i,descriptor:parseCreatorPostingDescriptor(i.descriptor)} as unknown as CreatorPostingBridgeInput;
 if(i.operation!=="confirm"||!exactCreatorObject(i,"descriptorSha256 invoiceId nativeEvidenceSha256 observedAt operation requestSha256 result")
  ||![i.descriptorSha256,i.nativeEvidenceSha256,i.requestSha256].every(digest)
  ||typeof i.observedAt!=="string"||!Number.isFinite(Date.parse(i.observedAt))||new Date(i.observedAt).toISOString()!==i.observedAt)fail();
 return structuredClone(i) as unknown as CreatorPostingBridgeInput;
}
export const creatorPostingDescriptorHash=(v:CreatorPostingDescriptor)=>sha256Hex(creatorPostingCanonical(parseCreatorPostingDescriptor(v)));
export async function parseCreatorPostingSnapshot(v:unknown):Promise<CreatorPostingBridgeSnapshot>{
 if(!exactCreatorObject(v,"confirmation currentSourceSha256 descriptor disposition invoiceId request schemaVersion")
  ||v.schemaVersion!==1||!digest(v.currentSourceSha256)||!["create_or_recover","lookup_only"].includes(String(v.disposition)))fail();
 const d=parseCreatorPostingDescriptor(v.descriptor),r=await validateCreatorNativePostingRequest(v.request);
 if(v.invoiceId!==r.source.invoiceId||creatorPostingCanonical(d.config)!==creatorPostingCanonical(r.config)
  ||v.disposition==="create_or_recover"&&v.currentSourceSha256!==r.source.sourceSha256)fail();
 if(v.confirmation!==null)validateCreatorNativePostingResult(v.confirmation,r);
 return structuredClone(v) as unknown as CreatorPostingBridgeSnapshot;
}
