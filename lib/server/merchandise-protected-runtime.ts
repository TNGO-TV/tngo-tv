import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {createOdooMerchandiseJson2} from "./odoo-merchandise-json2";
import {createMerchandiseStripeRead} from "./stripe-merchandise-read";
import {createOdooOnlineDeliveryBridge,type OdooOnlineDeliveryDescriptor} from "./odoo-online-merchandise-delivery";
import {createOdooOnlineCheckoutBridge,type OdooOnlineCheckoutDescriptor} from "./odoo-online-merchandise-checkout";
import {createOdooOnlineProcessingBridge,type OdooOnlineProcessingDescriptor} from "./odoo-online-merchandise-processing";
import {createOdooOnlineCompletionBridge} from "./odoo-online-merchandise-completion";
import {validateMerchandisePaymentBinding,type MerchandisePaymentBinding} from "./merchandise-payment-operation-source";
import {createMerchandiseNativeRuntime} from "./merchandise-native-runtime";
import type {resolveMerchandiseLines} from "./merchandise-catalog";
type Configuration={origin:string;providerId:number;stripeAccountId:string;publishableKey:string;delivery:OdooOnlineDeliveryDescriptor;checkout:OdooOnlineCheckoutDescriptor;processing:OdooOnlineProcessingDescriptor;completion:OdooOnlineCheckoutDescriptor};
type ApprovedAccount={binding:MerchandisePaymentBinding;pricelistId:number};
const fail=(code="PAYMENT_RUNTIME_CONFIGURATION_INVALID",status=503):never=>{throw new CommerceError(code,status);};
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
/** Per-request protected composition, with fixed transports and installed private action descriptors.
 * It neither discovers credentials nor installs configuration or native actions. */
export function createProtectedMerchandiseRuntime(options:{db:D1DatabaseSession;configuration:Configuration;getOdooKey:()=>Promise<string>;getStripeTestKey:()=>Promise<string>;
 approvedAccount:(account:string)=>Promise<ApprovedAccount|null>;fetch?:typeof fetch;resolve?:typeof resolveMerchandiseLines},transportFactory:typeof createOdooMerchandiseJson2=createOdooMerchandiseJson2,nativeOrigin:Parameters<typeof createOdooOnlineProcessingBridge>[4]="https://tngo-tv.odoo.com"){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 if(!exact(options.configuration,"origin providerId stripeAccountId publishableKey delivery checkout processing completion")||typeof options.getOdooKey!=="function"||typeof options.getStripeTestKey!=="function"||typeof options.approvedAccount!=="function")fail();
 const fixed=structuredClone(options.configuration),getOdooKey=options.getOdooKey,getStripeTestKey=options.getStripeTestKey,approvedAccount=options.approvedAccount,send=options.fetch??fetch;
 if(!Number.isSafeInteger(fixed.providerId)||fixed.providerId<1||!/^acct_[A-Za-z0-9]{1,180}$/.test(fixed.stripeAccountId)||!/^pk_test_[A-Za-z0-9]{1,180}$/.test(fixed.publishableKey))fail();
 const origin=new URL(fixed.origin);if(origin.protocol!=="https:"||origin.origin!==fixed.origin)fail();
 const identity=getCustomerContext()?.user?structuredClone(getCustomerContext()!.user!):null;
 function scope(account?:string){
  const c=getCustomerContext();
  if(!identity||identity.provider!=="clerk"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(identity.accountUserId)||!c?.clerkSessionPresent||JSON.stringify(c.user)!==JSON.stringify(identity)||account!==undefined&&account!==identity.accountUserId)fail("PAYMENT_ACCOUNT_REQUIRED",403);
 }
 scope();
 const protectedFetch:typeof fetch=async(input,init)=>{scope();const result=await send(input,init);try{scope();}catch(error){await result.body?.cancel().catch(()=>{});throw error;}return result;};
 const credentials=(loader:()=>Promise<string>)=>async()=>{scope();const key=await loader();scope();return key;};
 const rpc=transportFactory({getApiKey:credentials(getOdooKey),fetch:protectedFetch,onlineDelivery:fixed.delivery,onlineCheckout:fixed.checkout,onlineProcessing:fixed.processing,onlineCompletion:fixed.completion});
 const stripeRead=createMerchandiseStripeRead({getTestKey:credentials(getStripeTestKey),fetch:protectedFetch});
 const binding={stripeAccountId:fixed.stripeAccountId,publishableKey:fixed.publishableKey};
 const processing=createOdooOnlineProcessingBridge(rpc,fixed.processing,stripeRead,binding,nativeOrigin);
 async function mapped(account:string){
  scope(account);const record=await approvedAccount(account);scope(account);
  if(!record)throw new CommerceError("PAYMENT_CUSTOMER_BINDING_REQUIRED",409);
  if(!exact(record,"binding pricelistId")||!Number.isSafeInteger(record.pricelistId)||Number(record.pricelistId)<1)fail("PAYMENT_CUSTOMER_BINDING_REQUIRED",409);
  const value=validateMerchandisePaymentBinding(record.binding,account);
  if(value.providerId!==fixed.providerId||value.stripeAccountId!==fixed.stripeAccountId||value.publishableKey!==fixed.publishableKey)fail("PAYMENT_CUSTOMER_BINDING_CHANGED",409);
  return {binding:value,pricelistId:Number(record.pricelistId)};
 }
 const runtime=createMerchandiseNativeRuntime({db:options.db,origin:fixed.origin,resolve:options.resolve,binding:async account=>(await mapped(account)).binding,
  transport:{rpc,checkoutOrigins:[],testProviderId:fixed.providerId,stripeAccountId:fixed.stripeAccountId,stripeRead,confirmTestDelivery:createOdooOnlineDeliveryBridge(rpc,fixed.delivery),
   customer:async account=>{const {binding:b,pricelistId}=await mapped(account);return {accountUserId:account,companyId:1,websiteId:1,partnerId:b.partnerId,shippingPartnerId:b.shippingPartnerId,pricelistId,currency:"USD",stripeCustomerId:b.stripeCustomerId};}},
  prepare:createOdooOnlineCheckoutBridge(rpc,fixed.checkout),claim:processing.claim,process:processing.process,complete:createOdooOnlineCompletionBridge(rpc,fixed.completion,stripeRead,binding)});
 function guarded<T extends object>(service:T):T{
  return Object.fromEntries(Object.entries(service).map(([name,method])=>[name,typeof method!=="function"?method:async(...args:unknown[])=>{scope(String(args[0]));const result=await Reflect.apply(method,service,args);scope(String(args[0]));return result;}])) as T;
 }
 return {origin:fixed.origin,commerce:guarded(runtime.commerce),payments:guarded(runtime.payments)};
}
