import {CommerceError} from "../domain/commerce-policy";
import type {MerchandiseLine,NativeMerchandiseQuote} from "../domain/merchandise";
import {createOdooMerchandiseGateway,type OdooMerchandiseTransport} from "./odoo-merchandise-native";
import {createMerchandiseCommerce} from "./merchandise-commerce";
import {createMerchandisePaymentOperations,type MerchandisePaymentAdapters} from "./merchandise-payment-operations";
import {merchandisePaymentDeliveryConfirmation,validateMerchandisePaymentBinding} from "./merchandise-payment-operation-source";
import {createMerchandisePayments} from "./merchandise-payments";
import type {createOdooOnlineCompletionBridge} from "./odoo-online-merchandise-completion";
import type {resolveMerchandiseLines} from "./merchandise-catalog";
/** Trusted server composition. No environment discovery, secret storage, provider activation or request-selected adapters. */
export function createMerchandiseNativeRuntime(options:{db:D1DatabaseSession;origin:string;transport:OdooMerchandiseTransport;
 binding:MerchandisePaymentAdapters["binding"];prepare:MerchandisePaymentAdapters["prepare"];claim:MerchandisePaymentAdapters["claim"];process:MerchandisePaymentAdapters["process"];
 complete:ReturnType<typeof createOdooOnlineCompletionBridge>;resolve?:typeof resolveMerchandiseLines}){
 const {db,origin,transport}=options,gateway=createOdooMerchandiseGateway(transport);
 const commerce=createMerchandiseCommerce({db,gateway,paymentConfigured:true,resolve:options.resolve});
 const operations=createMerchandisePaymentOperations({db,adapters:{
  binding:async account=>{
   const binding=validateMerchandisePaymentBinding(await options.binding(account),account),customer=await transport.customer(account);
   if(!customer||customer.accountUserId!==account||customer.companyId!==1||customer.websiteId!==1||customer.currency!=="USD"
    ||customer.partnerId!==binding.partnerId||customer.shippingPartnerId!==binding.shippingPartnerId||customer.stripeCustomerId!==binding.stripeCustomerId
    ||transport.testProviderId!==binding.providerId||transport.stripeAccountId!==binding.stripeAccountId)throw new CommerceError("PAYMENT_CUSTOMER_BINDING_CHANGED",409);
   return binding;
  },
  buildPreparation:async(account,source,binding)=>gateway.checkoutPreparation(account,JSON.parse(source.order.native_json) as NativeMerchandiseQuote,JSON.parse(source.order.basket_json) as MerchandiseLine[],binding.paymentMethodId,await merchandisePaymentDeliveryConfirmation(source)),
  prepare:options.prepare,claim:options.claim,process:options.process,
 }});
 return {commerce,payments:createMerchandisePayments({commerce,operations,complete:options.complete,origin})};
}
