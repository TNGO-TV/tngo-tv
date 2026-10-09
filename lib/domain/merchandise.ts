import { CommerceError, assertMinorUnits } from "./commerce-policy";
export const MAX_MERCHANDISE_INVOICE_BYTES = 8 * 1024 * 1024;
export type MerchandiseInvoiceDocument = {bytes:Uint8Array<ArrayBuffer>;filename:string};
export type CartLine = { storefront: string; storefrontKey: string; quantity: number };
export type MerchandiseLine = CartLine & { productId: number; channelId: string | null; title: string; kind: string; revision: string; unitPriceMinor: number; currency: "USD" };
export type NativeMerchandiseQuote = {
 nativeOrderId: number; partnerId: number; shippingPartnerId: number; reference: string; revision: string; currency: "USD";
 subtotalMinor: number; taxMinor: number; shippingMinor: number; totalMinor: number;
 deliveryAddressFingerprint?:string;
 lines: Array<{productId:number;quantity:number;unitPriceMinor:number}>;
};
export type NativeMerchandiseCheckout = { transactionId:number; reference:string; url:string; expiresAt:string; providerId:number; mode:"test";
 /** Set when Stripe Checkout runs in the app and Odoo is only the back office. */
 stripeSessionId?:string };
export type NativeMerchandiseSettlement = {
 nativeOrderId:number; revision:string; currency:"USD"; grossMinor:number; paid:boolean; disputed:boolean; refundedMinor:number;
 paymentTransactionId:number|null; invoiceIds:number[]; creditNoteIds:number[];
 fulfilment:Array<{id:number;state:"waiting"|"ready"|"done"|"cancelled"}>;
};
export function exactMerchandiseObject(input:unknown,keys:string) {
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).sort().join(" ")!==keys.split(" ").sort().join(" "))throw new CommerceError("INVALID_MERCHANDISE_REQUEST");
 return input as Record<string,unknown>;
}
export function validStorefront(value:unknown):value is string {
 return typeof value==="string"&&(value==="books"||/^(creator|instructor):[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)&&value.length<=180);
}
export function parseCartLines(input:unknown):CartLine[] {
 if(!Array.isArray(input)||input.length>20)throw new CommerceError("INVALID_CART");
 const lines=input.map(value=>{
  const row=exactMerchandiseObject(value,"storefront storefrontKey quantity");
  if(!validStorefront(row.storefront)||typeof row.storefrontKey!=="string"||!/^[a-z0-9][a-z0-9_-]{0,127}$/.test(row.storefrontKey)
    ||!Number.isSafeInteger(row.quantity)||Number(row.quantity)<1||Number(row.quantity)>20)throw new CommerceError("INVALID_CART");
  return {storefront:row.storefront,storefrontKey:row.storefrontKey,quantity:Number(row.quantity)};
 }).sort((a,b)=>(a.storefront+":"+a.storefrontKey).localeCompare(b.storefront+":"+b.storefrontKey));
 if(new Set(lines.map(row=>row.storefront+":"+row.storefrontKey)).size!==lines.length)throw new CommerceError("DUPLICATE_CART_LINE");
 return lines;
}
export function merchandiseSubtotal(lines:MerchandiseLine[]) {
 const total=lines.reduce((sum,line)=>{assertMinorUnits(line.unitPriceMinor);return sum+BigInt(line.unitPriceMinor)*BigInt(line.quantity);},BigInt(0));
 if(total>BigInt(Number.MAX_SAFE_INTEGER))throw new CommerceError("CART_AMOUNT_TOO_LARGE");
 return Number(total);
}
export const merchandiseStorefrontPath=(value:string)=>value==="books"?"/shop/books":"/shop/"+value.replace(":","/");

export type NativeDeliveryReceipt = {operationKey:string;requestSha256:string};
export type NativeMerchandiseDraft = {
 previousConfirmation?:NativeDeliveryReceipt;
 stage:"awaiting_delivery";nativeOrderId:number;partnerId:number;shippingPartnerId:number;reference:string;revision:string;currency:"USD";
 subtotalMinor:number;lines:Array<{productId:number;quantity:number;unitPriceMinor:number}>;
 orderFingerprint:string;addressFingerprint:string;addressRevision:string;
 deliveryAddress:{name:string;street:string;street2:string;city:string;postalCode:string;country:string};
};
export type NativeMerchandiseCarrier = {carrierId:number;name:string;revision:string};
export type NativeMerchandiseRate = {
 carrierId:number;carrierName:string;carrierRevision:string;wizardId:number;deliveryPriceMinor:number;displayPriceMinor:number;currency:"USD";
 orderFingerprint:string;addressFingerprint:string;wizardFingerprint:string;wizardRevision:string;
};
