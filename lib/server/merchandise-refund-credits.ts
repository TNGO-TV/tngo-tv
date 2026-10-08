import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createMerchandiseAccountMappings} from "./merchandise-account-mappings";
import type {createMerchandiseRefundOperations} from "./merchandise-refund-operations";
import type {createMerchandiseCreditNativeSource,CreditAllocationReview,CreditSourcePreview} from "./merchandise-credit-native-source";
import {validateNativeCreditRequest,validateNativeCreditReview,type NativeCreditRequest,type NativeCreditClaim,type NativeCreditResult} from "./odoo-online-merchandise-credit";
type Database=D1Database|D1DatabaseSession;
type Refunds=Pick<ReturnType<typeof createMerchandiseRefundOperations>,"captureCredit">;
type Capture=Awaited<ReturnType<Refunds["captureCredit"]>>;
type Phase="request_retained"|"draft_claimed"|"review_approved"|"applied";
type Row={id:string;organization_id:"org_tngo";company_id:1;website_id:1;mode:"test";refund_operation_id:string;order_id:string;account_user_id:string;source_refund_version:number;
 request_review_json:string;request_review_sha256:string;source_json:string;source_sha256:string;request_json:string;request_sha256:string;requested_by_email:string;requested_by_account_user_id:string;updated_by_email:string;updated_by_account_user_id:string;
 version:number;phase:Phase;native_credit_id:number|null;snapshot_json:string|null;snapshot_sha256:string|null;approval_json:string|null;approval_sha256:string|null;approved_by_email:string|null;approved_by_account_user_id:string|null;applied_result_json:string|null;applied_result_sha256:string|null;lease_token:string|null;lease_until:number|null;created_at:string;updated_at:string};
type RequestReview={requestId:string;reason:string;allocation:CreditAllocationReview};
const stable=creatorPostingCanonical,TOPIC="tngo.odoo.merchandise.credit.inactive";
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const hex=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const exact=(v:unknown,keys:string):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
function parse<T>(s:string):T{try{return JSON.parse(s) as T;}catch{fail("CREDIT_OPERATION_RECEIPT_INVALID",503);}}
function reviewIdentity(v:Record<string,unknown>){if(typeof v.requestId!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/.test(v.requestId)||typeof v.reason!=="string"||v.reason.trim()!==v.reason||v.reason.length<1||v.reason.length>500||/[\x00-\x1f\x7f]/.test(v.reason))fail("CREDIT_REVIEW_INVALID",400);}
function allocation(raw:unknown):CreditAllocationReview{
 if(!exact(raw,"sourceFingerprint date lines reviewed")||!hex(raw.sourceFingerprint)||raw.reviewed!==true||typeof raw.date!=="string"||!/^\d{4}-\d\d-\d\d$/.test(raw.date)||!Number.isFinite(Date.parse(raw.date))||new Date(raw.date).toISOString().slice(0,10)!==raw.date||raw.date>new Date().toISOString().slice(0,10)||!Array.isArray(raw.lines)||raw.lines.length<1||raw.lines.length>20)fail("CREDIT_ALLOCATION_REVIEW_REQUIRED",400);
 const keys=new Set<string>();for(const row of raw.lines){if(!exact(row,"lineKey quantity unitPriceMinor")||typeof row.lineKey!=="string"||!/^credit_line_[a-f0-9]{64}$/.test(row.lineKey)||keys.has(row.lineKey)||typeof row.quantity!=="number"||!Number.isFinite(row.quantity)||row.quantity<=0||row.quantity>1000000||Math.abs(row.quantity*1000000-Math.round(row.quantity*1000000))>0.000001||!Number.isSafeInteger(row.unitPriceMinor)||Number(row.unitPriceMinor)<0||Number(row.unitPriceMinor)>99999999)fail("CREDIT_ALLOCATION_REVIEW_REQUIRED",400);keys.add(row.lineKey);}
 return {...structuredClone(raw) as CreditAllocationReview,lines:(raw.lines as CreditAllocationReview["lines"]).toSorted((a,b)=>a.lineKey.localeCompare(b.lineKey))};
}
/** Owner-only retained allocation -> committed draft -> explicit snapshot approval
 * -> native application. This service never finalizes the refund or paid order. */
export function createMerchandiseRefundCredits({db,refunds,source,native,now=Date.now}:{db:Database;refunds:Refunds;source:ReturnType<typeof createMerchandiseCreditNativeSource>;native:{claim(request:NativeCreditRequest):Promise<NativeCreditClaim>;apply(request:NativeCreditRequest,review:{creditId:number;snapshot:unknown[]}):Promise<NativeCreditResult>};now?:()=>number}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const mappings=createMerchandiseAccountMappings({db}),capture=refunds.captureCredit.bind(refunds),previewSource=source.preview.bind(source),prepareSource=source.prepare.bind(source),claim=native.claim.bind(native),apply=native.apply.bind(native);
 const tick=()=>{const n=now();if(!positive(n))fail("CREDIT_CLOCK_INVALID",503);return n;};
 const idFor=(id:string)=>sha256Hex(stable(["tngo-merchandise-credit-v1","org_tngo",id])).then(h=>"merch_credit_"+h);
 const receiptSql="SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json AND o.topic=? WHERE a.id=? AND a.organization_id='org_tngo' AND a.entity_type='merchandise_refund_credit_operation' AND a.entity_id=? AND a.action='merchandise.refund.credit.operation' AND a.actor_email=? AND a.request_id=? AND a.payload_json=?";
 function rowGuard(row:Row){const entries=Object.entries(row);return db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM merchandise_refund_credit_operations WHERE "+entries.map(([key])=>key+" IS ?").join(" AND ")+") THEN 1 ELSE json_extract('credit operation changed','$') END").bind(...entries.map(([,v])=>v));}
 async function journalGuards(row:Row){const payload=stable(row),hash=await sha256Hex(payload);return [rowGuard(row),db.prepare("SELECT CASE WHEN EXISTS("+receiptSql+") THEN 1 ELSE json_extract('credit receipt changed','$') END").bind(TOPIC,row.id+":"+row.version,row.id,row.updated_by_email,hash,payload)];}
 function success(c:Capture){if(c.retained.result.status!=="succeeded")fail("CREDIT_SUCCEEDED_REFUND_REQUIRED");}
 async function read(account:string,id:string){
  await mappings.captureForOwner(account);if(!/^merch_credit_[a-f0-9]{64}$/.test(id))fail("CREDIT_OPERATION_NOT_FOUND",404);
  const row=await db.prepare("SELECT * FROM merchandise_refund_credit_operations WHERE id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(id,account).first<Row>();if(!row)return null;
  const payload=stable(row),hash=await sha256Hex(payload);if(!await db.prepare(receiptSql).bind(TOPIC,id+":"+row.version,id,row.updated_by_email,hash,payload).first())fail("CREDIT_OPERATION_RECEIPT_INVALID",503);
  for(const [json,digest] of [[row.request_review_json,row.request_review_sha256],[row.source_json,row.source_sha256],[row.snapshot_json,row.snapshot_sha256],[row.approval_json,row.approval_sha256],[row.applied_result_json,row.applied_result_sha256]])if(json!==null&&await sha256Hex(json)!==digest||json===null&&digest!==null)fail("CREDIT_OPERATION_RECEIPT_INVALID",503);
  const request=await validateNativeCreditRequest(parse(row.request_json)),saved=parse<{refundSource:Capture["identity"];evidence:unknown}>(row.source_json),c=await capture(account,row.refund_operation_id);
  if(await idFor(row.refund_operation_id)!==id||row.request_sha256!==request.requestSha256||stable(saved.refundSource)!==stable(c.identity)||row.order_id!==c.identity.orderId||stable(request.refund)!==stable(c.retained.request)||request.expected.refundTransactionId!==c.identity.nativeRefundTransactionId||request.expected.refundId!==c.identity.providerRefundId)fail("CREDIT_ECONOMIC_SOURCE_CHANGED");
  if(row.snapshot_json!==null)validateNativeCreditReview({creditId:row.native_credit_id,snapshot:parse(row.snapshot_json)},request);
  await c.assertCurrent();return {row,request,c};
 }
 async function assertRow(value:NonNullable<Awaited<ReturnType<typeof read>>>){await value.c.assertCurrent();await db.batch([...value.c.guardStatements,...await journalGuards(value.row)]);await value.c.assertCurrent();}
 async function write(before:Row|null,next:Row,c:Capture){
  await c.assertCurrent();success(c);const payload=stable(next),hash=await sha256Hex(payload),event=next.id+":"+next.version,columns=Object.keys(next),mutable=["updated_by_email","updated_by_account_user_id","version","phase","native_credit_id","snapshot_json","snapshot_sha256","approval_json","approval_sha256","approved_by_email","approved_by_account_user_id","applied_result_json","applied_result_sha256","lease_token","lease_until","updated_at"] as const;
  const mutation=before?db.prepare("UPDATE merchandise_refund_credit_operations SET "+mutable.map(k=>k+"=?").join(",")+" WHERE id=? AND version=? AND lease_token IS ?").bind(...mutable.map(k=>next[k]),before.id,before.version,before.lease_token):db.prepare("INSERT INTO merchandise_refund_credit_operations("+columns.join(",")+") VALUES("+columns.map(()=>"?").join(",")+")").bind(...Object.values(next));
  try{await db.batch([...c.guardStatements,...(before?await journalGuards(before):[]),mutation,
   db.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) SELECT ?,'org_tngo',?,'merchandise.refund.credit.operation','merchandise_refund_credit_operation',?,?,? WHERE changes()=1").bind(event,next.updated_by_email,next.id,hash,payload),
   db.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) SELECT ?,'org_tngo',?,'merchandise_refund_credit_operation',?,?,? WHERE EXISTS(SELECT 1 FROM audit_events WHERE id=? AND request_id=? AND payload_json=?)").bind(event,TOPIC,next.id,payload,next.updated_at,event,hash,payload),
   db.prepare("SELECT CASE WHEN EXISTS("+receiptSql+") THEN 1 ELSE json_extract('credit receipt incomplete','$') END").bind(TOPIC,event,next.id,next.updated_by_email,hash,payload),rowGuard(next)]);}catch{/* Read back only the exact attempted journal receipt; do not repeat native work. */}
  const saved=await read(next.account_user_id,next.id);if(!saved||stable(saved.row)!==payload)fail("CREDIT_OPERATION_CHANGED");await c.assertCurrent();return saved;
 }
 function project(value:NonNullable<Awaited<ReturnType<typeof read>>>){const row=value.row;return {creditOperationId:row.id,refundOperationId:row.refund_operation_id,orderId:row.order_id,version:row.version,phase:row.phase,pending:row.lease_token!==null,retryAvailable:row.lease_token!==null&&row.lease_until!==null&&row.lease_until<=tick(),providerStatus:value.c.retained.result.status,requiresDraftReview:row.phase==="draft_claimed",mode:"test" as const,...(row.snapshot_json===null?{}:{draftReview:{snapshotSha256:row.snapshot_sha256!,snapshot:parse<unknown[]>(row.snapshot_json)}})};}
 async function preview(account:string,refundId:string,expectedRefundVersion:number){
  if(!positive(expectedRefundVersion))fail("REFUND_VERSION_REQUIRED");const c=await capture(account,refundId,expectedRefundVersion);success(c);
  if(await db.prepare("SELECT 1 FROM merchandise_refund_credit_operations WHERE refund_operation_id=?").bind(refundId).first())fail("CREDIT_OPERATION_ALREADY_RETAINED");
  const result:CreditSourcePreview=structuredClone(await previewSource(structuredClone(c.retained)));
  if(!exact(result,"sourceFingerprint currency refundAmountMinor invoice lines requiresAllocationReview requiresDraftReview")||!hex(result.sourceFingerprint)||result.currency!=="USD"||result.refundAmountMinor!==c.retained.request.expected.amountMinor||result.requiresAllocationReview!==true||result.requiresDraftReview!==true||!exact(result.invoice,"number date totalMinor")||result.invoice.totalMinor!==c.retained.request.expected.parentAmountMinor||!Array.isArray(result.lines)||result.lines.length<1||result.lines.length>20||JSON.stringify(result).length>65536)fail("CREDIT_PREVIEW_UNVERIFIED",503);
  if(typeof result.invoice.number!=="string"||result.invoice.number.length<1||result.invoice.number.length>120||typeof result.invoice.date!=="string"||!/^\d{4}-\d\d-\d\d$/.test(result.invoice.date)||!Number.isFinite(Date.parse(result.invoice.date))||new Date(result.invoice.date).toISOString().slice(0,10)!==result.invoice.date)fail("CREDIT_PREVIEW_UNVERIFIED",503);
  const seen=new Set<string>();for(const line of result.lines){
   if(!exact(line,"lineKey description quantity unitPriceMinor discountPercent subtotalMinor taxMinor totalMinor")||typeof line.lineKey!=="string"||!/^credit_line_[a-f0-9]{64}$/.test(line.lineKey)||seen.has(line.lineKey)||typeof line.description!=="string"||!line.description.trim()||line.description.length>2048||typeof line.quantity!=="number"||!Number.isFinite(line.quantity)||line.quantity<=0||line.quantity>1000000||Math.abs(line.quantity*1000000-Math.round(line.quantity*1000000))>0.000001||typeof line.discountPercent!=="number"||!Number.isFinite(line.discountPercent)||line.discountPercent<0||line.discountPercent>100||[line.unitPriceMinor,line.subtotalMinor,line.totalMinor].some(n=>!Number.isSafeInteger(n)||n<0||n>99999999)||!Number.isSafeInteger(line.taxMinor)||Math.abs(line.taxMinor)>99999999)fail("CREDIT_PREVIEW_UNVERIFIED",503);
   seen.add(line.lineKey);
  }
  await c.assertCurrent();return {refundOperationId:refundId,refundVersion:c.refundVersion,preview:result};
 }
 async function begin(account:string,refundId:string,expectedRefundVersion:number,raw:unknown){
  await mappings.captureForOwner(account);if(!positive(expectedRefundVersion))fail("REFUND_VERSION_REQUIRED");let v:unknown;try{v=structuredClone(raw);}catch{fail("CREDIT_REVIEW_INVALID",400);}
  if(!exact(v,"requestId reason allocation"))fail("CREDIT_REVIEW_INVALID",400);reviewIdentity(v);const review:RequestReview={requestId:v.requestId as string,reason:v.reason as string,allocation:allocation(v.allocation)},reviewJson=stable(review),id=await idFor(refundId),existing=await read(account,id);
  if(existing){if(existing.row.source_refund_version!==expectedRefundVersion||existing.row.request_review_json!==reviewJson)fail("CREDIT_REVIEW_CHANGED");await assertRow(existing);return project(existing);}
  const c=await capture(account,refundId,expectedRefundVersion);success(c);
  const built=structuredClone(await prepareSource(structuredClone(c.retained),structuredClone(review.allocation)));
  if(!exact(built,"request evidence requiresDraftReview")||built.requiresDraftReview!==true||!exact(built.evidence,"schemaVersion sourceFingerprint nativeSha256 providerSha256 observedAt allocationReviewSha256"))fail("CREDIT_SOURCE_RESULT_UNVERIFIED",503);
  const request=await validateNativeCreditRequest(built.request),ev=built.evidence;
  if(stable(request.refund)!==stable(c.retained.request)||request.expected.refundTransactionId!==c.identity.nativeRefundTransactionId||request.expected.refundId!==c.identity.providerRefundId||request.expected.date!==review.allocation.date||request.expected.lines.length!==review.allocation.lines.length||ev.schemaVersion!==1||ev.sourceFingerprint!==review.allocation.sourceFingerprint||![ev.nativeSha256,ev.providerSha256,ev.allocationReviewSha256].every(hex)||ev.allocationReviewSha256!==await sha256Hex(stable(review.allocation))||typeof ev.observedAt!=="string"||!Number.isFinite(Date.parse(ev.observedAt)))fail("CREDIT_SOURCE_RESULT_UNVERIFIED",503);
  const sourceJson=stable({refundSource:c.identity,evidence:ev}),requestJson=JSON.stringify(request),stamp=new Date(tick()).toISOString(),actor=c.actor;
  if(reviewJson.length>4096||sourceJson.length>262144||requestJson.length>24000)fail("CREDIT_REVIEW_TOO_LARGE",400);
  const row:Row={id,organization_id:"org_tngo",company_id:1,website_id:1,mode:"test",refund_operation_id:refundId,order_id:c.identity.orderId,account_user_id:account,source_refund_version:c.refundVersion,request_review_json:reviewJson,request_review_sha256:await sha256Hex(reviewJson),source_json:sourceJson,source_sha256:await sha256Hex(sourceJson),request_json:requestJson,request_sha256:request.requestSha256,requested_by_email:actor.email,requested_by_account_user_id:actor.accountUserId,updated_by_email:actor.email,updated_by_account_user_id:actor.accountUserId,version:1,phase:"request_retained",native_credit_id:null,snapshot_json:null,snapshot_sha256:null,approval_json:null,approval_sha256:null,approved_by_email:null,approved_by_account_user_id:null,applied_result_json:null,applied_result_sha256:null,lease_token:null,lease_until:null,created_at:stamp,updated_at:stamp};
  try{return project(await write(null,row,c));}catch(error){const saved=await read(account,id);if(!saved||saved.row.request_review_json!==reviewJson||saved.row.request_json!==requestJson||stable(parse<{refundSource:unknown}>(saved.row.source_json).refundSource)!==stable(c.identity))throw error;await assertRow(saved);return project(saved);}
 }
 async function get(account:string,id:string){const value=await read(account,id);if(!value)fail("CREDIT_OPERATION_NOT_FOUND",404);await assertRow(value);return project(value);}
 async function reviewDraft(account:string,id:string,expectedVersion:number,raw:unknown){
  if(!positive(expectedVersion))fail("CREDIT_VERSION_REQUIRED");let v:unknown;try{v=structuredClone(raw);}catch{fail("CREDIT_DRAFT_REVIEW_REQUIRED",400);}
  if(!exact(v,"snapshotSha256 requestId reason reviewed")||!hex(v.snapshotSha256)||v.reviewed!==true)fail("CREDIT_DRAFT_REVIEW_REQUIRED",400);reviewIdentity(v);const approvalJson=stable(v),value=await read(account,id);if(!value)fail("CREDIT_OPERATION_NOT_FOUND",404);success(value.c);const row=value.row;
  if(row.approval_json!==null){if(row.approval_json!==approvalJson)fail("CREDIT_DRAFT_REVIEW_CHANGED");await assertRow(value);return project(value);}
  if(row.version!==expectedVersion||row.phase!=="draft_claimed"||row.lease_token!==null||row.snapshot_sha256!==v.snapshotSha256)fail("CREDIT_DRAFT_REVIEW_CHANGED");
  const actor=value.c.actor;return project(await write(row,{...row,version:row.version+1,phase:"review_approved",approval_json:approvalJson,approval_sha256:await sha256Hex(approvalJson),approved_by_email:actor.email,approved_by_account_user_id:actor.accountUserId,updated_by_email:actor.email,updated_by_account_user_id:actor.accountUserId,updated_at:new Date(tick()).toISOString()},value.c));
 }
 async function advance(account:string,id:string,expectedVersion:number){
  if(!positive(expectedVersion))fail("CREDIT_VERSION_REQUIRED");const value=await read(account,id);if(!value)fail("CREDIT_OPERATION_NOT_FOUND",404);const before=value.row,c=value.c;
  if(before.version!==expectedVersion)fail("CREDIT_OPERATION_CHANGED");if(before.phase==="applied"){await assertRow(value);return project(value);}success(c);
  if(before.phase==="draft_claimed")fail("CREDIT_DRAFT_REVIEW_REQUIRED");const at=tick();if(before.lease_token&&before.lease_until!==null&&before.lease_until>at)fail("CREDIT_OPERATION_IN_PROGRESS");
  const actor=c.actor,leased=await write(before,{...before,version:before.version+1,lease_token:crypto.randomUUID(),lease_until:at+120000,updated_by_email:actor.email,updated_by_account_user_id:actor.accountUserId,updated_at:new Date(at).toISOString()},c);
  await assertRow(leased);let result:unknown;const claiming=before.phase==="request_retained";
  try{result=structuredClone(claiming?await claim(structuredClone(value.request)):await apply(structuredClone(value.request),validateNativeCreditReview({creditId:before.native_credit_id,snapshot:parse(before.snapshot_json!)},value.request)));}catch{fail("CREDIT_NATIVE_OUTCOME_UNKNOWN",503);}
  const request=value.request,e=request.expected,r=request.refund.expected;
  if(!exact(result,"nativeOrderId invoiceId refundTransactionId refundId paymentId creditId requestSha256 mode"+(claiming?" reviewedSnapshot requiresReview":" applied"))||result.nativeOrderId!==r.nativeOrderId||result.invoiceId!==r.invoiceId||result.refundTransactionId!==e.refundTransactionId||result.refundId!==e.refundId||result.paymentId!==e.paymentId||result.requestSha256!==request.requestSha256||result.mode!=="test"||!positive(result.creditId)||result.creditId===r.invoiceId||!claiming&&result.creditId!==before.native_credit_id)fail("CREDIT_NATIVE_RESULT_UNVERIFIED",503);
  let snapshotJson=before.snapshot_json,snapshotHash=before.snapshot_sha256,appliedJson=before.applied_result_json,appliedHash=before.applied_result_sha256;
  if(claiming){if(result.requiresReview!==true)fail("CREDIT_UNREVIEWED_NATIVE_APPLICATION",503);const review=validateNativeCreditReview({creditId:result.creditId,snapshot:result.reviewedSnapshot},request);snapshotJson=JSON.stringify(review.snapshot);snapshotHash=await sha256Hex(snapshotJson);}
  else{if(result.applied!==true)fail("CREDIT_NATIVE_RESULT_UNVERIFIED",503);appliedJson=JSON.stringify(result);appliedHash=await sha256Hex(appliedJson);}
  await c.assertCurrent();return project(await write(leased.row,{...leased.row,version:leased.row.version+1,phase:claiming?"draft_claimed":"applied",native_credit_id:result.creditId,snapshot_json:snapshotJson,snapshot_sha256:snapshotHash,applied_result_json:appliedJson,applied_result_sha256:appliedHash,lease_token:null,lease_until:null,updated_at:new Date(tick()).toISOString()},c));
 }
 /** Private input for independent accounting verification. No finalized-order
 * access or accounting transition is implied by this unresolved-source capture. */
 async function captureApplied(account:string,id:string,expectedVersion?:number){
  if(expectedVersion!==undefined&&!positive(expectedVersion))fail("CREDIT_VERSION_REQUIRED");
  const value=await read(account,id);if(!value)fail("CREDIT_OPERATION_NOT_FOUND",404);const row=value.row;success(value.c);
  if(expectedVersion!==undefined&&row.version!==expectedVersion)fail("CREDIT_OPERATION_CHANGED");
  if(row.phase!=="applied"||row.lease_token!==null||row.native_credit_id===null||row.snapshot_json===null||row.approval_json===null||row.applied_result_json===null)fail("CREDIT_APPLIED_RESULT_REQUIRED");
  const request=value.request,r=request.refund.expected,e=request.expected,review=validateNativeCreditReview({creditId:row.native_credit_id,snapshot:parse(row.snapshot_json)},request),result=parse<NativeCreditResult>(row.applied_result_json),approval=parse<Record<string,unknown>>(row.approval_json);
  if(!exact(approval,"snapshotSha256 requestId reason reviewed")||approval.snapshotSha256!==row.snapshot_sha256||approval.reviewed!==true)fail("CREDIT_OPERATION_RECEIPT_INVALID",503);reviewIdentity(approval);
  if(!exact(result,"nativeOrderId invoiceId refundTransactionId refundId paymentId creditId requestSha256 mode applied")||result.nativeOrderId!==r.nativeOrderId||result.invoiceId!==r.invoiceId||result.refundTransactionId!==e.refundTransactionId||result.refundId!==e.refundId||result.paymentId!==e.paymentId||result.creditId!==row.native_credit_id||result.requestSha256!==request.requestSha256||result.mode!=="test"||result.applied!==true)fail("CREDIT_OPERATION_RECEIPT_INVALID",503);
  const bundle=structuredClone({request,result,review,approvedRefund:value.c.retained}),bundleSha256=await sha256Hex(stable(bundle)),guardStatements=[...value.c.guardStatements,...await journalGuards(row)];
  const parentCapture=value.c;
  async function assertCurrent(){await parentCapture.assertCurrent();await db.batch(guardStatements);await parentCapture.assertCurrent();}
  await assertCurrent();return {creditOperationId:row.id,creditVersion:row.version,refundOperationId:row.refund_operation_id,refundVersion:value.c.refundVersion,sourceOrderVersion:value.c.identity.sourceOrderVersion,bundle,bundleSha256,actor:value.c.actor,guardStatements,assertCurrent};
 }
 return {preview,begin,get,reviewDraft,advance,captureApplied};
}
