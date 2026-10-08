import {allocateGrossRevenue} from "./commerce-policy";
export type BookingPaymentMapping={
 schemaVersion:1;organizationId:"org_tngo";companyId:1;websiteId:1;mode:"test";
 bookingId:string;nativeEventId:number;nativeBookingId:number;accountUserId:string;instructorChannelId:string;
 productId:number;currencyId:number;currency:string;stripeCustomerId:string;revision:number;
};
export type BookingPaymentObservation={
 nativeBookingId:number;nativeEventId:number;nativeOrderId:number;nativeOrderLineId:number;nativeInvoiceId:number;
 nativePaymentId:number|null;nativeCreditNoteIds:number[];grossMinor:number;paidMinor:number;refundedMinor:number;disputed:boolean;currency:string;
 paymentState:"pending"|"paid"|"partially_refunded"|"refunded"|"disputed";mappingSha256:string;sourceSha256:string;sourceUpdatedAt:string;observedAt:string;
};
export function bookingPaymentAllocation(value:BookingPaymentObservation){
 const allocated=allocateGrossRevenue("booking",value.grossMinor,value.refundedMinor);
 return {...allocated,currency:value.currency,settlement:value.disputed?"held" as const:value.paidMinor!==value.grossMinor?"pending" as const:value.refundedMinor===value.grossMinor?"refunded" as const:"unreleased" as const,
  monthlyFeeMinor:0,dataPricing:{status:"unpriced" as const,tariffId:null,amountMinor:null}};
}
