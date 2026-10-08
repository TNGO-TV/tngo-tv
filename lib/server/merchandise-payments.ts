import {CommerceError} from "../domain/commerce-policy";
import {validateMerchandisePaymentSession} from "../domain/merchandise-payment-session";
import type {MerchandisePaymentSession} from "../domain/merchandise-payment-session";
import type {createMerchandiseCommerce} from "./merchandise-commerce";
import type {createMerchandisePaymentOperations} from "./merchandise-payment-operations";
import type {createOdooOnlineCompletionBridge} from "./odoo-online-merchandise-completion";
type Commerce=ReturnType<typeof createMerchandiseCommerce>;
type Operations=ReturnType<typeof createMerchandisePaymentOperations>;
export function createMerchandisePayments({commerce,operations,complete,origin}:{commerce:Commerce;operations:Operations;complete:ReturnType<typeof createOdooOnlineCompletionBridge>;origin:string}){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const approved=new URL(origin);if(approved.protocol!=="https:"||approved.origin!==origin)throw new CommerceError("PAYMENT_ORIGIN_INVALID",503);
 async function execute(account:string,orderId:string,input:unknown){
  if(!input||typeof input!=="object"||Array.isArray(input))throw new CommerceError("PAYMENT_REQUEST_INVALID",400);
  const v=structuredClone(input) as Record<string,unknown>;
  const keys=v.action==="advance"||v.action==="refresh"?"accountScope action expectedOperationVersion expectedVersion operationId":"accountScope action expectedVersion";
  if(Object.keys(v).sort().join(" ")!==keys||!["begin","advance","refresh"].includes(String(v.action)))throw new CommerceError("PAYMENT_REQUEST_INVALID",400);
  let order=await commerce.getOrder(account,orderId);
  if(v.accountScope!==order.accountScope)throw new CommerceError("ACCOUNT_CHANGED",409);
  if(v.expectedVersion!==order.version)throw new CommerceError("ORDER_CHANGED",409);
  if(order.paymentVerified){
   if(v.action!=="refresh")throw new CommerceError("PAYMENT_ALREADY_VERIFIED",409);
   order=await commerce.refresh(account,orderId,{accountScope:order.accountScope,expectedVersion:order.version});
   return {order,operation:null,payment:null};
  }
  if(v.action==="begin")return {order,operation:await operations.begin(account,{orderId,expectedOrderVersion:order.version}),payment:null};
  if(typeof v.operationId!=="string"||!Number.isSafeInteger(v.expectedOperationVersion))throw new CommerceError("PAYMENT_REQUEST_INVALID",400);
  let operation=await operations.get(account,v.operationId);
  if(operation.orderId!==orderId||operation.version!==v.expectedOperationVersion)throw new CommerceError("PAYMENT_OPERATION_CHANGED",409);
  let payment:MerchandisePaymentSession|null=null;
  if(v.action==="advance"){
   const result=await operations.advance(account,operation.operationId,operation.version);
   const {payment:transient,...projection}=result;operation=projection;
   if(transient){
    const accepted=await operations.completion(account,operation.operationId,operation.version);
    const current=await commerce.getOrder(account,orderId);
    if(current.version!==order.version||current.accountScope!==order.accountScope)throw new CommerceError("PAYMENT_ORDER_CHANGED",409);
    payment=validateMerchandisePaymentSession({schemaVersion:1,orderId,accountScope:order.accountScope,orderVersion:order.version,mode:"test",paymentIntentId:accepted.paymentIntentId,
     clientSecret:transient.clientSecret,publishableKey:transient.publishableKey,status:transient.status,appReturnUrl:origin+"/shop/orders/"+orderId},
     {orderId,accountScope:order.accountScope,orderVersion:order.version,origin});
   }
  }else if(operation.phase==="processed"&&!operation.pending){
   const accepted=await operations.completion(account,operation.operationId,operation.version);
   try{await complete(accepted.processing,accepted.paymentIntentId);}catch(error){
    if(!(error instanceof CommerceError)||error.code!=="NATIVE_CHECKOUT_RECORDING_NOT_READY")throw error;
    return {order,operation,payment:null};
   }
   order=await commerce.refreshVerifiedPayment(account,orderId,{accountScope:order.accountScope,expectedVersion:order.version},async()=>({...await operations.completionGuards(account,operation.operationId,operation.version),nativeTransactionId:accepted.processing.transactionId}));
  }
  return {order,operation,payment};
 }
 return Object.freeze({execute,origin});
}
