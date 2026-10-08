import { CommerceError, assertMinorUnits } from "../domain/commerce-policy";
import { MAX_MERCHANDISE_INVOICE_BYTES, type MerchandiseLine, type NativeMerchandiseQuote, type NativeMerchandiseCheckout, type NativeMerchandiseSettlement } from "../domain/merchandise";
type Row=Record<string,unknown>;
type Customer={accountUserId:string;companyId:1;websiteId:1;partnerId:number;shippingPartnerId:number;pricelistId:number;currency:"USD"};
export type OdooMerchandiseTransport={
 rpc(model:string,method:"read"|"search_read"|"create",args:Record<string,unknown>):Promise<unknown>;
 customer(accountUserId:string):Promise<Customer|null>;
 /** A configured native website/test-provider bridge, never an arbitrary customer URL. */
 testProviderId?:number;
 createTestCheckout?: (input:{nativeOrderId:number;partnerId:number;reference:string;totalMinor:number;currency:"USD";mode:"test"})=>Promise<{transactionId:number;url:string;expiresAt:string}>;
 checkoutOrigins:readonly string[];
};
function fail(code:string):never{throw new CommerceError(code,409);}
const integer=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>0;
function id(value:unknown){const result=Array.isArray(value)?value[0]:value;if(!integer(result))fail("NATIVE_ID_INVALID");return result;}
function rows(value:unknown,maximum=100):Row[]{if(!Array.isArray(value)||value.length>maximum||value.some(row=>!row||typeof row!=="object"||Array.isArray(row)))fail("NATIVE_RESPONSE_INVALID");return value as Row[];}
function money(value:unknown):number{
 if(typeof value!=="number"||!Number.isFinite(value)||value<0)fail("NATIVE_AMOUNT_INVALID");
 const minor=Math.round(value*100);
 if(!Number.isSafeInteger(minor)||Math.abs(value*100-minor)>0.000001)fail("NATIVE_AMOUNT_INVALID");
 return minor;
}
function revision(value:unknown){if(typeof value!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d{1,3}Z?)?$/.test(value))fail("NATIVE_REVISION_INVALID");const date=new Date(value.includes("T")?value:value.replace(" ","T")+"Z");if(!Number.isFinite(date.getTime()))fail("NATIVE_REVISION_INVALID");return date.toISOString();}
function ids(value:unknown):number[]{if(!Array.isArray(value)||value.some(item=>!integer(item))||new Set(value).size!==value.length)fail("NATIVE_RELATION_INVALID");return value as number[];}
/** Native contracts only; the application deliberately supplies no live transport. */
export function createOdooMerchandiseGateway(transport:OdooMerchandiseTransport){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const context={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
 const rpc=(model:string,method:"read"|"search_read"|"create",args:Record<string,unknown>)=>transport.rpc(model,method,{...args,context});
 const read=async(model:string,recordIds:number[],fields:string[])=>recordIds.length?rows(await rpc(model,"read",{ids:recordIds,fields})):[];
 const search=async(model:string,domain:unknown[],fields:string[])=>{
  // One extra row proves that a bounded result is complete. Never reconcile
  // a truncated native financial history as verified evidence.
  const result=rows(await rpc(model,"search_read",{domain,fields,limit:101,order:"id asc"}),101);
  if(result.length>100)fail("NATIVE_EVIDENCE_INCOMPLETE");
  const identities=result.map(row=>id(row.id));
  if(new Set(identities).size!==identities.length)fail("NATIVE_RESPONSE_INVALID");
  return result;
 };
 async function customer(account:string){
  const value=await transport.customer(account);
  if(!value||value.accountUserId!==account||value.companyId!==1||value.websiteId!==1||value.currency!=="USD"||![value.partnerId,value.shippingPartnerId,value.pricelistId].every(integer))fail("NATIVE_CUSTOMER_MAPPING_REQUIRED");
  const list=await read("product.pricelist",[value.pricelistId],["company_id","currency_id","active"]);
  const currencies=list.length===1?await read("res.currency",[id(list[0].currency_id)],["name"]):[];
  if(list.length!==1||list[0].active!==true||id(list[0].company_id)!==1||currencies.length!==1||currencies[0].name!=="USD")fail("NATIVE_PRICELIST_CURRENCY_MISMATCH");
  return value;
 }
 async function requireTestProvider(providerId:number){
  const result=await read("payment.provider",[providerId],["company_id","state"]);
  if(result.length!==1||id(result[0].company_id)!==1||result[0].state!=="test")fail("NATIVE_TEST_PROVIDER_UNVERIFIED");
 }
 async function quote(account:string,reference:string,basket:MerchandiseLine[],allowCreate:boolean):Promise<NativeMerchandiseQuote|null>{
  const mapped=await customer(account);
  const found=await search("sale.order",[["company_id","=",1],["website_id","=",1],["partner_id","=",mapped.partnerId],["client_order_ref","=",reference]],["id"]);
  if(found.length>1)fail("NATIVE_ORDER_AMBIGUOUS");
  let orderId=found[0]?id(found[0].id):null;
  const products=await read("product.product",basket.map(line=>line.productId),["company_id","website_id","website_published","active","sale_ok","write_date","free_qty"]);
  if(products.length!==basket.length)fail("NATIVE_PRODUCT_CHANGED");
  for(const line of basket){
   const product=products.find(row=>row.id===line.productId);
   if(!product||id(product.company_id)!==1||id(product.website_id)!==1||product.website_published!==true||product.active!==true||product.sale_ok!==true||revision(product.write_date)!==line.revision)fail("NATIVE_PRODUCT_CHANGED");
   if(line.kind!=="digital_book"&&(typeof product.free_qty!=="number"||product.free_qty<line.quantity))fail("NATIVE_STOCK_UNAVAILABLE");
  }
  if(!orderId){
   if(!allowCreate)return null;
   orderId=id(await rpc("sale.order","create",{vals_list:[{
    company_id:1,website_id:1,partner_id:mapped.partnerId,partner_invoice_id:mapped.partnerId,partner_shipping_id:mapped.shippingPartnerId,
    pricelist_id:mapped.pricelistId,client_order_ref:reference,
    order_line:basket.map(line=>[0,0,{product_id:line.productId,product_uom_qty:line.quantity}]),
   }]}));
  }
  const records=await read("sale.order",[orderId],["company_id","website_id","partner_id","partner_shipping_id","client_order_ref","state","currency_id","amount_untaxed","amount_tax","amount_total","order_line","write_date"]);
  if(records.length!==1)fail("NATIVE_ORDER_UNAVAILABLE");
  const order=records[0];
  if(id(order.id)!==orderId||id(order.company_id)!==1||id(order.website_id)!==1||id(order.partner_id)!==mapped.partnerId||id(order.partner_shipping_id)!==mapped.shippingPartnerId||order.client_order_ref!==reference||!["draft","sent"].includes(String(order.state)))fail("NATIVE_ORDER_SCOPE_CHANGED");
  const currency=await read("res.currency",[id(order.currency_id)],["name"]);
  if(currency.length!==1||currency[0].name!=="USD")fail("NATIVE_CURRENCY_MISMATCH");
  const nativeLines=await read("sale.order.line",ids(order.order_line),["order_id","product_id","product_uom_qty","price_unit","price_subtotal","price_tax","price_total","is_delivery"]);
  const merchandise=nativeLines.filter(line=>line.is_delivery!==true),shipping=nativeLines.filter(line=>line.is_delivery===true);
  if(merchandise.length!==basket.length||shipping.length>1)fail("NATIVE_LINES_CHANGED");
  const lines=basket.map(line=>{
   const candidates=merchandise.filter(row=>id(row.product_id)===line.productId);
   if(candidates.length!==1)fail("NATIVE_LINES_CHANGED");
   const row=candidates[0];
   if(id(row.order_id)!==orderId||row.product_uom_qty!==line.quantity||money(row.price_unit)!==line.unitPriceMinor)fail("NATIVE_PRICE_CHANGED");
   return {productId:line.productId,quantity:line.quantity,unitPriceMinor:line.unitPriceMinor};
  });
  if(basket.some(line=>line.kind!=="digital_book")&&shipping.length!==1)fail("NATIVE_SHIPPING_REQUIRED");
  for(const line of shipping)if(id(line.order_id)!==orderId)fail("NATIVE_LINES_CHANGED");
  const shippingMinor=shipping.length?money(shipping[0].price_subtotal):0;
  const subtotalMinor=merchandise.reduce((sum,line)=>sum+money(line.price_subtotal),0);
  const taxMinor=money(order.amount_tax),totalMinor=money(order.amount_total);
  if(subtotalMinor+shippingMinor!==money(order.amount_untaxed)||subtotalMinor+shippingMinor+taxMinor!==totalMinor)fail("NATIVE_TOTAL_MISMATCH");
  assertMinorUnits(totalMinor);
  return {nativeOrderId:orderId,partnerId:mapped.partnerId,shippingPartnerId:mapped.shippingPartnerId,reference,revision:revision(order.write_date),currency:"USD",subtotalMinor,taxMinor,shippingMinor,totalMinor,lines};
 }
 async function checkoutReady(account:string,quote:NativeMerchandiseQuote){
  const mapped=await customer(account);
  if(mapped.partnerId!==quote.partnerId)fail("NATIVE_CUSTOMER_CHANGED");
  if(!transport.createTestCheckout||!integer(transport.testProviderId))fail("NATIVE_CHECKOUT_NOT_CONFIGURED");
  await requireTestProvider(transport.testProviderId);
 }
 async function checkout(account:string,quote:NativeMerchandiseQuote,reference:string,allowCreate:boolean):Promise<NativeMerchandiseCheckout|null>{
  const mapped=await customer(account);
  if(mapped.partnerId!==quote.partnerId)fail("NATIVE_CUSTOMER_CHANGED");
  const found=await search("payment.transaction",[["company_id","=",1],["partner_id","=",mapped.partnerId],["sale_order_ids","in",[quote.nativeOrderId]],["reference","=",reference]],["id"]);
  if(found.length>1)fail("NATIVE_CHECKOUT_AMBIGUOUS");
  // A provider URL is returned only by the configured native bridge; never reconstruct tokenized URLs.
  if(found.length||!allowCreate)return null;
  if(!transport.createTestCheckout||!integer(transport.testProviderId))fail("NATIVE_CHECKOUT_NOT_CONFIGURED");
  await requireTestProvider(transport.testProviderId);
  const result=await transport.createTestCheckout({nativeOrderId:quote.nativeOrderId,partnerId:mapped.partnerId,reference,totalMinor:quote.totalMinor,currency:"USD",mode:"test"});
  const transaction=await read("payment.transaction",[result.transactionId],["company_id","partner_id","sale_order_ids","reference","amount","currency_id","state","provider_id","operation"]);
  if(transaction.length!==1)fail("NATIVE_CHECKOUT_UNVERIFIED");
  const tx=transaction[0],currency=await read("res.currency",[id(tx.currency_id)],["name"]);
  if(id(tx.company_id)!==1||id(tx.partner_id)!==mapped.partnerId||!ids(tx.sale_order_ids).includes(quote.nativeOrderId)||tx.reference!==reference||money(tx.amount)!==quote.totalMinor||currency.length!==1||currency[0].name!=="USD"||!["draft","pending","authorized"].includes(String(tx.state))||!["online_redirect","online_direct"].includes(String(tx.operation)))fail("NATIVE_CHECKOUT_UNVERIFIED");
  const providerId=id(tx.provider_id);if(providerId!==transport.testProviderId)fail("NATIVE_TEST_PROVIDER_UNVERIFIED");await requireTestProvider(providerId);
  let url:URL;try{url=new URL(result.url);}catch{fail("NATIVE_CHECKOUT_URL_INVALID");}
  const expires=typeof result.expiresAt==="string"?Date.parse(result.expiresAt):NaN;
  if(url.protocol!=="https:"||url.username||url.password||!transport.checkoutOrigins.includes(url.origin)||!Number.isFinite(expires)||expires<=Date.now()||new Date(expires).toISOString()!==result.expiresAt)fail("NATIVE_CHECKOUT_URL_INVALID");
  return {transactionId:result.transactionId,reference,url:url.toString(),expiresAt:result.expiresAt,providerId,mode:"test"};
 }
 async function settlement(account:string,quote:NativeMerchandiseQuote):Promise<NativeMerchandiseSettlement>{
  const mapped=await customer(account);
  if(mapped.partnerId!==quote.partnerId||mapped.shippingPartnerId!==quote.shippingPartnerId)fail("NATIVE_CUSTOMER_CHANGED");
  const orders=await read("sale.order",[quote.nativeOrderId],["company_id","website_id","partner_id","partner_shipping_id","client_order_ref","amount_total","currency_id","invoice_ids","picking_ids","write_date"]);
  if(orders.length!==1)fail("NATIVE_ORDER_UNAVAILABLE");
  const order=orders[0],currency=await read("res.currency",[id(order.currency_id)],["name"]);
  if(id(order.company_id)!==1||id(order.website_id)!==1||id(order.partner_id)!==mapped.partnerId||id(order.partner_shipping_id)!==mapped.shippingPartnerId||order.client_order_ref!==quote.reference||money(order.amount_total)!==quote.totalMinor||currency.length!==1||currency[0].name!=="USD")fail("NATIVE_ORDER_SCOPE_CHANGED");
  const transactions=await search("payment.transaction",[["company_id","=",1],["partner_id","=",mapped.partnerId],["sale_order_ids","in",[quote.nativeOrderId]],["state","=","done"]],["company_id","partner_id","sale_order_ids","reference","amount","currency_id","state","provider_id","operation","source_transaction_id","write_date"]);
  for(const tx of transactions){
   const currency=await read("res.currency",[id(tx.currency_id)],["name"]);
   if(id(tx.company_id)!==1||id(tx.partner_id)!==mapped.partnerId||!ids(tx.sale_order_ids).includes(quote.nativeOrderId)||tx.state!=="done"||currency.length!==1||currency[0].name!=="USD")fail("NATIVE_PAYMENT_SCOPE_CHANGED");
   await requireTestProvider(id(tx.provider_id));
  }
  const payments=transactions.filter(tx=>["online_redirect","online_direct"].includes(String(tx.operation)));
  if(payments.length>1)fail("NATIVE_PAYMENT_AMBIGUOUS");
  const payment=payments[0];
  if(payment&&money(payment.amount)!==quote.totalMinor)fail("NATIVE_PAYMENT_AMOUNT_CHANGED");
  const refunds=payment?await search("payment.transaction",[["company_id","=",1],["partner_id","=",mapped.partnerId],["source_transaction_id","=",id(payment.id)],["operation","=","refund"],["state","=","done"]],["company_id","partner_id","amount","currency_id","provider_id","source_transaction_id","operation","state","write_date"]):[];
  let refundedMinor=0;
  for(const refund of refunds){
   const currency=await read("res.currency",[id(refund.currency_id)],["name"]);
   if(id(refund.company_id)!==1||id(refund.partner_id)!==mapped.partnerId||id(refund.source_transaction_id)!==id(payment!.id)||refund.operation!=="refund"||refund.state!=="done"||currency.length!==1||currency[0].name!=="USD")fail("NATIVE_REFUND_UNVERIFIED");
   await requireTestProvider(id(refund.provider_id));refundedMinor+=money(refund.amount);
  }
  if(refundedMinor>quote.totalMinor)fail("NATIVE_REFUND_EXCEEDS_PAYMENT");
  const invoices=await read("account.move",ids(order.invoice_ids),["company_id","partner_id","currency_id","move_type","state","payment_state","amount_total","reversed_entry_id"]);
  for(const invoice of invoices){
   const currency=await read("res.currency",[id(invoice.currency_id)],["name"]);
   if(id(invoice.company_id)!==1||id(invoice.partner_id)!==mapped.partnerId||currency.length!==1||currency[0].name!=="USD")fail("NATIVE_INVOICE_SCOPE_CHANGED");
  }
  const posted=invoices.filter(row=>row.move_type==="out_invoice"&&row.state==="posted");
  const paid=Boolean(payment&&posted.length&&posted.reduce((sum,row)=>sum+money(row.amount_total),0)===quote.totalMinor&&posted.every(row=>["paid","reversed"].includes(String(row.payment_state))));
  const credits=invoices.filter(row=>row.move_type==="out_refund"&&row.state==="posted");
  if(credits.some(row=>!posted.some(invoice=>id(invoice.id)===id(row.reversed_entry_id)))||credits.reduce((sum,row)=>sum+money(row.amount_total),0)!==refundedMinor)fail("NATIVE_REFUND_INVOICE_MISMATCH");
  const deliveries=await read("stock.picking",ids(order.picking_ids),["company_id","partner_id","sale_id","state","picking_type_code"]);
  const fulfilment=deliveries.map(row=>{
   if(id(row.company_id)!==1||id(row.partner_id)!==mapped.shippingPartnerId||id(row.sale_id)!==quote.nativeOrderId||row.picking_type_code!=="outgoing")fail("NATIVE_FULFILMENT_SCOPE_CHANGED");
   const state=row.state==="done"?"done" as const:row.state==="cancel"?"cancelled" as const:row.state==="assigned"?"ready" as const:"waiting" as const;
   return {id:id(row.id),state};
  });
  return {nativeOrderId:quote.nativeOrderId,revision:revision(order.write_date),currency:"USD",grossMinor:quote.totalMinor,paid,refundedMinor,paymentTransactionId:payment?id(payment.id):null,invoiceIds:posted.map(row=>id(row.id)),creditNoteIds:credits.map(row=>id(row.id)),fulfilment};
 }
 async function invoiceDocument(account:string,quote:NativeMerchandiseQuote,kind:"invoice"|"credit",invoiceId:number){
  const mapped=await customer(account),before=await settlement(account,quote);
  const invoiceIds=kind==="invoice"?before.invoiceIds:before.creditNoteIds;
  if(!before.paid||!invoiceIds.includes(invoiceId))fail("NATIVE_INVOICE_NOT_VERIFIED");
  const invoiceFields=["company_id","partner_id","currency_id","move_type","state","payment_state","amount_total","reversed_entry_id","invoice_pdf_report_id","write_date"];
  const invoiceRows=await read("account.move",[invoiceId],invoiceFields);
  if(invoiceRows.length!==1)fail("NATIVE_INVOICE_DOCUMENT_UNAVAILABLE");
  const invoice=invoiceRows[0];
  if(id(invoice.id)!==invoiceId||id(invoice.company_id)!==1||id(invoice.partner_id)!==mapped.partnerId||invoice.move_type!==(kind==="invoice"?"out_invoice":"out_refund")||invoice.state!=="posted")fail("NATIVE_INVOICE_DOCUMENT_CHANGED");
  revision(invoice.write_date);
  if(!invoice.invoice_pdf_report_id)fail("NATIVE_INVOICE_DOCUMENT_UNAVAILABLE");
  const attachmentId=id(invoice.invoice_pdf_report_id);
  const attachmentFields=["company_id","res_model","res_id","type","url","public","mimetype","file_size","checksum","write_date"];
  const attachments=await read("ir.attachment",[attachmentId],attachmentFields);
  if(attachments.length!==1)fail("NATIVE_INVOICE_DOCUMENT_UNAVAILABLE");
  const attachment=attachments[0];
  if(id(attachment.id)!==attachmentId||id(attachment.company_id)!==1||attachment.res_model!=="account.move"||attachment.res_id!==invoiceId||attachment.type!=="binary"||attachment.url!==false||attachment.public!==false||attachment.mimetype!=="application/pdf"||typeof attachment.checksum!=="string"||!/^[a-f0-9]{40}$/.test(attachment.checksum))fail("NATIVE_INVOICE_DOCUMENT_CHANGED");
  revision(attachment.write_date);
  if(!integer(attachment.file_size))fail("NATIVE_INVOICE_DOCUMENT_INVALID");
  if(attachment.file_size>MAX_MERCHANDISE_INVOICE_BYTES)fail("NATIVE_INVOICE_DOCUMENT_TOO_LARGE");
  // Use the exact invoice's dedicated binary field, never a generic attachment
  // reader, main chatter attachment, public URL or report-generation side effect.
  const contents=await read("account.move",[invoiceId],[...invoiceFields,"invoice_pdf_report_file"]);
  const fingerprint=(row:Row,fields:string[])=>JSON.stringify(["id",...fields].map(field=>row[field]));
  if(contents.length!==1||fingerprint(contents[0],invoiceFields)!==fingerprint(invoice,invoiceFields))fail("NATIVE_INVOICE_DOCUMENT_CHANGED");
  const encoded=contents[0].invoice_pdf_report_file;
  if(typeof encoded!=="string"||!encoded||encoded.length>Math.ceil(MAX_MERCHANDISE_INVOICE_BYTES/3)*4||encoded.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))fail("NATIVE_INVOICE_DOCUMENT_INVALID");
  let decoded:string;try{decoded=atob(encoded);}catch{fail("NATIVE_INVOICE_DOCUMENT_INVALID");}
  if(btoa(decoded)!==encoded||decoded.length!==attachment.file_size||!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(decoded)||!/[\r\n]%%EOF\s*$/.test(decoded.slice(-1024)))fail("NATIVE_INVOICE_DOCUMENT_INVALID");
  const bytes=new Uint8Array(decoded.length);for(let index=0;index<decoded.length;index++)bytes[index]=decoded.charCodeAt(index);
  // Odoo's checksum is SHA-1 of the original attachment bytes; it is a native
  // content-consistency check, not a signature or a PDF safety guarantee.
  const checksum=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",bytes)),value=>value.toString(16).padStart(2,"0")).join("");
  if(checksum!==attachment.checksum)fail("NATIVE_INVOICE_DOCUMENT_CHANGED");
  const afterInvoice=await read("account.move",[invoiceId],invoiceFields),afterAttachment=await read("ir.attachment",[attachmentId],attachmentFields);
  if(afterInvoice.length!==1||afterAttachment.length!==1||fingerprint(afterInvoice[0],invoiceFields)!==fingerprint(invoice,invoiceFields)||fingerprint(afterAttachment[0],attachmentFields)!==fingerprint(attachment,attachmentFields)||JSON.stringify(await settlement(account,quote))!==JSON.stringify(before))fail("NATIVE_INVOICE_DOCUMENT_CHANGED");
  return {bytes};
 }
 return {quote,checkoutReady,checkout,settlement,invoiceDocument};
}
export type OdooMerchandiseGateway=ReturnType<typeof createOdooMerchandiseGateway>;
