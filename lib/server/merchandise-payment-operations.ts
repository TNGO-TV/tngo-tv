import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createMerchandisePaymentSource,validateMerchandisePaymentBinding,type MerchandisePaymentSource,type MerchandisePaymentBinding} from "./merchandise-payment-operation-source";
import type {NativeCheckoutPreparation,NativeCheckoutPrepared} from "./odoo-online-merchandise-checkout";
import type {NativeCheckoutProcessing,NativeCheckoutProcessingClaim,NativeCheckoutProcessingResult} from "./odoo-online-merchandise-processing";
type Database=D1Database|D1DatabaseSession;
type Phase="accepted"|"native_prepared"|"claimed"|"processed";
type Row={id:string;organization_id:"org_tngo";company_id:1;website_id:1;mode:"test";order_id:string;account_user_id:string;source_order_version:number;
 source_json:string;source_sha256:string;preparation_json:string;preparation_sha256:string;binding_json:string;binding_sha256:string;version:number;phase:Phase;
 native_transaction_id:number|null;payment_intent_id:string|null;lease_token:string|null;lease_until:number|null;created_at:string;updated_at:string};
export type MerchandisePaymentAdapters={
 binding(account:string):Promise<MerchandisePaymentBinding|null>;
 buildPreparation(account:string,source:MerchandisePaymentSource,binding:MerchandisePaymentBinding):Promise<{preparation:NativeCheckoutPreparation;stripeAccountId:string;stripeCustomerId:string}>;
 prepare(input:NativeCheckoutPreparation):Promise<NativeCheckoutPrepared>;
 claim(input:NativeCheckoutProcessing):Promise<NativeCheckoutProcessingClaim>;
 process(input:NativeCheckoutProcessing):Promise<NativeCheckoutProcessingResult>;
};
const stable=creatorPostingCanonical,TOPIC="tngo.odoo.merchandise.payment.inactive";
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
/** One retained payment operation per order. Each native attempt follows an atomic
 * local lease/receipt, and retries reuse the original native preparation and key.
 * No secret is accepted by the durable writer; process secrets exist only in return values. */
export function createMerchandisePaymentOperations({db,adapters,now=Date.now}:{db:Database;adapters:MerchandisePaymentAdapters;now?:()=>number}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const sources=createMerchandisePaymentSource(db);
 const tick=()=>{const n=now();if(!positive(n))fail("PAYMENT_CLOCK_INVALID",503);return n;};
 function account(value:string){const c=getCustomerContext();if(!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(value)||!c?.clerkSessionPresent||c.user?.provider!=="clerk"||c.user.accountUserId!==value)fail("PAYMENT_ACCOUNT_REQUIRED",403);}
 const idFor=(orderId:string)=>sha256Hex(stable(["tngo-merchandise-payment-v1","org_tngo",orderId])).then(v=>"merch_payment_"+v);
 const raw=(accountId:string,id:string)=>db.prepare("SELECT * FROM merchandise_payment_operations WHERE id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(id,accountId).first<Row>();
 const receiptSql="SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.topic=? AND o.payload_json=a.payload_json WHERE a.id=? AND a.organization_id='org_tngo' AND a.entity_type='merchandise_payment_operation' AND a.entity_id=? AND a.action='merchandise.payment.operation' AND a.actor_email='merchandise-payment@tngo.internal' AND a.request_id=? AND a.payload_json=?";
 async function read(accountId:string,id:string){
  account(accountId);if(!/^merch_payment_[a-f0-9]{64}$/.test(id))fail("PAYMENT_OPERATION_NOT_FOUND",404);
  const row=await raw(accountId,id);if(!row)return null;
  const payload=stable(row),hash=await sha256Hex(payload);
  const receipt=await db.prepare(receiptSql).bind(TOPIC,id+":"+row.version,id,hash,payload).first();
  if(!receipt||await idFor(row.order_id)!==id||await sha256Hex(row.source_json)!==row.source_sha256||await sha256Hex(row.binding_json)!==row.binding_sha256)fail("PAYMENT_OPERATION_RECEIPT_INVALID",503);
  const source=JSON.parse(row.source_json) as MerchandisePaymentSource,binding=validateMerchandisePaymentBinding(JSON.parse(row.binding_json),accountId);
  if(source.order.id!==row.order_id||source.order.account_user_id!==accountId||source.order.version!==row.source_order_version)fail("PAYMENT_OPERATION_RECEIPT_INVALID",503);
  const preparation=await sources.preparation(JSON.parse(row.preparation_json),source,binding);
  if(preparation.requestSha256!==row.preparation_sha256)fail("PAYMENT_OPERATION_RECEIPT_INVALID",503);
  account(accountId);return {row,source,binding,preparation};
 }
 async function current(accountId:string,value:NonNullable<Awaited<ReturnType<typeof read>>>){
  account(accountId);const source=await sources.get(accountId,value.row.order_id);
  if(stable(source)!==value.row.source_json)fail("PAYMENT_ORDER_CHANGED");
  const binding=validateMerchandisePaymentBinding(await adapters.binding(accountId),accountId);
  if(stable(binding)!==value.row.binding_json)fail("PAYMENT_CUSTOMER_BINDING_CHANGED");
  account(accountId);return value;
 }
 const rowGuard=(row:Row)=>db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM merchandise_payment_operations WHERE id=? AND account_user_id=? AND version=? AND lease_token IS ? AND source_sha256=? AND preparation_sha256=?) THEN 1 ELSE json_extract('payment operation changed','$') END")
  .bind(row.id,row.account_user_id,row.version,row.lease_token,row.source_sha256,row.preparation_sha256);
 async function journalGuards(row:Row){
  const payload=stable(row),hash=await sha256Hex(payload);
  return [rowGuard(row),db.prepare("SELECT CASE WHEN EXISTS("+receiptSql+") THEN 1 ELSE json_extract('payment predecessor receipt changed','$') END").bind(TOPIC,row.id+":"+row.version,row.id,hash,payload)];
 }
 async function write(before:Row|null,next:Row,source:MerchandisePaymentSource){
  account(next.account_user_id);const payload=stable(next),hash=await sha256Hex(payload),event=next.id+":"+next.version;
  const columns=Object.keys(next),values=Object.values(next);
  const mutation=before?db.prepare("UPDATE merchandise_payment_operations SET version=?,phase=?,native_transaction_id=?,payment_intent_id=?,lease_token=?,lease_until=?,updated_at=? WHERE id=? AND account_user_id=? AND version=? AND lease_token IS ?")
   .bind(next.version,next.phase,next.native_transaction_id,next.payment_intent_id,next.lease_token,next.lease_until,next.updated_at,next.id,next.account_user_id,before.version,before.lease_token)
   :db.prepare(`INSERT INTO merchandise_payment_operations(${columns.join(",")}) VALUES(${columns.map(()=>"?").join(",")})`).bind(...values);
  try{await db.batch([sources.guard(source),...(before?await journalGuards(before):[]),mutation,
   db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
    SELECT ?,'org_tngo','merchandise-payment@tngo.internal','merchandise.payment.operation','merchandise_payment_operation',?,?,? WHERE changes()=1`)
    .bind(event,next.id,hash,payload),
   db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
    SELECT ?,'org_tngo',?,'merchandise_payment_operation',?,?,? WHERE EXISTS(SELECT 1 FROM audit_events WHERE id=? AND request_id=? AND payload_json=?)`)
    .bind(event,TOPIC,next.id,payload,next.updated_at,event,hash,payload),
   db.prepare("SELECT CASE WHEN EXISTS("+receiptSql+") THEN 1 ELSE json_extract('payment receipt incomplete','$') END").bind(TOPIC,event,next.id,hash,payload),rowGuard(next)]);}catch{/* Read back only the exact receipt for this attempted write; never repeat a native effect here. */}
  const saved=await read(next.account_user_id,next.id);
  if(!saved||stable(saved.row)!==payload)fail("PAYMENT_OPERATION_CHANGED");account(next.account_user_id);return saved;
 }
 function project(row:Row){return {operationId:row.id,orderId:row.order_id,version:row.version,phase:row.phase,pending:row.lease_token!==null,mode:"test" as const};}
 async function begin(accountId:string,input:unknown){
  account(accountId);let captured:unknown;try{captured=structuredClone(input);}catch{fail("PAYMENT_REQUEST_INVALID",400);}
  if(!exact(captured,"orderId expectedOrderVersion")||typeof captured.orderId!=="string"||!/^merch_[a-f0-9]{64}$/.test(captured.orderId)||!positive(captured.expectedOrderVersion))fail("PAYMENT_REQUEST_INVALID",400);
  const orderId=captured.orderId,version=captured.expectedOrderVersion,id=await idFor(orderId),existing=await read(accountId,id);
  if(existing){if(existing.row.source_order_version!==version)fail("PAYMENT_ORDER_CHANGED");await current(accountId,existing);await db.batch([sources.guard(existing.source) ,...await journalGuards(existing.row)]);account(accountId);return project(existing.row);}
  const source=await sources.get(accountId,orderId);if(source.order.version!==version)fail("PAYMENT_ORDER_CHANGED");
  const binding=validateMerchandisePaymentBinding(await adapters.binding(accountId),accountId);
  const built=await adapters.buildPreparation(accountId,structuredClone(source),structuredClone(binding));
  if(!exact(built,"preparation stripeAccountId stripeCustomerId")||built.stripeAccountId!==binding.stripeAccountId||built.stripeCustomerId!==binding.stripeCustomerId)fail("PAYMENT_CUSTOMER_BINDING_CHANGED");
  const preparation=await sources.preparation(built.preparation,source,binding),stamp=new Date(tick()).toISOString(),sourceJson=stable(source),bindingJson=stable(binding);
  if(sourceJson.length>65536)fail("PAYMENT_REQUEST_TOO_LARGE",400);
  const row:Row={id,organization_id:"org_tngo",company_id:1,website_id:1,mode:"test",order_id:orderId,account_user_id:accountId,source_order_version:version,
   source_json:sourceJson,source_sha256:await sha256Hex(sourceJson),preparation_json:JSON.stringify(preparation),preparation_sha256:preparation.requestSha256,
   binding_json:bindingJson,binding_sha256:await sha256Hex(bindingJson),version:1,phase:"accepted",native_transaction_id:null,payment_intent_id:null,lease_token:null,lease_until:null,created_at:stamp,updated_at:stamp};
  if(stable(validateMerchandisePaymentBinding(await adapters.binding(accountId),accountId))!==bindingJson)fail("PAYMENT_CUSTOMER_BINDING_CHANGED");
  try{return project((await write(null,row,source)).row);}catch(e){
   const saved=await read(accountId,id);if(!saved||saved.row.source_json!==sourceJson||saved.row.preparation_json!==row.preparation_json||saved.row.binding_json!==bindingJson)throw e;
   await current(accountId,saved);return project(saved.row);
  }
 }
 async function get(accountId:string,id:string){const value=await read(accountId,id);if(!value)fail("PAYMENT_OPERATION_NOT_FOUND",404);return project(value.row);}
 async function advance(accountId:string,id:string,expectedVersion:number){
  if(!positive(expectedVersion))fail("PAYMENT_VERSION_REQUIRED");
  const value=await read(accountId,id);if(!value)fail("PAYMENT_OPERATION_NOT_FOUND",404);await current(accountId,value);
  const before=value.row;if(before.version!==expectedVersion)fail("PAYMENT_OPERATION_CHANGED");
  const at=tick();if(before.lease_token&&before.lease_until!==null&&before.lease_until>at)fail("PAYMENT_OPERATION_IN_PROGRESS");
  const leased=await write(before,{...before,version:before.version+1,lease_token:crypto.randomUUID(),lease_until:at+120000,updated_at:new Date(at).toISOString()},value.source);
  await current(accountId,leased);await db.batch([sources.guard(leased.source) ,...await journalGuards(leased.row)]);account(accountId);
  const {preparation:p,binding:b}=leased,phase=before.phase;
  let result:unknown;
  try{
   if(phase==="accepted")result=await adapters.prepare(structuredClone(p));
   else{const processing:NativeCheckoutProcessing={preparation:structuredClone(p),transactionId:before.native_transaction_id!,stripeAccountId:b.stripeAccountId,stripeCustomerId:b.stripeCustomerId};
    result=phase==="native_prepared"?await adapters.claim(processing):await adapters.process(processing);}
  }catch{fail("PAYMENT_NATIVE_OUTCOME_UNKNOWN",503);}
  let nextPhase:Phase,transactionId=before.native_transaction_id,paymentIntentId=before.payment_intent_id,payment:NativeCheckoutProcessingResult|null=null;
  if(phase==="accepted"){
   if(!exact(result,"operationKey nativeOrderId transactionId prepared mode")||result.operationKey!==p.expected.operationKey||result.nativeOrderId!==p.expected.nativeOrderId||!positive(result.transactionId)||result.prepared!==true||result.mode!=="test")fail("PAYMENT_NATIVE_RESULT_UNVERIFIED",503);
   transactionId=result.transactionId;nextPhase="native_prepared";
  }else if(phase==="native_prepared"){
   if(!exact(result,"nativeOrderId transactionId preparationSha256 claimed mode")||result.nativeOrderId!==p.expected.nativeOrderId||result.transactionId!==transactionId||result.preparationSha256!==p.requestSha256||result.claimed!==true||result.mode!=="test")fail("PAYMENT_NATIVE_RESULT_UNVERIFIED",503);nextPhase="claimed";
  }else{
   if(!exact(result,"nativeOrderId transactionId paymentIntentId mode clientSecret publishableKey status returnUrl")||result.nativeOrderId!==p.expected.nativeOrderId||result.transactionId!==transactionId||result.mode!=="test"
    ||typeof result.paymentIntentId!=="string"||!/^pi_[A-Za-z0-9]{1,180}$/.test(result.paymentIntentId)||paymentIntentId!==null&&result.paymentIntentId!==paymentIntentId
    ||result.publishableKey!==b.publishableKey||typeof result.clientSecret!=="string"||result.clientSecret.length>512||!result.clientSecret.startsWith(result.paymentIntentId+"_secret_")
    ||!["requires_payment_method","requires_confirmation","requires_action","processing","succeeded"].includes(String(result.status))||typeof result.returnUrl!=="string")fail("PAYMENT_NATIVE_RESULT_UNVERIFIED",503);
   let url:URL;try{url=new URL(result.returnUrl);}catch{fail("PAYMENT_NATIVE_RESULT_UNVERIFIED",503);}
   if(url.origin!=="https://tngo-tv.odoo.com"||url.username||url.password||url.pathname!=="/payment/stripe/return"||url.hash||[...url.searchParams].length!==1||url.searchParams.get("reference")!==p.expected.operationKey)fail("PAYMENT_NATIVE_RESULT_UNVERIFIED",503);
   payment=result as NativeCheckoutProcessingResult;paymentIntentId=payment.paymentIntentId;nextPhase="processed";
  }
  await current(accountId,leased);account(accountId);
  const saved=await write(leased.row,{...leased.row,version:leased.row.version+1,phase:nextPhase,native_transaction_id:transactionId,payment_intent_id:paymentIntentId,lease_token:null,lease_until:null,updated_at:new Date(tick()).toISOString()},leased.source);
  await current(accountId,saved);await db.batch([sources.guard(saved.source) ,...await journalGuards(saved.row)]);account(accountId);
  return {...project(saved.row),...(payment?{payment:{clientSecret:payment.clientSecret,publishableKey:payment.publishableKey,status:payment.status,returnUrl:payment.returnUrl}}:{})};
 }
 /** Private server composition only: never serialize this native/provider evidence to an API response. */
 async function verifiedCompletion(accountId:string,id:string,expectedVersion:number){
  if(!positive(expectedVersion))fail("PAYMENT_VERSION_REQUIRED");
  const value=await read(accountId,id);if(!value)fail("PAYMENT_OPERATION_NOT_FOUND",404);
  const {row}=value;
  if(row.version!==expectedVersion)fail("PAYMENT_OPERATION_CHANGED");
  if(row.phase!=="processed"||row.lease_token!==null||row.native_transaction_id===null||row.payment_intent_id===null)fail("PAYMENT_PROCESSING_REQUIRED");
  await current(accountId,value);await db.batch([sources.guard(value.source) ,...await journalGuards(row)]);account(accountId);
  return value;
 }
 async function completion(accountId:string,id:string,expectedVersion:number):Promise<{processing:NativeCheckoutProcessing;paymentIntentId:string}>{
  const {row,preparation,binding}=await verifiedCompletion(accountId,id,expectedVersion);
  return {processing:{preparation:structuredClone(preparation),transactionId:row.native_transaction_id!,stripeAccountId:binding.stripeAccountId,stripeCustomerId:binding.stripeCustomerId},paymentIntentId:row.payment_intent_id!};
 }
 /** Prepend these assertions to the same atomic batch as the independently verified paid order transition. */
 async function completionGuards(accountId:string,id:string,expectedVersion:number){
  const value=await verifiedCompletion(accountId,id,expectedVersion);
  return {sourceOrderVersion:value.row.source_order_version,statements:[sources.guard(value.source) ,...await journalGuards(value.row)]};
 }
 return {begin,get,advance,completion,completionGuards};
}
