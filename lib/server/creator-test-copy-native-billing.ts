import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
const stable=creatorPostingCanonical;
import {nativeUsdMinor} from "./odoo-native-invoice-reader";
import {CREATOR_TEST_COPY_RECURRING_FIELDS,type CreatorRecurringRead} from "./creator-test-copy-subscription-reader";
import type {CreatorTestCopyInvoiceRead} from "./creator-test-copy-invoice-reader";
import {createCreatorTestCopyNativeOwnership} from "./creator-test-copy-native-ownership";
type Database=D1Database|D1DatabaseSession;
const UUID="6321c716-9d7d-4ff7-beaa-c5753b20bdae",CONTEXT={allowed_company_ids:[1] as [1],website_id:1 as const,active_test:false as const};
const ref=(v:unknown)=>Array.isArray(v)?v[0]:v;
function fail(code="CREATOR_COPY_NATIVE_CHANGED"):never{throw new CommerceError(code,409);}
/** Native unpaid billing source; never manufactures a provider event or grants access. */
export function createCreatorTestCopyNativeBilling(options:{db:Database;subscriptionRead:(r:CreatorRecurringRead)=>Promise<unknown>;invoiceRead:(r:CreatorTestCopyInvoiceRead)=>Promise<unknown>}){
 const ownership=createCreatorTestCopyNativeOwnership({db:options.db});
 async function history(accountUserId:string){
  if(!await ownership.hasBinding())return null;
  const approved=await ownership.capture(accountUserId);await approved.assertCurrent();
  const row=await options.db.prepare("SELECT a.payload_json AS payload,o.payload_json AS paired,o.available_at AS observedAt FROM audit_events a LEFT JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.topic='tngo.odoo.creator.copy-native-billing.inactive' WHERE a.organization_id='org_tngo' AND a.entity_type='creator_copy_native_billing' AND a.entity_id=? ORDER BY a.created_at DESC,a.id DESC LIMIT 1").bind(accountUserId).first<{payload:string;paired:string|null;observedAt:string}>();
  if(!row)return {authority:"odoo" as const,mode:"test" as const,sourceKind:"odoo_native_unpaid",records:[],hasMore:false};
  if(row.payload!==row.paired||!Number.isFinite(Date.parse(row.observedAt))||new Date(row.observedAt).toISOString()!==row.observedAt)fail("CREATOR_COPY_BILLING_RECEIPT_INVALID");const value=JSON.parse(row.payload);
  if(value.databaseUuid!==UUID||value.accountUserId!==accountUserId||value.sourceKind!=="odoo_native_unpaid"||value.ownershipReceiptSha256!==approved.receiptSha256||value.native?.accessGranted!==false||!Array.isArray(value.native.invoices))fail("CREATOR_COPY_BILLING_RECEIPT_INVALID");
  const records=[];for(const invoice of value.native.invoices){
   const invoiceId="native_copy_invoice_"+await sha256Hex(stable([UUID,accountUserId,invoice.nativeInvoiceId]));
   records.push({invoiceId,status:"observed" as const,native:{...invoice,reconciliation:"pending",refundedMinor:0,observedAt:row.observedAt}});
  }
  await approved.assertCurrent();return {authority:"odoo" as const,mode:"test" as const,sourceKind:"odoo_native_unpaid",records,hasMore:false};
 }
 return {history,async document(accountUserId:string,invoiceId:string):Promise<never>{
  const found=(await history(accountUserId))?.records.find(r=>r.invoiceId===invoiceId);
  if(!found)throw new CommerceError("CREATOR_INVOICE_NOT_FOUND",404);
  // The observed native fixture has no stored PDF; never generate one as a read side effect.
  throw new CommerceError("CREATOR_DOCUMENT_UNAVAILABLE",404);
 },async observe(accountUserId:string){
  const approved=await ownership.capture(accountUserId),reads:{kind:"subscription"|"invoice";request:CreatorRecurringRead|CreatorTestCopyInvoiceRead;value:unknown}[]=[];
  async function read(kind:"subscription"|"invoice",model:string,id:number,fields:readonly string[]){
   await approved.assertCurrent();const request={model,method:"read",args:{ids:[id],fields:[...fields],context:CONTEXT}} as CreatorRecurringRead;
   const value=await (kind==="subscription"?options.subscriptionRead(request):options.invoiceRead(request as CreatorTestCopyInvoiceRead));
   if(!Array.isArray(value)||value.length!==1||value[0]?.id!==id)fail();reads.push({kind,request,value:structuredClone(value)});return value[0] as Record<string,unknown>;
  }
  const sub=(model:keyof typeof CREATOR_TEST_COPY_RECURRING_FIELDS,id:number)=>read("subscription",model,id,CREATOR_TEST_COPY_RECURRING_FIELDS[model]);
  const order=await sub("sale.order",26),partner=await sub("res.partner",64),product=await sub("product.product",2886),currency=await sub("res.currency",1),plan=await sub("sale.subscription.plan",3),price=await sub("product.pricelist",5),website=await sub("website",1),sale=await sub("sale.order.line",26);
  if(ref(order.company_id)!==1||order.website_id!==false&&ref(order.website_id)!==1||ref(website.company_id)!==1||ref(order.partner_id)!==64||ref(order.currency_id)!==1||ref(order.plan_id)!==3||ref(order.pricelist_id)!==5
   ||order.client_order_ref!=="TNGO-QA-T10-20261009-NATIVE-ONLY"||order.is_subscription!==true||stable(order.order_line)!=="[26]"||order.payment_token_id!==false
   ||partner.active!==true||partner.company_id!==false&&ref(partner.company_id)!==1||ref(product.company_id)!==1||ref(product.product_tmpl_id)!==2886||product.active!==true||product.sale_ok!==true||product.type!=="service"||product.recurring_invoice!==true||stable(product.taxes_id)!=="[]"
   ||currency.active!==true||currency.name!=="USD"||currency.decimal_places!==2||nativeUsdMinor(currency.rounding)!==1||plan.active!==true||ref(plan.company_id)!==1||plan.billing_period_value!==1||plan.billing_period_unit!=="month"||plan.billing_first_day!==false
   ||price.active!==true||ref(price.company_id)!==1||ref(price.currency_id)!==1||ref(sale.order_id)!==26||ref(sale.product_id)!==2886||sale.product_uom_qty!==1||sale.recurring_invoice!==true||ref(sale.subscription_plan_id)!==3||stable(sale.tax_ids)!=="[]"
   ||[order.amount_total,order.amount_untaxed,sale.price_unit,sale.price_subtotal,sale.price_total].some(v=>nativeUsdMinor(v)!==10000)||nativeUsdMinor(order.amount_tax)!==0)fail();
  const links=await read("invoice","sale.order",26,["id","company_id","website_id","partner_id","currency_id","client_order_ref","invoice_ids","order_line"]);
  if(ref(links.company_id)!==1||ref(links.partner_id)!==64||stable(links.order_line)!=="[26]"||!Array.isArray(links.invoice_ids)||![10,14].every(id=>(links.invoice_ids as unknown[]).includes(id)))fail();
  const invoices=[];
  for(const [id,lineId] of [[10,27],[14,35]]){
   const invoice=await read("invoice","account.move",id,["id","company_id","website_id","partner_id","currency_id","move_type","state","payment_state","name","ref","invoice_line_ids","amount_total","amount_residual","amount_tax","write_date","reversed_entry_id","invoice_pdf_report_id","invoice_date"]);
   const line=await read("invoice","account.move.line",lineId,["id","move_id","company_id","partner_id","currency_id","product_id","quantity","price_unit","price_subtotal","price_total","display_type","tax_ids","write_date","sale_line_ids"]);
   if(ref(invoice.company_id)!==1||invoice.website_id!==false&&ref(invoice.website_id)!==1||ref(invoice.partner_id)!==64||ref(invoice.currency_id)!==1||invoice.move_type!=="out_invoice"||invoice.state!=="posted"||invoice.payment_state!=="not_paid"
    ||stable(invoice.invoice_line_ids)!==stable([lineId])||invoice.reversed_entry_id!==false||nativeUsdMinor(invoice.amount_total)!==10000||nativeUsdMinor(invoice.amount_residual)!==10000||nativeUsdMinor(invoice.amount_tax)!==0
    ||ref(line.move_id)!==id||ref(line.company_id)!==1||ref(line.partner_id)!==64||ref(line.currency_id)!==1||ref(line.product_id)!==2886||line.quantity!==1||line.display_type!=="product"||stable(line.tax_ids)!=="[]"||stable(line.sale_line_ids)!=="[26]"
    ||[line.price_unit,line.price_subtotal,line.price_total].some(v=>nativeUsdMinor(v)!==10000))fail();
   invoices.push({nativeInvoiceId:id,number:invoice.name,state:invoice.state,paymentState:invoice.payment_state,totalMinor:10000,residualMinor:10000,currency:"USD",storedPdfAvailable:invoice.invoice_pdf_report_id!==false,invoiceDate:invoice.invoice_date});
  }
  for(const item of reads){await approved.assertCurrent();const value=await (item.kind==="subscription"?options.subscriptionRead(item.request as CreatorRecurringRead):options.invoiceRead(item.request as CreatorTestCopyInvoiceRead));if(stable(value)!==stable(item.value))fail();}
  const native={nativeOrderId:26,nativeReference:order.client_order_ref,state:order.state,subscriptionState:order.subscription_state,startDate:order.start_date,endDate:order.end_date,nextInvoiceDate:order.next_invoice_date,invoices,disposition:"native_unpaid_observed",futureClosureVerified:false,accessGranted:false};
  const sourceSha256=await sha256Hex(stable(reads)),receiptId="creator_copy_native_billing_"+await sha256Hex(stable([UUID,accountUserId,approved.receiptSha256,sourceSha256]));
  const payload=stable({schemaVersion:1,sourceKind:"odoo_native_unpaid",databaseUuid:UUID,accountUserId,ownershipReceiptSha256:approved.receiptSha256,sourceSha256,native});
  const saved=()=>options.db.prepare("SELECT a.payload_json AS payload,o.payload_json AS paired FROM audit_events a LEFT JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.topic='tngo.odoo.creator.copy-native-billing.inactive' WHERE a.id=?").bind(receiptId).first<{payload:string;paired:string|null}>();
  await approved.assertCurrent();const prior=await saved();if(prior){if(prior.payload!==payload||prior.paired!==payload)fail("CREATOR_COPY_BILLING_RECEIPT_INVALID");return {receiptId,replayed:true,native};}
  await options.db.batch([approved.guardStatement,
   options.db.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo','native-copy-reader@tngo.internal','creator.copy.native_billing.observed','creator_copy_native_billing',?,?,?)").bind(receiptId,accountUserId,sourceSha256,payload),
   options.db.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_tngo','tngo.odoo.creator.copy-native-billing.inactive','creator_copy_native_billing',?,?,?)").bind(receiptId,accountUserId,payload,new Date().toISOString()),approved.guardStatement,
   options.db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json WHERE a.id=? AND a.payload_json=?) THEN 1 ELSE json_extract('native billing receipt missing','$') END").bind(receiptId,payload)]);
  await approved.assertCurrent();return {receiptId,replayed:false,native};
 }};
}
