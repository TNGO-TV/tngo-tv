import {CommerceError} from "../domain/commerce-policy";
import {validateNativeCreditRequest,validateNativeCreditReview,type NativeCreditRequest,type NativeCreditResult,type NativeCreditReview} from "./odoo-online-merchandise-credit";
import type {NativeRefundRequest,NativeRefundResult} from "./odoo-online-merchandise-refund";
import type {MerchandiseStripeRead} from "./merchandise-payment-proof";
export const CREDIT_ACCOUNTING_SOURCE_FIELDS={"sale.order":["company_id","website_id","partner_id","partner_invoice_id","client_order_ref","state","currency_id","amount_total","invoice_ids","transaction_ids","tngo_merchandise_test_order","x_tngo_refund_claims","x_tngo_credit_claims","write_date"],"payment.transaction":["company_id","partner_id","sale_order_ids","reference","amount","currency_id","state","provider_id","provider_reference","operation","source_transaction_id","invoice_ids","payment_id","is_post_processed","is_live","write_date"],"account.payment":["company_id","partner_id","partner_type","currency_id","amount","payment_type","state","payment_transaction_id","move_id","destination_account_id","invoice_ids","reconciled_invoice_ids","write_date"],"account.move":["company_id","partner_id","commercial_partner_id","currency_id","move_type","state","payment_state","amount_total","amount_residual","reversed_entry_id","invoice_line_ids","line_ids","journal_id","invoice_date","date","ref","name","reconciled_payment_ids","write_date","amount_untaxed","amount_tax"],"account.move.line":["move_id","company_id","partner_id","currency_id","display_type","product_id","account_id","name","quantity","price_unit","discount","tax_ids","sale_line_ids","price_subtotal","price_total","balance","amount_currency","amount_residual","amount_residual_currency","reconciled","matched_debit_ids","matched_credit_ids","full_reconcile_id","tax_line_id","tax_repartition_line_id","write_date"],"account.account":["account_type","reconcile","company_ids"],"account.partial.reconcile":["debit_move_id","credit_move_id","amount","debit_amount_currency","credit_amount_currency","company_id","write_date"],"sale.order.line":["order_id","product_id","write_date"],"res.partner":["company_id","active","commercial_partner_id"],"res.currency":["name","decimal_places"],"payment.provider":["company_id","active","code","is_live"],"account.full.reconcile":["reconciled_line_ids","partial_reconcile_ids"]} as const;
export type RetainedAppliedCredit={request:NativeCreditRequest;result:NativeCreditResult;review:NativeCreditReview;approvedRefund:{request:NativeRefundRequest;result:NativeRefundResult}};
export type CreditAccountingInput=RetainedAppliedCredit&{priorCredits:RetainedAppliedCredit[]};
type Row=Record<string,unknown>;
type Rpc=(model:string,method:"read"|"search_read",args:Row)=>Promise<unknown>;
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const pid=(v:unknown,prefix:string):v is string=>typeof v==="string"&&new RegExp("^"+prefix+"_[A-Za-z0-9]{1,180}$").test(v);
function fail(code="CREDIT_ACCOUNTING_CHANGED"):never{throw new CommerceError(code,409);}
function ref(v:unknown):number{const n=Array.isArray(v)&&v.length===2&&typeof v[1]==="string"?v[0]:v;return positive(n)?n:fail();}
const optionalRef=(v:unknown)=>v===false?null:ref(v);
function refs(v:unknown,max=100):number[]{if(!Array.isArray(v)||v.length>max||!v.every(positive)||new Set(v).size!==v.length)fail("CREDIT_ACCOUNTING_INCOMPLETE");return [...v].sort((a,b)=>a-b);}
function minor(v:unknown){if(typeof v!=="number"||!Number.isFinite(v))fail();const n=Math.round(v*100);if(!Number.isSafeInteger(n)||Math.abs(n)>99999999||Math.abs(v*100-n)>0.000001)fail();return n;}
function canonical(v:unknown):string{if(v===null||typeof v==="string"||typeof v==="boolean"||typeof v==="number"&&Number.isFinite(v))return JSON.stringify(v);if(Array.isArray(v))return "["+v.map(canonical).join(",")+"]";if(object(v))return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";return fail("CREDIT_ACCOUNTING_INCOMPLETE");}
const same=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
async function hash(v:unknown){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(v)))),n=>n.toString(16).padStart(2,"0")).join("");}
async function bundle(raw:unknown):Promise<RetainedAppliedCredit>{
 if(!exact(raw,"request result review approvedRefund")||!exact(raw.approvedRefund,"request result"))fail("CREDIT_ACCOUNTING_INPUT_INVALID");
 const request=await validateNativeCreditRequest(raw.request),review=validateNativeCreditReview(raw.review,request),r=request.refund.expected,e=request.expected,result=raw.result,approved=raw.approvedRefund;
 if(!same(approved.request,request.refund)||!exact(result,"nativeOrderId invoiceId refundTransactionId refundId paymentId creditId requestSha256 applied mode")||result.nativeOrderId!==r.nativeOrderId||result.invoiceId!==r.invoiceId||result.refundTransactionId!==e.refundTransactionId||result.refundId!==e.refundId||result.paymentId!==e.paymentId||result.creditId!==review.creditId||result.requestSha256!==request.requestSha256||result.applied!==true||result.mode!=="test")fail("CREDIT_ACCOUNTING_INPUT_INVALID");
 const a=approved.result;
 if(!exact(a,"nativeOrderId parentTransactionId refundTransactionId invoiceId requestSha256 mode refundId status nativeState")||a.nativeOrderId!==r.nativeOrderId||a.parentTransactionId!==r.transactionId||a.refundTransactionId!==e.refundTransactionId||a.invoiceId!==r.invoiceId||a.requestSha256!==request.refund.requestSha256||a.mode!=="test"||a.refundId!==e.refundId||a.status!=="succeeded"||!["draft","pending","done"].includes(String(a.nativeState)))fail("CREDIT_ACCOUNTING_INPUT_INVALID");
 return {request,review,result:result as NativeCreditResult,approvedRefund:approved as RetainedAppliedCredit["approvedRefund"]};
}
const triple=(v:RetainedAppliedCredit)=>[v.request.expected.refundTransactionId,v.request.expected.refundId,v.request.refund.expected.amountMinor];
/** Read-only, fresh post-apply evidence. Protected caller owns journal CAS and review authorization. */
export function createMerchandiseCreditAccountingSource(options:{rpc:Rpc;stripeRead:MerchandiseStripeRead;providerId:number;stripeAccountId:string}){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 if(!options||typeof options.rpc!=="function"||typeof options.stripeRead!=="function"||!positive(options.providerId)||!pid(options.stripeAccountId,"acct"))fail("CREDIT_ACCOUNTING_CONFIGURATION_REQUIRED");
 const rpc=options.rpc,stripeRead=options.stripeRead,providerId=options.providerId,stripeAccountId=options.stripeAccountId;
 return {async verify(raw:CreditAccountingInput){
  if(typeof window!=="undefined")fail("SERVER_ONLY");
  let value:unknown;try{value=structuredClone(raw);}catch{fail("CREDIT_ACCOUNTING_INPUT_INVALID");}
  if(!exact(value,"request result review approvedRefund priorCredits")||!Array.isArray(value.priorCredits)||value.priorCredits.length>19||canonical(value).length>1048576)fail("CREDIT_ACCOUNTING_INPUT_INVALID");
  const current=await bundle({request:value.request,result:value.result,review:value.review,approvedRefund:value.approvedRefund});
  const prior:RetainedAppliedCredit[]=[];for(const item of value.priorCredits)prior.push(await bundle(item));
  prior.sort((a,b)=>a.request.expected.refundTransactionId-b.request.expected.refundTransactionId);
  const r=current.request.refund.expected,all=[...prior,current],totalMinor=all.reduce((sum,b)=>sum+b.request.refund.expected.amountMinor,0),priorTotalMinor=totalMinor-r.amountMinor;
  if(r.providerId!==providerId||r.stripeAccountId!==stripeAccountId)fail("CREDIT_ACCOUNTING_PROVIDER_CHANGED");
  if(!same(prior.map(triple),r.priorRefunds)||totalMinor>r.parentAmountMinor)fail("CREDIT_ACCOUNTING_HISTORY_CHANGED");
  for(const key of ["refundTransactionId","refundId","paymentId"] as const)if(new Set(all.map(b=>b.request.expected[key])).size!==all.length)fail("CREDIT_ACCOUNTING_HISTORY_CHANGED");
  if(new Set(all.map(b=>b.result.creditId)).size!==all.length||new Set(all.map(b=>b.request.refund.expected.operationKey)).size!==all.length)fail("CREDIT_ACCOUNTING_HISTORY_CHANGED");
  for(let i=0;i<all.length;i++){
   const candidate=all[i].request.refund.expected;
   for(const key of ["nativeOrderId","partnerId","transactionId","invoiceId","providerId","paymentIntentId","chargeId","stripeAccountId","stripeCustomerId","parentAmountMinor","parentReference","currency","companyId","websiteId","mode"] as const)if(candidate[key]!==r[key])fail("CREDIT_ACCOUNTING_HISTORY_CHANGED");
   if(!same(candidate.priorRefunds,all.slice(0,i).map(triple)))fail("CREDIT_ACCOUNTING_HISTORY_CHANGED");
  }
  const nativeObserved:Array<{model:string;method:"read"|"search_read";args:Row;rows:Row[]}>=[];
  async function native(model:keyof typeof CREDIT_ACCOUNTING_SOURCE_FIELDS,selected:number[]|Row,search=false):Promise<Row[]>{
   if(!search){if(!(selected as number[]).length)return [];if((selected as number[]).length>100)fail("CREDIT_ACCOUNTING_INCOMPLETE");}
   const fields=search?["id"]:[...CREDIT_ACCOUNTING_SOURCE_FIELDS[model]],method=search?"search_read" as const:"read" as const;
   const args={...(search?selected as Row:{ids:selected}),fields,context:structuredClone(CONTEXT)},result=await rpc(model,method,args);
   if(!Array.isArray(result)||result.length>(search?21:(selected as number[]).length)||result.some(v=>!exact(v,["id",...fields].filter((v,i,a)=>a.indexOf(v)===i).join(" "))||!positive(v.id))||new Set(result.map(v=>v.id)).size!==result.length||(!search&&(result.length!==(selected as number[]).length||result.some(v=>!(selected as number[]).includes(v.id)))))fail("CREDIT_ACCOUNTING_INCOMPLETE");
   const rows=(result as Row[]).toSorted((a,b)=>Number(a.id)-Number(b.id));
   for(const row of rows)if(Object.hasOwn(row,"write_date")&&(typeof row.write_date!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d{1,6}Z?)?$/.test(row.write_date)))fail("CREDIT_ACCOUNTING_INCOMPLETE");
   if(canonical(rows).length>2097152)fail("CREDIT_ACCOUNTING_INCOMPLETE");
   nativeObserved.push({model,method,args:structuredClone(args),rows:structuredClone(rows)});return rows;
  }
  async function batch(model:keyof typeof CREDIT_ACCOUNTING_SOURCE_FIELDS,ids:number[]){const rows:Row[]=[];for(let i=0;i<ids.length;i+=100)rows.push(...await native(model,ids.slice(i,i+100)));return rows;}
  const order=(await native("sale.order",[r.nativeOrderId]))[0],currency=ref(order.currency_id);
  if(ref(order.company_id)!==1||ref(order.website_id)!==1||ref(order.partner_id)!==r.partnerId||ref(order.partner_invoice_id)!==r.partnerId||order.state!=="sale"||order.tngo_merchandise_test_order!==true||order.client_order_ref!==r.parentReference.replace(":checkout:",":")||minor(order.amount_total)!==r.parentAmountMinor||!refs(order.transaction_ids,41).includes(r.transactionId))fail();
  const creditIds=all.map(b=>b.result.creditId).sort((a,b)=>a-b),childIds=all.map(b=>b.result.refundTransactionId).sort((a,b)=>a-b),paymentIds=all.map(b=>b.result.paymentId).sort((a,b)=>a-b);
  if(!same(refs(order.invoice_ids,21),[r.invoiceId,...creditIds].sort((a,b)=>a-b)))fail("CREDIT_ACCOUNTING_HISTORY_CHANGED");
  const refundClaims=order.x_tngo_refund_claims,creditClaims=order.x_tngo_credit_claims;
  if(!object(refundClaims)||!object(creditClaims)||Object.keys(refundClaims).length>20||Object.keys(creditClaims).length>20||canonical(refundClaims).length>524288||canonical(creditClaims).length>1048576)fail("CREDIT_ACCOUNTING_INCOMPLETE");
  const ops=all.map(b=>b.request.refund.expected.operationKey).sort();
  if(!same(Object.keys(refundClaims).sort(),ops)||!same(Object.keys(creditClaims).sort(),ops))fail("CREDIT_ACCOUNTING_HISTORY_CHANGED");
  const foundChildren=await native("payment.transaction",{domain:[["company_id","=",1],["source_transaction_id","=",r.transactionId],["operation","=","refund"]],limit:21,order:"id asc"},true);
  const foundCredits=await native("account.move",{domain:[["company_id","=",1],["reversed_entry_id","=",r.invoiceId],["move_type","=","out_refund"]],limit:21,order:"id asc"},true);
  if(!same(foundChildren.map(v=>v.id),childIds)||!same(foundCredits.map(v=>v.id),creditIds))fail("CREDIT_ACCOUNTING_HISTORY_CHANGED");
  const transactions=await native("payment.transaction",[r.transactionId,...childIds]),parent=transactions.find(v=>v.id===r.transactionId)!;
  for(const tx of transactions)if(ref(tx.company_id)!==1||ref(tx.partner_id)!==r.partnerId||ref(tx.currency_id)!==currency||ref(tx.provider_id)!==providerId||tx.state!=="done"||tx.is_live!==false||tx.is_post_processed!==true)fail();
  if(parent.operation!=="online_direct"||parent.source_transaction_id!==false||parent.reference!==r.parentReference||parent.provider_reference!==r.paymentIntentId||minor(parent.amount)!==r.parentAmountMinor||!same(refs(parent.sale_order_ids),[r.nativeOrderId])||!same(refs(parent.invoice_ids),[r.invoiceId]))fail();
  const parentPaymentId=ref(parent.payment_id);if(paymentIds.includes(parentPaymentId))fail();
  const payments=await native("account.payment",[parentPaymentId,...paymentIds]);
  const moveIds=[r.invoiceId,...creditIds,...payments.map(p=>ref(p.move_id))];if(new Set(moveIds).size!==moveIds.length)fail();
  const moves=await native("account.move",moveIds),invoice=moves.find(v=>v.id===r.invoiceId)!,commercial=ref(invoice.commercial_partner_id);
  const partners=await native("res.partner",[...new Set([r.partnerId,commercial])]);
  for(const p of partners)if(p.active!==true||p.company_id!==false&&ref(p.company_id)!==1||ref(p.commercial_partner_id)!==commercial)fail();
  const provider=(await native("payment.provider",[providerId]))[0],money=(await native("res.currency",[currency]))[0];
  if(ref(provider.company_id)!==1||provider.active!==true||provider.code!=="stripe"||provider.is_live!==false||money.name!=="USD"||money.decimal_places!==2)fail("CREDIT_ACCOUNTING_PROVIDER_CHANGED");
  for(const p of payments)if(ref(p.company_id)!==1||ref(p.partner_id)!==commercial||ref(p.currency_id)!==currency||p.partner_type!=="customer"||p.state!=="reconciled")fail();
  for(const m of moves)if(ref(m.company_id)!==1||ref(m.currency_id)!==currency||m.state!=="posted"||ref(m.commercial_partner_id)!==commercial)fail();
  if(ref(invoice.partner_id)!==r.partnerId||invoice.move_type!=="out_invoice"||invoice.reversed_entry_id!==false||!["paid","reversed"].includes(String(invoice.payment_state))||minor(invoice.amount_total)!==r.parentAmountMinor||minor(invoice.amount_residual)!==0||!same(refs(invoice.reconciled_payment_ids),[parentPaymentId]))fail();
  const idsByMove=new Map<number,number[]>(),journalIds:number[]=[];
  for(const move of moves){const ids=refs(move.line_ids,move.move_type==="entry"?20:100),allocation=refs(move.invoice_line_ids,40);if(!ids.length||allocation.some(id=>!ids.includes(id)))fail("CREDIT_ACCOUNTING_INCOMPLETE");idsByMove.set(Number(move.id),ids);journalIds.push(...ids);}
  if(new Set(journalIds).size!==journalIds.length)fail();
  const lines=await batch("account.move.line",journalIds),accountIds=[...new Set(lines.filter(v=>v.account_id!==false).map(v=>ref(v.account_id)))],accounts=await batch("account.account",accountIds);
  for(const a of accounts)if(!refs(a.company_ids,20).includes(1))fail();
  for(const line of lines)if(ref(line.company_id)!==1||ref(line.currency_id)!==currency||!idsByMove.get(ref(line.move_id))?.includes(Number(line.id))||minor(line.balance)!==minor(line.amount_currency))fail();
  const moveLines=(moveId:number)=>lines.filter(v=>ref(v.move_id)===moveId).toSorted((a,b)=>Number(a.id)-Number(b.id));
  for(const move of moves)if(moveLines(Number(move.id)).reduce((sum,l)=>sum+minor(l.balance),0)!==0)fail();
  const productLines=(move:Row)=>moveLines(Number(move.id)).filter(l=>refs(move.invoice_line_ids,40).includes(Number(l.id))&&l.display_type==="product");
  function snapshot(move:Row){return [move.id,ref(move.company_id),ref(move.partner_id),"USD",move.move_type,move.reversed_entry_id===false?false:ref(move.reversed_entry_id),ref(move.journal_id),move.date,move.invoice_date,move.ref,minor(move.amount_untaxed),minor(move.amount_tax),minor(move.amount_total),productLines(move).map(l=>[l.id,optionalRef(l.product_id),ref(l.account_id),l.name,l.quantity,minor(l.price_unit),l.discount,refs(l.tax_ids,20),refs(l.sale_line_ids,20),minor(l.price_subtotal),minor(l.price_total)]),moveLines(Number(move.id)).map(l=>[l.id,l.display_type,optionalRef(l.account_id),optionalRef(l.partner_id),"USD",minor(l.balance),minor(l.amount_currency),optionalRef(l.tax_line_id),optionalRef(l.tax_repartition_line_id)])];}
  const originalSnapshot=snapshot(invoice),originalProducts=productLines(invoice);
  if(!originalProducts.length||originalProducts.length>20)fail("CREDIT_ACCOUNTING_INCOMPLETE");
  const saleIds=[...new Set(originalProducts.flatMap(l=>refs(l.sale_line_ids,20)))],saleLines=await batch("sale.order.line",saleIds);
  for(const line of originalProducts)if(!refs(line.sale_line_ids,20).length||refs(line.sale_line_ids,20).some(id=>{const sale=saleLines.find(v=>v.id===id);return !sale||ref(sale.order_id)!==r.nativeOrderId||ref(sale.product_id)!==ref(line.product_id);}))fail();
  const receivable=(moveId:number)=>{const found=moveLines(moveId).filter(l=>l.account_id!==false&&accounts.find(a=>a.id===ref(l.account_id))?.account_type==="asset_receivable");if(found.length!==1)return fail("CREDIT_ACCOUNTING_RECONCILIATION_CHANGED");return found[0];};
  const pairIds:number[]=[],fullIds:number[]=[];
  const reconciliations:Array<{debit:Row;credit:Row;amount:number;pairId:number;fullId:number}>=[];
  function reconciled(debit:Row,credit:Row,amount:number){
   const pair=refs(debit.matched_credit_ids,1),other=refs(credit.matched_debit_ids,1);
   if(pair.length!==1||!same(pair,other)||refs(debit.matched_debit_ids).length||refs(credit.matched_credit_ids).length||ref(debit.account_id)!==ref(credit.account_id)||accounts.find(a=>a.id===ref(debit.account_id))?.reconcile!==true||minor(debit.balance)!==amount||minor(credit.balance)!==-amount)fail("CREDIT_ACCOUNTING_RECONCILIATION_CHANGED");
   for(const l of [debit,credit])if(ref(l.partner_id)!==commercial||l.reconciled!==true||minor(l.amount_residual)!==0||minor(l.amount_residual_currency)!==0)fail("CREDIT_ACCOUNTING_RECONCILIATION_CHANGED");
   const fullId=ref(debit.full_reconcile_id);if(fullId!==ref(credit.full_reconcile_id))fail("CREDIT_ACCOUNTING_RECONCILIATION_CHANGED");
   pairIds.push(pair[0]);fullIds.push(fullId);reconciliations.push({debit,credit,amount,pairId:pair[0],fullId});
  }
  const originalReceivable=receivable(r.invoiceId),parentPayment=payments.find(p=>p.id===parentPaymentId)!,parentMove=moves.find(m=>m.id===ref(parentPayment.move_id))!,parentReceivable=receivable(Number(parentMove.id));
  if(parentPayment.payment_type!=="inbound"||ref(parentPayment.payment_transaction_id)!==r.transactionId||minor(parentPayment.amount)!==r.parentAmountMinor||!same(refs(parentPayment.reconciled_invoice_ids),[r.invoiceId])||!same(refs(parentPayment.invoice_ids),[r.invoiceId])||parentMove.move_type!=="entry"||ref(parentMove.partner_id)!==commercial||ref(parentPayment.destination_account_id)!==ref(parentReceivable.account_id))fail();
  reconciled(originalReceivable,parentReceivable,r.parentAmountMinor);
  for(const b of all){
   const e=b.request.expected,q=b.request.refund.expected,tx=transactions.find(t=>t.id===e.refundTransactionId)!,pay=payments.find(p=>p.id===e.paymentId)!,credit=moves.find(m=>m.id===b.result.creditId)!,payMove=moves.find(m=>m.id===ref(pay.move_id))!;
   const savedRefund=refundClaims[q.operationKey],savedCredit=creditClaims[q.operationKey];
   if(!exact(savedRefund,"request transactionId refundId status")||!same(savedRefund.request,b.request.refund)||savedRefund.transactionId!==tx.id||savedRefund.refundId!==e.refundId||savedRefund.status!=="succeeded"||!exact(savedCredit,"request creditId snapshot invoiceSnapshot applied")||!same(savedCredit.request,b.request)||savedCredit.creditId!==credit.id||savedCredit.applied!==true||!same(savedCredit.snapshot,b.review.snapshot)||!same(savedCredit.invoiceSnapshot,originalSnapshot))fail("CREDIT_ACCOUNTING_RECEIPT_CHANGED");
   if(tx.operation!=="refund"||ref(tx.source_transaction_id)!==r.transactionId||refs(tx.sale_order_ids,1).some(id=>id!==r.nativeOrderId)||tx.reference!==q.operationKey||tx.provider_reference!==e.refundId||minor(tx.amount)!==-q.amountMinor||ref(tx.payment_id)!==pay.id||!same(refs(tx.invoice_ids),[credit.id]))fail();
   if(pay.payment_type!=="outbound"||ref(pay.payment_transaction_id)!==tx.id||minor(pay.amount)!==q.amountMinor||refs(pay.invoice_ids).length||!same(refs(pay.reconciled_invoice_ids),[credit.id])||payMove.move_type!=="entry"||ref(payMove.partner_id)!==commercial)fail();
   if(credit.move_type!=="out_refund"||ref(credit.partner_id)!==r.partnerId||ref(credit.reversed_entry_id)!==r.invoiceId||credit.payment_state!=="paid"||minor(credit.amount_residual)!==0||minor(credit.amount_total)!==q.amountMinor||credit.ref!==q.operationKey.replace(":refund:",":credit:")||credit.date!==e.date||credit.invoice_date!==e.date||!same(refs(credit.reconciled_payment_ids),[pay.id])||!same(snapshot(credit),b.review.snapshot))fail("CREDIT_ACCOUNTING_REVIEW_CHANGED");
   const products=productLines(credit);if(products.length!==e.lines.length)fail("CREDIT_ACCOUNTING_ALLOCATION_CHANGED");
   for(let i=0;i<e.lines.length;i++){
    const [sourceId,quantity,unitPriceMinor]=e.lines[i],original=originalProducts.find(l=>l.id===sourceId),line=products[i];
    if(!original||typeof original.quantity!=="number"||quantity>original.quantity||unitPriceMinor>minor(original.price_unit)||line.quantity!==quantity||minor(line.price_unit)!==unitPriceMinor||ref(line.product_id)!==ref(original.product_id)||ref(line.account_id)!==ref(original.account_id)||line.name!==original.name||line.discount!==original.discount||!same(refs(line.tax_ids,20),refs(original.tax_ids,20))||!same(refs(line.sale_line_ids,20),refs(original.sale_line_ids,20)))fail("CREDIT_ACCOUNTING_ALLOCATION_CHANGED");
   }
   const debit=receivable(Number(payMove.id)),creditLine=receivable(Number(credit.id));
   if(ref(pay.destination_account_id)!==ref(debit.account_id)||ref(debit.account_id)!==ref(originalReceivable.account_id))fail("CREDIT_ACCOUNTING_RECONCILIATION_CHANGED");
   reconciled(debit,creditLine,q.amountMinor);
  }
  if(new Set(pairIds).size!==pairIds.length||new Set(fullIds).size!==fullIds.length)fail("CREDIT_ACCOUNTING_RECONCILIATION_CHANGED");
  const pairs=await native("account.partial.reconcile",pairIds),fulls=await native("account.full.reconcile",fullIds);
  for(const linked of reconciliations){
   const pair=pairs.find(v=>v.id===linked.pairId)!,full=fulls.find(v=>v.id===linked.fullId)!;
   if(ref(pair.company_id)!==1||ref(pair.debit_move_id)!==linked.debit.id||ref(pair.credit_move_id)!==linked.credit.id||minor(pair.amount)!==linked.amount||minor(pair.debit_amount_currency)!==linked.amount||minor(pair.credit_amount_currency)!==linked.amount||!same(refs(full.reconciled_line_ids,2),[Number(linked.debit.id),Number(linked.credit.id)].sort((a,b)=>a-b))||!same(refs(full.partial_reconcile_ids,1),[linked.pairId]))fail("CREDIT_ACCOUNTING_RECONCILIATION_CHANGED");
  }
  const providerObserved:Array<{path:string;value:Row}>=[];
  function projectProvider(raw:Row,keys:string[]){const value=Object.fromEntries(keys.map(k=>[k,raw[k]]));if(Array.isArray(value.data))value.data=value.data.toSorted((a,b)=>String(a?.id).localeCompare(String(b?.id)));return value;}
  async function providerRead(path:string,keys:string[]){const raw=await stripeRead(path);if(!object(raw)||keys.some(k=>!Object.hasOwn(raw,k)))fail("CREDIT_ACCOUNTING_PROVIDER_CHANGED");const value=projectProvider(raw,keys);if(canonical(value).length>262144)fail("CREDIT_ACCOUNTING_INCOMPLETE");providerObserved.push({path,value:structuredClone(value)});return value;}
  const account=await providerRead("/v1/account",["id","object"]),balance=await providerRead("/v1/balance",["object","livemode"]);
  const pi=await providerRead("/v1/payment_intents/"+r.paymentIntentId,["id","object","livemode","customer","currency","amount","amount_received","status","latest_charge","description"]);
  const charge=await providerRead("/v1/charges/"+r.chargeId,["id","object","livemode","customer","payment_intent","currency","amount","paid","captured","status","amount_refunded","disputed"]);
  if(account.object!=="account"||account.id!==stripeAccountId||balance.object!=="balance"||balance.livemode!==false||pi.object!=="payment_intent"||pi.id!==r.paymentIntentId||pi.livemode!==false||pi.customer!==r.stripeCustomerId||pi.currency!=="usd"||pi.amount!==r.parentAmountMinor||pi.amount_received!==r.parentAmountMinor||pi.status!=="succeeded"||pi.latest_charge!==r.chargeId||pi.description!==r.parentReference||charge.object!=="charge"||charge.id!==r.chargeId||charge.livemode!==false||charge.customer!==r.stripeCustomerId||charge.payment_intent!==r.paymentIntentId||charge.currency!=="usd"||charge.amount!==r.parentAmountMinor||charge.paid!==true||charge.captured!==true||charge.status!=="succeeded"||charge.disputed!==false||charge.amount_refunded!==totalMinor)fail("CREDIT_ACCOUNTING_PROVIDER_CHANGED");
  const refundKeys=["id","object","charge","payment_intent","amount","currency","status","metadata"];
  function validRefund(row:unknown,b:RetainedAppliedCredit){return object(row)&&row.object==="refund"&&row.id===b.result.refundId&&row.charge===r.chargeId&&row.payment_intent===r.paymentIntentId&&row.amount===b.request.refund.expected.amountMinor&&row.currency==="usd"&&row.status==="succeeded"&&object(row.metadata)&&row.metadata.tngo_request_sha256===b.request.refund.requestSha256;}
  const history=await providerRead("/v1/refunds?charge="+encodeURIComponent(r.chargeId)+"&limit=21",["object","has_more","data"]);
  const historyData=history.data;
  if(history.object!=="list"||history.has_more!==false||!Array.isArray(historyData)||historyData.length!==all.length||new Set(historyData.map(v=>object(v)?v.id:undefined)).size!==all.length||all.some(b=>!historyData.some((v:unknown)=>validRefund(v,b))))fail("CREDIT_ACCOUNTING_HISTORY_CHANGED");
  for(const b of all)if(!validRefund(await providerRead("/v1/refunds/"+b.result.refundId,refundKeys),b))fail("CREDIT_ACCOUNTING_PROVIDER_CHANGED");
  for(const seen of nativeObserved){const rows=await rpc(seen.model,seen.method,structuredClone(seen.args));if(!Array.isArray(rows)||!same(rows.toSorted((a,b)=>Number(a.id)-Number(b.id)),seen.rows))fail("CREDIT_ACCOUNTING_CHANGED");}
  for(const seen of providerObserved){const value=await stripeRead(seen.path);if(!object(value)||!same(projectProvider(value,Object.keys(seen.value)),seen.value))fail("CREDIT_ACCOUNTING_PROVIDER_CHANGED");}
  const nativeSha256=await hash(nativeObserved),providerSha256=await hash(providerObserved),inputSha256=await hash({...current,priorCredits:prior});
  const bindings=[];
  for(let i=0;i<all.length;i++){const b=all[i],link=reconciliations[i+1];bindings.push({operationKey:b.request.refund.expected.operationKey,refundTransactionId:b.result.refundTransactionId,refundId:b.result.refundId,paymentId:b.result.paymentId,creditId:b.result.creditId,amountMinor:b.request.refund.expected.amountMinor,refundRequestSha256:b.request.refund.requestSha256,creditRequestSha256:b.request.requestSha256,reviewSha256:await hash(b.review),partialReconcileId:link.pairId,fullReconcileId:link.fullId,paymentReceivableLineId:Number(link.debit.id),creditReceivableLineId:Number(link.credit.id)});}
  return {schemaVersion:1 as const,scope:{companyId:1 as const,websiteId:1 as const,currency:"USD" as const,mode:"test" as const,providerId,stripeAccountId},nativeOrderId:r.nativeOrderId,invoiceId:r.invoiceId,parentTransactionId:r.transactionId,paymentIntentId:r.paymentIntentId,chargeId:r.chargeId,operationKey:r.operationKey,refundRequestSha256:current.request.refund.requestSha256,creditRequestSha256:current.request.requestSha256,priorTotalMinor,currentAmountMinor:r.amountMinor,totalMinor,parentAmountMinor:r.parentAmountMinor,bindings,nativeSha256,providerSha256,inputSha256,sourceFingerprint:await hash({schemaVersion:1,nativeSha256,providerSha256,inputSha256}),observedAt:new Date().toISOString()};
 }};
}
