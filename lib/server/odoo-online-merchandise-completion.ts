import {CommerceError} from "../domain/commerce-policy";
import {validateOnlineCheckoutDescriptor,type OdooOnlineCheckoutDescriptor,type OdooOnlineCheckoutRpc} from "./odoo-online-merchandise-checkout";
import {validateNativeCheckoutProcessing,type NativeCheckoutProcessing} from "./odoo-online-merchandise-processing";
import {verifyMerchandiseStripePayment,type MerchandiseStripeRead} from "./merchandise-payment-proof";
export const ONLINE_COMPLETION_SOURCE_SHA256="244471681d1f3239ddcfe4f9535baf0cbc31891bfda666f49f3fcd3970fef8be";
export type NativeCheckoutObservation={paymentIntentId:string;status:"processing"|"succeeded";amountReceived:number;latestCharge:string|null;paymentMethodId:string};
export type NativeCheckoutRecorded={nativeOrderId:number;transactionId:number;paymentIntentId:string;status:"processing"|"succeeded";recorded:true;nativeState:string;mode:"test"};
type Row=Record<string,unknown>;
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const id=(v:unknown,prefix:string):v is string=>typeof v==="string"&&new RegExp("^"+prefix+"_[A-Za-z0-9]{1,180}$").test(v);
const fail=(code="NATIVE_CHECKOUT_RECORDING_UNVERIFIED"):never=>{throw new CommerceError(code,409);};
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,"0")).join("");
export function validateNativeCheckoutObservation(value:unknown,totalMinor:number):NativeCheckoutObservation{
 if(!exact(value,"paymentIntentId status amountReceived latestCharge paymentMethodId"))fail();
 const v=value as Row;
 if(!id(v.paymentIntentId,"pi")||!["processing","succeeded"].includes(String(v.status))||!Number.isSafeInteger(v.amountReceived)||Number(v.amountReceived)<0||Number(v.amountReceived)>totalMinor||!id(v.paymentMethodId,"pm")||v.latestCharge!==null&&!id(v.latestCharge,"ch")||(v.status==="succeeded"&&(v.amountReceived!==totalMinor||!id(v.latestCharge,"ch"))))fail();
 return structuredClone(v) as NativeCheckoutObservation;
}
/** Queues verified native payment data, never grants success from browser state or calls a global processor. */
export function createOdooOnlineCompletionBridge(rpc:OdooOnlineCheckoutRpc,descriptor:OdooOnlineCheckoutDescriptor,stripeRead:MerchandiseStripeRead,binding:{stripeAccountId:string;publishableKey:string}){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 if(typeof stripeRead!=="function"||!exact(binding,"stripeAccountId publishableKey")||!id(binding.stripeAccountId,"acct")||!id(binding.publishableKey,"pk_test"))fail("MERCHANDISE_PROVIDER_BINDING_REQUIRED");
 const fixed=validateOnlineCheckoutDescriptor(descriptor),bound=Object.freeze({...binding});
 async function evidence(){
  for(const [module,name,model,recordId] of [["tngo_merchandise_completion_online","record_test_checkout","ir.actions.server",fixed.actionId],["base","group_system","res.groups",fixed.administratorGroupId]]){
   const rows=await rpc("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name],["model","=",model]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(CONTEXT)});
   if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].res_id!==recordId||rows[0].model!==model)fail("NATIVE_ONLINE_ACTION_CHANGED");
  }
  async function read(model:string,recordId:number,fields:string[]){
   const rows=await rpc(model,"read",{ids:[recordId],fields,context:structuredClone(CONTEXT)});
   if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].id!==recordId||fields.some(f=>!Object.hasOwn(rows[0],f)))fail("NATIVE_ONLINE_ACTION_CHANGED");
   return (rows as Row[])[0];
  }
  const a=await read("ir.actions.server",fixed.actionId,["model_id","state","group_ids","code","website_published","binding_model_id","write_date"]),m=await read("ir.model",fixed.modelId,["model"]);
  const modelId=Array.isArray(a.model_id)?a.model_id[0]:a.model_id;
  if(modelId!==fixed.modelId||m.model!=="sale.order"||a.state!=="code"||JSON.stringify(a.group_ids)!==JSON.stringify([fixed.administratorGroupId])||a.website_published!==false||a.binding_model_id!==false||typeof a.code!=="string"||await hash(a.code.trim())!==ONLINE_COMPLETION_SOURCE_SHA256||typeof a.write_date!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.000Z)?$/.test(a.write_date))fail("NATIVE_ONLINE_ACTION_CHANGED");
  return a.write_date;
 }
 return async(raw:NativeCheckoutProcessing,paymentIntentId:string):Promise<NativeCheckoutRecorded>=>{
  if(typeof window!=="undefined")fail("SERVER_ONLY");
  const input=await validateNativeCheckoutProcessing(raw);
  if(input.stripeAccountId!==bound.stripeAccountId||!id(paymentIntentId,"pi"))fail("MERCHANDISE_PROVIDER_BINDING_REQUIRED");
  const e=input.preparation.expected,before=await evidence(),path="/v1/payment_intents/"+paymentIntentId;
  function observe(rawIntent:unknown){
   if(!object(rawIntent)||rawIntent.id!==paymentIntentId||rawIntent.object!=="payment_intent"||rawIntent.livemode!==false||rawIntent.customer!==input.stripeCustomerId||rawIntent.amount!==e.totalMinor||rawIntent.currency!=="usd"||rawIntent.description!==e.operationKey)fail();
   const v=rawIntent as Row;
   if(!["processing","succeeded"].includes(String(v.status)))fail("NATIVE_CHECKOUT_RECORDING_NOT_READY");
   return validateNativeCheckoutObservation({paymentIntentId,status:v.status,amountReceived:v.amount_received,latestCharge:v.latest_charge,paymentMethodId:object(v.payment_method)?v.payment_method.id:v.payment_method},e.totalMinor);
  }
  const observation=observe(await stripeRead(path));
  const paymentProof:unknown=await verifyMerchandiseStripePayment({read:stripeRead,stripeAccountId:input.stripeAccountId,stripeCustomerId:input.stripeCustomerId},{reference:e.operationKey,providerReference:paymentIntentId,totalMinor:e.totalMinor,currency:"USD"},observation.status==="succeeded");
  if(object(paymentProof)&&paymentProof.disputed===true)fail();
  if(JSON.stringify(observe(await stripeRead(path)))!==JSON.stringify(observation))fail("NATIVE_CHECKOUT_RECORDING_CHANGED");
  if(await evidence()!==before)fail("NATIVE_ONLINE_ACTION_CHANGED");
  const p=input.preparation;
  const result=await rpc("ir.actions.server","run",{ids:[fixed.actionId],context:{...structuredClone(CONTEXT),active_model:"sale.order",active_id:e.nativeOrderId,active_ids:[e.nativeOrderId],tngo_checkout:p,tngo_processing:{transactionId:input.transactionId,stripeAccountId:input.stripeAccountId,stripeCustomerId:input.stripeCustomerId,stripePublishableKey:bound.publishableKey,preparationSha256:p.requestSha256},tngo_recording:observation}});
  if(!exact(result,"nativeOrderId transactionId paymentIntentId status recorded nativeState mode")||result.nativeOrderId!==e.nativeOrderId||result.transactionId!==input.transactionId||result.paymentIntentId!==paymentIntentId||result.status!==observation.status||result.recorded!==true||result.mode!=="test"||!["draft","pending","authorized","done","cancel","error"].includes(String(result.nativeState)))fail();
  return result as NativeCheckoutRecorded;
 };
}
