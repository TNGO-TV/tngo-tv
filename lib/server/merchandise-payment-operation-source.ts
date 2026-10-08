import {CommerceError} from "../domain/commerce-policy";
import type {NativeMerchandiseQuote,NativeMerchandiseDraft,NativeMerchandiseRate,MerchandiseLine} from "../domain/merchandise";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createMerchandiseShipping} from "./merchandise-shipping";
import {validateNativeCheckoutPreparation,type NativeCheckoutPreparation} from "./odoo-online-merchandise-checkout";
type Database=D1Database|D1DatabaseSession;
type ShippingRow=NonNullable<Awaited<ReturnType<ReturnType<typeof createMerchandiseShipping>["read"]>>>;
export type MerchandisePaymentBinding={accountUserId:string;companyId:1;websiteId:1;mode:"test";currency:"USD";partnerId:number;shippingPartnerId:number;providerId:number;paymentMethodId:number;stripeAccountId:string;stripeCustomerId:string;publishableKey:string;revision:number};
type Order={id:string;account_user_id:string;version:number;status:string;basket_json:string;native_json:string;checkout_json:null;settlement_json:null;operation_token:string;request_sha256:string};
export type MerchandisePaymentSource={order:Order;orderReceipt:{payload:string;hash:string};shipping:ShippingRow|null;shippingReceipt:{payload:string;hash:string}|null};
const stable=creatorPostingCanonical;
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
function fail(code:string):never{throw new CommerceError(code,409);}
export function validateMerchandisePaymentBinding(value:unknown,account:string):MerchandisePaymentBinding{
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).sort().join(" ")!=="accountUserId companyId currency mode partnerId paymentMethodId providerId publishableKey revision shippingPartnerId stripeAccountId stripeCustomerId websiteId")fail("PAYMENT_CUSTOMER_BINDING_REQUIRED");
 const b=structuredClone(value) as MerchandisePaymentBinding;
 if(b.accountUserId!==account||b.companyId!==1||b.websiteId!==1||b.mode!=="test"||b.currency!=="USD"
  ||![b.partnerId,b.shippingPartnerId,b.providerId,b.paymentMethodId,b.revision].every(positive)
  ||!/^pk_test_[A-Za-z0-9]{1,180}$/.test(b.publishableKey)||!/^acct_[A-Za-z0-9]{1,180}$/.test(b.stripeAccountId)||!/^cus_[A-Za-z0-9]{1,180}$/.test(b.stripeCustomerId))fail("PAYMENT_CUSTOMER_BINDING_REQUIRED");
 return b;
}
/** Pure calculation from the already accepted, receipt-verified applied shipping source. */
export async function merchandisePaymentDeliveryConfirmation(source:MerchandisePaymentSource):Promise<NativeCheckoutPreparation["expected"]["deliveryConfirmation"]>{
 const delivery=source.shipping;if(!delivery)return null;
   const draft=JSON.parse(delivery.draft_json) as NativeMerchandiseDraft,rate=JSON.parse(delivery.selection_json!) as NativeMerchandiseRate;
   const operationKey="tngo:merchandise:shipping:"+source.order.id+":"+(delivery.version-1);
   const expected={...(draft.previousConfirmation?{previousConfirmation:draft.previousConfirmation}:{}),wizardId:rate.wizardId,nativeOrderId:draft.nativeOrderId,partnerId:draft.partnerId,shippingPartnerId:draft.shippingPartnerId,
    carrierId:rate.carrierId,carrierRevision:rate.carrierRevision,orderRevision:draft.revision,addressRevision:draft.addressRevision,wizardRevision:rate.wizardRevision,
    orderFingerprint:draft.orderFingerprint,addressFingerprint:draft.addressFingerprint,deliveryPriceMinor:rate.deliveryPriceMinor,currency:"USD",companyId:1,websiteId:1,operationKey,mode:"test"};
   const requestSha256=await sha256Hex(JSON.stringify(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))));
 return {operationKey,requestSha256};
}
export function createMerchandisePaymentSource(db:Database){
 const shipping=createMerchandiseShipping(db);
 async function get(account:string,orderId:string):Promise<MerchandisePaymentSource>{
  if(!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(account)||!/^merch_[a-f0-9]{64}$/.test(orderId))fail("PAYMENT_ORDER_SCOPE_REQUIRED");
  const order=await db.prepare(`SELECT id,account_user_id,version,status,basket_json,native_json,checkout_json,settlement_json,operation_token,request_sha256 FROM merchandise_orders
   WHERE id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'`).bind(orderId,account).first<Order>();
  if(!order||order.status!=="quoted"||!order.native_json||order.checkout_json!==null||order.settlement_json!==null||order.version<2)fail("PAYMENT_ORDER_NOT_QUOTED");
  const event=await db.prepare(`SELECT payload_json AS payload,receipt_sha256 AS hash FROM merchandise_order_events
   WHERE organization_id='org_tngo' AND account_user_id=? AND order_id=? AND order_version=?`).bind(account,orderId,order.version).first<{payload:string;hash:string}>();
  const payload=JSON.stringify({status:order.status,native:order.native_json,checkout:null,settlement:null});
  if(!event||event.payload!==payload||event.hash!==await sha256Hex(payload))fail("PAYMENT_ORDER_RECEIPT_INVALID");
  const delivery=await shipping.read(account,orderId),basket=JSON.parse(order.basket_json) as MerchandiseLine[];
  if(!Array.isArray(basket)||!basket.length||basket.length>20||delivery&&delivery.state!=="applied"||!delivery&&basket.some(v=>v.kind!=="digital_book"))fail("PAYMENT_DELIVERY_REQUIRED");
  const deliveryPayload=delivery?JSON.stringify({state:delivery.state,draft:delivery.draft_json,selection:delivery.selection_json}):null;
  return {order,orderReceipt:event,shipping:delivery,shippingReceipt:deliveryPayload?{payload:deliveryPayload,hash:await sha256Hex(deliveryPayload)}:null};
 }
 function guard(source:MerchandisePaymentSource){
  const {order:o,shipping:s}=source;
  const sql=`SELECT CASE WHEN EXISTS(SELECT 1 FROM merchandise_orders o JOIN merchandise_order_events e ON e.order_id=o.id AND e.order_version=o.version
   AND e.organization_id=o.organization_id AND e.account_user_id=o.account_user_id WHERE o.id=? AND o.account_user_id=? AND o.organization_id='org_tngo' AND o.company_id=1 AND o.website_id=1 AND o.mode='test'
   AND o.version=? AND o.status='quoted' AND o.basket_json=? AND o.native_json=? AND o.checkout_json IS NULL AND o.settlement_json IS NULL AND o.operation_token=? AND o.request_sha256=?
   AND e.payload_json=? AND e.receipt_sha256=?) AND `;
  const args:unknown[]=[o.id,o.account_user_id,o.version,o.basket_json,o.native_json,o.operation_token,o.request_sha256,source.orderReceipt.payload,source.orderReceipt.hash];
  if(!s)return db.prepare(sql+"NOT EXISTS(SELECT 1 FROM merchandise_shipping WHERE order_id=?) THEN 1 ELSE json_extract('payment order changed','$') END").bind(...args,o.id);
  return db.prepare(sql+`EXISTS(SELECT 1 FROM merchandise_shipping s JOIN merchandise_shipping_events e ON e.order_id=s.order_id AND e.shipping_version=s.version
   AND e.account_user_id=s.account_user_id AND e.organization_id=s.organization_id WHERE s.order_id=? AND s.account_user_id=? AND s.organization_id='org_tngo' AND s.company_id=1 AND s.website_id=1
   AND s.version=? AND s.state='applied' AND s.draft_json=? AND s.selection_json=? AND s.operation_token=? AND e.payload_json=? AND e.receipt_sha256=?)
   THEN 1 ELSE json_extract('payment order changed','$') END`).bind(...args,o.id,o.account_user_id,s.version,s.draft_json,s.selection_json,s.operation_token,source.shippingReceipt!.payload,source.shippingReceipt!.hash);
 }
 async function preparation(raw:unknown,source:MerchandisePaymentSource,binding:MerchandisePaymentBinding):Promise<NativeCheckoutPreparation>{
  const p=await validateNativeCheckoutPreparation(raw),e=p.expected,q=JSON.parse(source.order.native_json) as NativeMerchandiseQuote;
  if(e.nativeOrderId!==q.nativeOrderId||e.partnerId!==q.partnerId||e.shippingPartnerId!==q.shippingPartnerId||e.totalMinor!==q.totalMinor||e.orderRevision!==q.revision
   ||e.operationKey!=="tngo:merchandise:checkout:"+source.order.id||q.reference!=="tngo:merchandise:"+source.order.id||q.currency!=="USD"
   ||p.orderSnapshot[8]!==q.subtotalMinor+q.shippingMinor||p.orderSnapshot[9]!==q.taxMinor
   ||e.partnerId!==binding.partnerId||e.shippingPartnerId!==binding.shippingPartnerId||e.providerId!==binding.providerId||e.paymentMethodId!==binding.paymentMethodId)fail("PAYMENT_PREPARATION_SOURCE_CHANGED");
  const lines=p.orderSnapshot[12] as unknown[][],merchandise=lines.filter(v=>v[8]===false).map(v=>({productId:v[2],quantity:v[3],unitPriceMinor:v[4]}));
  const sorted=(v:typeof merchandise)=>[...v].sort((a,b)=>Number(a.productId)-Number(b.productId));
  if(stable(sorted(merchandise))!==stable(sorted(q.lines)))fail("PAYMENT_PREPARATION_LINES_CHANGED");
  const delivery=source.shipping;
  if(!delivery){if(e.deliveryConfirmation!==null||q.shippingMinor!==0||lines.some(v=>v[8]))fail("PAYMENT_PREPARATION_DELIVERY_CHANGED");}
  else{
   const confirmation=await merchandisePaymentDeliveryConfirmation(source);
   if(stable(e.deliveryConfirmation)!==stable(confirmation)||q.deliveryAddressFingerprint!==e.addressFingerprint||lines.filter(v=>v[8]).length!==1
    ||lines.filter(v=>v[8]).some(v=>v[3]!==1||v[5]!==q.shippingMinor))fail("PAYMENT_PREPARATION_DELIVERY_CHANGED");
  }
  return p;
 }
 return {get,guard,preparation};
}
