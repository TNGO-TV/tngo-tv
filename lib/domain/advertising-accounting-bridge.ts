import {CommerceError} from "./commerce-policy";
import {advertisingId,advertisingAccount,advertisingPositive,advertisingHash,type AdvertisingReviewedSource,type AdvertisingSponsorMapping,type AdvertisingNativeObservation} from "./advertising-accounting";
import {parseBookingPaymentProofRefs,type BookingPaymentProofRefs} from "./booking-payment-bridge";
export const ADVERTISING_BRIDGE_MAX_BYTES=32768;
export type AdvertisingBridgeSource={schemaVersion:1;requestId:string;requestSha256:string;action:"link"|"reconcile";contractId:string;nativeOrderId:number;expectedFinancialSequence:number;source:AdvertisingReviewedSource};
export type AdvertisingBridgeProof={operation:"payment-proof";requestId:string;requestSha256:string;mapping:AdvertisingSponsorMapping;providerProofRefs:BookingPaymentProofRefs};
export type AdvertisingBridgeObservation={operation:"observe";requestId:string;requestSha256:string;mapping:AdvertisingSponsorMapping;observation:AdvertisingNativeObservation;providerProofRefs:BookingPaymentProofRefs|null};
export type AdvertisingBridgeReceipt={accepted:true;requestId:string;contractId:string;observationId:string;replayed:boolean};
export const advertisingRequestId=(v:unknown):v is string=>typeof v==="string"&&/^ad_request_[a-f0-9]{64}$/.test(v);
export const advertisingContractId=(v:unknown):v is string=>typeof v==="string"&&/^ad_contract_[a-f0-9]{64}$/.test(v);
const natural=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
const iso=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys;
function invalid():never{throw new CommerceError("ADVERTISING_BRIDGE_INVALID_REQUEST",400);}
export function parseAdvertisingReviewedSource(v:unknown):AdvertisingReviewedSource{
 if(!exact(v,"companyId contentJson contentSha256 messageId messageVersion mode organizationId reference schemaVersion sponsorAccountUserId sponsorChannelId websiteId")
  ||v.schemaVersion!==1||v.organizationId!=="org_tngo"||v.companyId!==1||v.websiteId!==1||v.mode!=="test"||!advertisingId(v.messageId)||!advertisingPositive(v.messageVersion)
  ||!advertisingHash(v.contentSha256)||typeof v.contentJson!=="string"||v.contentJson.length>12000||!advertisingAccount(v.sponsorAccountUserId)||!advertisingId(v.sponsorChannelId)
  ||typeof v.reference!=="string"||!/^tngo:advertising:test:[a-f0-9]{64}$/.test(v.reference))invalid();
 return structuredClone(v) as AdvertisingReviewedSource;
}
export function parseAdvertisingSponsorMapping(v:unknown):AdvertisingSponsorMapping{
 if(!exact(v,"accountUserId channelId companyId currency currencyId mode organizationId partnerId productId revision schemaVersion stripeCustomerId websiteId")
  ||v.schemaVersion!==1||v.organizationId!=="org_tngo"||v.companyId!==1||v.websiteId!==1||v.mode!=="test"||!advertisingAccount(v.accountUserId)||!advertisingId(v.channelId)
  ||![v.partnerId,v.productId,v.currencyId,v.revision].every(advertisingPositive)||typeof v.currency!=="string"||!/^[A-Z]{3}$/.test(v.currency)
  ||typeof v.stripeCustomerId!=="string"||!/^cus_[A-Za-z0-9]{1,180}$/.test(v.stripeCustomerId))invalid();
 return structuredClone(v) as AdvertisingSponsorMapping;
}
export function parseAdvertisingNativeObservation(v:unknown):AdvertisingNativeObservation{
 if(!exact(v,"currency disputed grossMinor mappingSha256 nativeCreditNoteIds nativeInvoiceId nativeOrderId nativeTransactionId observedAt paidMinor paymentState refundedMinor sourceSha256 sourceUpdatedAt")
  ||![v.nativeOrderId,v.grossMinor].every(advertisingPositive)||v.nativeInvoiceId!==null&&!advertisingPositive(v.nativeInvoiceId)
  ||v.nativeTransactionId!==null&&!advertisingPositive(v.nativeTransactionId)||!Array.isArray(v.nativeCreditNoteIds)||v.nativeCreditNoteIds.length>100
  ||v.nativeCreditNoteIds.some(id=>!advertisingPositive(id))||new Set(v.nativeCreditNoteIds).size!==v.nativeCreditNoteIds.length
  ||!natural(v.paidMinor)||!natural(v.refundedMinor)||![0,v.grossMinor].includes(v.paidMinor)||v.refundedMinor>v.paidMinor
  ||typeof v.disputed!=="boolean"||v.disputed&&v.paidMinor===0||v.paidMinor>0&&(v.nativeInvoiceId===null||v.nativeTransactionId===null)
  ||typeof v.currency!=="string"||!/^[A-Z]{3}$/.test(v.currency)||!advertisingHash(v.mappingSha256)||!advertisingHash(v.sourceSha256)
  ||!iso(v.sourceUpdatedAt)||!iso(v.observedAt)||String(v.sourceUpdatedAt)>String(v.observedAt)||Date.parse(String(v.observedAt))>Date.now()+300000
  ||v.paymentState!==(v.disputed?"disputed":v.paidMinor===0?"pending":v.refundedMinor===v.grossMinor?"refunded":Number(v.refundedMinor)>0?"partially_refunded":"paid"))invalid();
 return structuredClone(v) as AdvertisingNativeObservation;
}
export function parseAdvertisingBridgeSource(v:unknown):AdvertisingBridgeSource{
 if(!exact(v,"action contractId expectedFinancialSequence nativeOrderId requestId requestSha256 schemaVersion source")
  ||v.schemaVersion!==1||!advertisingRequestId(v.requestId)||!advertisingHash(v.requestSha256)||!["link","reconcile"].includes(String(v.action))
  ||!advertisingContractId(v.contractId)||!advertisingPositive(v.nativeOrderId)||!natural(v.expectedFinancialSequence)||v.expectedFinancialSequence>=Number.MAX_SAFE_INTEGER)invalid();
 return {...v,source:parseAdvertisingReviewedSource(v.source)} as AdvertisingBridgeSource;
}
export function parseAdvertisingBridgeRequest(v:unknown):{operation:"read";requestId:string}|AdvertisingBridgeProof|AdvertisingBridgeObservation{
 if(exact(v,"operation requestId")&&v.operation==="read"&&advertisingRequestId(v.requestId))return {operation:"read",requestId:v.requestId};
 if(!exact(v,"mapping operation providerProofRefs requestId requestSha256")&&!exact(v,"mapping observation operation providerProofRefs requestId requestSha256"))invalid();
 if(!["payment-proof","observe"].includes(String(v.operation))||!advertisingRequestId(v.requestId)||!advertisingHash(v.requestSha256))invalid();
 const mapping=parseAdvertisingSponsorMapping(v.mapping);
 if(v.operation==="payment-proof"){
  if(Object.hasOwn(v,"observation")||parseBookingPaymentProofRefs(v.providerProofRefs).refundIds.length>20)invalid();
  return {...v,mapping,providerProofRefs:parseBookingPaymentProofRefs(v.providerProofRefs)} as AdvertisingBridgeProof;
 }
 const observation=parseAdvertisingNativeObservation(v.observation),providerProofRefs=v.providerProofRefs===null?null:parseBookingPaymentProofRefs(v.providerProofRefs);
 if(mapping.currency!==observation.currency||(observation.paidMinor>0)!==Boolean(providerProofRefs))invalid();
 return {...v,mapping,observation,providerProofRefs} as AdvertisingBridgeObservation;
}
