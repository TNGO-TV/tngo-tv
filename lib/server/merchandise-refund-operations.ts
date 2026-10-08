import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createMerchandiseAccountMappings} from "./merchandise-account-mappings";
import {createMerchandiseRefundLocalSource} from "./merchandise-refund-local-source";
import type {createMerchandiseRefundNativeSource,MerchandiseRefundNativeSourceInput} from "./merchandise-refund-native-source";
import {validateNativeRefundRequest,type NativeRefundRequest,type NativeRefundClaim,type NativeRefundResult} from "./odoo-online-merchandise-refund";
type Database=D1Database|D1DatabaseSession;
type NativeSource=Awaited<ReturnType<ReturnType<typeof createMerchandiseRefundNativeSource>["read"]>>;
type Phase="reviewed"|"native_claimed"|"provider_observed"|"accounting_verified";
type Row={id:string;organization_id:"org_tngo";company_id:1;website_id:1;mode:"test";order_id:string;account_user_id:string;source_order_version:number;
 review_json:string;review_sha256:string;source_json:string;source_sha256:string;binding_json:string;binding_sha256:string;request_json:string;request_sha256:string;evidence_json:string;evidence_sha256:string;
 reviewed_by_email:string;reviewed_by_account_user_id:string;updated_by_email:string;updated_by_account_user_id:string;version:number;phase:Phase;
 native_refund_transaction_id:number|null;provider_refund_id:string|null;provider_status:NativeRefundResult["status"]|null;observation_json:string|null;
 credit_request_json:string|null;credit_request_sha256:string|null;credit_note_id:number|null;lease_token:string|null;lease_until:number|null;created_at:string;updated_at:string};
export type MerchandiseRefundAdapters={readSource(input:MerchandiseRefundNativeSourceInput):Promise<NativeSource>;claim(request:NativeRefundRequest):Promise<NativeRefundClaim>;process(request:NativeRefundRequest,childId:number):Promise<NativeRefundResult>};
const stable=creatorPostingCanonical,TOPIC="tngo.odoo.merchandise.refund.inactive";
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const providerId=(v:unknown):v is string=>typeof v==="string"&&/^re_[A-Za-z0-9]{1,180}$/.test(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
function parse<T>(s:string):T{try{return JSON.parse(s) as T;}catch{fail("REFUND_OPERATION_RECEIPT_INVALID",503);}}
/** Owner-only review journal. Native accounting completion is deliberately closed
 * until the exact credit request and atomic paid-order transition are composed. */
export function createMerchandiseRefundOperations({db,adapters,now=Date.now}:{db:Database;adapters:MerchandiseRefundAdapters;now?:()=>number}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const local=createMerchandiseRefundLocalSource({db}),mappings=createMerchandiseAccountMappings({db});
 const readSource=adapters.readSource.bind(adapters),claim=adapters.claim.bind(adapters),process=adapters.process.bind(adapters);
 const tick=()=>{const n=now();if(!positive(n))fail("REFUND_CLOCK_INVALID",503);return n;};
 const idFor=(order:string,request:string)=>sha256Hex(stable(["tngo-merchandise-refund-v1","org_tngo",order,request])).then(v=>"merch_refund_"+v);
 const raw=(account:string,id:string)=>db.prepare("SELECT * FROM merchandise_refund_operations WHERE id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(id,account).first<Row>();
 const receiptSql="SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json AND o.topic=? WHERE a.id=? AND a.organization_id='org_tngo' AND a.entity_type='merchandise_refund_operation' AND a.entity_id=? AND a.action='merchandise.refund.operation' AND a.actor_email=? AND a.request_id=? AND a.payload_json=?";
 function rowGuard(row:Row){const entries=Object.entries(row);return db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM merchandise_refund_operations WHERE "+entries.map(([k])=>k+" IS ?").join(" AND ")+") THEN 1 ELSE json_extract('refund operation changed','$') END").bind(...entries.map(([,v])=>v));}
 async function journalGuards(row:Row){
  const payload=stable(row),hash=await sha256Hex(payload);
  return [rowGuard(row),db.prepare("SELECT CASE WHEN EXISTS("+receiptSql+") THEN 1 ELSE json_extract('refund predecessor receipt changed','$') END").bind(TOPIC,row.id+":"+row.version,row.id,row.updated_by_email,hash,payload)];
 }
 async function read(account:string,id:string){
  const authority=await mappings.captureForOwner(account);
  if(!/^merch_refund_[a-f0-9]{64}$/.test(id))fail("REFUND_OPERATION_NOT_FOUND",404);
  const row=await raw(account,id);if(!row)return null;
  const payload=stable(row),hash=await sha256Hex(payload);
  if(!await db.prepare(receiptSql).bind(TOPIC,id+":"+row.version,id,row.updated_by_email,hash,payload).first())fail("REFUND_OPERATION_RECEIPT_INVALID",503);
  for(const [json,digest] of [[row.review_json,row.review_sha256],[row.source_json,row.source_sha256],[row.binding_json,row.binding_sha256],[row.evidence_json,row.evidence_sha256]])if(await sha256Hex(json)!==digest)fail("REFUND_OPERATION_RECEIPT_INVALID",503);
  const review=parse<{requestId:string;orderId:string;expectedOrderVersion:number;invoiceId:number;amountMinor:number}>(row.review_json),source=parse<Awaited<ReturnType<typeof local.capture>>["snapshot"]>(row.source_json),request=await validateNativeRefundRequest(parse(row.request_json));
  if(await idFor(row.order_id,review.requestId)!==id||request.requestSha256!==row.request_sha256||review.orderId!==row.order_id||review.expectedOrderVersion!==row.source_order_version||source.order.id!==row.order_id||source.order.account_user_id!==account||source.order.version!==row.source_order_version||stable(source.approvedAccount)!==row.binding_json||source.actor.email!==row.reviewed_by_email||source.actor.accountUserId!==row.reviewed_by_account_user_id
   ||request.expected.operationKey!=="tngo:merchandise:refund:"+row.order_id+":"+id.slice("merch_refund_".length)||request.expected.invoiceId!==review.invoiceId||request.expected.amountMinor!==review.amountMinor)fail("REFUND_OPERATION_RECEIPT_INVALID",503);
  if(stable(authority.approvedAccount)!==row.binding_json)fail("REFUND_CUSTOMER_BINDING_CHANGED");
  await authority.assertCurrent();return {row,source,request,review};
 }
 async function current(account:string,value:NonNullable<Awaited<ReturnType<typeof read>>>){
  const captured=await local.capture(account,value.row.order_id,value.row.source_order_version);
  // Recovery may use another active owner; the original review actor remains immutable.
  if(stable({...captured.snapshot,actor:value.source.actor})!==value.row.source_json||stable(captured.approvedAccount)!==value.row.binding_json)fail("REFUND_ECONOMIC_SOURCE_CHANGED");
  await captured.assertCurrent();return captured;
 }
 async function write(before:Row|null,next:Row,captured:Awaited<ReturnType<typeof local.capture>>){
  await captured.assertCurrent();const payload=stable(next),hash=await sha256Hex(payload),event=next.id+":"+next.version;
  const columns=Object.keys(next),values=Object.values(next),mutable=["updated_by_email","updated_by_account_user_id","version","phase","native_refund_transaction_id","provider_refund_id","provider_status","observation_json","lease_token","lease_until","updated_at"] as const;
  const mutation=before?db.prepare("UPDATE merchandise_refund_operations SET "+mutable.map(k=>k+"=?").join(",")+" WHERE id=? AND version=? AND lease_token IS ?").bind(...mutable.map(k=>next[k]),before.id,before.version,before.lease_token):db.prepare("INSERT INTO merchandise_refund_operations("+columns.join(",")+") VALUES("+columns.map(()=>"?").join(",")+")").bind(...values);
  try{await db.batch([...captured.guardStatements,...(before?await journalGuards(before):[]),mutation,
   db.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) SELECT ?,'org_tngo',?,'merchandise.refund.operation','merchandise_refund_operation',?,?,? WHERE changes()=1").bind(event,next.updated_by_email,next.id,hash,payload),
   db.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) SELECT ?,'org_tngo',?,'merchandise_refund_operation',?,?,? WHERE EXISTS(SELECT 1 FROM audit_events WHERE id=? AND request_id=? AND payload_json=?)").bind(event,TOPIC,next.id,payload,next.updated_at,event,hash,payload),
   db.prepare("SELECT CASE WHEN EXISTS("+receiptSql+") THEN 1 ELSE json_extract('refund receipt incomplete','$') END").bind(TOPIC,event,next.id,next.updated_by_email,hash,payload),rowGuard(next)]);}catch{/* Recover only the exact attempted receipt, without repeating a native effect. */}
  const saved=await read(next.account_user_id,next.id);if(!saved||stable(saved.row)!==payload)fail("REFUND_OPERATION_CHANGED");await captured.assertCurrent();return saved;
 }
 function project(row:Row){return {operationId:row.id,orderId:row.order_id,version:row.version,phase:row.phase,providerStatus:row.provider_status,pending:row.lease_token!==null,retryAvailable:row.lease_token!==null&&row.lease_until!==null&&row.lease_until<=tick(),mode:"test" as const};}
 async function begin(account:string,input:unknown){
  await mappings.captureForOwner(account);
  let v:unknown;try{v=structuredClone(input);}catch{fail("REFUND_REQUEST_INVALID",400);}
  if(!exact(v,"orderId expectedOrderVersion amountMinor requestId reason")||typeof v.orderId!=="string"||!/^merch_[a-f0-9]{64}$/.test(v.orderId)||!positive(v.expectedOrderVersion)||!positive(v.amountMinor)||v.amountMinor>99999999||typeof v.requestId!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/.test(v.requestId)||typeof v.reason!=="string"||v.reason.trim()!==v.reason||v.reason.length<1||v.reason.length>500||/[\x00-\x1f\x7f]/.test(v.reason))fail("REFUND_REQUEST_INVALID",400);
  const inputCopy=v as {orderId:string;expectedOrderVersion:number;amountMinor:number;requestId:string;reason:string},id=await idFor(inputCopy.orderId,inputCopy.requestId),existing=await read(account,id);
  if(existing){if(stable({...inputCopy,invoiceId:existing.review.invoiceId})!==existing.row.review_json)fail("REFUND_REVIEW_CHANGED");const currentSource=await current(account,existing);await db.batch([...currentSource.guardStatements,...await journalGuards(existing.row)]);await currentSource.assertCurrent();return project(existing.row);}
  const captured=await local.capture(account,inputCopy.orderId,inputCopy.expectedOrderVersion),invoiceId=captured.settlement.invoiceIds[0],operationKey="tngo:merchandise:refund:"+inputCopy.orderId+":"+id.slice("merch_refund_".length);
  if(await db.prepare("SELECT 1 FROM merchandise_refund_operations WHERE organization_id='org_tngo' AND order_id=? AND phase!='accounting_verified'").bind(inputCopy.orderId).first())fail("REFUND_ORDER_HAS_UNRESOLVED_OPERATION");
  const nativeInput={accountUserId:account,orderId:inputCopy.orderId,quote:structuredClone(captured.quote),approvedAccount:structuredClone(captured.approvedAccount),paidJournal:structuredClone(captured.paidJournal),invoiceId,amountMinor:inputCopy.amountMinor,operationKey};
  const nativeInputHash=await sha256Hex(stable(nativeInput)),built=structuredClone(await readSource(structuredClone(nativeInput)));
  if(!exact(built,"request evidence")||!exact(built.evidence,"schemaVersion nativeSha256 providerSha256 sourceSha256 priorRefunds invoiceId creditNoteIds remainingMinor observedAt"))fail("REFUND_SOURCE_RESULT_UNVERIFIED",503);
  const request=await validateNativeRefundRequest(built.request),e=request.expected,b=captured.approvedAccount.binding,ev=built.evidence;
  if(e.nativeOrderId!==captured.quote.nativeOrderId||e.partnerId!==b.partnerId||e.providerId!==b.providerId||e.stripeAccountId!==b.stripeAccountId||e.stripeCustomerId!==b.stripeCustomerId||e.transactionId!==captured.paidJournal.transactionId||e.paymentIntentId!==captured.paidJournal.paymentIntentId||e.invoiceId!==invoiceId||e.amountMinor!==inputCopy.amountMinor||e.parentAmountMinor!==captured.quote.totalMinor||e.parentReference!=="tngo:merchandise:checkout:"+inputCopy.orderId||e.operationKey!==operationKey
   ||ev.sourceSha256!==nativeInputHash||ev.schemaVersion!==1||[ev.nativeSha256,ev.providerSha256,ev.sourceSha256].some(h=>typeof h!=="string"||!/^([a-f0-9]{64})$/.test(h))||ev.invoiceId!==invoiceId||stable(ev.priorRefunds)!==stable(e.priorRefunds)||e.priorRefunds.reduce((sum,r)=>sum+r[2],0)!==captured.settlement.refundedMinor||ev.remainingMinor!==captured.quote.totalMinor-captured.settlement.refundedMinor||!Array.isArray(ev.creditNoteIds)||stable(ev.creditNoteIds.toSorted((a,b)=>a-b))!==stable([...captured.settlement.creditNoteIds].sort((a,b)=>a-b))||typeof ev.observedAt!=="string"||!Number.isFinite(Date.parse(ev.observedAt)))fail("REFUND_SOURCE_RESULT_UNVERIFIED",503);
  const reviewJson=stable({...inputCopy,invoiceId}),sourceJson=stable(captured.snapshot),bindingJson=stable(captured.approvedAccount),requestJson=JSON.stringify(request),evidenceJson=stable(ev);
  if(sourceJson.length>262144||bindingJson.length>4096||requestJson.length>24000||evidenceJson.length>16384)fail("REFUND_REVIEW_TOO_LARGE",400);
  const stamp=new Date(tick()).toISOString(),actor=captured.actor;
  const row:Row={id,organization_id:"org_tngo",company_id:1,website_id:1,mode:"test",order_id:inputCopy.orderId,account_user_id:account,source_order_version:inputCopy.expectedOrderVersion,
   review_json:reviewJson,review_sha256:await sha256Hex(reviewJson),source_json:sourceJson,source_sha256:await sha256Hex(sourceJson),binding_json:bindingJson,binding_sha256:await sha256Hex(bindingJson),request_json:requestJson,request_sha256:request.requestSha256,evidence_json:evidenceJson,evidence_sha256:await sha256Hex(evidenceJson),
   reviewed_by_email:actor.email,reviewed_by_account_user_id:actor.accountUserId,updated_by_email:actor.email,updated_by_account_user_id:actor.accountUserId,version:1,phase:"reviewed",native_refund_transaction_id:null,provider_refund_id:null,provider_status:null,observation_json:null,credit_request_json:null,credit_request_sha256:null,credit_note_id:null,lease_token:null,lease_until:null,created_at:stamp,updated_at:stamp};
  try{return project((await write(null,row,captured)).row);}catch(error){const saved=await read(account,id);if(!saved||saved.row.review_json!==reviewJson||saved.row.source_json!==sourceJson||saved.row.request_json!==requestJson||saved.row.binding_json!==bindingJson)throw error;await current(account,saved);return project(saved.row);}
 }
 async function get(account:string,id:string){const value=await read(account,id);if(!value)fail("REFUND_OPERATION_NOT_FOUND",404);const captured=await current(account,value);await db.batch([...captured.guardStatements,...await journalGuards(value.row)]);await captured.assertCurrent();return project(value.row);}
 async function advance(account:string,id:string,expectedVersion:number){
  if(!positive(expectedVersion))fail("REFUND_VERSION_REQUIRED");const value=await read(account,id);if(!value)fail("REFUND_OPERATION_NOT_FOUND",404);
  const captured=await current(account,value),before=value.row,at=tick();if(before.version!==expectedVersion)fail("REFUND_OPERATION_CHANGED");
  if(before.phase==="accounting_verified")fail("REFUND_ACCOUNTING_COMPOSITION_REQUIRED");
  if(before.lease_token&&before.lease_until!==null&&before.lease_until>at)fail("REFUND_OPERATION_IN_PROGRESS");
  const actor=captured.actor,leased=await write(before,{...before,version:before.version+1,lease_token:crypto.randomUUID(),lease_until:at+120000,updated_at:new Date(at).toISOString(),updated_by_email:actor.email,updated_by_account_user_id:actor.accountUserId},captured);
  await captured.assertCurrent();await db.batch([...captured.guardStatements,...await journalGuards(leased.row)]);await captured.assertCurrent();
  let result:unknown;try{result=structuredClone(before.phase==="reviewed"?await claim(structuredClone(value.request)):await process(structuredClone(value.request),before.native_refund_transaction_id!));}catch{fail("REFUND_NATIVE_OUTCOME_UNKNOWN",503);}
  const keys="nativeOrderId parentTransactionId refundTransactionId invoiceId requestSha256 mode",isClaim=before.phase==="reviewed",e=value.request.expected;
  if(!exact(result,keys+(isClaim?" claimed":" refundId status nativeState"))||result.nativeOrderId!==e.nativeOrderId||result.parentTransactionId!==e.transactionId||result.invoiceId!==e.invoiceId||result.requestSha256!==value.request.requestSha256||result.mode!=="test"||!positive(result.refundTransactionId)||result.refundTransactionId===e.transactionId||e.priorRefunds.some(r=>r[0]===result.refundTransactionId)||!isClaim&&result.refundTransactionId!==before.native_refund_transaction_id)fail("REFUND_NATIVE_RESULT_UNVERIFIED",503);
  let observed:NativeRefundResult|null=null;
  if(isClaim){if(result.claimed!==true)fail("REFUND_NATIVE_RESULT_UNVERIFIED",503);}else{
   if(!providerId(result.refundId)||before.provider_refund_id!==null&&result.refundId!==before.provider_refund_id||!["pending","requires_action","succeeded","failed","canceled"].includes(String(result.status))||!["draft","pending","done","cancel","error"].includes(String(result.nativeState)))fail("REFUND_NATIVE_RESULT_UNVERIFIED",503);
   observed=result as NativeRefundResult;
  }
  await captured.assertCurrent();
  const saved=await write(leased.row,{...leased.row,version:leased.row.version+1,phase:isClaim?"native_claimed":"provider_observed",native_refund_transaction_id:result.refundTransactionId,provider_refund_id:observed?.refundId??null,provider_status:observed?.status??null,observation_json:observed?JSON.stringify(observed):null,lease_token:null,lease_until:null,updated_at:new Date(tick()).toISOString()},captured);
  await captured.assertCurrent();return project(saved.row);
 }
 /** Private credit composition only; the public refund runtime does not expose this source. */
 async function captureCredit(account:string,id:string,expectedVersion?:number){
  if(expectedVersion!==undefined&&!positive(expectedVersion))fail("REFUND_VERSION_REQUIRED");
  const value=await read(account,id);if(!value)fail("REFUND_OPERATION_NOT_FOUND",404);const row=value.row;
  if(expectedVersion!==undefined&&row.version!==expectedVersion)fail("REFUND_OPERATION_CHANGED");
  if(row.phase!=="provider_observed"||row.lease_token!==null||row.native_refund_transaction_id===null||row.provider_refund_id===null||row.observation_json===null)fail("REFUND_PROVIDER_OBSERVATION_REQUIRED");
  const captured=await current(account,value),result=parse<NativeRefundResult>(row.observation_json),e=value.request.expected;
  if(!exact(result,"nativeOrderId parentTransactionId refundTransactionId invoiceId requestSha256 mode refundId status nativeState")||result.nativeOrderId!==e.nativeOrderId||result.parentTransactionId!==e.transactionId||result.refundTransactionId!==row.native_refund_transaction_id||result.invoiceId!==e.invoiceId||result.requestSha256!==row.request_sha256||result.refundId!==row.provider_refund_id||result.status!==row.provider_status||result.mode!=="test")fail("REFUND_OPERATION_RECEIPT_INVALID",503);
  const guardStatements=[...captured.guardStatements,...await journalGuards(row)];
  async function assertCurrent(){await captured.assertCurrent();await db.batch(guardStatements);await captured.assertCurrent();}
  await assertCurrent();
  return {identity:{refundOperationId:row.id,orderId:row.order_id,accountUserId:row.account_user_id,sourceOrderVersion:row.source_order_version,sourceSha256:row.source_sha256,bindingSha256:row.binding_sha256,requestSha256:row.request_sha256,nativeRefundTransactionId:row.native_refund_transaction_id,providerRefundId:row.provider_refund_id},
   refundVersion:row.version,retained:{request:structuredClone(value.request),result:structuredClone(result)},actor:captured.actor,guardStatements,assertCurrent};
 }
 return {begin,get,advance,captureCredit};
}
