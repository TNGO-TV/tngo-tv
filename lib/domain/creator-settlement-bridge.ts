import {CommerceError} from "./commerce-policy";
import {exactCreatorObject,parseCreatorPostingDescriptor,type CreatorPostingDescriptor} from "./creator-posting-bridge";
import {creatorPostingCanonical,validateCreatorNativePostingRequest,validateCreatorNativePostingResult,type CreatorNativePostingRequest,type CreatorNativePostingResult} from "../server/creator-native-posting";
import {creatorInvoiceSourceHash,type CreatorInvoiceSource} from "../server/odoo-creator-invoice-source";
import {sha256Hex} from "../server/crypto";
export const CREATOR_SETTLEMENT_ACTION_SHA256="50c7a053bd9ba9957a5d14edd17f9050f04f8989301a026ca14f120d5d40a463";
export const CREATOR_SETTLEMENT_MAX_CREDITS=64;
export const CREATOR_SETTLEMENT_BRIDGE_MAX_BYTES=32768;
export type CreatorSettlementConfig={schemaVersion:1;revision:number;enabled:true;mode:"test";companyId:1;websiteId:1;journalId:number;inboundMethodId:number;outboundMethodId:number;bankAccountId:number};
export type CreatorSettlementDescriptor={schemaVersion:1;actionId:number;actionCodeSha256:string;config:CreatorSettlementConfig};
export type CreatorSettlementRequest={schemaVersion:1;source:CreatorInvoiceSource;postingRequestSha256:string;nativeInvoiceId:number;config:CreatorSettlementConfig;requestSha256:string};
export type CreatorSettlementResult={schemaVersion:1;mode:"test";invoiceId:string;accountUserId:string;nativeInvoiceId:number;requestSha256:string;sourceSha256:string;paymentId:number;creditNoteIds:number[];refundPaymentIds:number[];paidMinor:10000;refundedMinor:number};
export type CreatorSettlementPosting={request:CreatorNativePostingRequest;result:CreatorNativePostingResult;descriptor:CreatorPostingDescriptor};
export type CreatorSettlementSnapshot={schemaVersion:1;invoiceId:string;descriptor:CreatorSettlementDescriptor;posting:CreatorSettlementPosting;request:CreatorSettlementRequest;currentSourceSha256:string;disposition:"settle_or_recover"|"lookup_only";confirmation:CreatorSettlementResult|null};
export type CreatorSettlementBridgeInput=
 |{operation:"prepare";invoiceId:string;descriptor:CreatorSettlementDescriptor}
 |{operation:"read";invoiceId:string;requestSha256?:string}
 |{operation:"confirm";invoiceId:string;requestSha256:string;descriptorSha256:string;result:unknown;nativeEvidenceSha256:string;observedAt:string};
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
const exact=exactCreatorObject;
function fail(code="CREATOR_SETTLEMENT_INVALID_REQUEST",status=400):never{throw new CommerceError(code,status);}
export function parseCreatorSettlementConfig(v:unknown):CreatorSettlementConfig{
 if(!exact(v,"bankAccountId companyId enabled inboundMethodId journalId mode outboundMethodId revision schemaVersion websiteId")
  ||v.schemaVersion!==1||v.enabled!==true||v.mode!=="test"||v.companyId!==1||v.websiteId!==1
  ||![v.revision,v.journalId,v.inboundMethodId,v.outboundMethodId,v.bankAccountId].every(positive)||v.inboundMethodId===v.outboundMethodId)fail();
 return structuredClone(v) as unknown as CreatorSettlementConfig;
}
export function parseCreatorSettlementDescriptor(v:unknown):CreatorSettlementDescriptor{
 if(!exact(v,"actionCodeSha256 actionId config schemaVersion")||v.schemaVersion!==1||!positive(v.actionId)||v.actionCodeSha256!==CREATOR_SETTLEMENT_ACTION_SHA256)fail();
 return {...v,config:parseCreatorSettlementConfig(v.config)} as CreatorSettlementDescriptor;
}
export async function validateCreatorSettlementSource(v:unknown):Promise<CreatorInvoiceSource>{
 if(!exact(v,"accountUserId companyId currency disputed invoiceId mode organizationId paidMinor periodEnd periodStart providerSha256 refundedMinor schemaVersion sourceSha256 sourceVersion status subscriptionId totalMinor websiteId")
  ||v.schemaVersion!==1||v.organizationId!=="org_tngo"||v.companyId!==1||v.websiteId!==1||v.mode!=="test"||v.currency!=="USD"
  ||v.totalMinor!==10000||v.paidMinor!==10000||v.disputed!==false||v.status!=="paid"
  ||typeof v.invoiceId!=="string"||!/^in_[A-Za-z0-9_]{1,180}$/.test(v.invoiceId)
  ||typeof v.accountUserId!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(v.accountUserId)
  ||typeof v.subscriptionId!=="string"||!/^[A-Za-z0-9_-]{1,190}$/.test(v.subscriptionId)||!positive(v.sourceVersion)
  ||!positive(v.periodStart)||!positive(v.periodEnd)||v.periodEnd<=v.periodStart||v.periodEnd-v.periodStart>32*86400
  ||!Number.isSafeInteger(v.refundedMinor)||Number(v.refundedMinor)<0||Number(v.refundedMinor)>10000||!digest(v.providerSha256)
  ||!digest(v.sourceSha256)||await creatorInvoiceSourceHash(v as CreatorInvoiceSource)!==v.sourceSha256)fail("CREATOR_SETTLEMENT_SOURCE_INVALID",409);
 return structuredClone(v) as CreatorInvoiceSource;
}
export async function validateCreatorSettlementRequest(v:unknown):Promise<CreatorSettlementRequest>{
 if(!exact(v,"config nativeInvoiceId postingRequestSha256 requestSha256 schemaVersion source")||v.schemaVersion!==1||!positive(v.nativeInvoiceId)||!digest(v.postingRequestSha256)||!digest(v.requestSha256))fail();
 await validateCreatorSettlementSource(v.source);parseCreatorSettlementConfig(v.config);
 const {requestSha256,...content}=v;
 if(requestSha256!==await sha256Hex(creatorPostingCanonical(content)))fail();
 return structuredClone(v) as unknown as CreatorSettlementRequest;
}
export async function createCreatorSettlementRequest(source:CreatorInvoiceSource,postingRequestSha256:string,nativeInvoiceId:number,config:CreatorSettlementConfig){
 const content={schemaVersion:1,source,postingRequestSha256,nativeInvoiceId,config};
 return validateCreatorSettlementRequest({...content,requestSha256:await sha256Hex(creatorPostingCanonical(content))});
}
export function validateCreatorSettlementResult(v:unknown,r:CreatorSettlementRequest):CreatorSettlementResult{
 if(!exact(v,"accountUserId creditNoteIds invoiceId mode nativeInvoiceId paidMinor paymentId refundPaymentIds refundedMinor requestSha256 schemaVersion sourceSha256")
  ||v.schemaVersion!==1||v.mode!=="test"||v.invoiceId!==r.source.invoiceId||v.accountUserId!==r.source.accountUserId
  ||v.nativeInvoiceId!==r.nativeInvoiceId||v.requestSha256!==r.requestSha256||v.sourceSha256!==r.source.sourceSha256||v.paidMinor!==10000
  ||v.refundedMinor!==r.source.refundedMinor||!positive(v.paymentId)
  ||!Array.isArray(v.creditNoteIds)||!Array.isArray(v.refundPaymentIds)||v.creditNoteIds.length>CREATOR_SETTLEMENT_MAX_CREDITS
  ||v.creditNoteIds.length!==v.refundPaymentIds.length||[...v.creditNoteIds,...v.refundPaymentIds].some(x=>!positive(x))
  ||new Set(v.creditNoteIds).size!==v.creditNoteIds.length||new Set(v.refundPaymentIds).size!==v.refundPaymentIds.length
  ||v.creditNoteIds.includes(r.nativeInvoiceId)||v.refundPaymentIds.includes(v.paymentId)
  ||(v.refundedMinor===0?v.creditNoteIds.length!==0:v.creditNoteIds.length===0))fail("CREATOR_SETTLEMENT_RESULT_INVALID",503);
 return structuredClone(v) as unknown as CreatorSettlementResult;
}
export function parseCreatorSettlementBridgeInput(v:unknown):CreatorSettlementBridgeInput{
 if(!v||typeof v!=="object"||Array.isArray(v)||new TextEncoder().encode(JSON.stringify(v)).length>CREATOR_SETTLEMENT_BRIDGE_MAX_BYTES)fail();
 const i=v as Record<string,unknown>;
 if(typeof i.invoiceId!=="string"||!/^in_[A-Za-z0-9_]{1,180}$/.test(i.invoiceId))fail();
 if(i.operation==="prepare"&&exact(i,"descriptor invoiceId operation"))return {...i,descriptor:parseCreatorSettlementDescriptor(i.descriptor)} as CreatorSettlementBridgeInput;
 if(i.operation==="read"&&((Object.keys(i).length===2&&exact(i,"invoiceId operation"))||(Object.keys(i).length===3&&digest(i.requestSha256)&&exact(i,"invoiceId operation requestSha256"))))return structuredClone(i) as CreatorSettlementBridgeInput;
 if(i.operation!=="confirm"||!exact(i,"descriptorSha256 invoiceId nativeEvidenceSha256 observedAt operation requestSha256 result")
  ||![i.descriptorSha256,i.nativeEvidenceSha256,i.requestSha256].every(digest)||typeof i.observedAt!=="string"
  ||!Number.isFinite(Date.parse(i.observedAt))||new Date(i.observedAt).toISOString()!==i.observedAt)fail();
 return structuredClone(i) as CreatorSettlementBridgeInput;
}
export const creatorSettlementDescriptorHash=(v:CreatorSettlementDescriptor)=>sha256Hex(creatorPostingCanonical(parseCreatorSettlementDescriptor(v)));
export async function parseCreatorSettlementSnapshot(v:unknown):Promise<CreatorSettlementSnapshot>{
 if(!exact(v,"confirmation currentSourceSha256 descriptor disposition invoiceId posting request schemaVersion")
  ||v.schemaVersion!==1||!digest(v.currentSourceSha256)||!["settle_or_recover","lookup_only"].includes(String(v.disposition))
  ||!exact(v.posting,"descriptor request result"))fail();
 const descriptor=parseCreatorSettlementDescriptor(v.descriptor),request=await validateCreatorSettlementRequest(v.request);
 const posting={descriptor:parseCreatorPostingDescriptor(v.posting.descriptor),request:await validateCreatorNativePostingRequest(v.posting.request),result:null as unknown as CreatorNativePostingResult};
 posting.result=validateCreatorNativePostingResult(v.posting.result,posting.request);
 if(v.invoiceId!==request.source.invoiceId||!same(descriptor.config,request.config)||!same(posting.descriptor.config,posting.request.config)
  ||request.postingRequestSha256!==posting.request.requestSha256||request.nativeInvoiceId!==posting.result.nativeInvoiceId
  ||["invoiceId","accountUserId","subscriptionId","periodStart","periodEnd"].some(k=>request.source[k as keyof CreatorInvoiceSource]!==posting.request.source[k as keyof CreatorInvoiceSource])
  ||v.disposition==="settle_or_recover"&&v.currentSourceSha256!==request.source.sourceSha256)fail();
 if(v.confirmation!==null)validateCreatorSettlementResult(v.confirmation,request);
 return structuredClone(v) as unknown as CreatorSettlementSnapshot;
}
