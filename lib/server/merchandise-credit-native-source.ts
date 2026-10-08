import {CommerceError} from "../domain/commerce-policy";
import {validateNativeRefundRequest,type NativeRefundRequest,type NativeRefundResult} from "./odoo-online-merchandise-refund";
import {validateNativeCreditRequest,type NativeCreditRequest} from "./odoo-online-merchandise-credit";
import type {MerchandiseStripeRead} from "./merchandise-payment-proof";
export const CREDIT_NATIVE_SOURCE_FIELDS={"sale.order":["company_id","website_id","partner_id","partner_invoice_id","client_order_ref","state","currency_id","amount_total","invoice_ids","transaction_ids","tngo_merchandise_test_order","x_tngo_refund_claims","x_tngo_credit_claims","write_date"],"payment.transaction":["company_id","partner_id","sale_order_ids","reference","amount","currency_id","state","provider_id","provider_reference","operation","source_transaction_id","invoice_ids","payment_id","is_post_processed","is_live","write_date"],"account.payment":["company_id","partner_id","partner_type","currency_id","amount","payment_type","state","payment_transaction_id","move_id","destination_account_id","invoice_ids","reconciled_invoice_ids","write_date"],"account.move":["company_id","partner_id","commercial_partner_id","currency_id","move_type","state","payment_state","amount_total","amount_residual","reversed_entry_id","invoice_line_ids","line_ids","journal_id","invoice_date","date","ref","name","reconciled_payment_ids","write_date"],"account.move.line":["move_id","company_id","partner_id","currency_id","display_type","product_id","account_id","name","quantity","price_unit","discount","tax_ids","sale_line_ids","price_subtotal","price_total","balance","amount_currency","amount_residual","amount_residual_currency","reconciled","matched_debit_ids","matched_credit_ids","full_reconcile_id","tax_line_id","tax_repartition_line_id","write_date"],"account.account":["account_type","reconcile","company_ids"],"account.partial.reconcile":["debit_move_id","credit_move_id","amount","debit_amount_currency","credit_amount_currency","company_id","write_date"],"sale.order.line":["order_id","product_id","write_date"],"res.partner":["company_id","active","commercial_partner_id"],"res.currency":["name","decimal_places"],"payment.provider":["company_id","active","code","is_live"]} as const;
export type RetainedCreditRefund={request:NativeRefundRequest;result:NativeRefundResult};
export type CreditAllocationReview={sourceFingerprint:string;date:string;lines:Array<{lineKey:string;quantity:number;unitPriceMinor:number}>;reviewed:true};
export type CreditSourcePreview={sourceFingerprint:string;currency:"USD";refundAmountMinor:number;invoice:{number:string;date:string;totalMinor:number};lines:Array<{lineKey:string;description:string;quantity:number;unitPriceMinor:number;discountPercent:number;subtotalMinor:number;taxMinor:number;totalMinor:number}>;requiresAllocationReview:true;requiresDraftReview:true};
type Row=Record<string,unknown>;
type Rpc=(model:string,method:"read"|"search_read",args:Row)=>Promise<unknown>;
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const pid=(v:unknown,prefix:string):v is string=>typeof v==="string"&&new RegExp("^"+prefix+"_[A-Za-z0-9]{1,180}$").test(v);
function fail(code="CREDIT_SOURCE_CHANGED"):never{throw new CommerceError(code,409);}
function ref(v:unknown):number{const n=Array.isArray(v)&&v.length===2&&typeof v[1]==="string"?v[0]:v;return positive(n)?n:fail();}
function refs(v:unknown,max=100):number[]{if(!Array.isArray(v)||v.length>max||!v.every(positive)||new Set(v).size!==v.length)fail("CREDIT_SOURCE_INCOMPLETE");return [...v].sort((a,b)=>a-b);}
function money(v:unknown,signed=false){if(typeof v!=="number"||!Number.isFinite(v)||(!signed&&v<0))fail();const n=Math.round(v*100);if(!Number.isSafeInteger(n)||Math.abs(n)>99999999||Math.abs(v*100-n)>0.000001)fail();return n;}
function quantity(v:unknown){if(typeof v!=="number"||!Number.isFinite(v)||v<=0||v>1000000||Math.abs(v*1000000-Math.round(v*1000000))>0.000001)fail("CREDIT_SOURCE_ALLOCATION_INVALID");return v;}
function date(v:unknown):string{if(typeof v!=="string"||!/^\d{4}-\d\d-\d\d$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail();return v;}
function revision(v:unknown){if(typeof v!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d{1,6}Z?)?$/.test(v))fail();}
function canonical(v:unknown):string{if(v===null||typeof v==="string"||typeof v==="boolean"||typeof v==="number"&&Number.isFinite(v))return JSON.stringify(v);if(Array.isArray(v))return "["+v.map(canonical).join(",")+"]";if(object(v))return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";return fail("CREDIT_SOURCE_INCOMPLETE");}
const hex=(v:ArrayBuffer)=>Array.from(new Uint8Array(v),n=>n.toString(16).padStart(2,"0")).join("");
const hash=async(v:unknown)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(v))));
async function retained(raw:unknown):Promise<RetainedCreditRefund>{
 let value:unknown;try{value=structuredClone(raw);}catch{fail("CREDIT_SOURCE_INPUT_INVALID");}
 if(!exact(value,"request result"))fail("CREDIT_SOURCE_INPUT_INVALID");
 const request=await validateNativeRefundRequest((value as Row).request),r=request.expected,result=(value as Row).result;
 if(!exact(result,"nativeOrderId parentTransactionId refundTransactionId invoiceId requestSha256 mode refundId status nativeState")||result.nativeOrderId!==r.nativeOrderId||result.parentTransactionId!==r.transactionId||!positive(result.refundTransactionId)||result.refundTransactionId===r.transactionId||r.priorRefunds.some(v=>v[0]===result.refundTransactionId)||result.invoiceId!==r.invoiceId||result.requestSha256!==request.requestSha256||result.mode!=="test"||!pid(result.refundId,"re")||result.status!=="succeeded"||!["draft","pending","done"].includes(String(result.nativeState)))fail("CREDIT_SOURCE_INPUT_INVALID");
 return {request,result:result as NativeRefundResult};
}
/** New credit intent preparation only. Both methods are read-only; existing claims
 * must resume their retained credit request. Protected caller owns authentication/review. */
export function createMerchandiseCreditNativeSource(options:{rpc:Rpc;stripeRead:MerchandiseStripeRead;providerId:number;stripeAccountId:string;lineKeySecret:Uint8Array}){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 if(!options||typeof options.rpc!=="function"||typeof options.stripeRead!=="function"||!positive(options.providerId)||!pid(options.stripeAccountId,"acct")||!(options.lineKeySecret instanceof Uint8Array)||options.lineKeySecret.length!==32)fail("CREDIT_SOURCE_CONFIGURATION_REQUIRED");
 const rpc=options.rpc,stripe=options.stripeRead,providerId=options.providerId,stripeAccountId=options.stripeAccountId,secret=new Uint8Array(options.lineKeySecret);
 const key=crypto.subtle.importKey("raw",secret,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 async function read(raw:RetainedCreditRefund){
  if(typeof window!=="undefined")fail("SERVER_ONLY");
  const input=await retained(raw),r=input.request.expected,result=input.result;
  if(r.providerId!==providerId||r.stripeAccountId!==stripeAccountId)fail("CREDIT_SOURCE_PROVIDER_CHANGED");
  const observed:Array<{model:string;method:"read"|"search_read";args:Row;rows:Row[]}>=[];
  async function native(model:keyof typeof CREDIT_NATIVE_SOURCE_FIELDS,selected:number[]|Row,search=false){
   const fields=search?["id"]:[...CREDIT_NATIVE_SOURCE_FIELDS[model]],names=[...new Set(["id",...fields])],method=search?"search_read" as const:"read" as const;
   if(!search&&(selected as number[]).length===0)return [];
   if(!search&&(selected as number[]).length>100)fail("CREDIT_SOURCE_INCOMPLETE");
   const args={...(search?selected as Row:{ids:selected}),fields,context:structuredClone(CONTEXT)},raw=await rpc(model,method,args);
   if(!Array.isArray(raw)||raw.length>(search?2:(selected as number[]).length)||raw.some(v=>!exact(v,names.join(" "))||!positive(v.id))||new Set(raw.map(v=>v.id)).size!==raw.length||(!search&&(raw.length!==(selected as number[]).length||raw.some(v=>!(selected as number[]).includes(v.id)))))fail("CREDIT_SOURCE_INCOMPLETE");
   const rows=(raw as Row[]).toSorted((a,b)=>Number(a.id)-Number(b.id));
   for(const row of rows)if(Object.hasOwn(row,"write_date"))revision(row.write_date);
   observed.push({model,method,args:structuredClone(args),rows:structuredClone(rows)});return rows;
  }
  const order=(await native("sale.order",[r.nativeOrderId]))[0];
  if(ref(order.company_id)!==1||ref(order.website_id)!==1||ref(order.partner_id)!==r.partnerId||ref(order.partner_invoice_id)!==r.partnerId||order.state!=="sale"||order.tngo_merchandise_test_order!==true||order.client_order_ref!==r.parentReference.replace(":checkout:",":")||money(order.amount_total)!==r.parentAmountMinor||!refs(order.invoice_ids,41).includes(r.invoiceId)||!refs(order.transaction_ids,41).includes(r.transactionId))fail();
  const claims=order.x_tngo_refund_claims,credits=order.x_tngo_credit_claims||{};
  if(!object(claims)||Object.keys(claims).length>20||canonical(claims).length>524288||!object(credits)||Object.keys(credits).length>20||canonical(credits).length>1048576)fail("CREDIT_SOURCE_INCOMPLETE");
  const claim=claims[r.operationKey];
  if(!exact(claim,"request transactionId refundId status")||canonical(claim.request)!==canonical(input.request)||claim.transactionId!==result.refundTransactionId||claim.refundId!==result.refundId||claim.status!=="succeeded")fail("CREDIT_SOURCE_REFUND_CHANGED");
  if(Object.hasOwn(credits,r.operationKey))fail("CREDIT_SOURCE_ALREADY_CLAIMED");
  if((await native("account.move",{domain:[["company_id","=",1],["reversed_entry_id","=",r.invoiceId],["ref","=",r.operationKey.replace(":refund:",":credit:")]],limit:2,order:"id asc"},true)).length)fail("CREDIT_SOURCE_ALREADY_CLAIMED");
  const txs=await native("payment.transaction",[r.transactionId,result.refundTransactionId]),parent=txs.find(v=>v.id===r.transactionId)!,child=txs.find(v=>v.id===result.refundTransactionId)!;
  const currency=ref(order.currency_id);
  for(const tx of txs)if(ref(tx.company_id)!==1||ref(tx.partner_id)!==r.partnerId||ref(tx.currency_id)!==currency||ref(tx.provider_id)!==providerId||tx.state!=="done"||tx.is_live!==false||tx.is_post_processed!==true)fail("CREDIT_SOURCE_REFUND_CHANGED");
  if(parent.operation!=="online_direct"||parent.source_transaction_id!==false||parent.reference!==r.parentReference||parent.provider_reference!==r.paymentIntentId||money(parent.amount)!==r.parentAmountMinor||canonical(refs(parent.sale_order_ids))!==canonical([r.nativeOrderId])||canonical(refs(parent.invoice_ids))!==canonical([r.invoiceId])||refs(child.sale_order_ids,1).some(id=>id!==r.nativeOrderId)||child.operation!=="refund"||ref(child.source_transaction_id)!==parent.id||child.reference!==r.operationKey||child.provider_reference!==result.refundId||money(child.amount,true)!==-r.amountMinor||refs(child.invoice_ids).length)fail("CREDIT_SOURCE_REFUND_CHANGED");
  const paymentId=ref(child.payment_id),parentPaymentId=ref(parent.payment_id);if(paymentId===parentPaymentId)fail("CREDIT_SOURCE_PAYMENT_CHANGED");
  const provider=(await native("payment.provider",[providerId]))[0],moneyRecord=(await native("res.currency",[currency]))[0];
  if(ref(provider.company_id)!==1||provider.active!==true||provider.code!=="stripe"||provider.is_live!==false||moneyRecord.name!=="USD"||moneyRecord.decimal_places!==2)fail("CREDIT_SOURCE_PROVIDER_CHANGED");
  const payments=await native("account.payment",[paymentId,parentPaymentId]),payment=payments.find(v=>v.id===paymentId)!,parentPayment=payments.find(v=>v.id===parentPaymentId)!;
  const moveIds=[r.invoiceId,ref(payment.move_id),ref(parentPayment.move_id)];if(new Set(moveIds).size!==3)fail("CREDIT_SOURCE_PAYMENT_CHANGED");
  const moves=await native("account.move",moveIds),invoice=moves.find(v=>v.id===r.invoiceId)!,payMove=moves.find(v=>v.id===ref(payment.move_id))!,parentMove=moves.find(v=>v.id===ref(parentPayment.move_id))!;
  const commercial=ref(invoice.commercial_partner_id),partners=await native("res.partner",[...new Set([r.partnerId,commercial])]);
  for(const p of partners)if(p.active!==true||p.company_id!==false&&ref(p.company_id)!==1||ref(p.commercial_partner_id)!==commercial)fail("CREDIT_SOURCE_CUSTOMER_CHANGED");
  for(const p of payments)if(ref(p.company_id)!==1||ref(p.partner_id)!==commercial||ref(p.currency_id)!==currency||p.partner_type!=="customer")fail("CREDIT_SOURCE_PAYMENT_CHANGED");
  if(payment.payment_type!=="outbound"||ref(payment.payment_transaction_id)!==child.id||money(payment.amount)!==r.amountMinor||!["in_process","paid"].includes(String(payment.state))||refs(payment.invoice_ids).length||refs(payment.reconciled_invoice_ids).length||parentPayment.payment_type!=="inbound"||ref(parentPayment.payment_transaction_id)!==parent.id||money(parentPayment.amount)!==r.parentAmountMinor||parentPayment.state!=="reconciled"||canonical(refs(parentPayment.reconciled_invoice_ids))!==canonical([r.invoiceId]))fail("CREDIT_SOURCE_PAYMENT_CHANGED");
  for(const move of moves)if(ref(move.company_id)!==1||ref(move.currency_id)!==currency||move.state!=="posted")fail("CREDIT_SOURCE_ACCOUNTING_CHANGED");
  if(ref(invoice.partner_id)!==r.partnerId||invoice.move_type!=="out_invoice"||invoice.reversed_entry_id!==false||!["paid","reversed"].includes(String(invoice.payment_state))||money(invoice.amount_total)!==r.parentAmountMinor||money(invoice.amount_residual)!==0||canonical(refs(invoice.reconciled_payment_ids))!==canonical([parentPaymentId])||ref(payMove.partner_id)!==commercial||ref(parentMove.partner_id)!==commercial||payMove.move_type!=="entry"||parentMove.move_type!=="entry")fail("CREDIT_SOURCE_ACCOUNTING_CHANGED");
  const invoiceLineIds=refs(invoice.invoice_line_ids,40),invoiceJournalIds=refs(invoice.line_ids),payLineIds=refs(payMove.line_ids,20),parentLineIds=refs(parentMove.line_ids,20);
  if(!invoiceLineIds.length||invoiceLineIds.some(id=>!invoiceJournalIds.includes(id))||!payLineIds.length||!parentLineIds.length)fail("CREDIT_SOURCE_INCOMPLETE");
  const allIds=[...new Set([...invoiceJournalIds,...payLineIds,...parentLineIds])];if(allIds.length!==invoiceJournalIds.length+payLineIds.length+parentLineIds.length)fail("CREDIT_SOURCE_ACCOUNTING_CHANGED");
  const lines:Row[]=[];for(let i=0;i<allIds.length;i+=100)lines.push(...await native("account.move.line",allIds.slice(i,i+100)));
  const accountIds=[...new Set(lines.filter(v=>v.account_id!==false).map(v=>ref(v.account_id)))],accounts:Row[]=[];
  for(let i=0;i<accountIds.length;i+=100)accounts.push(...await native("account.account",accountIds.slice(i,i+100)));
  for(const a of accounts)if(!refs(a.company_ids,20).includes(1))fail("CREDIT_SOURCE_ACCOUNTING_CHANGED");
  for(const line of lines){const owner=ref(line.move_id);if(ref(line.company_id)!==1||ref(line.currency_id)!==currency||!moveIds.includes(owner)||!(owner===r.invoiceId?invoiceJournalIds:owner===payMove.id?payLineIds:parentLineIds).includes(Number(line.id))||money(line.balance,true)!==money(line.amount_currency,true))fail("CREDIT_SOURCE_ACCOUNTING_CHANGED");}
  for(const move of moves)if(lines.filter(v=>ref(v.move_id)===move.id).reduce((n,v)=>n+money(v.balance,true),0)!==0)fail("CREDIT_SOURCE_ACCOUNTING_CHANGED");
  const receivable=(moveId:number)=>lines.filter(v=>ref(v.move_id)===moveId&&v.account_id!==false&&accounts.find(a=>a.id===ref(v.account_id))?.account_type==="asset_receivable");
  const target=receivable(Number(payMove.id)),original=receivable(r.invoiceId),paid=receivable(Number(parentMove.id));
  if(target.length!==1||original.length!==1||paid.length!==1)fail("CREDIT_SOURCE_PAYMENT_CHANGED");
  const out=target[0],inv=original[0],incoming=paid[0];
  if(ref(out.account_id)!==ref(payment.destination_account_id)||ref(out.account_id)!==ref(inv.account_id)||ref(incoming.account_id)!==ref(parentPayment.destination_account_id)||ref(inv.account_id)!==ref(incoming.account_id)||ref(out.partner_id)!==commercial||out.reconciled!==false||out.full_reconcile_id!==false||money(out.balance,true)!==r.amountMinor||money(out.amount_residual,true)!==r.amountMinor||money(out.amount_residual_currency,true)!==r.amountMinor||refs(out.matched_debit_ids).length||refs(out.matched_credit_ids).length||accounts.find(a=>a.id===ref(out.account_id))?.reconcile!==true)fail("CREDIT_SOURCE_PAYMENT_CONSUMED");
  if(ref(inv.partner_id)!==commercial||ref(incoming.partner_id)!==commercial||refs(inv.matched_debit_ids).length||refs(incoming.matched_credit_ids).length||refs(inv.matched_credit_ids).length!==1||canonical(refs(inv.matched_credit_ids))!==canonical(refs(incoming.matched_debit_ids))||money(inv.amount_residual_currency,true)!==0||money(incoming.amount_residual_currency,true)!==0||inv.reconciled!==true||incoming.reconciled!==true||money(inv.balance,true)!==r.parentAmountMinor||money(incoming.balance,true)!==-r.parentAmountMinor||money(inv.amount_residual,true)!==0||money(incoming.amount_residual,true)!==0||ref(inv.full_reconcile_id)!==ref(incoming.full_reconcile_id))fail("CREDIT_SOURCE_ACCOUNTING_CHANGED");
  const pairIds=[...new Set([...refs(inv.matched_debit_ids),...refs(inv.matched_credit_ids),...refs(incoming.matched_debit_ids),...refs(incoming.matched_credit_ids)])];if(pairIds.length!==1)fail("CREDIT_SOURCE_ACCOUNTING_CHANGED");
  const pair=(await native("account.partial.reconcile",pairIds))[0];
  if(ref(pair.company_id)!==1||ref(pair.debit_move_id)!==inv.id||ref(pair.credit_move_id)!==incoming.id||money(pair.amount)!==r.parentAmountMinor||money(pair.debit_amount_currency)!==r.parentAmountMinor||money(pair.credit_amount_currency)!==r.parentAmountMinor)fail("CREDIT_SOURCE_ACCOUNTING_CHANGED");
  const allocatable=lines.filter(v=>invoiceLineIds.includes(Number(v.id))&&v.display_type==="product").toSorted((a,b)=>Number(a.id)-Number(b.id));
  if(!allocatable.length||allocatable.length>20)fail("CREDIT_SOURCE_INCOMPLETE");
  const saleIds=[...new Set(allocatable.flatMap(v=>refs(v.sale_line_ids,20)))],saleLines:Row[]=[];
  for(let i=0;i<saleIds.length;i+=100)saleLines.push(...await native("sale.order.line",saleIds.slice(i,i+100)));
  for(const line of allocatable){
   quantity(line.quantity);money(line.price_unit);money(line.price_subtotal);money(line.price_total);refs(line.tax_ids,20);
   if(!positive(ref(line.product_id))||typeof line.name!=="string"||line.name.length>2048||typeof line.discount!=="number"||!Number.isFinite(line.discount)||line.discount<0||line.discount>100||!refs(line.sale_line_ids,20).length||refs(line.sale_line_ids,20).some(id=>{const source=saleLines.find(v=>v.id===id);return !source||ref(source.order_id)!==r.nativeOrderId||ref(source.product_id)!==ref(line.product_id);}))fail("CREDIT_SOURCE_ALLOCATION_INVALID");
  }
  const providerObserved:Array<{path:string;value:Row}>=[];
  async function providerRead(path:string,keys:string[]){const raw=await stripe(path);if(!object(raw)||keys.some(k=>!Object.hasOwn(raw,k)))fail("CREDIT_SOURCE_PROVIDER_CHANGED");const value=Object.fromEntries(keys.map(k=>[k,raw[k]]));providerObserved.push({path,value:structuredClone(value)});return value;}
  const account=await providerRead("/v1/account",["id","object"]),balance=await providerRead("/v1/balance",["object","livemode"]);
  const pi=await providerRead("/v1/payment_intents/"+r.paymentIntentId,["id","object","livemode","customer","currency","amount","amount_received","status","latest_charge","description"]);
  const ch=await providerRead("/v1/charges/"+r.chargeId,["id","object","livemode","customer","payment_intent","currency","amount","paid","captured","status","amount_refunded","disputed"]);
  const refund=await providerRead("/v1/refunds/"+result.refundId,["id","object","charge","payment_intent","amount","currency","status","metadata"]);
  if(account.object!=="account"||account.id!==stripeAccountId||balance.object!=="balance"||balance.livemode!==false||pi.object!=="payment_intent"||pi.id!==r.paymentIntentId||pi.livemode!==false||pi.customer!==r.stripeCustomerId||pi.currency!=="usd"||pi.amount!==r.parentAmountMinor||pi.amount_received!==r.parentAmountMinor||pi.status!=="succeeded"||pi.latest_charge!==r.chargeId||pi.description!==r.parentReference||ch.object!=="charge"||ch.id!==r.chargeId||ch.livemode!==false||ch.customer!==r.stripeCustomerId||ch.payment_intent!==r.paymentIntentId||ch.currency!=="usd"||ch.amount!==r.parentAmountMinor||ch.paid!==true||ch.captured!==true||ch.status!=="succeeded"||ch.disputed!==false||!Number.isSafeInteger(ch.amount_refunded)||Number(ch.amount_refunded)<r.amountMinor||Number(ch.amount_refunded)>r.parentAmountMinor||refund.object!=="refund"||refund.id!==result.refundId||refund.charge!==r.chargeId||refund.payment_intent!==r.paymentIntentId||refund.amount!==r.amountMinor||refund.currency!=="usd"||refund.status!=="succeeded"||!object(refund.metadata)||refund.metadata.tngo_request_sha256!==input.request.requestSha256)fail("CREDIT_SOURCE_PROVIDER_CHANGED");
  // Fresh readback detects observed changes; it is not a distributed transaction.
  for(const seen of observed){const rows=await rpc(seen.model,seen.method,structuredClone(seen.args));if(!Array.isArray(rows)||canonical(rows.toSorted((a,b)=>Number(a.id)-Number(b.id)))!==canonical(seen.rows))fail("CREDIT_SOURCE_CHANGED");}
  for(const seen of providerObserved){const raw=await stripe(seen.path);if(!object(raw)||canonical(Object.fromEntries(Object.keys(seen.value).map(k=>[k,raw[k]])))!==canonical(seen.value))fail("CREDIT_SOURCE_PROVIDER_CHANGED");}
  const sourceFingerprint=await hash({version:1,input,native:observed,provider:providerObserved}),mapping=new Map<string,Row>();
  const previewLines:CreditSourcePreview["lines"]=[];
  for(const line of allocatable){const lineKey="credit_line_"+hex(await crypto.subtle.sign("HMAC",await key,new TextEncoder().encode("tngo-credit-source-v1:"+sourceFingerprint+":"+line.id)));mapping.set(lineKey,line);previewLines.push({lineKey,description:typeof line.name==="string"&&line.name.trim()?line.name:Array.isArray(line.product_id)&&typeof line.product_id[1]==="string"&&line.product_id[1].trim()&&line.product_id[1].length<=2048?line.product_id[1]:fail("CREDIT_SOURCE_ALLOCATION_INVALID"),quantity:quantity(line.quantity),unitPriceMinor:money(line.price_unit),discountPercent:Number(line.discount),subtotalMinor:money(line.price_subtotal),taxMinor:money(line.price_total)-money(line.price_subtotal),totalMinor:money(line.price_total)});}
  if(typeof invoice.name!=="string"||invoice.name.length<1||invoice.name.length>120)fail("CREDIT_SOURCE_INCOMPLETE");
  const preview:CreditSourcePreview={sourceFingerprint,currency:"USD",refundAmountMinor:r.amountMinor,invoice:{number:invoice.name,date:date(invoice.invoice_date),totalMinor:r.parentAmountMinor},lines:previewLines,requiresAllocationReview:true,requiresDraftReview:true};
  return {input,paymentId,preview,mapping,evidence:{schemaVersion:1 as const,sourceFingerprint,nativeSha256:await hash(observed),providerSha256:await hash(providerObserved),observedAt:new Date().toISOString()}};
 }
 return {
  async preview(input:RetainedCreditRefund){return (await read(input)).preview;},
  async prepare(input:RetainedCreditRefund,raw:CreditAllocationReview){
   let review:unknown;try{review=structuredClone(raw);}catch{fail("CREDIT_SOURCE_REVIEW_REQUIRED");}
   if(!exact(review,"sourceFingerprint date lines reviewed")||review.reviewed!==true||typeof review.sourceFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(review.sourceFingerprint)||!Array.isArray(review.lines)||review.lines.length<1||review.lines.length>20)fail("CREDIT_SOURCE_REVIEW_REQUIRED");
   const selected=review as CreditAllocationReview,reviewDate=date(selected.date);if(reviewDate>new Date().toISOString().slice(0,10))fail("CREDIT_SOURCE_REVIEW_REQUIRED");
   const source=await read(input);if(source.preview.sourceFingerprint!==selected.sourceFingerprint)fail("CREDIT_SOURCE_REVIEW_STALE");
   const used=new Set<string>(),lines:Array<[number,number,number]>=[];
   for(const row of selected.lines){if(!exact(row,"lineKey quantity unitPriceMinor")||typeof row.lineKey!=="string"||used.has(row.lineKey)||!source.mapping.has(row.lineKey)||!Number.isSafeInteger(row.unitPriceMinor)||row.unitPriceMinor<0)fail("CREDIT_SOURCE_ALLOCATION_INVALID");const original=source.mapping.get(row.lineKey)!;const qty=quantity(row.quantity);if(qty>Number(original.quantity)||row.unitPriceMinor>money(original.price_unit))fail("CREDIT_SOURCE_ALLOCATION_INVALID");used.add(row.lineKey);lines.push([Number(original.id),qty,row.unitPriceMinor]);}
   lines.sort((a,b)=>a[0]-b[0]);
   const expected={refundTransactionId:source.input.result.refundTransactionId,refundId:source.input.result.refundId,paymentId:source.paymentId,date:reviewDate,lines};
   const request=await validateNativeCreditRequest({refund:source.input.request,expected,requestSha256:await hash({...expected,refundRequestSha256:source.input.request.requestSha256})});
   return {request,evidence:{...source.evidence,allocationReviewSha256:await hash({sourceFingerprint:selected.sourceFingerprint,date:reviewDate,lines:selected.lines.toSorted((a,b)=>a.lineKey.localeCompare(b.lineKey)),reviewed:true})},requiresDraftReview:true as const};
  },
 };
}
