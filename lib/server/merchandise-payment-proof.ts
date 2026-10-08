import {CommerceError} from "../domain/commerce-policy";
type Row=Record<string,unknown>;
export type MerchandiseStripeRead=(path:string)=>Promise<unknown>;
type Context={read?:MerchandiseStripeRead;stripeAccountId?:string;stripeCustomerId?:string};
type Payment={reference:string;providerReference:unknown;totalMinor:number;currency:"USD"};
type Refund={providerReference:unknown;amountMinor:number};
const fail=(code:string):never=>{throw new CommerceError(code,409);};
const row=(value:unknown):Row=>{
 if(!value||typeof value!=="object"||Array.isArray(value))fail("MERCHANDISE_PROVIDER_PROOF_INVALID");
 return value as Row;
};
const identity=(value:unknown,prefix:string)=>{
 if(typeof value!=="string"||!new RegExp("^"+prefix+"_[A-Za-z0-9]{1,180}$").test(value))fail("MERCHANDISE_PROVIDER_PROOF_REQUIRED");
 return value as string;
};
function configuration(context:Context){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!context.read)fail("MERCHANDISE_PROVIDER_PROOF_REQUIRED");
 return {read:context.read!,account:identity(context.stripeAccountId,"acct"),customer:identity(context.stripeCustomerId,"cus")};
}
export async function requireMerchandiseTestStripe(context:Context){
 const {read,account,customer}=configuration(context);
 const owner=row(await read("/v1/account")),balance=row(await read("/v1/balance"));
 // Native active/code selects a provider; it does not establish test mode.
 if(owner.object!=="account"||owner.id!==account||balance.object!=="balance"||balance.livemode!==false)fail("MERCHANDISE_TEST_PROVIDER_UNVERIFIED");
 return {stripeAccountId:account,stripeCustomerId:customer};
}
export async function verifyMerchandiseStripePayment(context:Context,payment:Payment,settled:boolean,refunds:Refund[]=[]){
 const {read,customer}=configuration(context),intentId=identity(payment.providerReference,"pi");
 await requireMerchandiseTestStripe(context);
 const observations:Array<{path:string;value:Row;keys:string[]}>=[];
 async function observe(path:string,keys:string[]){
  const value=row(await read(path)),projected=Object.fromEntries(keys.map(key=>[key,value[key]]));
  observations.push({path,value:projected,keys});return projected;
 }
 const intent=await observe("/v1/payment_intents/"+intentId,["id","object","livemode","customer","currency","amount","amount_received","status","latest_charge","description"]);
 if(intent.id!==intentId||intent.object!=="payment_intent"||intent.livemode!==false||intent.customer!==customer||intent.currency!==payment.currency.toLowerCase()
  ||intent.amount!==payment.totalMinor||intent.description!==payment.reference
  ||!["requires_payment_method","requires_confirmation","requires_action","processing","requires_capture","succeeded"].includes(String(intent.status))
  ||!Number.isSafeInteger(intent.amount_received)||Number(intent.amount_received)<0||Number(intent.amount_received)>payment.totalMinor)fail("MERCHANDISE_STRIPE_PAYMENT_UNVERIFIED");
 let disputed=false;
 if(settled){
  const chargeId=identity(intent.latest_charge,"ch");
  if(intent.status!=="succeeded"||intent.amount_received!==payment.totalMinor)fail("MERCHANDISE_STRIPE_PAYMENT_UNVERIFIED");
  const charge=await observe("/v1/charges/"+chargeId,["id","object","livemode","customer","payment_intent","currency","amount","paid","captured","status","amount_refunded","disputed"]);
  if(charge.id!==chargeId||charge.object!=="charge"||charge.livemode!==false||charge.customer!==customer||charge.payment_intent!==intentId
   ||charge.currency!==payment.currency.toLowerCase()||charge.amount!==payment.totalMinor||charge.paid!==true||charge.captured!==true||charge.status!=="succeeded"
   ||typeof charge.disputed!=="boolean"||!Number.isSafeInteger(charge.amount_refunded)||Number(charge.amount_refunded)<0||Number(charge.amount_refunded)>payment.totalMinor)fail("MERCHANDISE_STRIPE_PAYMENT_UNVERIFIED");
  disputed=charge.disputed as boolean;
  let refunded=0;const seen=new Set<string>();
  for(const refund of refunds){
   const refundId=identity(refund.providerReference,"re");
   if(seen.has(refundId)||!Number.isSafeInteger(refund.amountMinor)||refund.amountMinor<=0)fail("MERCHANDISE_STRIPE_REFUND_UNVERIFIED");seen.add(refundId);
   const native=await observe("/v1/refunds/"+refundId,["id","object","charge","payment_intent","currency","amount","status"]);
   // Refund has no livemode field. Its exact test-mode Charge/PI establishes mode.
   if(native.id!==refundId||native.object!=="refund"||native.charge!==chargeId||native.payment_intent!==intentId
    ||native.currency!==payment.currency.toLowerCase()||native.amount!==refund.amountMinor||native.status!=="succeeded")fail("MERCHANDISE_STRIPE_REFUND_UNVERIFIED");
   refunded+=refund.amountMinor;
  }
  if(refunded!==charge.amount_refunded)fail("MERCHANDISE_STRIPE_REFUND_UNVERIFIED");
 }
 // Fresh reads detect observed source drift; no cross-provider transaction is claimed.
 for(const observed of observations){
  const again=row(await read(observed.path));
  if(JSON.stringify(Object.fromEntries(observed.keys.map(key=>[key,again[key]])))!==JSON.stringify(observed.value))fail("MERCHANDISE_PROVIDER_PROOF_CHANGED");
 }
 await requireMerchandiseTestStripe(context);
 return {disputed};
}
