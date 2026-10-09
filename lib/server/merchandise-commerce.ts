import { CommerceError, allocateGrossRevenue } from "../domain/commerce-policy";
import { exactMerchandiseObject, parseCartLines, merchandiseSubtotal, type MerchandiseLine, type NativeMerchandiseQuote, type NativeMerchandiseCheckout, type NativeMerchandiseSettlement } from "../domain/merchandise";
import { sha256Hex } from "./crypto";
import { resolveMerchandiseLines } from "./merchandise-catalog";
import { createMerchandiseShipping } from "./merchandise-shipping";
import type { OdooMerchandiseGateway } from "./odoo-merchandise-native";
type Database=D1Database|D1DatabaseSession;
type Cart={version:number;lines_json:string};
type Order={id:string;account_user_id:string;request_sha256:string;version:number;status:string;basket_json:string;native_json:string|null;checkout_json:string|null;settlement_json:string|null;operation_token:string;created_at:string;updated_at:string};
export function merchandiseAccount(account:string){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!/^clerk:user_[A-Za-z0-9]+$/.test(account)||account.length>200)throw new CommerceError("ACCOUNT_REQUIRED",401);
}
export async function merchandiseAccountScope(account:string){merchandiseAccount(account);return sha256Hex(JSON.stringify(["tngo-merchandise-account-v1","org_tngo",1,1,account]));}
function version(value:unknown){if(!Number.isSafeInteger(value)||Number(value)<0)throw new CommerceError("CART_VERSION_REQUIRED",409);return Number(value);}
function key(value:unknown){if(typeof value!=="string"||!/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(value))throw new CommerceError("IDEMPOTENCY_KEY_REQUIRED");return value;}
export function createMerchandiseCommerce(options:{db:Database;gateway?:OdooMerchandiseGateway;resolve?:typeof resolveMerchandiseLines;paymentConfigured?:boolean}){
 const db=options.db,resolve=options.resolve??resolveMerchandiseLines,gateway=options.gateway,shipping=createMerchandiseShipping(db,gateway);
 async function scope(account:string,input:Record<string,unknown>){
  merchandiseAccount(account);
  if(input.accountScope!==await merchandiseAccountScope(account))throw new CommerceError("ACCOUNT_CHANGED",409);
 }
 const readCart=(account:string)=>db.prepare("SELECT version,lines_json FROM merchandise_carts WHERE organization_id='org_tngo' AND account_user_id=?").bind(account).first<Cart>();
 async function cart(account:string){
  merchandiseAccount(account);const row=await readCart(account),lines=parseCartLines(row?JSON.parse(row.lines_json):[]);
  let current:MerchandiseLine[]|null=null;
  try{current=await resolve(lines);}catch(error){if(!(error instanceof CommerceError))throw error;}
  return {accountScope:await merchandiseAccountScope(account),version:row?.version??0,lines,
   items:current?.map(item=>({storefront:item.storefront,storefrontKey:item.storefrontKey,title:item.title,quantity:item.quantity,unitPriceMinor:item.unitPriceMinor,currency:item.currency}))??[],
   subtotalMinor:current?merchandiseSubtotal(current):null,currency:"USD" as const,pricingStatus:current?"current" as const:"unavailable" as const,
   checkout:gateway?"test_configured" as const:"not_configured" as const,taxMinor:null,shippingMinor:null};
 }
 async function saveCart(account:string,value:unknown){
  const input=exactMerchandiseObject(value,"accountScope expectedVersion lines");await scope(account,input);
  const expected=version(input.expectedVersion),lines=parseCartLines(input.lines),encoded=JSON.stringify(lines);
  await resolve(lines);const stamp=new Date().toISOString();
  const write=db.prepare("INSERT INTO merchandise_carts(organization_id,account_user_id,version,lines_json,updated_at) SELECT 'org_tngo',?,1,?,? WHERE ?=0 ON CONFLICT(organization_id,account_user_id) DO UPDATE SET version=merchandise_carts.version+1,lines_json=excluded.lines_json,updated_at=excluded.updated_at WHERE merchandise_carts.version=?")
   .bind(account,encoded,stamp,expected,expected);
  // Existing carts use a guarded UPDATE; first creation cannot silently replace an existing version.
  const operation=expected===0?write:db.prepare("UPDATE merchandise_carts SET version=version+1,lines_json=?,updated_at=? WHERE organization_id='org_tngo' AND account_user_id=? AND version=?").bind(encoded,stamp,account,expected);
  try{await db.batch([operation,db.prepare("SELECT json(CASE WHEN EXISTS(SELECT 1 FROM merchandise_carts WHERE organization_id='org_tngo' AND account_user_id=? AND version=? AND lines_json=? AND updated_at=?) THEN '{}' ELSE 'cart conflict' END)").bind(account,expected+1,encoded,stamp)]);}catch{throw new CommerceError("CART_CHANGED",409);}
  return cart(account);
 }
 async function readOrder(account:string,id:string){
  merchandiseAccount(account);
  if(!/^merch_[a-f0-9]{64}$/.test(id))throw new CommerceError("ORDER_NOT_FOUND",404);
  const row=await db.prepare("SELECT * FROM merchandise_orders WHERE organization_id='org_tngo' AND company_id=1 AND website_id=1 AND account_user_id=? AND id=?").bind(account,id).first<Order>();
  if(!row)throw new CommerceError("ORDER_NOT_FOUND",404);
  if(row.version>1){
   const event=await db.prepare("SELECT payload_json,receipt_sha256 FROM merchandise_order_events WHERE organization_id='org_tngo' AND account_user_id=? AND order_id=? AND order_version=?").bind(account,id,row.version).first<{payload_json:string;receipt_sha256:string}>();
   const payload=JSON.stringify({status:row.status,native:row.native_json,checkout:row.checkout_json,settlement:row.settlement_json});
   if(!event||event.payload_json!==payload||event.receipt_sha256!==await sha256Hex(payload))throw new CommerceError("ORDER_RECEIPT_INVALID",503);
  }
  return row;
 }
 function project(row:Order){
  const quote=row.native_json?JSON.parse(row.native_json) as NativeMerchandiseQuote:null;
  const checkout=row.checkout_json?JSON.parse(row.checkout_json) as NativeMerchandiseCheckout:null;
  const settlement=row.settlement_json?JSON.parse(row.settlement_json) as NativeMerchandiseSettlement:null;
  return {orderId:row.id,version:row.version,status:settlement?.paid&&settlement.disputed?"disputed":row.status,
   settlementStatus:!settlement?.paid?"unverified" as const:settlement.disputed?"held" as const:settlement.refundedMinor===settlement.grossMinor?"refunded" as const:"unreleased" as const,mode:"test" as const,deliveryConfigured:Boolean(gateway),
   items:(JSON.parse(row.basket_json) as MerchandiseLine[]).map(item=>({title:item.title,quantity:item.quantity,unitPriceMinor:item.unitPriceMinor,currency:item.currency})),
   totals:quote?{subtotalMinor:quote.subtotalMinor,taxMinor:quote.taxMinor,shippingMinor:quote.shippingMinor,totalMinor:quote.totalMinor,currency:quote.currency}:null,
   checkoutUrl:checkout&&Date.parse(checkout.expiresAt)>Date.now()&&row.status==="payment_pending"?checkout.url:null,
   invoices:settlement?.paid?{status:"verified" as const,count:settlement.invoiceIds.length}:{status:"pending" as const,count:null},
   documents:settlement?.paid?[
    ...settlement.invoiceIds.map((_,index)=>({key:"invoice-"+(index+1),label:"Invoice "+(index+1),kind:"invoice" as const})),
    ...settlement.creditNoteIds.map((_,index)=>({key:"credit-"+(index+1),label:"Credit note "+(index+1),kind:"credit" as const})),
   ]:[],
   refund:settlement?.paid?{amountMinor:settlement.refundedMinor,currency:"USD" as const}:null,
   fulfilment:settlement?.paid?settlement.fulfilment.map(item=>({state:item.state})):[],
   paymentVerified:Boolean(settlement?.paid),allocation:settlement?.paid?allocateGrossRevenue("merchandise",settlement.grossMinor,settlement.refundedMinor):null,
   createdAt:row.created_at,updatedAt:row.updated_at};
 }
 const paymentRow=(account:string,id:string)=>db.prepare("SELECT id,version,phase,lease_token FROM merchandise_payment_operations WHERE order_id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(id,account).first<{id:string;version:number;phase:string;lease_token:string|null}>();
 const refundPending=(account:string,id:string)=>db.prepare("SELECT id FROM merchandise_refund_operations WHERE order_id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test' AND (phase<>'accounting_verified' OR provider_status IS NOT 'succeeded' OR lease_token IS NOT NULL) LIMIT 1").bind(id,account).first<{id:string}>();
 const noRefundGuard=(id:string)=>db.prepare("SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM merchandise_refund_operations WHERE order_id=? AND (phase<>'accounting_verified' OR provider_status IS NOT 'succeeded' OR lease_token IS NOT NULL)) THEN 1 ELSE json_extract('refund already started','$') END").bind(id);
 const noPaymentGuard=(id:string)=>db.prepare("SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM merchandise_payment_operations WHERE order_id=?) THEN 1 ELSE json_extract('payment already started','$') END").bind(id);
 async function getOrder(account:string,id:string){
  const row=await readOrder(account,id),delivery=shipping.publicState(await shipping.read(account,id));
  const projected=project(row),payment=await paymentRow(account,id);
  return {...projected,refundPending:Boolean(await refundPending(account,id)),paymentConfigured:options.paymentConfigured===true,paymentOperation:payment?{operationId:payment.id,version:payment.version,phase:payment.phase,pending:payment.lease_token!==null}:null,...(delivery&&delivery.state!=="applied"?{totals:null}:{}),status:delivery&&delivery.state!=="applied"?delivery.state:projected.status,delivery,accountScope:await merchandiseAccountScope(account)};
 }
 async function transition(account:string,row:Order,status:string,fields:{native?:NativeMerchandiseQuote;checkout?:NativeMerchandiseCheckout;settlement?:NativeMerchandiseSettlement},token=crypto.randomUUID(),additional:D1PreparedStatement[]=[]){
  const now=new Date().toISOString(),next=row.version+1;
  const native=fields.native?JSON.stringify(fields.native):row.native_json,checkout=fields.checkout?JSON.stringify(fields.checkout):row.checkout_json,settlement=fields.settlement?JSON.stringify(fields.settlement):row.settlement_json;
  const payload=JSON.stringify({status,native,checkout,settlement}),receipt=await sha256Hex(payload),event="merch_event_"+crypto.randomUUID();
  try{
   await db.batch([
    ...additional,
    db.prepare("UPDATE merchandise_orders SET status=?,native_json=?,checkout_json=?,settlement_json=?,operation_token=?,version=version+1,updated_at=? WHERE id=? AND organization_id='org_tngo' AND account_user_id=? AND version=? AND operation_token=?").bind(status,native,checkout,settlement,token,now,row.id,account,row.version,row.operation_token),
    db.prepare("INSERT INTO merchandise_order_events(id,organization_id,order_id,account_user_id,action,order_version,receipt_sha256,payload_json,created_at) SELECT ?,'org_tngo',?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM merchandise_orders WHERE id=? AND account_user_id=? AND version=? AND operation_token=?)").bind(event,row.id,account,status,next,receipt,payload,now,row.id,account,next,token),
    db.prepare("SELECT json(CASE WHEN EXISTS(SELECT 1 FROM merchandise_orders o JOIN merchandise_order_events e ON e.order_id=o.id AND e.account_user_id=o.account_user_id AND e.order_version=o.version WHERE o.id=? AND o.organization_id='org_tngo' AND o.account_user_id=? AND o.version=? AND o.operation_token=? AND e.id=? AND e.receipt_sha256=?) THEN '{}' ELSE 'order conflict' END)").bind(row.id,account,next,token,event,receipt),
   ]);
  }catch{/* A committed batch may lose its acknowledgement. Recover only this exact event below. */}
  const current=await readOrder(account,row.id);
  const saved=await db.prepare("SELECT id FROM merchandise_order_events WHERE id=? AND order_id=? AND account_user_id=? AND order_version=? AND payload_json=? AND receipt_sha256=?").bind(event,row.id,account,next,payload,receipt).first();
  if(!saved||current.version!==next||current.operation_token!==token||current.status!==status||current.native_json!==native||current.checkout_json!==checkout||current.settlement_json!==settlement)throw new CommerceError("ORDER_CHANGED",409);
  return current;
 }
 async function prepare(account:string,value:unknown){
  const input=exactMerchandiseObject(value,"accountScope expectedCartVersion idempotencyKey");await scope(account,input);
  if(!gateway)throw new CommerceError("NATIVE_CHECKOUT_NOT_CONFIGURED",503);
  const expected=version(input.expectedCartVersion),idempotencyKey=key(input.idempotencyKey);
  const hash=await sha256Hex(JSON.stringify([account,expected,idempotencyKey])),id="merch_"+await sha256Hex(JSON.stringify(["org_tngo",account,idempotencyKey]));
  let row=await db.prepare("SELECT * FROM merchandise_orders WHERE organization_id='org_tngo' AND account_user_id=? AND id=?").bind(account,id).first<Order>();
  if(row&&row.request_sha256!==hash)throw new CommerceError("IDEMPOTENCY_CONFLICT",409);
  let allowCreate=false;
  if(!row){
   const current=await readCart(account);
   if(!current||current.version!==expected)throw new CommerceError("CART_CHANGED",409);
   const basket=await resolve(parseCartLines(JSON.parse(current.lines_json)));
   if(!basket.length)throw new CommerceError("CART_EMPTY");
   const stamp=new Date().toISOString(),token=crypto.randomUUID(),encoded=JSON.stringify(basket);
   try{
    await db.batch([
     db.prepare("INSERT INTO merchandise_orders(id,organization_id,company_id,website_id,account_user_id,idempotency_key,request_sha256,cart_version,version,status,basket_json,operation_token,created_at,updated_at) SELECT ?,'org_tngo',1,1,?,?,?,?,1,'preparing',?,?,?,? WHERE EXISTS(SELECT 1 FROM merchandise_carts WHERE organization_id='org_tngo' AND account_user_id=? AND version=? AND lines_json=?)").bind(id,account,idempotencyKey,hash,expected,encoded,token,stamp,stamp,account,expected,current.lines_json),
     db.prepare("SELECT json(CASE WHEN EXISTS(SELECT 1 FROM merchandise_orders WHERE id=? AND account_user_id=? AND operation_token=?) THEN '{}' ELSE 'order conflict' END)").bind(id,account,token),
    ]);
   }catch{
    row=await db.prepare("SELECT * FROM merchandise_orders WHERE organization_id='org_tngo' AND account_user_id=? AND id=?").bind(account,id).first<Order>();
    if(!row||row.request_sha256!==hash)throw new CommerceError("ORDER_CHANGED",409);
   }
   row=await readOrder(account,id);
  }
  if(!["preparing","outcome_unknown"].includes(row.status)||row.native_json||await shipping.read(account,id))return getOrder(account,id);
  const basket=JSON.parse(row.basket_json) as MerchandiseLine[];
  // A persisted preparing row has never been authorized to call the native writer.
  // Claim it with CAS even when the initial INSERT acknowledgement was lost.
  // Once claimed, all other requests remain lookup-only for unknown outcomes.
  if(row.status==="preparing"){
   const claimToken=crypto.randomUUID(),claimVersion=row.version+1;
   try{row=await transition(account,row,"outcome_unknown",{},claimToken);}
   catch(error){
    // A lost acknowledgement of our exact audited claim may be recovered by
    // this request only. A competing or later request cannot reuse this token.
    const claimed=await readOrder(account,id);
    if(claimed.status!=="outcome_unknown"||claimed.version!==claimVersion||claimed.operation_token!==claimToken||claimed.native_json)throw error;
    row=claimed;
   }
   allowCreate=true;
  }
  try{
   const current=await resolve(basket.map(({storefront,storefrontKey,quantity})=>({storefront,storefrontKey,quantity})));
   if(JSON.stringify(current)!==row.basket_json)throw new CommerceError("CART_PRODUCT_CHANGED",409);
   const quote=await gateway.quote(account,"tngo:merchandise:"+id,basket,allowCreate,true);
   if(!quote)return getOrder(account,id);
   if("stage" in quote){await shipping.register(account,row,quote);return getOrder(account,id);}
   row=await transition(account,row,"quoted",{native:quote});
  }catch(error){if(error instanceof CommerceError)throw error;throw new CommerceError("NATIVE_OUTCOME_UNKNOWN",503);}
  return getOrder(account,id);
 }
 async function checkout(account:string,id:string,value:unknown){
  const input=exactMerchandiseObject(value,"accountScope expectedVersion");await scope(account,input);
  if(!gateway)throw new CommerceError("NATIVE_CHECKOUT_NOT_CONFIGURED",503);
  let row=await readOrder(account,id);
  if(row.version!==version(input.expectedVersion))throw new CommerceError("ORDER_CHANGED",409);
  if(await paymentRow(account,id))throw new CommerceError("PAYMENT_ALREADY_STARTED",409);
  if(row.status==="payment_pending")return getOrder(account,id);
  if(row.status!=="quoted"||!row.native_json)throw new CommerceError("ORDER_NOT_QUOTED",409);
  const delivery=await shipping.read(account,id);
  if(delivery&&delivery.state!=="applied")throw new CommerceError("DELIVERY_REVIEW_REQUIRED",409);
  const basket=JSON.parse(row.basket_json) as MerchandiseLine[],quote=JSON.parse(row.native_json) as NativeMerchandiseQuote;
  const current=await resolve(basket.map(({storefront,storefrontKey,quantity})=>({storefront,storefrontKey,quantity})));
  if(JSON.stringify(current)!==row.basket_json)throw new CommerceError("CART_PRODUCT_CHANGED",409);
  if(delivery){
   const applied=await gateway.appliedShipping(account,JSON.parse(delivery.draft_json),basket,JSON.parse(delivery.selection_json!),"tngo:merchandise:shipping:"+id+":"+(delivery.version-1));
   if(!applied||JSON.stringify(applied)!==row.native_json)throw new CommerceError("NATIVE_QUOTE_CHANGED",409);
  }
  const checked=await gateway.quote(account,quote.reference,basket,false);
  if(!checked||JSON.stringify(checked)!==row.native_json)throw new CommerceError("NATIVE_QUOTE_CHANGED",409);
  await gateway.checkoutReady(account,quote);
  const deliveryGuard=delivery
   ?db.prepare("SELECT json(CASE WHEN EXISTS(SELECT 1 FROM merchandise_shipping WHERE order_id=? AND account_user_id=? AND state=\'applied\' AND version=? AND operation_token=?) THEN \'{}\' ELSE \'delivery conflict\' END)").bind(id,account,delivery.version,delivery.operation_token)
   :db.prepare("SELECT json(CASE WHEN NOT EXISTS(SELECT 1 FROM merchandise_shipping WHERE order_id=?) THEN \'{}\' ELSE \'delivery conflict\' END)").bind(id);
  row=await transition(account,row,"checkout_pending",{},crypto.randomUUID(),[noPaymentGuard(id),deliveryGuard]);
  try{
   const result=await gateway.checkout(account,quote,"tngo:merchandise:checkout:"+id,true,basket);
   if(!result)return getOrder(account,id);
   await transition(account,row,"payment_pending",{checkout:result});
  }catch(error){if(error instanceof CommerceError)throw error;throw new CommerceError("NATIVE_OUTCOME_UNKNOWN",503);}
  return getOrder(account,id);
 }
 async function reconcile(account:string,id:string,value:unknown,paymentGuards?:()=>Promise<{sourceOrderVersion:number;nativeTransactionId:number;statements:D1PreparedStatement[]}>){
  const input=exactMerchandiseObject(value,"accountScope expectedVersion");await scope(account,input);
  if(!gateway)throw new CommerceError("NATIVE_CHECKOUT_NOT_CONFIGURED",503);
  const row=await readOrder(account,id);
  if(row.version!==version(input.expectedVersion))throw new CommerceError("ORDER_CHANGED",409);
  if(!row.native_json)throw new CommerceError("NATIVE_ORDER_NOT_CONFIRMED",409);
  if(await refundPending(account,id))return getOrder(account,id);
  const operation=await paymentRow(account,id);
  if(operation&&row.status==="quoted"&&!paymentGuards)throw new CommerceError("PAYMENT_CONFIRMATION_REQUIRED",409);
  if(paymentGuards&&(!operation||row.status!=="quoted"))throw new CommerceError("PAYMENT_ORDER_CHANGED",409);
  const delivery=await shipping.read(account,id);if(delivery&&delivery.state!=="applied")throw new CommerceError("DELIVERY_REVIEW_REQUIRED",409);
  const quote=JSON.parse(row.native_json) as NativeMerchandiseQuote,evidence=await gateway.settlement(account,quote,row.checkout_json?JSON.parse(row.checkout_json) as NativeMerchandiseCheckout:null);
  const previous=row.settlement_json?JSON.parse(row.settlement_json) as NativeMerchandiseSettlement:null;
  if(previous&&(previous.paid&&!evidence.paid||evidence.refundedMinor<previous.refundedMinor))throw new CommerceError("NATIVE_EVIDENCE_REGRESSED",409);
  if(evidence.grossMinor!==quote.totalMinor||evidence.nativeOrderId!==quote.nativeOrderId||evidence.currency!=="USD")throw new CommerceError("NATIVE_EVIDENCE_CHANGED",409);
  const status=evidence.paid?(evidence.refundedMinor===evidence.grossMinor?"refunded":evidence.refundedMinor>0?"partially_refunded":"paid"):row.status;
  // Keep the accepted source intact while native accounting is pending.
  if(!evidence.paid&&row.status==="quoted")return getOrder(account,id);
  const guards=paymentGuards?await paymentGuards():null;
  if(guards&&(guards.sourceOrderVersion!==row.version||guards.nativeTransactionId!==evidence.paymentTransactionId))throw new CommerceError("PAYMENT_ORDER_CHANGED",409);
  if(JSON.stringify(evidence)!==row.settlement_json)await transition(account,row,status,{settlement:evidence},crypto.randomUUID(),[noRefundGuard(id),...(guards?.statements??(row.status==="quoted"?[noPaymentGuard(id)]:[]))]);
  return getOrder(account,id);
 }
 const refresh=(account:string,id:string,value:unknown)=>reconcile(account,id,value);
 const refreshVerifiedPayment=(account:string,id:string,value:unknown,guards:()=>Promise<{sourceOrderVersion:number;nativeTransactionId:number;statements:D1PreparedStatement[]}>)=>reconcile(account,id,value,guards);
 async function delivery(account:string,id:string,value:unknown,action:"options"|"rate"|"confirm"){
  const input=exactMerchandiseObject(value,action==="rate"?"accountScope expectedVersion expectedShippingVersion carrierKey":"accountScope expectedVersion expectedShippingVersion");await scope(account,input);
  const row=await readOrder(account,id);
  if(row.version!==version(input.expectedVersion)||!["outcome_unknown","quoted"].includes(row.status))throw new CommerceError("ORDER_CHANGED",409);
  if(await paymentRow(account,id))throw new CommerceError("PAYMENT_ALREADY_STARTED",409);
  const basket=JSON.parse(row.basket_json) as MerchandiseLine[];
  const current=await resolve(basket.map(({storefront,storefrontKey,quantity})=>({storefront,storefrontKey,quantity})));
  if(JSON.stringify(current)!==row.basket_json)throw new CommerceError("CART_PRODUCT_CHANGED",409);
  const expected=version(input.expectedShippingVersion);
  if(action==="options"){const choices=await shipping.choices(account,row,expected);return {order:await getOrder(account,id),choices};}
  if(action==="rate"){await shipping.rate(account,row,expected,input.carrierKey as string);return getOrder(account,id);}
  const result=await shipping.confirm(account,row,expected);
  if(result.quote&&result.applied)await transition(account,row,"quoted",{native:result.quote},crypto.randomUUID(),result.applied.items);
  return getOrder(account,id);
 }
 async function invoiceDocument(account:string,id:string,value:unknown){
  const input=exactMerchandiseObject(value,"accountScope expectedVersion documentKey");await scope(account,input);
  const row=await readOrder(account,id);
  if(row.version!==version(input.expectedVersion))throw new CommerceError("ORDER_CHANGED",409);
  if(!gateway)throw new CommerceError("NATIVE_DOCUMENTS_NOT_CONFIGURED",503);
  const match=typeof input.documentKey==="string"?/^(invoice|credit)-(100|[1-9][0-9]?)$/.exec(input.documentKey):null;
  if(!match)throw new CommerceError("INVOICE_DOCUMENT_NOT_FOUND",404);
  const evidence=row.settlement_json?JSON.parse(row.settlement_json) as NativeMerchandiseSettlement:null;
  const kind=match[1] as "invoice"|"credit",index=Number(match[2])-1;
  const nativeId=evidence?.paid?(kind==="invoice"?evidence.invoiceIds:evidence.creditNoteIds)[index]:undefined;
  if(!nativeId||!row.native_json)throw new CommerceError("INVOICE_DOCUMENT_NOT_FOUND",404);
  const document=await gateway.invoiceDocument(account,JSON.parse(row.native_json) as NativeMerchandiseQuote,kind,nativeId);
  const current=await readOrder(account,id);
  if(current.version!==row.version||current.operation_token!==row.operation_token)throw new CommerceError("ORDER_CHANGED",409);
  return {bytes:document.bytes,filename:"tngo-test-"+input.documentKey+".pdf"};
 }
 async function orders(account:string){
  merchandiseAccount(account);
  const result=await db.prepare("SELECT id FROM merchandise_orders WHERE organization_id='org_tngo' AND company_id=1 AND website_id=1 AND account_user_id=? ORDER BY created_at DESC,id DESC LIMIT 50").bind(account).all<{id:string}>();
  const orders=[];for(const row of result.results??[])orders.push(await getOrder(account,row.id));
  return {orders,accountScope:await merchandiseAccountScope(account)};
 }
 return {cart,saveCart,prepare,getOrder,checkout,refresh,refreshVerifiedPayment,orders,invoiceDocument,delivery};
}
