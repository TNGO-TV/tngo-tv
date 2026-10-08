import { CommerceError, allocateGrossRevenue } from "./commerce-policy";
export type AdvertisingReviewedSource = {
 schemaVersion:1; organizationId:"org_tngo"; companyId:1; websiteId:1; mode:"test";
 messageId:string; messageVersion:number; contentSha256:string; contentJson:string;
 sponsorAccountUserId:string; sponsorChannelId:string; reference:string;
};
export type AdvertisingSponsorMapping = {
 schemaVersion:1; organizationId:"org_tngo"; companyId:1; websiteId:1; mode:"test";
 accountUserId:string; channelId:string; partnerId:number; productId:number; currencyId:number;
 currency:string; stripeCustomerId:string; revision:number;
};
export type AdvertisingNativeObservation = {
 nativeOrderId:number; nativeInvoiceId:number|null; nativeTransactionId:number|null;
 nativeCreditNoteIds:number[]; grossMinor:number; paidMinor:number; refundedMinor:number;
 currency:string; disputed:boolean; paymentState:"pending"|"paid"|"partially_refunded"|"refunded"|"disputed";
 sourceUpdatedAt:string; sourceSha256:string; mappingSha256:string; observedAt:string;
};
export const advertisingId = (v:unknown):v is string => typeof v==="string" && /^[A-Za-z0-9][A-Za-z0-9_:-]{0,199}$/.test(v);
export const advertisingAccount = (v:unknown):v is string => typeof v==="string" && /^clerk:user_[A-Za-z0-9]{1,180}$/.test(v);
export const advertisingHash = (v:unknown):v is string => typeof v==="string" && /^[a-f0-9]{64}$/.test(v);
export const advertisingPositive = (v:unknown):v is number => Number.isSafeInteger(v) && Number(v)>0;
export function advertisingAllocation(observation:AdvertisingNativeObservation) {
 const allocation=allocateGrossRevenue("advertising",observation.grossMinor,observation.refundedMinor);
 return { ...allocation, currency:observation.currency, settlement:observation.disputed?"held" as const
   :observation.paidMinor!==observation.grossMinor?"pending" as const
   :observation.refundedMinor===observation.grossMinor?"refunded" as const:"unreleased" as const };
}
/** Exact decimal conversion for currencies whose verified native precision is two decimal places. */
export function advertisingMinor(value:unknown):number {
 if(typeof value!=="string"&&typeof value!=="number")throw new CommerceError("ADVERTISING_NATIVE_AMOUNT_INVALID",503);
 const match=/^(0|[1-9]\d{0,14})(?:\.(\d{1,2}))?$/.exec(String(value));
 if(!match)throw new CommerceError("ADVERTISING_NATIVE_AMOUNT_INVALID",503);
 const n=BigInt(match[1])*BigInt(100)+BigInt((match[2]??"").padEnd(2,"0"));
 if(n>BigInt(Number.MAX_SAFE_INTEGER))throw new CommerceError("ADVERTISING_NATIVE_AMOUNT_INVALID",503);
 return Number(n);
}
