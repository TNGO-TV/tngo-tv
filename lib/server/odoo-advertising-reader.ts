import { sha256Hex } from "./crypto";
import { CommerceError } from "../domain/commerce-policy";
import { advertisingPositive as positive, advertisingMinor as money, advertisingAccount, advertisingHash,
 type AdvertisingReviewedSource, type AdvertisingSponsorMapping, type AdvertisingNativeObservation } from "../domain/advertising-accounting";
export type AdvertisingNativeModel="website"|"res.partner"|"product.product"|"res.currency"|"sale.order"|"sale.order.line"|"account.move"|"account.move.line"|"payment.transaction"|"payment.provider";
export type AdvertisingNativeRequest={model:AdvertisingNativeModel;method:"read"|"search_read";args:{
 ids?:number[];domain?:unknown[][];fields:string[];limit?:101;order?:"id asc";
 context:{allowed_company_ids:[1];website_id:1;active_test:false};
}};
type Row=Record<string,unknown>;
const fail=(code:string):never=>{throw new CommerceError(code,409);};
const ref=(v:unknown):number|null=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
function ids(v:unknown):number[]{if(!Array.isArray(v)||v.length>100||v.some(x=>!positive(x))||new Set(v).size!==v.length)fail("ADVERTISING_NATIVE_SET_UNVERIFIED");return v as number[];}
const row=(v:unknown):Row=>{if(!v||typeof v!=="object"||Array.isArray(v))fail("ADVERTISING_PROVIDER_UNAVAILABLE");return v as Row;};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function nativeTime(v:unknown,now:number):string {
 if(typeof v!=="string"||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?$/.test(v))return fail("ADVERTISING_NATIVE_TIME_INVALID");
 const date=new Date(v.replace(" ","T")+"Z");
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,19)!==v.slice(0,19).replace(" ","T")||date.getTime()>now+300000)return fail("ADVERTISING_NATIVE_TIME_INVALID");
 return date.toISOString();
}
export function validateAdvertisingSponsorMapping(m:AdvertisingSponsorMapping,source:AdvertisingReviewedSource) {
 if(!m||Object.keys(m).sort().join(" ")!=="accountUserId channelId companyId currency currencyId mode organizationId partnerId productId revision schemaVersion stripeCustomerId websiteId"
  ||m.schemaVersion!==1||m.organizationId!=="org_tngo"||m.companyId!==1||m.websiteId!==1||m.mode!=="test"
  ||m.accountUserId!==source.sponsorAccountUserId||m.channelId!==source.sponsorChannelId
  ||![m.partnerId,m.productId,m.currencyId,m.revision].every(positive)||!/^[A-Z]{3}$/.test(m.currency)
  ||!/^cus_[A-Za-z0-9]{1,180}$/.test(m.stripeCustomerId))fail("ADVERTISING_SPONSOR_MAPPING_INVALID");
}
/** Read-only native evidence. Odoo owns order prices, invoice amounts, taxes and posting.
 * Each JSON2 call has its own transaction; repeated reads detect observed drift, not native atomicity. */
export function createOdooAdvertisingReader(options:{
 read:(request:AdvertisingNativeRequest)=>Promise<unknown>;
 sponsorMappings:{get(accountUserId:string,channelId:string):Promise<AdvertisingSponsorMapping|null>};
 stripeRead:(path:string)=>Promise<unknown>;now?:()=>number;
}) {
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 return {async get(source:AdvertisingReviewedSource,nativeOrderId:number):Promise<{mapping:AdvertisingSponsorMapping;observation:AdvertisingNativeObservation}> {
  if(source.schemaVersion!==1||source.organizationId!=="org_tngo"||source.companyId!==1||source.websiteId!==1||source.mode!=="test"
   ||!advertisingAccount(source.sponsorAccountUserId)||!positive(source.messageVersion)||!positive(nativeOrderId)
   ||!advertisingHash(source.contentSha256)||await sha256Hex(source.contentJson)!==source.contentSha256
   ||source.reference!=="tngo:advertising:test:"+await sha256Hex(JSON.stringify([source.messageId,source.messageVersion,source.contentSha256,source.sponsorAccountUserId,source.sponsorChannelId])))
   fail("ADVERTISING_REVIEW_SOURCE_INVALID");
  const mapping=await options.sponsorMappings.get(source.sponsorAccountUserId,source.sponsorChannelId);
  if(!mapping)fail("ADVERTISING_SPONSOR_MAPPING_REQUIRED");
  const m=structuredClone(mapping!);validateAdvertisingSponsorMapping(m,source);
  const now=(options.now??Date.now)(),seen:{request:AdvertisingNativeRequest;value:Row[]}[]=[];
  async function query(model:AdvertisingNativeModel,fields:string[],selection:number[]|unknown[][],search=false):Promise<Row[]> {
   const request:AdvertisingNativeRequest={model,method:search?"search_read":"read",args:{fields,context:{allowed_company_ids:[1],website_id:1,active_test:false},
    ...(search?{domain:selection as unknown[][],limit:101 as const,order:"id asc" as const}:{ids:selection as number[]})}};
   const value=await options.read(request);
   if(!Array.isArray(value)||value.length>100||value.some(v=>!v||typeof v!=="object"||Array.isArray(v)||!positive(v.id))
    ||new Set(value.map(v=>v.id)).size!==value.length)fail("ADVERTISING_NATIVE_SET_UNVERIFIED");
   if(!search&&((value as Row[]).length!==selection.length||(value as Row[]).some(v=>!(selection as number[]).includes(Number(v.id)))))fail("ADVERTISING_NATIVE_RECORD_UNAVAILABLE");
   const rows=(value as Row[]).sort((a,b)=>Number(a.id)-Number(b.id));seen.push({request,value:structuredClone(rows)});return rows;
  }
  const one=async(model:AdvertisingNativeModel,id:number,fields:string[])=>(await query(model,["id",...fields],[id]))[0];
  const search=async(model:AdvertisingNativeModel,fields:string[],domain:unknown[][])=>query(model,["id",...fields],domain,true);
  const website=await one("website",1,["company_id"]);
  const partner=await one("res.partner",m.partnerId,["company_id","active"]);
  const product=await one("product.product",m.productId,["company_id"]);
  const currency=await one("res.currency",m.currencyId,["name","rounding","decimal_places"]);
  if(ref(website.company_id)!==1||partner.active!==true||(partner.company_id!==false&&ref(partner.company_id)!==1)
   ||(product.company_id!==false&&ref(product.company_id)!==1)||currency.name!==m.currency||currency.decimal_places!==2||money(currency.rounding)!==1)
   fail("ADVERTISING_NATIVE_SCOPE_CHANGED");
  const order=await one("sale.order",nativeOrderId,["company_id","website_id","partner_id","currency_id","client_order_ref","state","order_line","invoice_ids","amount_total","amount_tax","write_date"]);
  if(ref(order.company_id)!==1||ref(order.website_id)!==1||ref(order.partner_id)!==m.partnerId||ref(order.currency_id)!==m.currencyId
   ||order.client_order_ref!==source.reference||!["draft","sent","sale","done","cancel"].includes(String(order.state)))fail("ADVERTISING_NATIVE_ORDER_SCOPE_CHANGED");
  const grossMinor=money(order.amount_total),taxMinor=money(order.amount_tax);
  if(grossMinor<=0||taxMinor>grossMinor)fail("ADVERTISING_NATIVE_ORDER_AMOUNT_INVALID");
  const lines=ids(order.order_line);if(lines.length!==1)fail("ADVERTISING_NATIVE_ORDER_LINES_UNVERIFIED");
  const line=await one("sale.order.line",lines[0],["order_id","company_id","product_id","product_uom_qty","price_total","price_subtotal","display_type"]);
  if(ref(line.order_id)!==nativeOrderId||ref(line.company_id)!==1||ref(line.product_id)!==m.productId||line.product_uom_qty!==1
   ||line.display_type!==false||money(line.price_total)!==grossMinor||money(line.price_subtotal)!==grossMinor-taxMinor)
   fail("ADVERTISING_NATIVE_ORDER_LINES_UNVERIFIED");
  const times=[nativeTime(order.write_date,now)];
  const invoiceIds=ids(order.invoice_ids);
  const moveFields=["company_id","website_id","partner_id","currency_id","move_type","state","payment_state","amount_total","amount_tax","amount_residual","reversed_entry_id","invoice_line_ids","write_date"];
  const invoices=invoiceIds.length?await query("account.move",["id",...moveFields],invoiceIds):[];
  for(const invoice of invoices) {
   if(ref(invoice.company_id)!==1||ref(invoice.website_id)!==1||ref(invoice.partner_id)!==m.partnerId||ref(invoice.currency_id)!==m.currencyId
    ||!["out_invoice","out_refund"].includes(String(invoice.move_type))||!["draft","posted","cancel"].includes(String(invoice.state)))
    fail("ADVERTISING_NATIVE_INVOICE_SCOPE_CHANGED");
  }
  const original=invoices.filter(v=>v.move_type==="out_invoice"&&v.state!=="cancel");
  if(original.length>1)fail("ADVERTISING_NATIVE_INVOICE_AMBIGUOUS");
  const invoice=original[0]??null;
  let creditMinor=0;const nativeCreditNoteIds:number[]=[];
  if(invoice) {
   if(money(invoice.amount_total)!==grossMinor||money(invoice.amount_tax)!==taxMinor||money(invoice.amount_residual)>grossMinor||invoice.reversed_entry_id!==false)
    fail("ADVERTISING_NATIVE_INVOICE_AMOUNT_CHANGED");
   const invoiceLines=ids(invoice.invoice_line_ids);if(invoiceLines.length!==1)fail("ADVERTISING_NATIVE_INVOICE_LINES_UNVERIFIED");
   const invoiceLine=await one("account.move.line",invoiceLines[0],["move_id","company_id","partner_id","currency_id","product_id","quantity","price_total","price_subtotal","display_type","sale_line_ids"]);
   if(ref(invoiceLine.move_id)!==invoice.id||ref(invoiceLine.company_id)!==1||ref(invoiceLine.partner_id)!==m.partnerId||ref(invoiceLine.currency_id)!==m.currencyId
    ||ref(invoiceLine.product_id)!==m.productId||invoiceLine.quantity!==1||invoiceLine.display_type!=="product"||!same(ids(invoiceLine.sale_line_ids),lines)
    ||money(invoiceLine.price_total)!==grossMinor||money(invoiceLine.price_subtotal)!==grossMinor-taxMinor)fail("ADVERTISING_NATIVE_INVOICE_LINES_UNVERIFIED");
   times.push(nativeTime(invoice.write_date,now));
   const credits=await search("account.move",moveFields,[["company_id","=",1],["partner_id","=",m.partnerId],["reversed_entry_id","=",invoice.id]]);
   for(const credit of credits) {
    if(ref(credit.company_id)!==1||ref(credit.website_id)!==1||ref(credit.partner_id)!==m.partnerId||ref(credit.currency_id)!==m.currencyId
     ||credit.move_type!=="out_refund"||ref(credit.reversed_entry_id)!==invoice.id||!["draft","posted","cancel"].includes(String(credit.state)))
     fail("ADVERTISING_NATIVE_CREDIT_SCOPE_CHANGED");
    times.push(nativeTime(credit.write_date,now));
    if(credit.state==="posted") {
     if(credit.payment_state!=="paid"||money(credit.amount_residual)!==0)fail("ADVERTISING_NATIVE_REFUND_PENDING");
     creditMinor+=money(credit.amount_total);nativeCreditNoteIds.push(Number(credit.id));
    }
   }
  }
  if(creditMinor>grossMinor)fail("ADVERTISING_NATIVE_REFUND_EXCEEDS_GROSS");
  const txFields=["company_id","partner_id","currency_id","sale_order_ids","state","amount","provider_id","provider_reference","reference","operation","source_transaction_id","write_date"];
  const transactions=await search("payment.transaction",txFields,[["company_id","=",1],["partner_id","=",m.partnerId],["sale_order_ids","in",[nativeOrderId]]]);
  const payments:Row[]=[];
  for(const tx of transactions) {
   if(ref(tx.company_id)!==1||ref(tx.partner_id)!==m.partnerId||ref(tx.currency_id)!==m.currencyId||!same(ids(tx.sale_order_ids),[nativeOrderId])
    ||!["draft","pending","authorized","done","cancel","error"].includes(String(tx.state)))fail("ADVERTISING_NATIVE_PAYMENT_SCOPE_CHANGED");
   if(["online_redirect","online_direct"].includes(String(tx.operation))&&!["cancel","error"].includes(String(tx.state)))payments.push(tx);
  }
  if(payments.length>1)fail("ADVERTISING_NATIVE_PAYMENT_AMBIGUOUS");
  const payment=payments[0]??null;let paidMinor=0,refundedMinor=0,disputed=false;
  const stripeEvidence:Row[]=[];
  if(payment) {
   if(money(payment.amount)!==grossMinor||payment.source_transaction_id!==false)fail("ADVERTISING_NATIVE_PAYMENT_AMOUNT_CHANGED");
   // Current Odoo20 exposes active, not the legacy state field. Test-mode proof comes from Stripe livemode=false below.
   const provider=await one("payment.provider",ref(payment.provider_id)??0,["company_id","active","code"]);
   if(ref(provider.company_id)!==1||provider.active!==true||provider.code!=="stripe")fail("ADVERTISING_NATIVE_TEST_PROVIDER_REQUIRED");
   times.push(nativeTime(payment.write_date,now));
   if(payment.state==="done") {
    if(typeof payment.provider_reference!=="string"||!/^pi_[A-Za-z0-9]{1,180}$/.test(payment.provider_reference))fail("ADVERTISING_PAYMENT_PROOF_REQUIRED");
    const intent=row(await options.stripeRead("/v1/payment_intents/"+payment.provider_reference));
    if(intent.id!==payment.provider_reference||intent.object!=="payment_intent"||intent.livemode!==false||intent.customer!==m.stripeCustomerId
     ||typeof payment.reference!=="string"||!payment.reference||intent.description!==payment.reference||intent.currency!==m.currency.toLowerCase()||intent.amount!==grossMinor||intent.amount_received!==grossMinor||intent.status!=="succeeded"
     ||typeof intent.latest_charge!=="string"||!/^ch_[A-Za-z0-9]{1,180}$/.test(intent.latest_charge))fail("ADVERTISING_STRIPE_PAYMENT_UNVERIFIED");
    const charge=row(await options.stripeRead("/v1/charges/"+intent.latest_charge));
    if(charge.id!==intent.latest_charge||charge.object!=="charge"||charge.livemode!==false||charge.customer!==m.stripeCustomerId||charge.payment_intent!==intent.id
     ||charge.currency!==m.currency.toLowerCase()||charge.amount!==grossMinor||charge.paid!==true||charge.captured!==true||charge.status!=="succeeded"
     ||!Number.isSafeInteger(charge.amount_refunded)||Number(charge.amount_refunded)<0||Number(charge.amount_refunded)>grossMinor||typeof charge.disputed!=="boolean")
     fail("ADVERTISING_STRIPE_PAYMENT_UNVERIFIED");
    const projectIntent=(v:Row)=>({id:v.id,object:v.object,livemode:v.livemode,customer:v.customer,currency:v.currency,amount:v.amount,amount_received:v.amount_received,status:v.status,latest_charge:v.latest_charge,description:v.description});
    const projectCharge=(v:Row)=>({id:v.id,object:v.object,livemode:v.livemode,customer:v.customer,payment_intent:v.payment_intent,currency:v.currency,amount:v.amount,paid:v.paid,captured:v.captured,status:v.status,amount_refunded:v.amount_refunded,disputed:v.disputed});
    stripeEvidence.push(projectIntent(intent),projectCharge(charge));
    const refundProofs:{path:string;value:Row}[]=[];
    const refunds=await search("payment.transaction",txFields,[["company_id","=",1],["partner_id","=",m.partnerId],["source_transaction_id","=",payment.id],["operation","=","refund"]]);
    for(const refund of refunds) {
     if(ref(refund.company_id)!==1||ref(refund.partner_id)!==m.partnerId||ref(refund.currency_id)!==m.currencyId
      ||ref(refund.source_transaction_id)!==payment.id||ref(refund.provider_id)!==provider.id||refund.operation!=="refund"
      ||!["draft","pending","authorized","done","cancel","error"].includes(String(refund.state)))fail("ADVERTISING_NATIVE_REFUND_UNVERIFIED");
     // Odoo child refunds may leave sale_order_ids empty (copy=False); their
     // verified source transaction supplies the order. Explicit conflicting links never do.
     const refundOrders=ids(refund.sale_order_ids);
     if(refundOrders.length!==0&&!same(refundOrders,[nativeOrderId]))fail("ADVERTISING_NATIVE_REFUND_UNVERIFIED");
     times.push(nativeTime(refund.write_date,now));
     if(refund.state==="done"){
      // Native Odoo refund transactions are negative; Stripe and credit-note totals are positive.
      const amount=String(refund.amount);
      if(!/^-(?:0|[1-9]\d{0,14})(?:\.\d{1,2})?$/.test(amount))fail("ADVERTISING_NATIVE_REFUND_UNVERIFIED");
      const refunded=money(amount.slice(1));
      if(refunded===0)fail("ADVERTISING_NATIVE_REFUND_UNVERIFIED");
      refundedMinor+=refunded;
      if(typeof refund.provider_reference!=="string"||!/^re_[A-Za-z0-9]{1,180}$/.test(refund.provider_reference)
       ||refundProofs.some(p=>p.path==="/v1/refunds/"+refund.provider_reference))fail("ADVERTISING_NATIVE_REFUND_UNVERIFIED");
      const path="/v1/refunds/"+refund.provider_reference,proof=row(await options.stripeRead(path));
      if(proof.id!==refund.provider_reference||proof.object!=="refund"||proof.payment_intent!==intent.id||proof.charge!==charge.id
       ||proof.currency!==m.currency.toLowerCase()||proof.amount!==refunded||proof.status!=="succeeded")fail("ADVERTISING_STRIPE_REFUND_UNVERIFIED");
      const value={id:proof.id,object:proof.object,payment_intent:proof.payment_intent,charge:proof.charge,currency:proof.currency,amount:proof.amount,status:proof.status};
      refundProofs.push({path,value});stripeEvidence.push(value);
     }
    }
    if(refundedMinor!==charge.amount_refunded||refundedMinor!==creditMinor||refundedMinor>grossMinor)fail("ADVERTISING_REFUND_RECONCILIATION_REQUIRED");
    if(!invoice||invoice.state!=="posted"||!["paid","reversed"].includes(String(invoice.payment_state))||money(invoice.amount_residual)!==0
     ||!["sale","done"].includes(String(order.state)))fail("ADVERTISING_NATIVE_PAYMENT_INVOICE_PENDING");
    paidMinor=grossMinor;disputed=charge.disputed as boolean;
    // Verify provider observations again; never persist a PaymentIntent client secret or raw provider response.
    if(!same(projectIntent(row(await options.stripeRead("/v1/payment_intents/"+intent.id))),stripeEvidence[0])
     ||!same(projectCharge(row(await options.stripeRead("/v1/charges/"+charge.id))),stripeEvidence[1]))fail("ADVERTISING_PAYMENT_CHANGED");
    for(const proof of refundProofs){
     const current=row(await options.stripeRead(proof.path));
     if(!same(Object.fromEntries(Object.keys(proof.value).map(k=>[k,current[k]])),proof.value))fail("ADVERTISING_PAYMENT_CHANGED");
    }
   }
  }
  if(paidMinor===0&&creditMinor!==0)fail("ADVERTISING_REFUND_RECONCILIATION_REQUIRED");
  for(const read of seen) {
   const value=await options.read(read.request);
   if(!Array.isArray(value)||!same([...value].sort((a,b)=>Number(a.id)-Number(b.id)),read.value))fail("ADVERTISING_NATIVE_SOURCE_CHANGED");
  }
  if(!same(await options.sponsorMappings.get(source.sponsorAccountUserId,source.sponsorChannelId),m))fail("ADVERTISING_SPONSOR_MAPPING_CHANGED");
  const paymentState=disputed?"disputed":paidMinor===0?"pending":refundedMinor===grossMinor?"refunded":refundedMinor>0?"partially_refunded":"paid";
  return {mapping:m,observation:{nativeOrderId,nativeInvoiceId:invoice?Number(invoice.id):null,nativeTransactionId:payment?Number(payment.id):null,
   nativeCreditNoteIds:nativeCreditNoteIds.sort((a,b)=>a-b),grossMinor,paidMinor,refundedMinor,currency:m.currency,disputed,paymentState,
   sourceUpdatedAt:times.sort().at(-1)!,sourceSha256:await sha256Hex(JSON.stringify([seen.map(v=>v.value),stripeEvidence])),
   mappingSha256:await sha256Hex(JSON.stringify(m)),observedAt:new Date(now).toISOString()}};
 }};
}
