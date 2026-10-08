import {sha256Hex} from "./crypto";
import {CommerceError} from "../domain/commerce-policy";
import {nativeUsdMinor as money} from "./odoo-native-invoice-reader";
import {nativeBookingSourceSha256} from "./instructor-bookings";
import type {NativeBookingObservation} from "./odoo-appointment-reader";
import type {BookingPaymentMapping,BookingPaymentObservation} from "../domain/booking-payments";
export type BookingPaymentNativeModel="website"|"res.partner"|"product.product"|"res.currency"|"calendar.booking"|"calendar.event"|"appointment.type"|"sale.order"|"sale.order.line"|"account.move"|"account.move.line"|"payment.transaction"|"payment.provider";
export type BookingPaymentNativeRequest={model:BookingPaymentNativeModel;method:"read"|"search_read";args:{ids?:number[];domain?:unknown[][];fields:string[];limit?:101;order?:"id asc";context:{allowed_company_ids:[1];website_id:1;active_test:false}}};
type Row=Record<string,unknown>;
function fail(code:string):never{throw new CommerceError(code,409);}
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ref=(v:unknown):number|null=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
function ids(v:unknown):number[]{if(!Array.isArray(v)||v.length>100||v.some(x=>!positive(x))||new Set(v).size!==v.length)fail("BOOKING_NATIVE_SET_UNVERIFIED");return v as number[];}
const row=(v:unknown):Row=>{if(!v||typeof v!=="object"||Array.isArray(v))fail("BOOKING_PROVIDER_UNAVAILABLE");return v as Row;};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function nativeTime(v:unknown,now:number,scheduled=false):string{
 if(typeof v!=="string"||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?$/.test(v))return fail("BOOKING_NATIVE_TIME_INVALID");
 const date=new Date(v.replace(" ","T")+"Z");
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,19)!==v.slice(0,19).replace(" ","T")||(!scheduled&&date.getTime()>now+300000))return fail("BOOKING_NATIVE_TIME_INVALID");
 return date.toISOString();
}
/** Native relationships were inspected on the installed Odoo20 tenant.
 * Booked/cancelled state alone proves no payment, refund or data tariff. */
export function createBookingPaymentReader(options:{
 read:(request:BookingPaymentNativeRequest)=>Promise<unknown>;
 mappings:{get(bookingId:string):Promise<BookingPaymentMapping|null>};
 bookings:{get(nativeEventId:number):Promise<NativeBookingObservation|null>};
 stripeRead:(path:string)=>Promise<unknown>;now?:()=>number;
}){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 return {async get(bookingId:string,source:NativeBookingObservation):Promise<{mapping:BookingPaymentMapping;observation:BookingPaymentObservation}>{
  if(!/^instructor_[a-f0-9]{64}$/.test(bookingId)||source.schemaVersion!==1||source.organizationId!=="org_tngo"||source.companyId!==1||source.websiteId!==1
   ||!positive(source.nativeEventId)||await nativeBookingSourceSha256(source)!==source.sourceSha256||source.payment!=="unverified")fail("BOOKING_PAYMENT_SOURCE_INVALID");
  const current=await options.bookings.get(source.nativeEventId);
  if(!current||current.sourceSha256!==source.sourceSha256)fail("BOOKING_PAYMENT_SOURCE_CHANGED");
  const candidate=await options.mappings.get(bookingId);if(!candidate)fail("BOOKING_PAYMENT_MAPPING_REQUIRED");
  const mapping=structuredClone(candidate);
  if(Object.keys(mapping).sort().join(" ")!=="accountUserId bookingId companyId currency currencyId instructorChannelId mode nativeBookingId nativeEventId organizationId productId revision schemaVersion stripeCustomerId websiteId"
   ||mapping.schemaVersion!==1||mapping.organizationId!=="org_tngo"||mapping.companyId!==1||mapping.websiteId!==1||mapping.mode!=="test"||mapping.bookingId!==bookingId
   ||mapping.nativeEventId!==source.nativeEventId||mapping.accountUserId!==source.customerAccountUserId||mapping.instructorChannelId!==source.instructorChannelId
   ||![mapping.nativeBookingId,mapping.productId,mapping.currencyId,mapping.revision].every(positive)||!/^[A-Z]{3}$/.test(mapping.currency)
   ||!/^cus_[A-Za-z0-9]{1,180}$/.test(mapping.stripeCustomerId))fail("BOOKING_PAYMENT_MAPPING_INVALID");
  const m={...mapping,partnerId:source.nativePartnerId};
  const now=(options.now??Date.now)(),seen:{request:BookingPaymentNativeRequest;value:Row[]}[]=[];
  async function query(model:BookingPaymentNativeModel,fields:string[],selection:number[]|unknown[][],search=false):Promise<Row[]> {
   const request:BookingPaymentNativeRequest={model,method:search?"search_read":"read",args:{fields,context:{allowed_company_ids:[1],website_id:1,active_test:false},
    ...(search?{domain:selection as unknown[][],limit:101 as const,order:"id asc" as const}:{ids:selection as number[]})}};
   const value=await options.read(request);
   if(!Array.isArray(value)||value.length>100||value.some(v=>!v||typeof v!=="object"||Array.isArray(v)||!positive(v.id))
    ||new Set(value.map(v=>v.id)).size!==value.length)fail("BOOKING_NATIVE_SET_UNVERIFIED");
   if(!search&&((value as Row[]).length!==selection.length||(value as Row[]).some(v=>!(selection as number[]).includes(Number(v.id)))))fail("BOOKING_NATIVE_RECORD_UNAVAILABLE");
   const rows=(value as Row[]).sort((a,b)=>Number(a.id)-Number(b.id));seen.push({request,value:structuredClone(rows)});return rows;
  }
  const one=async(model:BookingPaymentNativeModel,id:number,fields:string[])=>(await query(model,["id",...fields],[id]))[0];
  const search=async(model:BookingPaymentNativeModel,fields:string[],domain:unknown[][])=>query(model,["id",...fields],domain,true);
  const type=await one("appointment.type",source.nativeTypeId,["website_id","has_payment_step","product_id","product_currency_id","write_date"]);
  const booking=await one("calendar.booking",m.nativeBookingId,["appointment_type_id","partner_id","product_id","calendar_event_id","account_move_id","order_line_id","start","stop","write_date"]);
  if(ref(type.website_id)!==1||type.has_payment_step!==true||ref(type.product_id)!==m.productId||ref(type.product_currency_id)!==m.currencyId
   ||ref(booking.appointment_type_id)!==source.nativeTypeId||ref(booking.partner_id)!==source.nativePartnerId||ref(booking.product_id)!==m.productId
   ||ref(booking.calendar_event_id)!==source.nativeEventId||nativeTime(booking.start,now,true)!==source.startsAt||nativeTime(booking.stop,now,true)!==source.endsAt)
   fail("BOOKING_PAYMENT_NATIVE_LINK_CHANGED");
  const nativeOrderLineId=ref(booking.order_line_id),nativeInvoiceId=ref(booking.account_move_id);
  if(!nativeOrderLineId||!nativeInvoiceId)fail("BOOKING_PAYMENT_NATIVE_LINK_REQUIRED");
  const event=await one("calendar.event",source.nativeEventId,["appointment_type_id","appointment_booker_id","sale_order_line_ids","write_date"]);
  if(ref(event.appointment_type_id)!==source.nativeTypeId||ref(event.appointment_booker_id)!==source.nativePartnerId||!same(ids(event.sale_order_line_ids),[nativeOrderLineId]))fail("BOOKING_PAYMENT_NATIVE_LINK_CHANGED");
  const binding=await one("sale.order.line",nativeOrderLineId,["calendar_event_id","calendar_booking_ids","order_id"]);
  if(ref(binding.calendar_event_id)!==source.nativeEventId||!same(ids(binding.calendar_booking_ids),[m.nativeBookingId]))fail("BOOKING_PAYMENT_NATIVE_LINK_CHANGED");
  const nativeOrderId=ref(binding.order_id);if(!nativeOrderId)fail("BOOKING_PAYMENT_NATIVE_LINK_REQUIRED");
  const website=await one("website",1,["company_id"]);
  const partner=await one("res.partner",m.partnerId,["company_id","active"]);
  const product=await one("product.product",m.productId,["company_id"]);
  const currency=await one("res.currency",m.currencyId,["name","rounding","decimal_places"]);
  if(ref(website.company_id)!==1||partner.active!==true||(partner.company_id!==false&&ref(partner.company_id)!==1)
   ||(product.company_id!==false&&ref(product.company_id)!==1)||currency.name!==m.currency||currency.decimal_places!==2||money(currency.rounding)!==1)
   fail("BOOKING_NATIVE_SCOPE_CHANGED");
  const order=await one("sale.order",nativeOrderId,["company_id","website_id","partner_id","currency_id","client_order_ref","state","order_line","invoice_ids","amount_total","amount_tax","write_date"]);
  if(ref(order.company_id)!==1||ref(order.website_id)!==1||ref(order.partner_id)!==m.partnerId||ref(order.currency_id)!==m.currencyId
   ||!["draft","sent","sale","done","cancel"].includes(String(order.state)))fail("BOOKING_NATIVE_ORDER_SCOPE_CHANGED");
  const grossMinor=money(order.amount_total),taxMinor=money(order.amount_tax);
  if(grossMinor<=0||taxMinor>grossMinor)fail("BOOKING_NATIVE_ORDER_AMOUNT_INVALID");
  const lines=ids(order.order_line);if(!same(lines,[nativeOrderLineId]))fail("BOOKING_NATIVE_ORDER_LINES_UNVERIFIED");
  const line=await one("sale.order.line",lines[0],["order_id","company_id","product_id","product_uom_qty","price_total","price_subtotal","display_type"]);
  if(ref(line.order_id)!==nativeOrderId||ref(line.company_id)!==1||ref(line.product_id)!==m.productId||typeof line.product_uom_qty!=="number"||!Number.isFinite(line.product_uom_qty)||line.product_uom_qty<=0
   ||line.display_type!==false||money(line.price_total)!==grossMinor||money(line.price_subtotal)!==grossMinor-taxMinor)
   fail("BOOKING_NATIVE_ORDER_LINES_UNVERIFIED");
  const times=[nativeTime(order.write_date,now),nativeTime(booking.write_date,now),nativeTime(type.write_date,now),nativeTime(event.write_date,now)];
  const invoiceIds=ids(order.invoice_ids);
  const moveFields=["company_id","website_id","partner_id","currency_id","move_type","state","payment_state","amount_total","amount_tax","amount_residual","reversed_entry_id","invoice_line_ids","write_date"];
  const invoices=invoiceIds.length?await query("account.move",["id",...moveFields],invoiceIds):[];
  for(const invoice of invoices) {
   if(ref(invoice.company_id)!==1||ref(invoice.website_id)!==1||ref(invoice.partner_id)!==m.partnerId||ref(invoice.currency_id)!==m.currencyId
    ||!["out_invoice","out_refund"].includes(String(invoice.move_type))||!["draft","posted","cancel"].includes(String(invoice.state)))
    fail("BOOKING_NATIVE_INVOICE_SCOPE_CHANGED");
  }
  const original=invoices.filter(v=>v.move_type==="out_invoice"&&v.state!=="cancel");
  if(original.length!==1||original[0].id!==nativeInvoiceId)fail("BOOKING_NATIVE_INVOICE_AMBIGUOUS");
  const invoice=original[0]??null;
  let creditMinor=0;const nativeCreditNoteIds:number[]=[];
  if(invoice) {
   if(money(invoice.amount_total)!==grossMinor||money(invoice.amount_tax)!==taxMinor||money(invoice.amount_residual)>grossMinor||invoice.reversed_entry_id!==false)
    fail("BOOKING_NATIVE_INVOICE_AMOUNT_CHANGED");
   const invoiceLines=ids(invoice.invoice_line_ids);if(invoiceLines.length!==1)fail("BOOKING_NATIVE_INVOICE_LINES_UNVERIFIED");
   const invoiceLine=await one("account.move.line",invoiceLines[0],["move_id","company_id","partner_id","currency_id","product_id","quantity","price_total","price_subtotal","display_type","sale_line_ids"]);
   if(ref(invoiceLine.move_id)!==invoice.id||ref(invoiceLine.company_id)!==1||ref(invoiceLine.partner_id)!==m.partnerId||ref(invoiceLine.currency_id)!==m.currencyId
    ||ref(invoiceLine.product_id)!==m.productId||invoiceLine.quantity!==line.product_uom_qty||invoiceLine.display_type!=="product"||!same(ids(invoiceLine.sale_line_ids),lines)
    ||money(invoiceLine.price_total)!==grossMinor||money(invoiceLine.price_subtotal)!==grossMinor-taxMinor)fail("BOOKING_NATIVE_INVOICE_LINES_UNVERIFIED");
   times.push(nativeTime(invoice.write_date,now));
   const credits=await search("account.move",moveFields,[["company_id","=",1],["partner_id","=",m.partnerId],["reversed_entry_id","=",invoice.id]]);
   for(const credit of credits) {
    if(ref(credit.company_id)!==1||ref(credit.website_id)!==1||ref(credit.partner_id)!==m.partnerId||ref(credit.currency_id)!==m.currencyId
     ||credit.move_type!=="out_refund"||ref(credit.reversed_entry_id)!==invoice.id||!["draft","posted","cancel"].includes(String(credit.state)))
     fail("BOOKING_NATIVE_CREDIT_SCOPE_CHANGED");
    times.push(nativeTime(credit.write_date,now));
    if(credit.state==="posted") {
     if(credit.payment_state!=="paid"||money(credit.amount_residual)!==0)fail("BOOKING_NATIVE_REFUND_PENDING");
     creditMinor+=money(credit.amount_total);nativeCreditNoteIds.push(Number(credit.id));
    }
   }
  }
  if(creditMinor>grossMinor)fail("BOOKING_NATIVE_REFUND_EXCEEDS_GROSS");
  const txFields=["company_id","partner_id","currency_id","sale_order_ids","state","amount","provider_id","provider_reference","reference","operation","source_transaction_id","write_date"];
  const transactions=await search("payment.transaction",txFields,[["company_id","=",1],["partner_id","=",m.partnerId],["sale_order_ids","in",[nativeOrderId]]]);
  const payments:Row[]=[];
  for(const tx of transactions) {
   if(ref(tx.company_id)!==1||ref(tx.partner_id)!==m.partnerId||ref(tx.currency_id)!==m.currencyId||!same(ids(tx.sale_order_ids),[nativeOrderId])
    ||!["draft","pending","authorized","done","cancel","error"].includes(String(tx.state)))fail("BOOKING_NATIVE_PAYMENT_SCOPE_CHANGED");
   if(["online_redirect","online_direct"].includes(String(tx.operation))&&!["cancel","error"].includes(String(tx.state)))payments.push(tx);
  }
  if(payments.length>1)fail("BOOKING_NATIVE_PAYMENT_AMBIGUOUS");
  const payment=payments[0]??null;let paidMinor=0,refundedMinor=0,disputed=false;
  const stripeEvidence:Row[]=[];
  if(payment) {
   if(money(payment.amount)!==grossMinor||payment.source_transaction_id!==false)fail("BOOKING_NATIVE_PAYMENT_AMOUNT_CHANGED");
   // Current Odoo20 exposes active, not the legacy state field. Test-mode proof comes from Stripe livemode=false below.
   const provider=await one("payment.provider",ref(payment.provider_id)??0,["company_id","active","code"]);
   if(ref(provider.company_id)!==1||provider.active!==true||provider.code!=="stripe")fail("BOOKING_NATIVE_TEST_PROVIDER_REQUIRED");
   times.push(nativeTime(payment.write_date,now));
   if(payment.state==="done") {
    if(typeof payment.provider_reference!=="string"||!/^pi_[A-Za-z0-9]{1,180}$/.test(payment.provider_reference))fail("BOOKING_PAYMENT_PROOF_REQUIRED");
    const intent=row(await options.stripeRead("/v1/payment_intents/"+payment.provider_reference));
    if(intent.id!==payment.provider_reference||intent.object!=="payment_intent"||intent.livemode!==false||intent.customer!==m.stripeCustomerId
     ||typeof payment.reference!=="string"||!payment.reference||intent.description!==payment.reference||intent.currency!==m.currency.toLowerCase()||intent.amount!==grossMinor||intent.amount_received!==grossMinor||intent.status!=="succeeded"
     ||typeof intent.latest_charge!=="string"||!/^ch_[A-Za-z0-9]{1,180}$/.test(intent.latest_charge))fail("BOOKING_STRIPE_PAYMENT_UNVERIFIED");
    const charge=row(await options.stripeRead("/v1/charges/"+intent.latest_charge));
    if(charge.id!==intent.latest_charge||charge.object!=="charge"||charge.livemode!==false||charge.customer!==m.stripeCustomerId||charge.payment_intent!==intent.id
     ||charge.currency!==m.currency.toLowerCase()||charge.amount!==grossMinor||charge.paid!==true||charge.captured!==true||charge.status!=="succeeded"
     ||!Number.isSafeInteger(charge.amount_refunded)||Number(charge.amount_refunded)<0||Number(charge.amount_refunded)>grossMinor||typeof charge.disputed!=="boolean")
     fail("BOOKING_STRIPE_PAYMENT_UNVERIFIED");
    const projectIntent=(v:Row)=>({id:v.id,object:v.object,livemode:v.livemode,customer:v.customer,currency:v.currency,amount:v.amount,amount_received:v.amount_received,status:v.status,latest_charge:v.latest_charge,description:v.description});
    const projectCharge=(v:Row)=>({id:v.id,object:v.object,livemode:v.livemode,customer:v.customer,payment_intent:v.payment_intent,currency:v.currency,amount:v.amount,paid:v.paid,captured:v.captured,status:v.status,amount_refunded:v.amount_refunded,disputed:v.disputed});
    stripeEvidence.push(projectIntent(intent),projectCharge(charge));
    const stripeRefunds:{path:string;value:Row}[]=[],refundReferences=new Set<string>();
    const projectRefund=(v:Row)=>({id:v.id,object:v.object,payment_intent:v.payment_intent,charge:v.charge,amount:v.amount,currency:v.currency,status:v.status});
    const refunds=await search("payment.transaction",txFields,[["company_id","=",1],["partner_id","=",m.partnerId],["source_transaction_id","=",payment.id],["operation","=","refund"]]);
    for(const refund of refunds) {
     if(ref(refund.company_id)!==1||ref(refund.partner_id)!==m.partnerId||ref(refund.currency_id)!==m.currencyId
      ||ref(refund.source_transaction_id)!==payment.id||ref(refund.provider_id)!==provider.id||refund.operation!=="refund"
      ||!["draft","pending","authorized","done","cancel","error"].includes(String(refund.state)))fail("BOOKING_NATIVE_REFUND_UNVERIFIED");
     // Odoo child refunds may leave sale_order_ids empty (copy=False); their
     // verified source transaction supplies the order. Explicit conflicting links never do.
     const refundOrders=ids(refund.sale_order_ids);
     if(refundOrders.length!==0&&!same(refundOrders,[nativeOrderId]))fail("BOOKING_NATIVE_REFUND_UNVERIFIED");
     times.push(nativeTime(refund.write_date,now));
     if(refund.state==="done"){
      // Native Odoo refund transactions are negative; Stripe and credit-note totals are positive.
      const amount=String(refund.amount);
      if(!/^-(?:0|[1-9]\d{0,14})(?:\.\d{1,2})?$/.test(amount))fail("BOOKING_NATIVE_REFUND_UNVERIFIED");
      const refunded=money(amount.slice(1));
      if(refunded===0)fail("BOOKING_NATIVE_REFUND_UNVERIFIED");
      if(typeof refund.provider_reference!=="string"||!/^re_[A-Za-z0-9]{1,180}$/.test(refund.provider_reference)||refundReferences.has(refund.provider_reference))
       fail("BOOKING_NATIVE_REFUND_UNVERIFIED");
      refundReferences.add(refund.provider_reference);
      const path="/v1/refunds/"+refund.provider_reference,proof=row(await options.stripeRead(path));
      // Stripe Refund has no livemode field; its exact verified test PaymentIntent/Charge supplies mode.
      if(proof.id!==refund.provider_reference||proof.object!=="refund"||proof.payment_intent!==intent.id||proof.charge!==charge.id
       ||proof.amount!==refunded||proof.currency!==m.currency.toLowerCase()||proof.status!=="succeeded")fail("BOOKING_STRIPE_REFUND_UNVERIFIED");
      stripeRefunds.push({path,value:projectRefund(proof)});
      refundedMinor+=refunded;
     }
    }
    if(refundedMinor!==charge.amount_refunded||refundedMinor!==creditMinor||refundedMinor>grossMinor)fail("BOOKING_REFUND_RECONCILIATION_REQUIRED");
    if(!invoice||invoice.state!=="posted"||!["paid","reversed"].includes(String(invoice.payment_state))||money(invoice.amount_residual)!==0
     ||(!["sale","done"].includes(String(order.state))&&!(order.state==="cancel"&&refundedMinor===grossMinor)))fail("BOOKING_NATIVE_PAYMENT_INVOICE_PENDING");
    paidMinor=grossMinor;disputed=charge.disputed as boolean;
    for(const refund of stripeRefunds){
     if(!same(projectRefund(row(await options.stripeRead(refund.path))),refund.value))fail("BOOKING_PAYMENT_CHANGED");
     stripeEvidence.push(refund.value);
    }
    // Verify provider observations again; never persist a PaymentIntent client secret or raw provider response.
    if(!same(projectIntent(row(await options.stripeRead("/v1/payment_intents/"+intent.id))),stripeEvidence[0])
     ||!same(projectCharge(row(await options.stripeRead("/v1/charges/"+charge.id))),stripeEvidence[1]))fail("BOOKING_PAYMENT_CHANGED");
   }
  }
  if(paidMinor===0&&creditMinor!==0)fail("BOOKING_REFUND_RECONCILIATION_REQUIRED");
  for(const read of seen) {
   const value=await options.read(read.request);
   if(!Array.isArray(value)||!same([...value].sort((a,b)=>Number(a.id)-Number(b.id)),read.value))fail("BOOKING_NATIVE_SOURCE_CHANGED");
  }
  const freshBooking=await options.bookings.get(source.nativeEventId);
  if(!freshBooking||freshBooking.sourceSha256!==source.sourceSha256||!same(await options.mappings.get(bookingId),mapping))fail("BOOKING_PAYMENT_SOURCE_CHANGED");
  const paymentState=disputed?"disputed":paidMinor===0?"pending":refundedMinor===grossMinor?"refunded":refundedMinor>0?"partially_refunded":"paid";
  return {mapping,observation:{nativeBookingId:m.nativeBookingId,nativeEventId:source.nativeEventId,nativeOrderId,nativeOrderLineId,nativeInvoiceId,
   nativePaymentId:payment?Number(payment.id):null,nativeCreditNoteIds:nativeCreditNoteIds.sort((a,b)=>a-b),grossMinor,paidMinor,refundedMinor,currency:m.currency,disputed,paymentState,
   sourceUpdatedAt:times.sort().at(-1)!,sourceSha256:await sha256Hex(JSON.stringify([seen.map(v=>v.value),stripeEvidence])),
   mappingSha256:await sha256Hex(JSON.stringify(mapping)),observedAt:new Date(now).toISOString()}};
 }};
}
