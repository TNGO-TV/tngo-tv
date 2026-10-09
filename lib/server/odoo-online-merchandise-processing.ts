import {CommerceError} from "../domain/commerce-policy";
import {validateNativeCheckoutPreparation,type NativeCheckoutPreparation,type OdooOnlineCheckoutRpc} from "./odoo-online-merchandise-checkout";
import {requireMerchandiseTestStripe,verifyMerchandiseStripePayment,type MerchandiseStripeRead} from "./merchandise-payment-proof";
export const ONLINE_PROCESSING_SOURCE_SHA256={claim:"8986f59a0a642eac37bfa39eedf8dcd28086ffab34bfb8d9644117e06dc0e372",process:"45ad46a43e2adeb1b5971edb590312707077426aa0ad5133733d2ca1b248e4b1"} as const;
export type OdooOnlineProcessingDescriptor={claimActionId:number;processActionId:number;modelId:number;administratorGroupId:number};
export type NativeCheckoutProcessing={preparation:NativeCheckoutPreparation;transactionId:number;stripeAccountId:string;stripeCustomerId:string};
export type NativeCheckoutProcessingClaim={nativeOrderId:number;transactionId:number;preparationSha256:string;claimed:true;mode:"test"};
export type NativeCheckoutProcessingResult={nativeOrderId:number;transactionId:number;paymentIntentId:string;mode:"test";clientSecret:string;publishableKey:string;status:string;returnUrl:string};
type Row=Record<string,unknown>;
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const id=(v:unknown,prefix:string):v is string=>typeof v==="string"&&new RegExp("^"+prefix+"_[A-Za-z0-9]{1,180}$").test(v);
const fail=(code="INVALID_CHECKOUT_PROCESSING_REQUEST"):never=>{throw new CommerceError(code,409);};
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,"0")).join("");
const relation=(v:unknown)=>{const n=Array.isArray(v)?v[0]:v;return positive(n)?n:fail("NATIVE_ONLINE_ACTION_CHANGED");};
export function validateOnlineProcessingDescriptor(value:unknown):Readonly<OdooOnlineProcessingDescriptor>{
 if(!exact(value,"claimActionId processActionId modelId administratorGroupId")||!Object.values(value).every(positive)||(value as Row).claimActionId===(value as Row).processActionId)fail("NATIVE_ONLINE_ACTION_NOT_CONFIGURED");
 return Object.freeze({...value as Row}) as Readonly<OdooOnlineProcessingDescriptor>;
}
export async function validateNativeCheckoutProcessing(value:unknown):Promise<NativeCheckoutProcessing>{
 let input:unknown;try{input=structuredClone(value);}catch{fail();}
 if(!exact(input,"preparation transactionId stripeAccountId stripeCustomerId"))fail();
 const p=input as Row;
 if(!positive(p.transactionId)||!id(p.stripeAccountId,"acct")||!id(p.stripeCustomerId,"cus"))fail();
 const preparation=await validateNativeCheckoutPreparation(p.preparation);
 return {preparation,transactionId:p.transactionId as number,stripeAccountId:p.stripeAccountId as string,stripeCustomerId:p.stripeCustomerId as string};
}
export async function validateNativeCheckoutProcessingContext(preparation:unknown,processing:unknown){
 if(!exact(processing,"transactionId stripeAccountId stripeCustomerId stripePublishableKey preparationSha256"))fail();
 const p=processing as Row;
 const input=await validateNativeCheckoutProcessing({preparation,transactionId:p.transactionId,stripeAccountId:p.stripeAccountId,stripeCustomerId:p.stripeCustomerId});
 if(p.preparationSha256!==input.preparation.requestSha256||!id(p.stripePublishableKey,"pk_test"))fail();
 return input;
}
/** Explicit claim then process; no scheduling, automatic retry or public credential exposure. */
export function createOdooOnlineProcessingBridge(rpc:OdooOnlineCheckoutRpc,descriptor:OdooOnlineProcessingDescriptor,stripeRead:MerchandiseStripeRead,binding:{stripeAccountId:string;publishableKey:string},nativeOrigin:"https://tngo-tv.odoo.com"|"https://tngo-tv-qa-20261008.odoo.com"="https://tngo-tv.odoo.com"){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 if(!["https://tngo-tv.odoo.com","https://tngo-tv-qa-20261008.odoo.com"].includes(nativeOrigin))fail("MERCHANDISE_PROVIDER_BINDING_REQUIRED");
 if(typeof stripeRead!=="function")fail("MERCHANDISE_PROVIDER_PROOF_REQUIRED");
 if(!exact(binding,"stripeAccountId publishableKey")||!id(binding.stripeAccountId,"acct")||!id(binding.publishableKey,"pk_test"))fail("MERCHANDISE_PROVIDER_BINDING_REQUIRED");
 const bound=Object.freeze({...binding});
 const fixed=validateOnlineProcessingDescriptor(descriptor);
 async function evidence(kind:"claim"|"process"){
  const actionId=kind==="claim"?fixed.claimActionId:fixed.processActionId;
  for(const [module,name,model,recordId] of [["tngo_merchandise_processing_online",kind+"_test_checkout","ir.actions.server",actionId],["base","group_system","res.groups",fixed.administratorGroupId]]){
   const rows=await rpc("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name],["model","=",model]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(CONTEXT)});
   if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].res_id!==recordId||rows[0].model!==model)fail("NATIVE_ONLINE_ACTION_CHANGED");
  }
  async function read(model:string,recordId:number,fields:string[]){
   const rows=await rpc(model,"read",{ids:[recordId],fields,context:structuredClone(CONTEXT)});
   if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].id!==recordId||fields.some(f=>!Object.hasOwn(rows[0],f)))fail("NATIVE_ONLINE_ACTION_CHANGED");
   return (rows as Row[])[0];
  }
  const a=await read("ir.actions.server",actionId,["model_id","state","group_ids","code","website_published","binding_model_id","write_date"]),m=await read("ir.model",fixed.modelId,["model"]);
  if(relation(a.model_id)!==fixed.modelId||m.model!=="sale.order"||a.state!=="code"||JSON.stringify(a.group_ids)!==JSON.stringify([fixed.administratorGroupId])||a.website_published!==false||a.binding_model_id!==false||typeof a.code!=="string"||await hash(a.code.trim())!==ONLINE_PROCESSING_SOURCE_SHA256[kind]||typeof a.write_date!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.000Z)?$/.test(a.write_date))fail("NATIVE_ONLINE_ACTION_CHANGED");
  return {actionId,revision:a.write_date};
 }
 async function run(kind:"claim"|"process",raw:NativeCheckoutProcessing){
  if(typeof window!=="undefined")fail("SERVER_ONLY");
  const input=await validateNativeCheckoutProcessing(raw);
  if(input.stripeAccountId!==bound.stripeAccountId)fail("MERCHANDISE_PROVIDER_BINDING_REQUIRED");
  const before=await evidence(kind);
  const proof={read:stripeRead,stripeAccountId:input.stripeAccountId,stripeCustomerId:input.stripeCustomerId};
  if(kind==="process")await requireMerchandiseTestStripe(proof);
  if((await evidence(kind)).revision!==before.revision)fail("NATIVE_ONLINE_ACTION_CHANGED");
  const p=input.preparation,e=p.expected;
  const result=await rpc("ir.actions.server","run",{ids:[before.actionId],context:{...structuredClone(CONTEXT),active_model:"sale.order",active_id:e.nativeOrderId,active_ids:[e.nativeOrderId],tngo_checkout:p,tngo_processing:{transactionId:input.transactionId,stripeAccountId:input.stripeAccountId,stripeCustomerId:input.stripeCustomerId,stripePublishableKey:bound.publishableKey,preparationSha256:p.requestSha256}}});
  if(kind==="claim"){
   if(!exact(result,"nativeOrderId transactionId preparationSha256 claimed mode")||result.nativeOrderId!==e.nativeOrderId||result.transactionId!==input.transactionId||result.preparationSha256!==p.requestSha256||result.claimed!==true||result.mode!=="test")fail("NATIVE_CHECKOUT_PROCESSING_UNVERIFIED");
   return result as NativeCheckoutProcessingClaim;
  }
  if(!exact(result,"nativeOrderId transactionId paymentIntentId mode clientSecret publishableKey status returnUrl"))fail("NATIVE_CHECKOUT_PROCESSING_UNVERIFIED");
  const v=result as Row;
  if(v.nativeOrderId!==e.nativeOrderId||v.transactionId!==input.transactionId||!id(v.paymentIntentId,"pi")||v.mode!=="test"||typeof v.clientSecret!=="string"||v.clientSecret.length>512||!v.clientSecret.startsWith(v.paymentIntentId+"_secret_")||v.publishableKey!==bound.publishableKey||!["requires_payment_method","requires_confirmation","requires_action","processing","succeeded"].includes(String(v.status)))fail("NATIVE_CHECKOUT_PROCESSING_UNVERIFIED");
  let url:URL;try{url=new URL(String(v.returnUrl));}catch{fail("NATIVE_CHECKOUT_PROCESSING_UNVERIFIED");}
  const u=url!;
  if(u.origin!==nativeOrigin||u.username||u.password||u.pathname!=="/payment/stripe/return"||u.hash||[...u.searchParams].length!==1||u.searchParams.get("reference")!==e.operationKey)fail("NATIVE_CHECKOUT_PROCESSING_UNVERIFIED");
  await verifyMerchandiseStripePayment(proof,{reference:e.operationKey,providerReference:v.paymentIntentId,totalMinor:e.totalMinor,currency:"USD"},false);
  const independentlyRead=await stripeRead("/v1/payment_intents/"+v.paymentIntentId);
  if(!object(independentlyRead)||independentlyRead.id!==v.paymentIntentId||independentlyRead.livemode!==false||independentlyRead.customer!==input.stripeCustomerId||independentlyRead.amount!==e.totalMinor||independentlyRead.currency!=="usd"||independentlyRead.description!==e.operationKey||independentlyRead.client_secret!==v.clientSecret||independentlyRead.status!==v.status)fail("NATIVE_CHECKOUT_PROCESSING_UNVERIFIED");
  return v as NativeCheckoutProcessingResult;
 }
 return {claim:(input:NativeCheckoutProcessing)=>run("claim",input) as Promise<NativeCheckoutProcessingClaim>,process:(input:NativeCheckoutProcessing)=>run("process",input) as Promise<NativeCheckoutProcessingResult>};
}
