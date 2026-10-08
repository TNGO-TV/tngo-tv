import {CommerceError} from "../domain/commerce-policy";
import type {NativeMerchandiseQuote,NativeMerchandiseSettlement} from "../domain/merchandise";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createMerchandiseAccountMappings} from "./merchandise-account-mappings";
import {createMerchandisePaymentSource,validateMerchandisePaymentBinding,type MerchandisePaymentSource} from "./merchandise-payment-operation-source";
type Database=D1Database|D1DatabaseSession;
type Row=Record<string,unknown>;
type Order=Row&{id:string;account_user_id:string;version:number;status:string;basket_json:string;native_json:string;checkout_json:null;settlement_json:string;operation_token:string;request_sha256:string};
type Payment=Row&{id:string;order_id:string;account_user_id:string;source_order_version:number;source_json:string;source_sha256:string;preparation_json:string;preparation_sha256:string;binding_json:string;binding_sha256:string;version:number;phase:string;native_transaction_id:number;payment_intent_id:string;lease_token:null};
const stable=creatorPostingCanonical,TOPIC="tngo.odoo.merchandise.payment.inactive";
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
function fail(code="REFUND_LOCAL_SOURCE_INVALID",status=409):never{throw new CommerceError(code,status);}
function parsed<T>(value:string):T{try{return JSON.parse(value) as T;}catch{fail("REFUND_LOCAL_RECEIPT_INVALID",503);}}
/** Private owner-only paid source. This reads retained checkout evidence after the
 * order is paid; it never calls the customer/quoted-only completion accessor. */
export function createMerchandiseRefundLocalSource({db}:{db:Database}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const mappings=createMerchandiseAccountMappings({db}),payments=createMerchandisePaymentSource(db);
 function exactRow(table:"merchandise_orders"|"merchandise_payment_operations",row:Row){
  const entries=Object.entries(row);if(!entries.length||entries.some(([key])=>!/^[a-z_][a-z0-9_]*$/.test(key)))fail();
  return db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM "+table+" WHERE "+entries.map(([key])=>key+" IS ?").join(" AND ")+") THEN 1 ELSE json_extract('refund source changed','$') END").bind(...entries.map(([,v])=>v));
 }
 async function capture(accountUserId:string,orderId:string,expectedOrderVersion:number){
  if(!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(accountUserId)||!/^merch_[a-f0-9]{64}$/.test(orderId)||!positive(expectedOrderVersion))fail();
  const authority=await mappings.captureForOwner(accountUserId);
  const order=await db.prepare("SELECT * FROM merchandise_orders WHERE id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(orderId,accountUserId).first<Order>();
  if(!order||order.version!==expectedOrderVersion||!["paid","partially_refunded"].includes(order.status)||typeof order.native_json!=="string"||typeof order.settlement_json!=="string"||order.checkout_json!==null)fail("REFUND_PAID_ORDER_REQUIRED");
  const orderPayload=JSON.stringify({status:order.status,native:order.native_json,checkout:null,settlement:order.settlement_json}),orderHash=await sha256Hex(orderPayload);
  const orderReceipt=await db.prepare("SELECT payload_json AS payload,receipt_sha256 AS hash FROM merchandise_order_events WHERE organization_id='org_tngo' AND account_user_id=? AND order_id=? AND order_version=?").bind(accountUserId,orderId,order.version).first<{payload:string;hash:string}>();
  if(!orderReceipt||orderReceipt.payload!==orderPayload||orderReceipt.hash!==orderHash)fail("REFUND_LOCAL_RECEIPT_INVALID",503);
  const payment=await db.prepare("SELECT * FROM merchandise_payment_operations WHERE order_id=? AND account_user_id=? AND organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'").bind(orderId,accountUserId).first<Payment>();
  if(!payment||payment.phase!=="processed"||payment.lease_token!==null||!positive(payment.native_transaction_id)||!/^pi_[A-Za-z0-9]{1,180}$/.test(payment.payment_intent_id)||payment.source_order_version>=order.version)fail("REFUND_PROCESSED_PAYMENT_REQUIRED");
  const paymentPayload=stable(payment),paymentHash=await sha256Hex(paymentPayload),eventId=payment.id+":"+payment.version;
  const pairSql="SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json AND o.topic=? WHERE a.id=? AND a.organization_id='org_tngo' AND a.entity_type='merchandise_payment_operation' AND a.entity_id=? AND a.action='merchandise.payment.operation' AND a.actor_email='merchandise-payment@tngo.internal' AND a.request_id=? AND a.payload_json=?";
  const pairArgs=[TOPIC,eventId,payment.id,paymentHash,paymentPayload];
  if(!await db.prepare(pairSql).bind(...pairArgs).first()||payment.id!=="merch_payment_"+await sha256Hex(stable(["tngo-merchandise-payment-v1","org_tngo",orderId]))||await sha256Hex(payment.source_json)!==payment.source_sha256||await sha256Hex(payment.binding_json)!==payment.binding_sha256)fail("REFUND_LOCAL_RECEIPT_INVALID",503);
  const source=parsed<MerchandisePaymentSource>(payment.source_json),binding=validateMerchandisePaymentBinding(parsed(payment.binding_json),accountUserId);
  if(source.order.id!==orderId||source.order.account_user_id!==accountUserId||source.order.version!==payment.source_order_version||source.order.status!=="quoted"||source.order.native_json!==order.native_json||source.order.basket_json!==order.basket_json||stable(binding)!==stable(authority.approvedAccount.binding))fail("REFUND_ECONOMIC_SOURCE_CHANGED");
  const preparation=await payments.preparation(parsed(payment.preparation_json),source,binding);
  if(preparation.requestSha256!==payment.preparation_sha256)fail("REFUND_LOCAL_RECEIPT_INVALID",503);
  const quote=parsed<NativeMerchandiseQuote>(order.native_json),settlement=parsed<NativeMerchandiseSettlement>(order.settlement_json);
  if(settlement.paid!==true||settlement.disputed!==false||settlement.nativeOrderId!==quote.nativeOrderId||settlement.paymentTransactionId!==payment.native_transaction_id||settlement.currency!=="USD"||settlement.grossMinor!==quote.totalMinor||!Number.isSafeInteger(settlement.refundedMinor)||settlement.refundedMinor<0||settlement.refundedMinor>=settlement.grossMinor||order.status!==(settlement.refundedMinor>0?"partially_refunded":"paid")||!Array.isArray(settlement.invoiceIds)||settlement.invoiceIds.length!==1||!settlement.invoiceIds.every(positive))fail("REFUND_PAID_ORDER_REQUIRED");
  const orderReceiptGuard=db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM merchandise_order_events WHERE organization_id='org_tngo' AND account_user_id=? AND order_id=? AND order_version=? AND payload_json=? AND receipt_sha256=?) THEN 1 ELSE json_extract('refund paid receipt changed','$') END").bind(accountUserId,orderId,order.version,orderPayload,orderHash);
  const paymentReceiptGuard=db.prepare("SELECT CASE WHEN EXISTS("+pairSql+") THEN 1 ELSE json_extract('refund payment receipt changed','$') END").bind(...pairArgs);
  const heldSql="SELECT 1 FROM merchandise_refund_operations WHERE order_id=? AND organization_id=\'org_tngo\' AND phase=\'accounting_verified\' AND (provider_status IS NOT \'succeeded\' OR lease_token IS NOT NULL)";
  if(await db.prepare(heldSql).bind(order.id).first())fail("REFUND_COMPLETED_HISTORY_HELD");
  const heldGuard=db.prepare("SELECT CASE WHEN NOT EXISTS("+heldSql+") THEN 1 ELSE json_extract(\'completed refund is held\',\'$\') END").bind(order.id);
  const guardStatements=[heldGuard,...authority.guardStatements,exactRow("merchandise_orders",order),orderReceiptGuard,exactRow("merchandise_payment_operations",payment),paymentReceiptGuard];
  async function assertCurrent(){
   await authority.assertCurrent();
   try{await db.batch(guardStatements);}catch{fail("REFUND_LOCAL_SOURCE_CHANGED");}
   await authority.assertCurrent();
  }
  const retained={order,orderReceipt,payment,preparation,binding,actor:authority.actor,approvedAccount:authority.approvedAccount};
  const sourceSha256=await sha256Hex(stable(retained));await assertCurrent();
  return {snapshot:structuredClone(retained),sourceSha256,quote:structuredClone(quote),settlement:structuredClone(settlement),approvedAccount:structuredClone(authority.approvedAccount),
   paidJournal:{transactionId:payment.native_transaction_id,paymentIntentId:payment.payment_intent_id,preparationSha256:payment.preparation_sha256},actor:authority.actor,guardStatements,assertCurrent};
 }
 return {capture};
}
