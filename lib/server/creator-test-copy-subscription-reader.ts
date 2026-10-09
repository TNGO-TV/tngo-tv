import {CommerceError} from "../domain/commerce-policy";
import {creatorPostingCanonical} from "./creator-native-posting";
import {sha256Hex} from "./crypto";
import {nativeUsdMinor} from "./odoo-native-invoice-reader";
import {creatorRecurringSourceHash,type CreatorRecurringSource} from "./creator-native-subscription-source";
export type CreatorRecurringMapping={schemaVersion:1;organizationId:"org_tngo";companyId:1;websiteId:1;mode:"test";subscriptionId:string;accountUserId:string;
 nativeOrderId:number;partnerId:number;productId:number;currencyId:number;pricelistId:number;planId:number;revision:number};
export const CREATOR_TEST_COPY_RECURRING_FIELDS={
 "sale.order":["id","company_id","website_id","partner_id","currency_id","pricelist_id","plan_id","is_subscription","subscription_state","state","client_order_ref","order_line","amount_untaxed","amount_tax","amount_total","payment_token_id","start_date","end_date","next_invoice_date"],
 "sale.order.line":["id","order_id","product_id","product_uom_qty","price_unit","price_subtotal","price_total","tax_ids","recurring_invoice","subscription_plan_id"],
 "sale.subscription.plan":["id","active","company_id","billing_period_value","billing_period_unit","billing_first_day","auto_close_limit","user_closable_options","invoice_mail_template_id"],
 "res.partner":["id","active","company_id"],
 "product.product":["id","active","company_id","sale_ok","type","recurring_invoice","taxes_id","product_tmpl_id"],
 "product.pricelist":["id","active","company_id","currency_id"],
 "res.currency":["id","active","name","decimal_places","rounding"],
 "website":["id","company_id"],
} as const;
type Model=keyof typeof CREATOR_TEST_COPY_RECURRING_FIELDS;
export type CreatorRecurringRead={model:Model;method:"read";args:{ids:number[];fields:readonly string[];context:{allowed_company_ids:[1];website_id:1;active_test:false}}};
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ref=(v:unknown)=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
const date=(v:unknown)=>v===false||typeof v==="string"&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
function fail(code="CREATOR_RECURRING_NATIVE_CHANGED",status=409):never{throw new CommerceError(code,status);}
/** Replacement-copy observation: ownership comes from the service's current owner-reviewed
 * immutable app mapping, NOT the native-only reference or an unavailable custom field.
 * Exact native identities/template and all original scope/price/policy checks remain.
 * Closed read-only native observation. No inferred publication/learning access,
 * auto-billing, guessed plan policy, or recurring-order creation. */
export function createCreatorTestCopySubscriptionReader(options:{read:(r:CreatorRecurringRead)=>Promise<unknown>;mappings:{get(id:string):Promise<CreatorRecurringMapping|null>}}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 return {async get(source:CreatorRecurringSource){
  const {sourceSha256,...body}=source;
  if(sourceSha256!==await creatorRecurringSourceHash(body)||source.organizationId!=="org_tngo"||source.companyId!==1||source.websiteId!==1||source.mode!=="test"
   ||source.currency!=="USD"||source.priceMinor!==10000||source.interval!=="month")fail("CREATOR_RECURRING_SOURCE_INVALID",503);
  const loaded=await options.mappings.get(source.subscriptionId);if(!loaded)return null;
  const m=structuredClone(loaded);
  if(Object.keys(m).sort().join(" ")!=="accountUserId companyId currencyId mode nativeOrderId organizationId partnerId planId pricelistId productId revision schemaVersion subscriptionId websiteId"
   ||m.schemaVersion!==1||m.organizationId!=="org_tngo"||m.companyId!==1||m.websiteId!==1||m.mode!=="test"
   ||m.subscriptionId!==source.subscriptionId||m.accountUserId!==source.accountUserId
   ||![m.nativeOrderId,m.partnerId,m.productId,m.currencyId,m.pricelistId,m.planId,m.revision].every(positive)
   ||m.nativeOrderId!==26||m.partnerId!==62||m.planId!==3||m.pricelistId!==5)fail("CREATOR_RECURRING_MAPPING_INVALID",503);
  const reads:{request:CreatorRecurringRead;value:unknown}[]=[];
  async function read(model:Model,id:number){
   const request:CreatorRecurringRead={model,method:"read",args:{ids:[id],fields:CREATOR_TEST_COPY_RECURRING_FIELDS[model],context:{allowed_company_ids:[1],website_id:1,active_test:false}}};
   const value=await options.read(request);
   if(!Array.isArray(value)||value.length!==1||!value[0]||typeof value[0]!=="object"||value[0].id!==id
    ||Object.keys(value[0]).sort().join(" ")!==[...CREATOR_TEST_COPY_RECURRING_FIELDS[model]].sort().join(" "))fail("CREATOR_RECURRING_NATIVE_UNAVAILABLE",503);
   reads.push({request,value:structuredClone(value)});return value[0] as Record<string,unknown>;
  }
  const order=await read("sale.order",m.nativeOrderId),website=await read("website",1),partner=await read("res.partner",m.partnerId),
   product=await read("product.product",m.productId),currency=await read("res.currency",m.currencyId),pricelist=await read("product.pricelist",m.pricelistId),plan=await read("sale.subscription.plan",m.planId);
  if(ref(order.company_id)!==1||(order.website_id!==false&&ref(order.website_id)!==1)||ref(website.company_id)!==1||ref(order.partner_id)!==m.partnerId||ref(order.currency_id)!==m.currencyId
   ||ref(order.pricelist_id)!==m.pricelistId||ref(order.plan_id)!==m.planId||order.is_subscription!==true||order.client_order_ref!=="TNGO-QA-T10-20261008-UI01-NATIVE-ONLY"
   ||(partner.company_id!==false&&ref(partner.company_id)!==1)||partner.active!==true
   ||ref(product.company_id)!==1||ref(product.product_tmpl_id)!==2886||product.active!==true||product.sale_ok!==true||product.type!=="service"||product.recurring_invoice!==true||!same(product.taxes_id,[])
   ||currency.active!==true||currency.name!=="USD"||currency.decimal_places!==2||nativeUsdMinor(currency.rounding)!==1
   ||pricelist.active!==true||ref(pricelist.company_id)!==1||ref(pricelist.currency_id)!==m.currencyId||plan.active!==true||ref(plan.company_id)!==1
   ||plan.billing_period_unit!=="month"||plan.billing_period_value!==1||plan.billing_first_day!==false)fail();
  if(!Array.isArray(order.order_line)||order.order_line.length!==1||!positive(order.order_line[0]))fail();
  const line=await read("sale.order.line",order.order_line[0]);
  if(ref(line.order_id)!==m.nativeOrderId||ref(line.product_id)!==m.productId||line.product_uom_qty!==1||line.recurring_invoice!==true||ref(line.subscription_plan_id)!==m.planId
   ||!same(line.tax_ids,[])||[order.amount_untaxed,order.amount_total,line.price_unit,line.price_subtotal,line.price_total].some(v=>nativeUsdMinor(v)!==10000)
   ||nativeUsdMinor(order.amount_tax)!==0||order.payment_token_id!==false)fail();
  if(!["draft","sent","sale","cancel"].includes(String(order.state))||!["1_draft","2_renewal","3_progress","4_paused","5_renewed","6_churn","7_upsell"].includes(String(order.subscription_state))
   ||![order.start_date,order.end_date,order.next_invoice_date].every(date)||!Number.isSafeInteger(plan.auto_close_limit)||Number(plan.auto_close_limit)<0
   ||!["at_date","end_of_period"].includes(String(plan.user_closable_options))||plan.invoice_mail_template_id!==false&&!positive(ref(plan.invoice_mail_template_id)))fail();
  for(const item of reads)if(!same(await options.read(item.request),item.value))fail();
  if(!same(await options.mappings.get(source.subscriptionId),m))fail("CREATOR_RECURRING_MAPPING_CHANGED");
  return {nativeOrderId:m.nativeOrderId,nativeState:String(order.state),nativeSubscriptionState:String(order.subscription_state),currency:"USD" as const,priceMinor:10000 as const,interval:"month" as const,
   startDate:order.start_date as string|false,endDate:order.end_date as string|false,nextInvoiceDate:order.next_invoice_date as string|false,
   planPolicy:{autoCloseDays:Number(plan.auto_close_limit),userCloseTiming:String(plan.user_closable_options),invoiceMailTemplateId:ref(plan.invoice_mail_template_id)},
   sourceSha256,mappingSha256:await sha256Hex(creatorPostingCanonical(m)),nativeEvidenceSha256:await sha256Hex(creatorPostingCanonical(reads)),observedAt:new Date().toISOString(),
   disposition:order.state==="draft"&&order.subscription_state==="1_draft"?"draft_only" as const:"requires_lifecycle_reconciliation" as const};
 }};
}
