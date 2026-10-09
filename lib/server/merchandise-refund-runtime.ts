import {CommerceError} from "../domain/commerce-policy";
import {createMerchandiseAccountMappings} from "./merchandise-account-mappings";
import {createOdooMerchandiseJson2} from "./odoo-merchandise-json2";
import {createMerchandiseStripeRead} from "./stripe-merchandise-read";
import {createMerchandiseRefundNativeSource} from "./merchandise-refund-native-source";
import {createMerchandiseRefundCompletedObserver} from "./merchandise-refund-completed-observer";
import {createMerchandiseRefundCompletedProvider} from "./merchandise-refund-completed-provider";
import {createMerchandiseRefundCompletion} from "./merchandise-refund-completion";
import {createMerchandiseCreditAccountingSource} from "./merchandise-credit-accounting-source";
import {createMerchandiseRefundCredits} from "./merchandise-refund-credits";
import {createMerchandiseCreditNativeSource} from "./merchandise-credit-native-source";
import {createOdooOnlineCreditBridge,type OdooOnlineCreditDescriptor} from "./odoo-online-merchandise-credit";
import {createMerchandiseRefundOperations} from "./merchandise-refund-operations";
import {createOdooOnlineRefundBridge,type OdooOnlineRefundDescriptor} from "./odoo-online-merchandise-refund";
import type {OdooOnlineDeliveryDescriptor} from "./odoo-online-merchandise-delivery";
type Configuration={origin:string;providerId:number;stripeAccountId:string;publishableKey:string;delivery:OdooOnlineDeliveryDescriptor;refund:OdooOnlineRefundDescriptor;credit?:OdooOnlineCreditDescriptor};
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
function fail(code="REFUND_RUNTIME_CONFIGURATION_INVALID",status=503):never{throw new CommerceError(code,status);}
/** Per-request owner runtime. Captures current owner and target mapping, uses fixed
 * test-only transports, and installs no credentials, native actions or configuration. */
export async function createProtectedMerchandiseRefundRuntime(options:{db:D1DatabaseSession;accountUserId:string;configuration:Configuration;getOdooKey:()=>Promise<string>;getStripeTestKey:()=>Promise<string>;creditLineKeySecret?:Uint8Array;fetch?:typeof fetch},transportFactory:typeof createOdooMerchandiseJson2=createOdooMerchandiseJson2){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 if(!exact(options.configuration,"origin providerId stripeAccountId publishableKey delivery refund"+(options.configuration?.credit===undefined?"":" credit"))||typeof options.getOdooKey!=="function"||typeof options.getStripeTestKey!=="function"||options.fetch!==undefined&&typeof options.fetch!=="function")fail();
 if(options.configuration.credit===undefined?options.creditLineKeySecret!==undefined:!(options.creditLineKeySecret instanceof Uint8Array)||options.creditLineKeySecret.length!==32)fail();
 const creditSecret=options.creditLineKeySecret?.slice();
 const fixed=structuredClone(options.configuration),account=options.accountUserId,raw=options.db,odooKey=options.getOdooKey,stripeKey=options.getStripeTestKey,send=options.fetch??fetch;
 if(typeof account!=="string"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(account)||!Number.isSafeInteger(fixed.providerId)||fixed.providerId<1||!/^acct_[A-Za-z0-9]{1,180}$/.test(fixed.stripeAccountId)||!/^pk_test_[A-Za-z0-9]{1,180}$/.test(fixed.publishableKey))fail();
 let url:URL;try{url=new URL(fixed.origin);}catch{fail();}
 if(url!.protocol!=="https:"||url!.origin!==fixed.origin)fail();
 const authority=await createMerchandiseAccountMappings({db:raw}).captureForOwner(account),approved=structuredClone(authority.approvedAccount),b=approved.binding;
 if(b.providerId!==fixed.providerId||b.stripeAccountId!==fixed.stripeAccountId||b.publishableKey!==fixed.publishableKey)fail("REFUND_CUSTOMER_BINDING_CHANGED",409);
 const protectedFetch:typeof fetch=async(input,init)=>{
  await authority.assertCurrent();const response=await send(input,init);
  try{await authority.assertCurrent();}catch(error){await response.body?.cancel().catch(()=>{});throw error;}return response;
 };
 const credential=(read:()=>Promise<string>)=>async()=>{await authority.assertCurrent();const key=await read();await authority.assertCurrent();return key;};
 const rpc=transportFactory({getApiKey:credential(odooKey),fetch:protectedFetch,onlineDelivery:fixed.delivery,onlineRefund:fixed.refund,...(fixed.credit?{onlineCredit:fixed.credit}:{})});
 const stripeRead=createMerchandiseStripeRead({getTestKey:credential(stripeKey),fetch:protectedFetch});
 const guardedDb={prepare:raw.prepare.bind(raw),batch:async<T=unknown>(statements:D1PreparedStatement[])=>{
  await authority.assertCurrent();
  let result:D1Result<T>[];try{result=await raw.batch<T>([...authority.guardStatements,...statements,...authority.guardStatements]);}
  catch(error){await authority.assertCurrent();throw error;}
  await authority.assertCurrent();return result.slice(authority.guardStatements.length,-authority.guardStatements.length);
 }} as D1DatabaseSession;
 const nativeSource=createMerchandiseRefundNativeSource({rpc,checkoutOrigins:[],testProviderId:fixed.providerId,stripeAccountId:fixed.stripeAccountId,stripeRead,
  customer:async requested=>{if(requested!==account)fail("REFUND_TARGET_ACCOUNT_CHANGED",403);await authority.assertCurrent();return {accountUserId:account,companyId:1,websiteId:1,partnerId:b.partnerId,shippingPartnerId:b.shippingPartnerId,pricelistId:approved.pricelistId,currency:"USD",stripeCustomerId:b.stripeCustomerId};}});
 const native=createOdooOnlineRefundBridge(rpc,fixed.refund,stripeRead,{stripeAccountId:fixed.stripeAccountId});
 const operations=createMerchandiseRefundOperations({db:guardedDb,adapters:{readSource:nativeSource.read,claim:native.claim,process:native.process}});
 const creditOperations=fixed.credit?createMerchandiseRefundCredits({db:guardedDb,refunds:operations,source:createMerchandiseCreditNativeSource({rpc,stripeRead,providerId:fixed.providerId,stripeAccountId:fixed.stripeAccountId,lineKeySecret:creditSecret!}),native:createOdooOnlineCreditBridge(rpc,fixed.credit,stripeRead,{stripeAccountId:fixed.stripeAccountId})}):undefined;
 const completion=creditOperations?createMerchandiseRefundCompletion({db:guardedDb,refunds:operations,credits:creditOperations,source:createMerchandiseCreditAccountingSource({rpc,stripeRead,providerId:fixed.providerId,stripeAccountId:fixed.stripeAccountId})}):undefined;
 const observer=completion?createMerchandiseRefundCompletedObserver({db:guardedDb,history:completion.history,provider:createMerchandiseRefundCompletedProvider({stripeRead,stripeAccountId:fixed.stripeAccountId})}):undefined;
 async function guarded<T>(target:string,operation:()=>Promise<T>){if(target!==account)fail("REFUND_TARGET_ACCOUNT_CHANGED",403);await authority.assertCurrent();const result=await operation();await authority.assertCurrent();return result;}
 await authority.assertCurrent();
 return {origin:fixed.origin,refunds:{
  begin:(target:string,input:unknown)=>guarded(target,()=>operations.begin(target,input)),
  get:(target:string,id:string)=>guarded(target,async()=>await completion?.completedRefund(target,id)??operations.get(target,id)),
  advance:(target:string,id:string,version:number)=>guarded(target,async()=>await completion?.completedRefund(target,id)?observer!.observe(target,id,version):operations.advance(target,id,version)),
 },credits:creditOperations?{
  finalize:(target:string,id:string,version:number)=>guarded(target,()=>completion!.finalize(target,id,version)),
  preview:(target:string,id:string,version:number)=>guarded(target,()=>creditOperations.preview(target,id,version)),
  begin:(target:string,id:string,version:number,input:unknown)=>guarded(target,()=>creditOperations.begin(target,id,version,input)),
  get:(target:string,id:string)=>guarded(target,async()=>await completion!.completedCredit(target,id)??creditOperations.get(target,id)),
  reviewDraft:(target:string,id:string,version:number,input:unknown)=>guarded(target,()=>creditOperations.reviewDraft(target,id,version,input)),
  advance:(target:string,id:string,version:number)=>guarded(target,async()=>await completion!.completedCredit(target,id,version)??creditOperations.advance(target,id,version)),
 }:undefined};
}
