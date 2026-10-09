import {validateNativeCheckoutPreparation} from "./odoo-online-merchandise-checkout";
import {requireMerchandiseTestStripe,verifyMerchandiseStripePayment,type MerchandiseStripeRead} from "./merchandise-payment-proof";
import {decodeOdooBinaryValue} from "./odoo-binary-value";
import { CommerceError, assertMinorUnits } from "../domain/commerce-policy";
import { MAX_MERCHANDISE_INVOICE_BYTES, type MerchandiseLine, type NativeMerchandiseQuote, type NativeMerchandiseCheckout, type NativeMerchandiseSettlement, type NativeMerchandiseDraft, type NativeMerchandiseCarrier, type NativeMerchandiseRate, type NativeDeliveryReceipt } from "../domain/merchandise";
type Row=Record<string,unknown>;
class DeliveryRejectedBeforeMutation extends CommerceError{
 readonly deliveryMutationRejected=true;
 constructor(code:string){super(code,409);}
}
export type NativeDeliveryConfirmation={previousConfirmation?:NativeDeliveryReceipt;wizardId:number;nativeOrderId:number;partnerId:number;shippingPartnerId:number;carrierId:number;carrierRevision:string;orderRevision:string;addressRevision:string;wizardRevision:string;orderFingerprint:string;addressFingerprint:string;deliveryPriceMinor:number;currency:"USD";companyId:1;websiteId:1;operationKey:string;mode:"test"};
type Customer={accountUserId:string;companyId:1;websiteId:1;partnerId:number;shippingPartnerId:number;pricelistId:number;currency:"USD";stripeCustomerId?:string};
export type OdooMerchandiseTransport={
 rpc(model:string,method:"read"|"search_read"|"create"|"update_price"|"tngo_confirm_delivery",args:Record<string,unknown>):Promise<unknown>;
 customer(accountUserId:string):Promise<Customer|null>;
 /** A configured native website/test-provider bridge, never an arbitrary customer URL. */
 testProviderId?:number;
 stripeAccountId?:string;
 stripeRead?:MerchandiseStripeRead;
 createTestCheckout?: (input:{nativeOrderId:number;partnerId:number;reference:string;totalMinor:number;currency:"USD";mode:"test";stripeAccountId:string;stripeCustomerId:string})=>Promise<{transactionId:number;url:string;expiresAt:string}>;
 /** Explicit accepted native transaction (Online action or separately installed addon); no direct button_confirm fallback. */
 confirmTestDelivery?: (input:NativeDeliveryConfirmation)=>Promise<unknown>;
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
export type PrivateCopyMerchandiseFixture={productId:number;carrierId:number;partnerId:number;shippingPartnerId:number;pricelistId:number};
export function createOdooMerchandiseGateway(transport:OdooMerchandiseTransport){
 return merchandiseGateway(transport);
}
/** Private catalogue acceptance only: independently attested fixed replacement, exact
 * synthetic identities, actual unpublished flags. Production factory stays publication-gated. */
export function createOdooPrivateCopyMerchandiseGateway(transport:OdooMerchandiseTransport,fixture:PrivateCopyMerchandiseFixture,assertDatabaseUuid:()=>Promise<string>){
 return privateCopyGateway(transport,fixture,assertDatabaseUuid,"aff2f581-1fb0-4b2d-b93a-286a0c4386bd");
}
/** Activated 9 October copy; older acceptance factory and its journal remain historical. */
export function createOdooCurrentPrivateCopyMerchandiseGateway(transport:OdooMerchandiseTransport,fixture:PrivateCopyMerchandiseFixture,assertDatabaseUuid:()=>Promise<string>){
 return privateCopyGateway(transport,fixture,assertDatabaseUuid,"7b5caf59-f1b2-4360-ad45-d40e02741794");
}
function privateCopyGateway(transport:OdooMerchandiseTransport,fixture:PrivateCopyMerchandiseFixture,assertDatabaseUuid:()=>Promise<string>,expectedUuid:string){
 if(!fixture||Object.keys(fixture).sort().join(" ")!=="carrierId partnerId pricelistId productId shippingPartnerId"||!Object.values(fixture).every(integer)||typeof assertDatabaseUuid!=="function")fail("PRIVATE_COPY_FIXTURE_INVALID");
 const fixed=structuredClone(fixture),rpc=transport.rpc,customer=transport.customer;
 const attest=async()=>{if(await assertDatabaseUuid()!==expectedUuid)fail("PRIVATE_COPY_DATABASE_CHANGED");};
 return merchandiseGateway({...transport,checkoutOrigins:[],createTestCheckout:undefined,testProviderId:undefined,stripeRead:undefined,
  rpc:async(model,method,args)=>{await attest();if((model.startsWith("payment.")&&(model!=="payment.transaction"||method!=="search_read"||JSON.stringify(args.fields)!=='["state"]'))||model==="account.move"||model==="stock.picking")fail("PRIVATE_COPY_UNPAID_ONLY");const value=await rpc(model,method,args);await attest();return value;},
  customer:async account=>{await attest();const value=await customer(account);await attest();if(!value||value.partnerId!==fixed.partnerId||value.shippingPartnerId!==fixed.shippingPartnerId||value.pricelistId!==fixed.pricelistId)fail("PRIVATE_COPY_CUSTOMER_CHANGED");return value;}
 },fixed);
}
function merchandiseGateway(transport:OdooMerchandiseTransport,privateFixture?:PrivateCopyMerchandiseFixture){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const context={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
 const rpc=(model:string,method:"read"|"search_read"|"create"|"update_price"|"tngo_confirm_delivery",args:Record<string,unknown>)=>transport.rpc(model,method,{...args,context});
 const read=async(model:string,recordIds:number[],fields:string[])=>{
  const result=recordIds.length?rows(await rpc(model,"read",{ids:recordIds,fields})):[];
  if(result.some(row=>!integer(row.id)||!recordIds.includes(Number(row.id)))||new Set(result.map(row=>row.id)).size!==result.length)fail("NATIVE_RESPONSE_INVALID");
  return result;
 };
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
  return structuredClone(value);
 }
 async function requireTestProvider(providerId:number){
  if(!integer(transport.testProviderId)||providerId!==transport.testProviderId)fail("NATIVE_TEST_PROVIDER_UNVERIFIED");
  const result=await read("payment.provider",[providerId],["company_id","active","code"]);
  if(result.length!==1||id(result[0].company_id)!==1||result[0].active!==true||result[0].code!=="stripe")fail("NATIVE_TEST_PROVIDER_UNVERIFIED");
 }
 async function quote(account:string,reference:string,basket:MerchandiseLine[],allowCreate:boolean,allowDraft=false,previousConfirmation?:NativeDeliveryReceipt):Promise<NativeMerchandiseQuote|NativeMerchandiseDraft|null>{
  const mapped=await customer(account);
  const found=await search("sale.order",[["company_id","=",1],["website_id","=",1],["partner_id","=",mapped.partnerId],["client_order_ref","=",reference]],["id"]);
  if(found.length>1)fail("NATIVE_ORDER_AMBIGUOUS");
  let orderId=found[0]?id(found[0].id):null;
  const products=await read("product.product",basket.map(line=>line.productId),["company_id","website_id","website_published","active","sale_ok","write_date","free_qty"]);
  if(products.length!==basket.length)fail("NATIVE_PRODUCT_CHANGED");
  for(const line of basket){
   const product=products.find(row=>row.id===line.productId);
   if(!product||id(product.company_id)!==1||id(product.website_id)!==1||(privateFixture?(product.id!==privateFixture.productId||product.website_published!==false):product.website_published!==true)||product.active!==true||product.sale_ok!==true||revision(product.write_date)!==line.revision)fail("NATIVE_PRODUCT_CHANGED");
   if(line.kind!=="digital_book"&&(typeof product.free_qty!=="number"||product.free_qty<line.quantity))fail("NATIVE_STOCK_UNAVAILABLE");
  }
  if(!orderId){
   if(!allowCreate)return null;
   orderId=id(await rpc("sale.order","create",{vals_list:[{
    company_id:1,website_id:1,partner_id:mapped.partnerId,partner_invoice_id:mapped.partnerId,partner_shipping_id:mapped.shippingPartnerId,
    pricelist_id:mapped.pricelistId,client_order_ref:reference,
    ...(transport.confirmTestDelivery?{tngo_merchandise_test_order:true}:{}),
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
  if(basket.some(line=>line.kind!=="digital_book")&&(shipping.length!==1||previousConfirmation)){
   if(previousConfirmation)await requirePreviousConfirmation(orderId,mapped.partnerId,previousConfirmation);
   if(!allowDraft)fail("NATIVE_SHIPPING_REQUIRED");
   const address=await shippingAddress(mapped);
   const subtotalMinor=merchandise.reduce((sum,line)=>sum+money(line.price_subtotal),0);
   const priorShipping=shipping.reduce((sum,line)=>sum+money(line.price_subtotal),0);
   if(shipping.some(line=>id(line.order_id)!==orderId)||subtotalMinor+priorShipping!==money(order.amount_untaxed)||subtotalMinor+priorShipping+money(order.amount_tax)!==money(order.amount_total))fail("NATIVE_TOTAL_MISMATCH");
   return {...(previousConfirmation?{previousConfirmation}:{}),stage:"awaiting_delivery",nativeOrderId:orderId,partnerId:mapped.partnerId,shippingPartnerId:mapped.shippingPartnerId,reference,revision:revision(order.write_date),currency:"USD",subtotalMinor,lines,orderFingerprint:await nativeFingerprint([orderId,1,1,mapped.partnerId,mapped.shippingPartnerId,reference,order.state,"USD",money(order.amount_untaxed),money(order.amount_tax),money(order.amount_total),revision(order.write_date),nativeLines.toSorted((a,b)=>id(a.id)-id(b.id)).map(line=>[id(line.id),id(line.order_id),id(line.product_id),line.product_uom_qty,money(line.price_unit),money(line.price_subtotal),money(line.price_tax),money(line.price_total),line.is_delivery===true])]),addressFingerprint:address.fingerprint,addressRevision:address.revision,deliveryAddress:address.display};
  }
  for(const line of shipping)if(id(line.order_id)!==orderId)fail("NATIVE_LINES_CHANGED");
  const shippingMinor=shipping.length?money(shipping[0].price_subtotal):0;
  const subtotalMinor=merchandise.reduce((sum,line)=>sum+money(line.price_subtotal),0);
  const taxMinor=money(order.amount_tax),totalMinor=money(order.amount_total);
  if(subtotalMinor+shippingMinor!==money(order.amount_untaxed)||subtotalMinor+shippingMinor+taxMinor!==totalMinor)fail("NATIVE_TOTAL_MISMATCH");
  assertMinorUnits(totalMinor);
  return {nativeOrderId:orderId,partnerId:mapped.partnerId,shippingPartnerId:mapped.shippingPartnerId,reference,revision:revision(order.write_date),currency:"USD",subtotalMinor,taxMinor,shippingMinor,totalMinor,lines,...(transport.confirmTestDelivery&&basket.some(line=>line.kind!=="digital_book")?{deliveryAddressFingerprint:(await shippingAddress(mapped)).fingerprint}:{})};
 }
 /** Pure native reads only: persist the returned exact request before preparation/claim/process effects. */
 async function checkoutPreparation(account:string,accepted:NativeMerchandiseQuote,basket:MerchandiseLine[],paymentMethodId:number,deliveryConfirmation:NativeDeliveryReceipt|null=null){
  if(!integer(paymentMethodId)||!integer(transport.testProviderId)||!/^tngo:merchandise:merch_[a-f0-9]{64}$/.test(accepted.reference))fail("NATIVE_CHECKOUT_NOT_CONFIGURED");
  const mapped=await customer(account);
  if(mapped.partnerId!==accepted.partnerId||mapped.shippingPartnerId!==accepted.shippingPartnerId)fail("NATIVE_CUSTOMER_CHANGED");
  await requireTestProvider(transport.testProviderId);
  const stripe=await requireMerchandiseTestStripe({read:transport.stripeRead,stripeAccountId:transport.stripeAccountId,stripeCustomerId:mapped.stripeCustomerId});
  const current=await quote(account,accepted.reference,basket,false);
  if(!current||JSON.stringify(current)!==JSON.stringify(accepted))fail("NATIVE_QUOTE_CHANGED");
  const orders=await read("sale.order",[accepted.nativeOrderId],["company_id","website_id","partner_id","partner_shipping_id","client_order_ref","state","currency_id","amount_untaxed","amount_tax","amount_total","order_line","write_date"]);
  if(orders.length!==1)fail("NATIVE_ORDER_UNAVAILABLE");
  const order=orders[0];
  const lines=await read("sale.order.line",ids(order.order_line),["order_id","product_id","product_uom_qty","price_unit","price_subtotal","price_tax","price_total","is_delivery"]);
  if(lines.length!==ids(order.order_line).length)fail("NATIVE_LINES_CHANGED");
  const currencies=await read("res.currency",[id(order.currency_id)],["name"]);
  if(currencies.length!==1||currencies[0].name!=="USD")fail("NATIVE_CURRENCY_MISMATCH");
  const orderSnapshot=[id(order.id),id(order.company_id),id(order.website_id),id(order.partner_id),id(order.partner_shipping_id),order.client_order_ref,order.state,"USD",money(order.amount_untaxed),money(order.amount_tax),money(order.amount_total),revision(order.write_date),
   lines.toSorted((a,b)=>id(a.id)-id(b.id)).map(line=>[id(line.id),id(line.order_id),id(line.product_id),line.product_uom_qty,money(line.price_unit),money(line.price_subtotal),money(line.price_tax),money(line.price_total),line.is_delivery===true])];
  const address=await shippingAddress(mapped);
  if(accepted.deliveryAddressFingerprint&&accepted.deliveryAddressFingerprint!==address.fingerprint)fail("NATIVE_DELIVERY_ADDRESS_CHANGED");
  const expected={nativeOrderId:accepted.nativeOrderId,partnerId:mapped.partnerId,shippingPartnerId:mapped.shippingPartnerId,providerId:transport.testProviderId,paymentMethodId,totalMinor:accepted.totalMinor,
   orderRevision:accepted.revision,addressRevision:address.revision,orderFingerprint:await nativeFingerprint(orderSnapshot),addressFingerprint:address.fingerprint,
   deliveryConfirmation,currency:"USD" as const,companyId:1 as const,websiteId:1 as const,operationKey:accepted.reference.replace("tngo:merchandise:","tngo:merchandise:checkout:"),mode:"test" as const};
  const preparation=await validateNativeCheckoutPreparation({expected,requestSha256:await nativeFingerprint(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))),orderSnapshot,addressSnapshot:address.snapshot});
  if(JSON.stringify(await quote(account,accepted.reference,basket,false))!==JSON.stringify(accepted))fail("NATIVE_QUOTE_CHANGED");
  if((await shippingAddress(mapped)).fingerprint!==address.fingerprint)fail("NATIVE_DELIVERY_ADDRESS_CHANGED");
  await requireTestProvider(transport.testProviderId);
  if(JSON.stringify(await customer(account))!==JSON.stringify(mapped))fail("NATIVE_CUSTOMER_CHANGED");
  return {preparation,...stripe};
 }
 async function checkoutReady(account:string,quote:NativeMerchandiseQuote){
  const mapped=await customer(account);
  if(mapped.partnerId!==quote.partnerId||mapped.shippingPartnerId!==quote.shippingPartnerId)fail("NATIVE_CUSTOMER_CHANGED");
  if(!transport.createTestCheckout||!integer(transport.testProviderId))fail("NATIVE_CHECKOUT_NOT_CONFIGURED");
  await requireTestProvider(transport.testProviderId);
  await requireMerchandiseTestStripe({read:transport.stripeRead,stripeAccountId:transport.stripeAccountId,stripeCustomerId:mapped.stripeCustomerId});
 }
 async function checkout(account:string,quote:NativeMerchandiseQuote,reference:string,allowCreate:boolean,_basket?:MerchandiseLine[]):Promise<NativeMerchandiseCheckout|null>{
  const mapped=await customer(account);
  if(mapped.partnerId!==quote.partnerId||mapped.shippingPartnerId!==quote.shippingPartnerId)fail("NATIVE_CUSTOMER_CHANGED");
  const found=await search("payment.transaction",[["company_id","=",1],["partner_id","=",mapped.partnerId],["sale_order_ids","in",[quote.nativeOrderId]],["reference","=",reference]],["id"]);
  if(found.length>1)fail("NATIVE_CHECKOUT_AMBIGUOUS");
  // A provider URL is returned only by the configured native bridge; never reconstruct tokenized URLs.
  if(found.length||!allowCreate)return null;
  if(!transport.createTestCheckout||!integer(transport.testProviderId))fail("NATIVE_CHECKOUT_NOT_CONFIGURED");
  await requireTestProvider(transport.testProviderId);
  const stripe=await requireMerchandiseTestStripe({read:transport.stripeRead,stripeAccountId:transport.stripeAccountId,stripeCustomerId:mapped.stripeCustomerId});
  const result=await transport.createTestCheckout({nativeOrderId:quote.nativeOrderId,partnerId:mapped.partnerId,reference,totalMinor:quote.totalMinor,currency:"USD",mode:"test",...stripe});
  const checkoutFields=["company_id","partner_id","sale_order_ids","reference","amount","currency_id","state","provider_id","provider_reference","operation"];
  const transaction=await read("payment.transaction",[result.transactionId],checkoutFields);
  if(transaction.length!==1)fail("NATIVE_CHECKOUT_UNVERIFIED");
  const tx=transaction[0],currency=await read("res.currency",[id(tx.currency_id)],["name"]);
  if(id(tx.company_id)!==1||id(tx.partner_id)!==mapped.partnerId||JSON.stringify(ids(tx.sale_order_ids))!==JSON.stringify([quote.nativeOrderId])||tx.reference!==reference||money(tx.amount)!==quote.totalMinor||currency.length!==1||currency[0].name!=="USD"||!["draft","pending","authorized"].includes(String(tx.state))||!["online_redirect","online_direct"].includes(String(tx.operation)))fail("NATIVE_CHECKOUT_UNVERIFIED");
  const providerId=id(tx.provider_id);if(providerId!==transport.testProviderId)fail("NATIVE_TEST_PROVIDER_UNVERIFIED");await requireTestProvider(providerId);
  await verifyMerchandiseStripePayment({read:transport.stripeRead,stripeAccountId:transport.stripeAccountId,stripeCustomerId:mapped.stripeCustomerId},{reference,providerReference:tx.provider_reference,totalMinor:quote.totalMinor,currency:"USD"},false);
  await requireTestProvider(providerId);
  if(JSON.stringify(await customer(account))!==JSON.stringify(mapped))fail("NATIVE_CUSTOMER_CHANGED");
  const latest=await read("payment.transaction",[result.transactionId],checkoutFields);
  if(latest.length!==1||checkoutFields.some(field=>JSON.stringify(latest[0][field])!==JSON.stringify(tx[field])))fail("NATIVE_CHECKOUT_UNVERIFIED");
  let url:URL;try{url=new URL(result.url);}catch{fail("NATIVE_CHECKOUT_URL_INVALID");}
  const expires=typeof result.expiresAt==="string"?Date.parse(result.expiresAt):NaN;
  if(url.protocol!=="https:"||url.username||url.password||!transport.checkoutOrigins.includes(url.origin)||!Number.isFinite(expires)||expires<=Date.now()||new Date(expires).toISOString()!==result.expiresAt)fail("NATIVE_CHECKOUT_URL_INVALID");
  return {transactionId:result.transactionId,reference,url:url.toString(),expiresAt:result.expiresAt,providerId,mode:"test"};
 }
 async function settlement(account:string,quote:NativeMerchandiseQuote,_checkout?:NativeMerchandiseCheckout|null):Promise<NativeMerchandiseSettlement>{
  const observed:Array<{model:string;selection:number[]|unknown[];fields:string[];search:boolean;rows:Row[]}>=[];
  const snapshot=(values:Row[])=>JSON.stringify(values.toSorted((a,b)=>id(a.id)-id(b.id)));
  async function observedRead(model:string,selection:number[],fields:string[]){
   const value=await read(model,selection,fields);observed.push({model,selection,fields,search:false,rows:structuredClone(value)});return value;
  }
  async function observedSearch(model:string,selection:unknown[],fields:string[]){
   const value=await search(model,selection,fields);observed.push({model,selection,fields,search:true,rows:structuredClone(value)});return value;
  }
  const mapped=await customer(account);
  if(mapped.partnerId!==quote.partnerId||mapped.shippingPartnerId!==quote.shippingPartnerId)fail("NATIVE_CUSTOMER_CHANGED");
  const orders=await observedRead("sale.order",[quote.nativeOrderId],["company_id","website_id","partner_id","partner_shipping_id","client_order_ref","amount_total","currency_id","invoice_ids","picking_ids","write_date"]);
  if(orders.length!==1)fail("NATIVE_ORDER_UNAVAILABLE");
  const order=orders[0],currency=await observedRead("res.currency",[id(order.currency_id)],["name"]);
  if(id(order.company_id)!==1||id(order.website_id)!==1||id(order.partner_id)!==mapped.partnerId||id(order.partner_shipping_id)!==mapped.shippingPartnerId||order.client_order_ref!==quote.reference||money(order.amount_total)!==quote.totalMinor||currency.length!==1||currency[0].name!=="USD")fail("NATIVE_ORDER_SCOPE_CHANGED");
  const transactions=await observedSearch("payment.transaction",[["company_id","=",1],["partner_id","=",mapped.partnerId],["sale_order_ids","in",[quote.nativeOrderId]],["state","=","done"]],["company_id","partner_id","sale_order_ids","reference","amount","currency_id","state","provider_id","provider_reference","operation","source_transaction_id","write_date"]);
  for(const tx of transactions){
   const currency=await observedRead("res.currency",[id(tx.currency_id)],["name"]);
   if(id(tx.company_id)!==1||id(tx.partner_id)!==mapped.partnerId||!ids(tx.sale_order_ids).includes(quote.nativeOrderId)||tx.state!=="done"||currency.length!==1||currency[0].name!=="USD")fail("NATIVE_PAYMENT_SCOPE_CHANGED");
   await requireTestProvider(id(tx.provider_id));
  }
  const payments=transactions.filter(tx=>["online_redirect","online_direct"].includes(String(tx.operation)));
  if(payments.length>1)fail("NATIVE_PAYMENT_AMBIGUOUS");
  const payment=payments[0];
  if(payment&&(money(payment.amount)!==quote.totalMinor||JSON.stringify(ids(payment.sale_order_ids))!==JSON.stringify([quote.nativeOrderId])||payment.reference!=="tngo:merchandise:checkout:"+quote.reference.slice("tngo:merchandise:".length)))fail("NATIVE_PAYMENT_AMOUNT_CHANGED");
  const refunds=payment?await observedSearch("payment.transaction",[["company_id","=",1],["partner_id","=",mapped.partnerId],["source_transaction_id","=",id(payment.id)],["operation","=","refund"],["state","=","done"]],["company_id","partner_id","amount","currency_id","provider_id","provider_reference","source_transaction_id","operation","state","write_date"]):[];
  let refundedMinor=0;
  for(const refund of refunds){
   const currency=await observedRead("res.currency",[id(refund.currency_id)],["name"]);
   if(id(refund.company_id)!==1||id(refund.partner_id)!==mapped.partnerId||id(refund.source_transaction_id)!==id(payment!.id)||refund.operation!=="refund"||refund.state!=="done"||currency.length!==1||currency[0].name!=="USD")fail("NATIVE_REFUND_UNVERIFIED");
   if(id(refund.provider_id)!==id(payment!.provider_id)||typeof refund.amount!=="number"||refund.amount>=0)fail("NATIVE_REFUND_UNVERIFIED");
   refundedMinor+=money(-refund.amount);
  }
  if(refundedMinor>quote.totalMinor)fail("NATIVE_REFUND_EXCEEDS_PAYMENT");
  const invoices=await observedRead("account.move",ids(order.invoice_ids),["company_id","partner_id","currency_id","move_type","state","payment_state","amount_total","amount_residual","reversed_entry_id"]);
  for(const invoice of invoices){
   const currency=await observedRead("res.currency",[id(invoice.currency_id)],["name"]);
   if(id(invoice.company_id)!==1||id(invoice.partner_id)!==mapped.partnerId||currency.length!==1||currency[0].name!=="USD")fail("NATIVE_INVOICE_SCOPE_CHANGED");
   const residual=money(invoice.amount_residual),total=money(invoice.amount_total);
   if(residual>total||["paid","reversed"].includes(String(invoice.payment_state))&&residual!==0)fail("NATIVE_INVOICE_ACCOUNTING_UNVERIFIED");
  }
  const posted=invoices.filter(row=>row.move_type==="out_invoice"&&row.state==="posted");
  const paid=Boolean(payment&&posted.length&&posted.reduce((sum,row)=>sum+money(row.amount_total),0)===quote.totalMinor&&posted.every(row=>["paid","reversed"].includes(String(row.payment_state))));
  const credits=invoices.filter(row=>row.move_type==="out_refund"&&row.state==="posted");
  if(credits.some(row=>!posted.some(invoice=>id(invoice.id)===id(row.reversed_entry_id)))||credits.reduce((sum,row)=>sum+money(row.amount_total),0)!==refundedMinor)fail("NATIVE_REFUND_INVOICE_MISMATCH");
  if(credits.some(row=>row.payment_state!=="paid"||money(row.amount_residual)!==0))fail("NATIVE_REFUND_ACCOUNTING_UNVERIFIED");
  let disputed=false;
  if(payment){
   const proof=await verifyMerchandiseStripePayment({read:transport.stripeRead,stripeAccountId:transport.stripeAccountId,stripeCustomerId:mapped.stripeCustomerId},{reference:String(payment.reference),providerReference:payment.provider_reference,totalMinor:quote.totalMinor,currency:"USD"},true,refunds.map(refund=>({providerReference:refund.provider_reference,amountMinor:money(-Number(refund.amount))})));
   disputed=proof.disputed;
   const identityFields=["company_id","partner_id","sale_order_ids","reference","amount","currency_id","state","provider_id","provider_reference","operation","source_transaction_id","write_date"];
   const latest=await observedRead("payment.transaction",[id(payment.id)],identityFields);
   if(latest.length!==1||identityFields.some(field=>JSON.stringify(latest[0][field])!==JSON.stringify(payment[field])))fail("NATIVE_PAYMENT_SCOPE_CHANGED");
   await requireTestProvider(id(payment.provider_id));
   if(JSON.stringify(await customer(account))!==JSON.stringify(mapped))fail("NATIVE_CUSTOMER_CHANGED");
  }
  const deliveries=await observedRead("stock.picking",ids(order.picking_ids),["company_id","partner_id","sale_id","state","picking_type_code"]);
  const fulfilment=deliveries.map(row=>{
   if(id(row.company_id)!==1||id(row.partner_id)!==mapped.shippingPartnerId||id(row.sale_id)!==quote.nativeOrderId||row.picking_type_code!=="outgoing")fail("NATIVE_FULFILMENT_SCOPE_CHANGED");
   const state=row.state==="done"?"done" as const:row.state==="cancel"?"cancelled" as const:row.state==="assigned"?"ready" as const:"waiting" as const;
   return {id:id(row.id),state};
  });
  for(const observedRow of observed){
   const fresh=observedRow.search?await search(observedRow.model,observedRow.selection,observedRow.fields):await read(observedRow.model,observedRow.selection as number[],observedRow.fields);
   if(snapshot(fresh)!==snapshot(observedRow.rows))fail("NATIVE_SETTLEMENT_SOURCE_CHANGED");
  }
  return {nativeOrderId:quote.nativeOrderId,revision:revision(order.write_date),currency:"USD",grossMinor:quote.totalMinor,paid,disputed,refundedMinor,paymentTransactionId:payment?id(payment.id):null,invoiceIds:posted.map(row=>id(row.id)),creditNoteIds:credits.map(row=>id(row.id)),fulfilment};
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
  const bytes=decodeOdooBinaryValue(contents[0].invoice_pdf_report_file,attachment.file_size,MAX_MERCHANDISE_INVOICE_BYTES);
  if(!bytes)fail("NATIVE_INVOICE_DOCUMENT_INVALID");
  const header=String.fromCharCode(...bytes.slice(0,16)),footer=String.fromCharCode(...bytes.slice(-1024));
  if(!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(header)||!/[\r\n]%%EOF\s*$/.test(footer))fail("NATIVE_INVOICE_DOCUMENT_INVALID");
  // Odoo's checksum is SHA-1 of the original attachment bytes; it is a native
  // content-consistency check, not a signature or a PDF safety guarantee.
  const checksum=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",bytes)),value=>value.toString(16).padStart(2,"0")).join("");
  if(checksum!==attachment.checksum)fail("NATIVE_INVOICE_DOCUMENT_CHANGED");
  const afterInvoice=await read("account.move",[invoiceId],invoiceFields),afterAttachment=await read("ir.attachment",[attachmentId],attachmentFields);
  if(afterInvoice.length!==1||afterAttachment.length!==1||fingerprint(afterInvoice[0],invoiceFields)!==fingerprint(invoice,invoiceFields)||fingerprint(afterAttachment[0],attachmentFields)!==fingerprint(attachment,attachmentFields)||JSON.stringify(await settlement(account,quote))!==JSON.stringify(before))fail("NATIVE_INVOICE_DOCUMENT_CHANGED");
  return {bytes};
 }

 async function nativeFingerprint(value:unknown){
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),byte=>byte.toString(16).padStart(2,"0")).join("");
 }
 async function shippingAddress(mapped:Customer){
  const result=await read("res.partner",[mapped.shippingPartnerId],["company_id","parent_id","active","name","street","street2","city","zip","country_id","state_id","write_date"]);
  if(result.length!==1)fail("NATIVE_DELIVERY_ADDRESS_REQUIRED");
  const address=result[0];
  if(id(address.id)!==mapped.shippingPartnerId||address.active!==true||(address.company_id!==false&&id(address.company_id)!==1)||(mapped.shippingPartnerId!==mapped.partnerId&&id(address.parent_id)!==mapped.partnerId))fail("NATIVE_DELIVERY_ADDRESS_CHANGED");
  const text=(value:unknown,required=true)=>{
   if(value===false&&!required)return "";
   if(typeof value!=="string"||value.length>240||/[\u0000-\u001f]/.test(value)||(required&&!value.trim()))fail("NATIVE_DELIVERY_ADDRESS_REQUIRED");
   return value.trim();
  };
  const country=await read("res.country",[id(address.country_id)],["name"]);
  if(country.length!==1)fail("NATIVE_DELIVERY_ADDRESS_REQUIRED");
  const snapshot=[id(address.id),address.company_id===false?null:id(address.company_id),address.parent_id===false?null:id(address.parent_id),address.active,address.name,address.street,address.street2||"",address.city,address.zip,id(address.country_id),address.state_id===false?null:id(address.state_id),revision(address.write_date)];
  return {snapshot,fingerprint:await nativeFingerprint(snapshot),revision:revision(address.write_date),display:{name:text(address.name),street:text(address.street),street2:text(address.street2,false),city:text(address.city),postalCode:text(address.zip),country:text(country[0].name)}};
 }
 async function requirePreviousConfirmation(orderId:number,partnerId:number,previous:NativeDeliveryReceipt){
  const records=await read("sale.order",[orderId],["tngo_delivery_confirmation"]),receipt=records[0]?.tngo_delivery_confirmation as NativeDeliveryReceipt|null;
  if(records.length!==1||!receipt||receipt.operationKey!==previous.operationKey||receipt.requestSha256!==previous.requestSha256)fail("NATIVE_DELIVERY_RECEIPT_INVALID");
  const payments=await search("payment.transaction",[["company_id","=",1],["partner_id","=",partnerId],["sale_order_ids","in",[orderId]]],["state"]);
  if(payments.some(payment=>!["cancel","error"].includes(String(payment.state))))fail("NATIVE_DELIVERY_PAYMENT_STARTED");
 }
 async function renewShippingDraft(account:string,draft:NativeMerchandiseDraft,basket:MerchandiseLine[],rate:NativeMerchandiseRate,operationKey:string){
  const request=deliveryRequest(draft,rate,operationKey);
  const previousConfirmation={operationKey,requestSha256:await nativeFingerprint(Object.fromEntries(Object.entries(request).sort(([a],[b])=>a.localeCompare(b))))};
  return quote(account,draft.reference,basket,false,true,previousConfirmation);
 }
 async function refreshShippingDraft(account:string,draft:NativeMerchandiseDraft,basket:MerchandiseLine[]){
  return quote(account,draft.reference,basket,false,true,draft.previousConfirmation);
 }
 async function currentShippingDraft(account:string,draft:NativeMerchandiseDraft,basket:MerchandiseLine[]){
  const current=await quote(account,draft.reference,basket,false,true,draft.previousConfirmation);
  if(!current||!("stage" in current)||JSON.stringify(current)!==JSON.stringify(draft))fail("NATIVE_DELIVERY_ORDER_CHANGED");
  return current;
 }
 async function shippingChoices(account:string,draft:NativeMerchandiseDraft,basket:MerchandiseLine[]):Promise<NativeMerchandiseCarrier[]>{
  await currentShippingDraft(account,draft,basket);
  const carrierFields=["company_id","website_id","website_published","active","name","product_id","write_date"];
  const carriers=privateFixture?await read("delivery.carrier",[privateFixture.carrierId],carrierFields):await search("delivery.carrier",[["company_id","=",1],["website_id","=",1],["website_published","=",true],["active","=",true]],["company_id","website_id","website_published","active","name","product_id","write_date"]);
  return carriers.map(carrier=>{
   if(id(carrier.company_id)!==1||id(carrier.website_id)!==1||(privateFixture?(carrier.id!==privateFixture.carrierId||carrier.website_published!==false):carrier.website_published!==true)||carrier.active!==true||typeof carrier.name!=="string"||!carrier.name.trim()||carrier.name.length>160)fail("NATIVE_CARRIER_CHANGED");
   id(carrier.product_id);
   return {carrierId:id(carrier.id),name:carrier.name.trim(),revision:revision(carrier.write_date)};
  });
 }
 const wizardFields=["order_id","partner_id","carrier_id","available_carrier_ids","company_id","currency_id","delivery_price","display_price","write_date"];
 async function readRate(draft:NativeMerchandiseDraft,carrier:NativeMerchandiseCarrier,wizardId:number):Promise<NativeMerchandiseRate>{
  const result=await read("choose.delivery.carrier",[wizardId],wizardFields);
  if(result.length!==1)fail("NATIVE_DELIVERY_RATE_UNAVAILABLE");
  const wizard=result[0],currencies=await read("res.currency",[id(wizard.currency_id)],["name"]);
  if(id(wizard.id)!==wizardId||id(wizard.order_id)!==draft.nativeOrderId||id(wizard.partner_id)!==draft.partnerId||id(wizard.carrier_id)!==carrier.carrierId||!ids(wizard.available_carrier_ids).includes(carrier.carrierId)||id(wizard.company_id)!==1||currencies.length!==1||currencies[0].name!=="USD")fail("NATIVE_DELIVERY_RATE_CHANGED");
  revision(wizard.write_date);
  return {carrierId:carrier.carrierId,carrierName:carrier.name,carrierRevision:carrier.revision,wizardId,deliveryPriceMinor:money(wizard.delivery_price),displayPriceMinor:money(wizard.display_price),currency:"USD",orderFingerprint:draft.orderFingerprint,addressFingerprint:draft.addressFingerprint,wizardFingerprint:await nativeFingerprint(wizard),wizardRevision:revision(wizard.write_date)};
 }
 async function shippingRate(account:string,draft:NativeMerchandiseDraft,basket:MerchandiseLine[],carrierId:number,allowCreate:boolean){
  const carriers=await shippingChoices(account,draft,basket),carrier=carriers.find(item=>item.carrierId===carrierId);
  if(!carrier)fail("NATIVE_CARRIER_CHANGED");
  const matches=await search("choose.delivery.carrier",[["order_id","=",draft.nativeOrderId],["carrier_id","=",carrierId],["company_id","=",1],["partner_id","=",draft.partnerId]],["id"]);
  if(matches.length>1)fail("NATIVE_DELIVERY_RATE_AMBIGUOUS");
  let wizardId=matches.length?id(matches[0].id):null;
  if(!wizardId){
   if(!allowCreate)return null;
   wizardId=id(await rpc("choose.delivery.carrier","create",{vals_list:[{order_id:draft.nativeOrderId,carrier_id:carrierId}]}));
  }
  // The public native wizard performs the rate calculation. We supply no price,
  // tax, weight, currency conversion or ORM-record argument.
  await rpc("choose.delivery.carrier","update_price",{ids:[wizardId]});
  const rate=await readRate(draft,carrier,wizardId);
  await currentShippingDraft(account,draft,basket);
  return rate;
 }
 async function appliedShipping(account:string,draft:NativeMerchandiseDraft,basket:MerchandiseLine[],rate:NativeMerchandiseRate,operationKey:string){
  let result:NativeMerchandiseQuote|NativeMerchandiseDraft|null;
  try{result=await quote(account,draft.reference,basket,false);}
  catch(error){if(error instanceof CommerceError&&error.code==="NATIVE_SHIPPING_REQUIRED")return null;throw error;}
  if(!result||"stage" in result)return null;
  if(result.deliveryAddressFingerprint!==draft.addressFingerprint)fail("NATIVE_DELIVERY_ORDER_CHANGED");
  const orderRows=await read("sale.order",[draft.nativeOrderId],["carrier_id","order_line","tngo_delivery_confirmation"]),order=orderRows[0];
  if(orderRows.length!==1||id(order.id)!==draft.nativeOrderId||id(order.carrier_id)!==rate.carrierId)fail("NATIVE_DELIVERY_SELECTION_CHANGED");
  const request=deliveryRequest(draft,rate,operationKey),receipt=order.tngo_delivery_confirmation as {operationKey?:unknown;requestSha256?:unknown}|null;
  if(!receipt||receipt.operationKey!==operationKey||receipt.requestSha256!==await nativeFingerprint(Object.fromEntries(Object.entries(request).sort(([a],[b])=>a.localeCompare(b)))))fail("NATIVE_DELIVERY_RECEIPT_INVALID");
  const lines=await read("sale.order.line",ids(order.order_line),["order_id","product_id","product_uom_qty","price_unit","is_delivery"]);
  const delivery=lines.filter(line=>line.is_delivery===true);
  const carrierRows=await read("delivery.carrier",[rate.carrierId],["company_id","website_id","product_id","active","website_published","write_date"]);
  if(delivery.length!==1||carrierRows.length!==1||id(carrierRows[0].company_id)!==1||id(carrierRows[0].website_id)!==1||carrierRows[0].active!==true||(privateFixture?(carrierRows[0].id!==privateFixture.carrierId||carrierRows[0].website_published!==false):carrierRows[0].website_published!==true)||revision(carrierRows[0].write_date)!==rate.carrierRevision||id(delivery[0].order_id)!==draft.nativeOrderId||id(delivery[0].product_id)!==id(carrierRows[0].product_id)||delivery[0].product_uom_qty!==1||money(delivery[0].price_unit)!==rate.deliveryPriceMinor)fail("NATIVE_DELIVERY_SELECTION_CHANGED");
  return result;
 }
 function deliveryRequest(draft:NativeMerchandiseDraft,rate:NativeMerchandiseRate,operationKey:string):NativeDeliveryConfirmation{
  return {...(draft.previousConfirmation?{previousConfirmation:draft.previousConfirmation}:{}),wizardId:rate.wizardId,nativeOrderId:draft.nativeOrderId,partnerId:draft.partnerId,shippingPartnerId:draft.shippingPartnerId,carrierId:rate.carrierId,carrierRevision:rate.carrierRevision,orderRevision:draft.revision,addressRevision:draft.addressRevision,wizardRevision:rate.wizardRevision,orderFingerprint:draft.orderFingerprint,addressFingerprint:draft.addressFingerprint,deliveryPriceMinor:rate.deliveryPriceMinor,currency:"USD",companyId:1,websiteId:1,operationKey,mode:"test"};
 }
 async function applyShipping(account:string,draft:NativeMerchandiseDraft,basket:MerchandiseLine[],rate:NativeMerchandiseRate,allowConfirm:boolean,operationKey:string){
  if(!allowConfirm)return appliedShipping(account,draft,basket,rate,operationKey);
  if(!transport.confirmTestDelivery)fail("NATIVE_DELIVERY_CONFIRM_NOT_CONFIGURED");
  try{
  const choices=await shippingChoices(account,draft,basket),carrier=choices.find(item=>item.carrierId===rate.carrierId);
  if(!carrier||carrier.revision!==rate.carrierRevision||carrier.name!==rate.carrierName)fail("NATIVE_CARRIER_CHANGED");
  const fresh=await readRate(draft,carrier,rate.wizardId);
  if(JSON.stringify(fresh)!==JSON.stringify(rate))fail("NATIVE_DELIVERY_RATE_CHANGED");
  const payments=await search("payment.transaction",[["company_id","=",1],["partner_id","=",draft.partnerId],["sale_order_ids","in",[draft.nativeOrderId]]],["state"]);
  if(payments.some(payment=>!["cancel","error"].includes(String(payment.state))))fail("NATIVE_DELIVERY_PAYMENT_STARTED");
  }catch(error){
   if(error instanceof CommerceError)throw new DeliveryRejectedBeforeMutation(error.code);
   throw error;
  }
  // The addon alone recalculates and applies the selected rate within one locked
  // native transaction. After an ambiguous reply this claim is lookup-only.
  await transport.confirmTestDelivery(deliveryRequest(draft,rate,operationKey));
  return appliedShipping(account,draft,basket,rate,operationKey);
 }

 return {quote,checkoutPreparation,checkoutReady,checkout,settlement,invoiceDocument,renewShippingDraft,refreshShippingDraft,shippingChoices,shippingRate,applyShipping,appliedShipping,get shippingConfirmationConfigured(){return Boolean(transport.confirmTestDelivery);}};
}
export type OdooMerchandiseGateway=ReturnType<typeof createOdooMerchandiseGateway>;


/** Opt-in wiring for an installed, tested addon. Never activated by environment guesses. */
export function guardedMerchandiseDeliveryBridge(rpc:OdooMerchandiseTransport["rpc"]){
 return async(expected:NativeDeliveryConfirmation)=>{
  const result=await rpc("choose.delivery.carrier","tngo_confirm_delivery",{
   ids:[expected.wizardId],expected,context:{allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true},
  });
  if(!result||typeof result!=="object"||Array.isArray(result))fail("NATIVE_DELIVERY_CONFIRMATION_UNVERIFIED");
  const reply=result as Record<string,unknown>;
  if(reply.operationKey!==expected.operationKey||reply.nativeOrderId!==expected.nativeOrderId||reply.mode!=="test")fail("NATIVE_DELIVERY_CONFIRMATION_UNVERIFIED");
  // This declaration is emitted only after the addon's savepoint rollback.
  // Transport errors and unexpected responses remain ambiguous and lookup-only.
  if(reply.applied===false&&typeof reply.code==="string"&&["NATIVE_DELIVERY_ORDER_CHANGED","NATIVE_DELIVERY_RATE_CHANGED","NATIVE_DELIVERY_PAYMENT_STARTED","NATIVE_DELIVERY_SELECTION_CHANGED"].includes(reply.code))throw new DeliveryRejectedBeforeMutation(reply.code);
  if(reply.applied!==true||Object.keys(reply).sort().join(",")!=="applied,mode,nativeOrderId,operationKey")fail("NATIVE_DELIVERY_CONFIRMATION_UNVERIFIED");
  return reply;
 };
}
