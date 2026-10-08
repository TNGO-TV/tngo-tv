import {CommerceError} from "../domain/commerce-policy";
import {validateOnlineProcessingDescriptor,type OdooOnlineProcessingDescriptor} from "./odoo-online-merchandise-processing";
import type {OdooOnlineCheckoutRpc} from "./odoo-online-merchandise-checkout";
import {requireMerchandiseTestStripe,type MerchandiseStripeRead} from "./merchandise-payment-proof";
export const ONLINE_REFUND_SOURCE_SHA256={"claim":"05fb8e6ecfe706925315eb2d9ee5f1bc88caae182d5e49553b130da46b5d7e39","process":"974fc938885d60eb77a1871b74e1cd4f1e5f5988d7dbd09f2235ff4e55278f3a"} as const;
export type OdooOnlineRefundDescriptor=OdooOnlineProcessingDescriptor;
export const validateOnlineRefundDescriptor=validateOnlineProcessingDescriptor;
export type NativeRefundExpected={nativeOrderId:number;partnerId:number;transactionId:number;invoiceId:number;providerId:number;paymentIntentId:string;chargeId:string;stripeAccountId:string;stripeCustomerId:string;amountMinor:number;parentAmountMinor:number;parentReference:string;priorRefunds:Array<[number,string,number]>;currency:"USD";companyId:1;websiteId:1;operationKey:string;mode:"test"};
export type NativeRefundRequest={expected:NativeRefundExpected;requestSha256:string};
export type NativeRefundClaim={nativeOrderId:number;parentTransactionId:number;refundTransactionId:number;invoiceId:number;requestSha256:string;claimed:true;mode:"test"};
export type NativeRefundResult=Omit<NativeRefundClaim,"claimed">&{refundId:string;status:"pending"|"requires_action"|"succeeded"|"failed"|"canceled";nativeState:string};
type Row=Record<string,unknown>;
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const id=(v:unknown,prefix:string):v is string=>typeof v==="string"&&new RegExp("^"+prefix+"_[A-Za-z0-9]{1,180}$").test(v);
const fail=(code="INVALID_REFUND_REQUEST"):never=>{throw new CommerceError(code,409);};
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,"0")).join("");
const canonical=(v:Row)=>JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))));
const relation=(v:unknown)=>{const n=Array.isArray(v)?v[0]:v;return positive(n)?n:fail("NATIVE_ONLINE_ACTION_CHANGED");};
export async function validateNativeRefundRequest(raw:unknown):Promise<NativeRefundRequest>{
 let value:unknown;try{value=structuredClone(raw);}catch{fail();}
 if(!exact(value,"expected requestSha256")||!exact(value.expected,"nativeOrderId partnerId transactionId invoiceId providerId paymentIntentId chargeId stripeAccountId stripeCustomerId amountMinor parentAmountMinor parentReference priorRefunds currency companyId websiteId operationKey mode"))fail();
 const e=(value as Row).expected as Row;
 if(["nativeOrderId","partnerId","transactionId","invoiceId","providerId","amountMinor","parentAmountMinor"].some(k=>!positive(e[k]))||e.companyId!==1||e.websiteId!==1||e.currency!=="USD"||e.mode!=="test"||Number(e.amountMinor)>Number(e.parentAmountMinor)||Number(e.parentAmountMinor)>99999999)fail();
 if(!id(e.paymentIntentId,"pi")||!id(e.chargeId,"ch")||!id(e.stripeAccountId,"acct")||!id(e.stripeCustomerId,"cus")||typeof e.parentReference!=="string"||!/^tngo:merchandise:checkout:merch_[a-f0-9]{64}$/.test(e.parentReference)||typeof e.operationKey!=="string"||!new RegExp("^"+e.parentReference.replace(":checkout:",":refund:")+ ":[a-f0-9]{64}$").test(e.operationKey))fail();
 if(!Array.isArray(e.priorRefunds)||e.priorRefunds.length>19)fail();
 const prior=e.priorRefunds as unknown[];let total=0,last=0;const refs=new Set<string>();
 for(const r of prior){if(!Array.isArray(r)||r.length!==3||!positive(r[0])||r[0]<=last||!id(r[1],"re")||refs.has(r[1])||!positive(r[2]))fail();const item=r as [number,string,number];last=item[0];refs.add(item[1]);total+=item[2];}
 if(total+Number(e.amountMinor)>Number(e.parentAmountMinor)||typeof (value as Row).requestSha256!=="string"||(value as Row).requestSha256!==await hash(canonical(e)))fail();
 return value as NativeRefundRequest;
}
/** No public route, scheduler or automatic retry. Claim must commit before process. */
export function createOdooOnlineRefundBridge(rpc:OdooOnlineCheckoutRpc,descriptor:OdooOnlineRefundDescriptor,stripeRead:MerchandiseStripeRead,binding:{stripeAccountId:string}){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 if(typeof stripeRead!=="function"||!exact(binding,"stripeAccountId")||!id(binding.stripeAccountId,"acct"))fail("MERCHANDISE_PROVIDER_BINDING_REQUIRED");
 const bound=Object.freeze({...binding}),fixed=validateOnlineRefundDescriptor(descriptor);
 async function evidence(kind:"claim"|"process"){
  const actionId=kind==="claim"?fixed.claimActionId:fixed.processActionId;
  for(const [module,name,model,recordId] of [["tngo_merchandise_refund_online",kind+"_test_refund","ir.actions.server",actionId],["base","group_system","res.groups",fixed.administratorGroupId]]){
   const rows=await rpc("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name],["model","=",model]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(CONTEXT)});
   if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].res_id!==recordId||rows[0].model!==model)fail("NATIVE_ONLINE_ACTION_CHANGED");
  }
  async function read(model:string,recordId:number,fields:string[]){
   const rows=await rpc(model,"read",{ids:[recordId],fields,context:structuredClone(CONTEXT)});
   if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].id!==recordId||fields.some(f=>!Object.hasOwn(rows[0],f)))fail("NATIVE_ONLINE_ACTION_CHANGED");
   return (rows as Row[])[0];
  }
  const a=await read("ir.actions.server",actionId,["model_id","state","group_ids","code","website_published","binding_model_id","write_date"]),m=await read("ir.model",fixed.modelId,["model"]);
  if(relation(a.model_id)!==fixed.modelId||m.model!=="sale.order"||a.state!=="code"||JSON.stringify(a.group_ids)!==JSON.stringify([fixed.administratorGroupId])||a.website_published!==false||a.binding_model_id!==false||typeof a.code!=="string"||await hash(a.code.trim())!==ONLINE_REFUND_SOURCE_SHA256[kind]||typeof a.write_date!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.000Z)?$/.test(a.write_date))fail("NATIVE_ONLINE_ACTION_CHANGED");
  return {actionId,revision:a.write_date};
 }

 async function proof(e:NativeRefundExpected){
  await requireMerchandiseTestStripe({read:stripeRead,stripeAccountId:bound.stripeAccountId,stripeCustomerId:e.stripeCustomerId});
  const pi=await stripeRead("/v1/payment_intents/"+e.paymentIntentId),ch=await stripeRead("/v1/charges/"+e.chargeId),prior=e.priorRefunds.reduce((n,r)=>n+r[2],0);
  if(!object(pi)||pi.object!=="payment_intent"||pi.id!==e.paymentIntentId||pi.livemode!==false||pi.customer!==e.stripeCustomerId||pi.currency!=="usd"||pi.amount!==e.parentAmountMinor||pi.amount_received!==e.parentAmountMinor||pi.description!==e.parentReference||pi.status!=="succeeded"||pi.latest_charge!==e.chargeId||!object(ch)||ch.object!=="charge"||ch.id!==e.chargeId||ch.livemode!==false||ch.customer!==e.stripeCustomerId||ch.payment_intent!==e.paymentIntentId||ch.currency!=="usd"||ch.amount!==e.parentAmountMinor||ch.paid!==true||ch.captured!==true||ch.status!=="succeeded"||ch.disputed!==false||![prior,prior+e.amountMinor].includes(ch.amount_refunded as number))fail("NATIVE_REFUND_PROVIDER_PROOF_INVALID");
  for(const r of e.priorRefunds){const refund=await stripeRead("/v1/refunds/"+r[1]);if(!object(refund)||refund.object!=="refund"||refund.id!==r[1]||refund.payment_intent!==e.paymentIntentId||refund.charge!==e.chargeId||refund.amount!==r[2]||refund.currency!=="usd"||refund.status!=="succeeded")fail("NATIVE_REFUND_PRIOR_CHANGED");}
 }
 async function run(kind:"claim"|"process",raw:NativeRefundRequest,refundTransactionId?:number){
  if(typeof window!=="undefined")fail("SERVER_ONLY");
  const input=await validateNativeRefundRequest(raw),e=input.expected;
  if(kind==="process"&&(!positive(refundTransactionId)||refundTransactionId===e.transactionId||e.priorRefunds.some(r=>r[0]===refundTransactionId)))fail("NATIVE_REFUND_CLAIM_REQUIRED");
  if(e.stripeAccountId!==bound.stripeAccountId)fail("MERCHANDISE_PROVIDER_BINDING_REQUIRED");
  const before=await evidence(kind);
  if(kind==="process")await proof(e);
  if((await evidence(kind)).revision!==before.revision)fail("NATIVE_ONLINE_ACTION_CHANGED");
  const result=await rpc("ir.actions.server","run",{ids:[before.actionId],context:{...structuredClone(CONTEXT),active_model:"sale.order",active_id:e.nativeOrderId,active_ids:[e.nativeOrderId],tngo_refund:input,...(kind==="process"?{tngo_refund_transaction_id:refundTransactionId}:{})}});
  const keys="nativeOrderId parentTransactionId refundTransactionId invoiceId requestSha256 mode";
  if(!exact(result,keys+(kind==="claim"?" claimed":" refundId status nativeState")))fail("NATIVE_REFUND_RESPONSE_UNVERIFIED");
  const v=result as Row;
  if(v.nativeOrderId!==e.nativeOrderId||v.parentTransactionId!==e.transactionId||!positive(v.refundTransactionId)||v.refundTransactionId===e.transactionId||(kind==="process"&&v.refundTransactionId!==refundTransactionId)||v.invoiceId!==e.invoiceId||v.requestSha256!==input.requestSha256||v.mode!=="test")fail("NATIVE_REFUND_RESPONSE_UNVERIFIED");
  if(kind==="claim"){if(v.claimed!==true)fail("NATIVE_REFUND_RESPONSE_UNVERIFIED");return v as NativeRefundClaim;}
  if(!id(v.refundId,"re")||!["pending","requires_action","succeeded","failed","canceled"].includes(String(v.status))||!["draft","pending","done","cancel","error"].includes(String(v.nativeState)))fail("NATIVE_REFUND_RESPONSE_UNVERIFIED");
  const refund=await stripeRead("/v1/refunds/"+v.refundId);
  if(!object(refund)||refund.object!=="refund"||refund.id!==v.refundId||refund.payment_intent!==e.paymentIntentId||refund.charge!==e.chargeId||refund.amount!==e.amountMinor||refund.currency!=="usd"||refund.status!==v.status||!object(refund.metadata)||refund.metadata.tngo_request_sha256!==input.requestSha256)fail("NATIVE_REFUND_RESPONSE_UNVERIFIED");
  await proof(e);
  return v as NativeRefundResult;
 }
 return {claim:(input:NativeRefundRequest)=>run("claim",input) as Promise<NativeRefundClaim>,process:(input:NativeRefundRequest,refundTransactionId:number)=>run("process",input,refundTransactionId) as Promise<NativeRefundResult>};
}
