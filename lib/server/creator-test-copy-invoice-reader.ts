import {nativeUsdMinor} from "./odoo-native-invoice-reader";
import { sha256Hex } from "./crypto";
import type {CreatorRecurringMapping} from "./creator-native-subscription-reader";
import { CommerceError } from "../domain/commerce-policy";
import { creatorInvoiceSourceHash, type CreatorInvoiceSource } from "./odoo-creator-invoice-source";
export type CreatorInvoiceMapping={
 schemaVersion:1;organizationId:"org_tngo";companyId:1;websiteId:1;mode:"test";currency:"USD";
 invoiceId:string;accountUserId:string;subscriptionId:string;nativeInvoiceId:number;partnerId:number;productId:number;
 currencyId:number;revision:number;creditNoteIds:number[];
};
export type CreatorTestCopyInvoiceRead={model:"sale.order"|"sale.order.line"|"website"|"account.move"|"account.move.line"|"res.partner"|"product.product"|"res.currency";
 method:"read";args:{ids:number[];fields:string[];context:{allowed_company_ids:[1];website_id:1;active_test:false}}};
export type NativeInvoiceObservation={
 nativeInvoiceId:number;number:string|null;state:"draft"|"posted"|"cancel";paymentState:string;
 totalMinor:number;residualMinor:number;refundedMinor:number;currency:"USD";sourceUpdatedAt:string;
 sourceSha256:string;mappingSha256:string;observedAt:string;reconciliation:"matched"|"pending"|"held";
};
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ref=(v:unknown):number|null=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
const nativeTime=(v:unknown)=>{
 if(typeof v!=="string"||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?$/.test(v))throw new CommerceError("NATIVE_INVOICE_TIME_INVALID",503);
 const time=new Date(v.replace(" ","T")+"Z");
 if(!Number.isFinite(time.getTime())||time.toISOString().slice(0,19)!==v.slice(0,19).replace(" ","T"))
  throw new CommerceError("NATIVE_INVOICE_TIME_INVALID",503);
 return time.toISOString();
};
const MOVE_FIELDS=["id","company_id","website_id","partner_id","currency_id","move_type","state","payment_state","name","ref",
 "invoice_line_ids","amount_total","amount_residual","amount_tax","write_date","reversed_entry_id"];
const LINE_FIELDS=["id","move_id","company_id","partner_id","currency_id","product_id","quantity","price_unit","price_subtotal","price_total","display_type","tax_ids","write_date","sale_line_ids"];
/** Copy-specific ownership uses current reviewed app mapping and real sale-line/order links.
 * Native-only references are never relabeled as app receipts.
 * Trusted fixed read transport and exact server-owned mapping only; never arbitrary browser RPC. */
export function createCreatorTestCopyInvoiceReader(options:{
 read:(request:CreatorTestCopyInvoiceRead)=>Promise<unknown>;
 mappings:{get(invoiceId:string):Promise<CreatorInvoiceMapping|null>};ownership:{get(subscriptionId:string):Promise<CreatorRecurringMapping|null>};now?:()=>number;
}){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 return {async get(source:CreatorInvoiceSource):Promise<NativeInvoiceObservation|null>{
  if(await creatorInvoiceSourceHash(source)!==source.sourceSha256||source.schemaVersion!==1||source.organizationId!=="org_tngo"
   ||source.companyId!==1||source.websiteId!==1||source.mode!=="test"||source.currency!=="USD"||source.totalMinor!==10000)
   throw new CommerceError("CREATOR_SOURCE_INVALID",503);
  const candidate=await options.mappings.get(source.invoiceId);if(!candidate)return null;
  const m=candidate;
  if(Object.keys(m).sort().join(" ")!=="accountUserId companyId creditNoteIds currency currencyId invoiceId mode nativeInvoiceId organizationId partnerId productId revision schemaVersion subscriptionId websiteId"
   ||m.schemaVersion!==1||m.organizationId!=="org_tngo"||m.companyId!==1||m.websiteId!==1||m.mode!=="test"||m.currency!=="USD"
   ||m.invoiceId!==source.invoiceId||m.accountUserId!==source.accountUserId||m.subscriptionId!==source.subscriptionId
   ||![m.nativeInvoiceId,m.partnerId,m.productId,m.currencyId,m.revision].every(positive)
   ||!Array.isArray(m.creditNoteIds)||m.creditNoteIds.length>64||m.creditNoteIds.some(id=>!positive(id)||id===m.nativeInvoiceId)
   ||new Set(m.creditNoteIds).size!==m.creditNoteIds.length)throw new CommerceError("NATIVE_INVOICE_MAPPING_INVALID",503);
  const ownership=await options.ownership.get(source.subscriptionId);
  if(!ownership||ownership.nativeOrderId!==26||ownership.partnerId!==62||ownership.planId!==3||ownership.pricelistId!==5
   ||ownership.accountUserId!==source.accountUserId||ownership.subscriptionId!==source.subscriptionId||ownership.partnerId!==m.partnerId
   ||ownership.productId!==m.productId||ownership.currencyId!==m.currencyId||![10,14].includes(m.nativeInvoiceId)||m.creditNoteIds.length)
   throw new CommerceError("NATIVE_INVOICE_MAPPING_INVALID",503);
  const reads:{request:CreatorTestCopyInvoiceRead;value:unknown}[]=[];
  async function read(model:CreatorTestCopyInvoiceRead["model"],id:number,fields:string[]){
   const request:CreatorTestCopyInvoiceRead={model,method:"read",args:{ids:[id],fields,context:{allowed_company_ids:[1],website_id:1,active_test:false}}};
   const value=await options.read(request);
   if(!Array.isArray(value)||value.length!==1||!value[0]||typeof value[0]!=="object"||value[0].id!==id)
    throw new CommerceError("NATIVE_INVOICE_UNAVAILABLE",503);
   reads.push({request,value:structuredClone(value)});
   return value[0] as Record<string,unknown>;
  }
  const website=await read("website",1,["id","company_id"]);
  const partner=await read("res.partner",m.partnerId,["id","company_id"]);
  const product=await read("product.product",m.productId,["id","company_id","product_tmpl_id"]);
  const currency=await read("res.currency",m.currencyId,["id","name","rounding","decimal_places"]);
  if(ref(website.company_id)!==1||(partner.company_id!==false&&ref(partner.company_id)!==1)
   ||(product.company_id!==false&&ref(product.company_id)!==1)||ref(product.product_tmpl_id)!==2886||currency.name!=="USD"||currency.decimal_places!==2
   ||nativeUsdMinor(currency.rounding)!==1)throw new CommerceError("NATIVE_INVOICE_SCOPE_CHANGED",409);
  const order=await read("sale.order",26,["id","company_id","website_id","partner_id","currency_id","client_order_ref","invoice_ids","order_line"]);
  if(ref(order.company_id)!==1||(order.website_id!==false&&ref(order.website_id)!==1)||ref(order.partner_id)!==62||ref(order.currency_id)!==m.currencyId
   ||order.client_order_ref!=="TNGO-QA-T10-20261008-UI01-NATIVE-ONLY"||!Array.isArray(order.invoice_ids)||!order.invoice_ids.includes(m.nativeInvoiceId)
   ||!Array.isArray(order.order_line))throw new CommerceError("NATIVE_INVOICE_SCOPE_CHANGED",409);
  const orderLines=order.order_line as number[];
  async function move(id:number,credit:boolean){
   const v=await read("account.move",id,MOVE_FIELDS);
   if(ref(v.company_id)!==1||(v.website_id!==false&&ref(v.website_id)!==1)||ref(v.partner_id)!==m.partnerId||ref(v.currency_id)!==m.currencyId
    ||v.move_type!==(credit?"out_refund":"out_invoice")
    ||(credit?ref(v.reversed_entry_id)!==m.nativeInvoiceId:v.reversed_entry_id!==false)
    ||!["draft","posted","cancel"].includes(String(v.state))
    ||!["not_paid","in_payment","paid","partial","reversed","blocked","invoicing_legacy"].includes(String(v.payment_state)))
    throw new CommerceError("NATIVE_INVOICE_SCOPE_CHANGED",409);
   const ids=v.invoice_line_ids;
   if(!Array.isArray(ids)||ids.length!==1||!positive(ids[0]))throw new CommerceError("NATIVE_INVOICE_LINES_UNVERIFIED",409);
   const line=await read("account.move.line",ids[0],LINE_FIELDS);
   if(!Array.isArray(line.sale_line_ids)||line.sale_line_ids.length!==1||!positive(line.sale_line_ids[0])||!orderLines.includes(line.sale_line_ids[0]))throw new CommerceError("NATIVE_INVOICE_SCOPE_CHANGED",409);
   const sale=await read("sale.order.line",line.sale_line_ids[0],["id","order_id","product_id"]);
   if(ref(sale.order_id)!==26||ref(sale.product_id)!==m.productId)throw new CommerceError("NATIVE_INVOICE_SCOPE_CHANGED",409);
   const total=nativeUsdMinor(v.amount_total),residual=nativeUsdMinor(v.amount_residual);
   if(total<=0||total>10000||residual>total||ref(line.move_id)!==id||ref(line.company_id)!==1||ref(line.partner_id)!==m.partnerId
    ||ref(line.currency_id)!==m.currencyId||ref(line.product_id)!==m.productId||line.quantity!==1
    ||line.display_type!=="product"||!Array.isArray(line.tax_ids)||line.tax_ids.length!==0||nativeUsdMinor(v.amount_tax)!==0
    ||nativeUsdMinor(line.price_unit)!==total||nativeUsdMinor(line.price_subtotal)!==total||nativeUsdMinor(line.price_total)!==total
    ||(v.payment_state==="paid"&&residual!==0))throw new CommerceError("NATIVE_INVOICE_AMOUNTS_UNVERIFIED",409);
   const updated=nativeTime(v.write_date);
   if(Date.parse(updated)>(options.now??Date.now)()+300000)throw new CommerceError("NATIVE_INVOICE_TIME_INVALID",503);
   return {id,state:v.state as "draft"|"posted"|"cancel",paymentState:String(v.payment_state),total,residual,updated,
    number:typeof v.name==="string"&&v.name!=="/"&&v.name.length<=200?v.name:null};
  }
  const invoice=await move(m.nativeInvoiceId,false);
  if(invoice.total!==source.totalMinor)throw new CommerceError("NATIVE_INVOICE_AMOUNTS_UNVERIFIED",409);
  const credits=[];
  for(const id of [...m.creditNoteIds].sort((a,b)=>a-b))credits.push(await move(id,true));
  const refunded=credits.filter(v=>v.state==="posted").reduce((sum,v)=>sum+v.total,0);
  if(refunded>source.totalMinor)throw new CommerceError("NATIVE_INVOICE_REFUND_INVALID",409);
  // Each JSON2 read is a transaction. Double-read detects observed changes; it is not an atomic native reservation/write.
  for(const {request,value} of reads)if(JSON.stringify(await options.read(request))!==JSON.stringify(value))
   throw new CommerceError("NATIVE_INVOICE_SOURCE_CHANGED",409);
  if(JSON.stringify(await options.mappings.get(source.invoiceId))!==JSON.stringify(m))throw new CommerceError("NATIVE_INVOICE_MAPPING_CHANGED",409);
  if(JSON.stringify(await options.ownership.get(source.subscriptionId))!==JSON.stringify(ownership))throw new CommerceError("NATIVE_INVOICE_MAPPING_CHANGED",409);
  const sourceUpdatedAt=[invoice.updated,...credits.map(v=>v.updated)].sort().at(-1)!;
  const matched=!source.disputed&&source.paidMinor===10000&&invoice.state==="posted"&&(invoice.paymentState==="paid"||source.refundedMinor===10000&&invoice.paymentState==="reversed")
   &&invoice.residual===0&&refunded===source.refundedMinor&&credits.every(v=>v.state==="posted"&&v.paymentState==="paid"&&v.residual===0);
  return {nativeInvoiceId:m.nativeInvoiceId,number:invoice.number,state:invoice.state,paymentState:invoice.paymentState,
   totalMinor:invoice.total,residualMinor:invoice.residual,refundedMinor:refunded,currency:"USD",sourceUpdatedAt,
   mappingSha256:await sha256Hex(JSON.stringify(m)),sourceSha256:await sha256Hex(JSON.stringify(reads.map(v=>v.value))),
   observedAt:new Date((options.now??Date.now)()).toISOString(),reconciliation:source.disputed?"held":matched?"matched":"pending"};
 }};
}
