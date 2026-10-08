import {CommerceError} from "../domain/commerce-policy";
import {validateNativeRefundRequest,type NativeRefundRequest} from "./odoo-online-merchandise-refund";
import type {OdooOnlineCheckoutRpc} from "./odoo-online-merchandise-checkout";
import {requireMerchandiseTestStripe,type MerchandiseStripeRead} from "./merchandise-payment-proof";
export const ONLINE_CREDIT_SOURCE_SHA256={"claim":"536e684c60b0fc165fc4e0652eacf305a3212462ce7bb34f78ae74f472aa7574","apply":"ae6f7fde51ded19a5a0c9cd6931585267a3581a469f6178912001996c4c6590d"} as const;
export type OdooOnlineCreditDescriptor={claimActionId:number;applyActionId:number;modelId:number;administratorGroupId:number};
export type NativeCreditRequest={refund:NativeRefundRequest;expected:{refundTransactionId:number;refundId:string;paymentId:number;date:string;lines:Array<[number,number,number]>};requestSha256:string};
export type NativeCreditReview={creditId:number;snapshot:unknown[]};
export type NativeCreditResult={nativeOrderId:number;invoiceId:number;refundTransactionId:number;refundId:string;paymentId:number;creditId:number;requestSha256:string;applied:true;mode:"test"};
export type NativeCreditClaim=Omit<NativeCreditResult,"applied">&{reviewedSnapshot:unknown[];requiresReview:boolean};
type Row=Record<string,unknown>;
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const id=(v:unknown,prefix:string):v is string=>typeof v==="string"&&new RegExp("^"+prefix+"_[A-Za-z0-9]{1,180}$").test(v);
const fail=(code="INVALID_CREDIT_REQUEST"):never=>{throw new CommerceError(code,409);};
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,"0")).join("");
const canonical=(v:Row)=>JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))));
const relation=(v:unknown)=>{const n=Array.isArray(v)?v[0]:v;return positive(n)?n:fail("NATIVE_ONLINE_ACTION_CHANGED");};

export function validateOnlineCreditDescriptor(v:unknown):Readonly<OdooOnlineCreditDescriptor>{
 if(!exact(v,"claimActionId applyActionId modelId administratorGroupId")||!Object.values(v).every(positive)||(v as Row).claimActionId===(v as Row).applyActionId)fail("NATIVE_ONLINE_ACTION_NOT_CONFIGURED");
 return Object.freeze({...v as Row}) as Readonly<OdooOnlineCreditDescriptor>;
}
export async function validateNativeCreditRequest(raw:unknown):Promise<NativeCreditRequest>{
 let input:unknown;try{input=structuredClone(raw);}catch{fail();}
 if(!exact(input,"refund expected requestSha256")||!exact(input.expected,"refundTransactionId refundId paymentId date lines"))fail();
 const e=(input as Row).expected as Row,refund=await validateNativeRefundRequest((input as Row).refund);
 if(!positive(e.refundTransactionId)||e.refundTransactionId===refund.expected.transactionId||!positive(e.paymentId)||!id(e.refundId,"re")||typeof e.date!=="string"||!/^\d{4}-\d\d-\d\d$/.test(e.date)||!Number.isFinite(Date.parse(e.date))||new Date(e.date).toISOString().slice(0,10)!==e.date||e.date>new Date().toISOString().slice(0,10)||!Array.isArray(e.lines)||e.lines.length<1||e.lines.length>20)fail();
 let last=0;
 for(const item of e.lines as unknown[]){if(!Array.isArray(item)||item.length!==3||!positive(item[0])||item[0]<=last||typeof item[1]!=="number"||!Number.isFinite(item[1])||item[1]<=0||item[1]>1000000||Math.abs(item[1]*1000000-Math.round(item[1]*1000000))>0.000001||!Number.isSafeInteger(item[2])||item[2]<0||item[2]>99999999)fail();last=(item as number[])[0];}
 if(JSON.stringify(input).length>24000||(input as Row).requestSha256!==await hash(canonical({...e,refundRequestSha256:refund.requestSha256})))fail();
 return {...input as NativeCreditRequest,refund};
}
export function validateNativeCreditReview(raw:unknown,request:NativeCreditRequest):NativeCreditReview{
 let value:unknown;try{value=structuredClone(raw);}catch{fail();}
 if(!exact(value,"creditId snapshot")||!positive(value.creditId)||value.creditId===request.refund.expected.invoiceId||!Array.isArray(value.snapshot)||value.snapshot.length!==15||JSON.stringify(value).length>24000)fail("NATIVE_CREDIT_REVIEW_CHANGED");
 const v=value as NativeCreditReview,s=v.snapshot,r=request.refund.expected;
 if(s[0]!==v.creditId||s[1]!==1||s[2]!==r.partnerId||s[3]!=="USD"||s[4]!=="out_refund"||s[5]!==r.invoiceId||!positive(s[6])||s[9]!==r.operationKey.replace(":refund:",":credit:")||s[12]!==r.amountMinor||!Array.isArray(s[13])||s[13].length!==request.expected.lines.length||s[13].some(row=>!Array.isArray(row)||row.length!==11||!positive(row[0])))fail("NATIVE_CREDIT_REVIEW_CHANGED");
 const journal=s[14];
 if(!Array.isArray(journal)||journal.length<2||journal.length>100||journal.some(row=>!Array.isArray(row)||row.length!==9||!positive(row[0])||typeof row[1]!=="string"||row[4]!=="USD"||!Number.isSafeInteger(row[5])||!Number.isSafeInteger(row[6]))||new Set(journal.map(row=>row[0])).size!==journal.length||journal.reduce((total,row)=>total+Number(row[5]),0)!==0)fail("NATIVE_CREDIT_REVIEW_CHANGED");
 return v;
}
/** Explicit draft creation then reviewed application. No provider mutation or new payment. */
export function createOdooOnlineCreditBridge(rpc:OdooOnlineCheckoutRpc,descriptor:OdooOnlineCreditDescriptor,stripeRead:MerchandiseStripeRead,binding:{stripeAccountId:string}){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 if(typeof stripeRead!=="function"||!exact(binding,"stripeAccountId")||!id(binding.stripeAccountId,"acct"))fail("MERCHANDISE_PROVIDER_BINDING_REQUIRED");
 const bound=Object.freeze({...binding}),fixed=validateOnlineCreditDescriptor(descriptor);
 async function evidence(kind:"claim"|"apply"){
  const actionId=kind==="claim"?fixed.claimActionId:fixed.applyActionId;
  for(const [module,name,model,recordId] of [["tngo_merchandise_credit_online",kind+"_test_credit","ir.actions.server",actionId],["base","group_system","res.groups",fixed.administratorGroupId]]){
   const rows=await rpc("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name],["model","=",model]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(CONTEXT)});
   if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].res_id!==recordId||rows[0].model!==model)fail("NATIVE_ONLINE_ACTION_CHANGED");
  }
  async function read(model:string,recordId:number,fields:string[]){
   const rows=await rpc(model,"read",{ids:[recordId],fields,context:structuredClone(CONTEXT)});
   if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].id!==recordId||fields.some(f=>!Object.hasOwn(rows[0],f)))fail("NATIVE_ONLINE_ACTION_CHANGED");
   return (rows as Row[])[0];
  }
  const a=await read("ir.actions.server",actionId,["model_id","state","group_ids","code","website_published","binding_model_id","write_date"]),m=await read("ir.model",fixed.modelId,["model"]);
  if(relation(a.model_id)!==fixed.modelId||m.model!=="sale.order"||a.state!=="code"||JSON.stringify(a.group_ids)!==JSON.stringify([fixed.administratorGroupId])||a.website_published!==false||a.binding_model_id!==false||typeof a.code!=="string"||await hash(a.code.trim())!==ONLINE_CREDIT_SOURCE_SHA256[kind]||typeof a.write_date!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.000Z)?$/.test(a.write_date))fail("NATIVE_ONLINE_ACTION_CHANGED");
  return {actionId,revision:a.write_date};
 }


 async function proof(input:NativeCreditRequest){
  const r=input.refund.expected,e=input.expected;
  await requireMerchandiseTestStripe({read:stripeRead,stripeAccountId:bound.stripeAccountId,stripeCustomerId:r.stripeCustomerId});
  const pi=await stripeRead("/v1/payment_intents/"+r.paymentIntentId),ch=await stripeRead("/v1/charges/"+r.chargeId),refund=await stripeRead("/v1/refunds/"+e.refundId);
  if(!object(pi)||pi.object!=="payment_intent"||pi.id!==r.paymentIntentId||pi.livemode!==false||pi.customer!==r.stripeCustomerId||pi.currency!=="usd"||pi.amount!==r.parentAmountMinor||pi.amount_received!==r.parentAmountMinor||pi.description!==r.parentReference||pi.status!=="succeeded"||pi.latest_charge!==r.chargeId||!object(ch)||ch.object!=="charge"||ch.id!==r.chargeId||ch.livemode!==false||ch.customer!==r.stripeCustomerId||ch.payment_intent!==r.paymentIntentId||ch.currency!=="usd"||ch.amount!==r.parentAmountMinor||ch.paid!==true||ch.captured!==true||ch.status!=="succeeded"||ch.disputed!==false||!Number.isSafeInteger(ch.amount_refunded)||Number(ch.amount_refunded)<r.amountMinor||Number(ch.amount_refunded)>r.parentAmountMinor||!object(refund)||refund.object!=="refund"||refund.id!==e.refundId||refund.payment_intent!==r.paymentIntentId||refund.charge!==r.chargeId||refund.amount!==r.amountMinor||refund.currency!=="usd"||refund.status!=="succeeded"||!object(refund.metadata)||refund.metadata.tngo_request_sha256!==input.refund.requestSha256)fail("NATIVE_CREDIT_PROVIDER_PROOF_INVALID");
 }
 async function run(kind:"claim"|"apply",raw:NativeCreditRequest,rawReview?:NativeCreditReview){
  if(typeof window!=="undefined")fail("SERVER_ONLY");
  const input=await validateNativeCreditRequest(raw),r=input.refund.expected,e=input.expected;
  if(r.stripeAccountId!==bound.stripeAccountId)fail("MERCHANDISE_PROVIDER_BINDING_REQUIRED");
  const review=kind==="apply"?validateNativeCreditReview(rawReview,input):undefined;
  const before=await evidence(kind);await proof(input);
  if((await evidence(kind)).revision!==before.revision)fail("NATIVE_ONLINE_ACTION_CHANGED");
  const result=await rpc("ir.actions.server","run",{ids:[before.actionId],context:{...structuredClone(CONTEXT),active_model:"sale.order",active_id:r.nativeOrderId,active_ids:[r.nativeOrderId],tngo_credit:input,...(review?{tngo_credit_review:review}:{})}});
  if(!exact(result,"nativeOrderId invoiceId refundTransactionId refundId paymentId creditId requestSha256 mode"+(kind==="claim"?" reviewedSnapshot requiresReview":" applied")))fail("NATIVE_CREDIT_RESPONSE_UNVERIFIED");
  const v=result as Row;
  if(v.nativeOrderId!==r.nativeOrderId||v.invoiceId!==r.invoiceId||v.refundTransactionId!==e.refundTransactionId||v.refundId!==e.refundId||v.paymentId!==e.paymentId||!positive(v.creditId)||v.creditId===r.invoiceId||v.requestSha256!==input.requestSha256||v.mode!=="test")fail("NATIVE_CREDIT_RESPONSE_UNVERIFIED");
  if(kind==="claim"){validateNativeCreditReview({creditId:v.creditId,snapshot:v.reviewedSnapshot},input);if(typeof v.requiresReview!=="boolean")fail("NATIVE_CREDIT_RESPONSE_UNVERIFIED");}
  else if(v.applied!==true||v.creditId!==review!.creditId)fail("NATIVE_CREDIT_RESPONSE_UNVERIFIED");
  await proof(input);
  return v as NativeCreditClaim|NativeCreditResult;
 }
 return {claim:(input:NativeCreditRequest)=>run("claim",input) as Promise<NativeCreditClaim>,apply:(input:NativeCreditRequest,review:NativeCreditReview)=>run("apply",input,review) as Promise<NativeCreditResult>};
}
