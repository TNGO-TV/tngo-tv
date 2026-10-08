import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {validateNativeCreditRequest,validateNativeCreditReview} from "./odoo-online-merchandise-credit";
import type {RetainedAppliedCredit} from "./merchandise-credit-accounting-source";
import type {MerchandiseStripeRead} from "./merchandise-payment-proof";
import type {NativeRefundResult} from "./odoo-online-merchandise-refund";
type Row=Record<string,unknown>;
export type CompletedRefundProviderObservation={refundId:string;status:NativeRefundResult["status"];disputed:boolean;amountRefundedMinor:number;requestSha256:string;mode:"test";evidence:{schemaVersion:1;inputSha256:string;providerSha256:string;sourceFingerprint:string;observedAt:string}};
const stable=creatorPostingCanonical,same=(a:unknown,b:unknown)=>stable(a)===stable(b);
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
function fail(code="REFUND_COMPLETED_PROVIDER_PROOF_INVALID",status=409):never{throw new CommerceError(code,status);}
/** Read-only exact saved-refund observation. Current owner, completed accounting
 * authority and journal persistence belong to the caller. No native state is
 * inferred, no refund is created, and original processing restrictions remain. */
export function createMerchandiseRefundCompletedProvider({stripeRead,stripeAccountId}:{stripeRead:MerchandiseStripeRead;stripeAccountId:string}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 if(typeof stripeRead!=="function"||typeof stripeAccountId!=="string"||!/^acct_[A-Za-z0-9]{1,180}$/.test(stripeAccountId))fail("REFUND_COMPLETED_PROVIDER_CONFIGURATION_REQUIRED",503);
 return {async read(raw:RetainedAppliedCredit):Promise<CompletedRefundProviderObservation>{
  if(typeof window!=="undefined")fail("SERVER_ONLY",403);
  let input:unknown;try{input=structuredClone(raw);}catch{fail("REFUND_COMPLETED_PROVIDER_INPUT_INVALID");}
  if(!exact(input,"request result review approvedRefund")||!exact(input.approvedRefund,"request result")||stable(input).length>131072)fail("REFUND_COMPLETED_PROVIDER_INPUT_INVALID");
  const request=await validateNativeCreditRequest(input.request),review=validateNativeCreditReview(input.review,request),r=request.refund.expected,e=request.expected,result=input.result,approved=input.approvedRefund;
  if(!same(approved.request,request.refund)||!exact(result,"nativeOrderId invoiceId refundTransactionId refundId paymentId creditId requestSha256 applied mode")||result.nativeOrderId!==r.nativeOrderId||result.invoiceId!==r.invoiceId||result.refundTransactionId!==e.refundTransactionId||result.refundId!==e.refundId||result.paymentId!==e.paymentId||result.creditId!==review.creditId||result.requestSha256!==request.requestSha256||result.applied!==true||result.mode!=="test")fail("REFUND_COMPLETED_PROVIDER_INPUT_INVALID");
  const a=approved.result;
  if(!exact(a,"nativeOrderId parentTransactionId refundTransactionId invoiceId requestSha256 mode refundId status nativeState")||a.nativeOrderId!==r.nativeOrderId||a.parentTransactionId!==r.transactionId||a.refundTransactionId!==e.refundTransactionId||a.invoiceId!==r.invoiceId||a.requestSha256!==request.refund.requestSha256||a.mode!=="test"||a.refundId!==e.refundId||a.status!=="succeeded"||!["draft","pending","done"].includes(String(a.nativeState))||r.stripeAccountId!==stripeAccountId)fail("REFUND_COMPLETED_PROVIDER_INPUT_INVALID");
  const bundle:RetainedAppliedCredit={request,review,result:result as RetainedAppliedCredit["result"],approvedRefund:approved as RetainedAppliedCredit["approvedRefund"]},inputSha256=await sha256Hex(stable(bundle));
  const observations:Array<{path:string;keys:string[];value:Row}>=[];
  async function fetchProjection(path:string,keys:string[]){
   let raw:unknown;try{raw=await stripeRead(path);}catch{fail("REFUND_COMPLETED_PROVIDER_UNAVAILABLE",503);}
   if(!object(raw)||keys.some(k=>!Object.hasOwn(raw,k)))fail();
   const value:Row={};for(const key of keys){
    const item=raw[key];
    if(key==="metadata"){if(!object(item)||typeof item.tngo_request_sha256!=="string")fail();value.metadata={tngo_request_sha256:item.tngo_request_sha256};}
    else{if(item!==null&&!["string","boolean","number"].includes(typeof item))fail();value[key]=item;}
   }
   if(stable(value).length>16384)fail();return value;
  }
  async function observe(path:string,keys:string[]){const value=await fetchProjection(path,keys);observations.push({path,keys,value});return value;}
  const account=await observe("/v1/account",["id","object"]),balance=await observe("/v1/balance",["object","livemode"]);
  if(account.id!==stripeAccountId||account.object!=="account"||balance.object!=="balance"||balance.livemode!==false)fail();
  const pi=await observe("/v1/payment_intents/"+r.paymentIntentId,["id","object","livemode","customer","currency","amount","amount_received","status","latest_charge","description"]);
  if(pi.id!==r.paymentIntentId||pi.object!=="payment_intent"||pi.livemode!==false||pi.customer!==r.stripeCustomerId||pi.currency!=="usd"||pi.amount!==r.parentAmountMinor||pi.amount_received!==r.parentAmountMinor||pi.status!=="succeeded"||pi.latest_charge!==r.chargeId||pi.description!==r.parentReference)fail();
  const charge=await observe("/v1/charges/"+r.chargeId,["id","object","livemode","customer","payment_intent","currency","amount","paid","captured","status","amount_refunded","disputed"]);
  if(charge.id!==r.chargeId||charge.object!=="charge"||charge.livemode!==false||charge.customer!==r.stripeCustomerId||charge.payment_intent!==r.paymentIntentId||charge.currency!=="usd"||charge.amount!==r.parentAmountMinor||charge.paid!==true||charge.captured!==true||charge.status!=="succeeded"||typeof charge.disputed!=="boolean"||!Number.isSafeInteger(charge.amount_refunded)||Number(charge.amount_refunded)<0||Number(charge.amount_refunded)>r.parentAmountMinor)fail();
  const refund=await observe("/v1/refunds/"+e.refundId,["id","object","charge","payment_intent","currency","amount","status","metadata"]);
  if(refund.id!==e.refundId||refund.object!=="refund"||refund.charge!==r.chargeId||refund.payment_intent!==r.paymentIntentId||refund.currency!=="usd"||refund.amount!==r.amountMinor||!["pending","requires_action","succeeded","failed","canceled"].includes(String(refund.status))||(refund.metadata as Row).tngo_request_sha256!==request.refund.requestSha256||refund.status==="succeeded"&&Number(charge.amount_refunded)<r.amountMinor)fail();
  // Observe only this retained refund. Later refunds, failed prior refunds and
  // disputes do not authorize any mutation and must not conceal its status.
  for(const seen of observations)if(!same(await fetchProjection(seen.path,seen.keys),seen.value))fail("REFUND_COMPLETED_PROVIDER_CHANGED");
  const providerSha256=await sha256Hex(stable(observations)),sourceFingerprint=await sha256Hex(stable({schemaVersion:1,inputSha256,providerSha256}));
  return {refundId:e.refundId,status:refund.status as NativeRefundResult["status"],disputed:charge.disputed,amountRefundedMinor:Number(charge.amount_refunded),requestSha256:request.refund.requestSha256,mode:"test",evidence:{schemaVersion:1,inputSha256,providerSha256,sourceFingerprint,observedAt:new Date().toISOString()}};
 }};
}
