import {CommerceError} from "../domain/commerce-policy";
import type {MerchandiseLine,NativeMerchandiseDraft,NativeMerchandiseRate} from "../domain/merchandise";
import {sha256Hex} from "./crypto";
import type {OdooMerchandiseGateway} from "./odoo-merchandise-native";
type Database=D1Database|D1DatabaseSession;
export type ShippingParent={id:string;account_user_id:string;version:number;status:string;operation_token:string;basket_json:string};
type ShippingRow={order_id:string;account_user_id:string;version:number;state:string;draft_json:string;selection_json:string|null;operation_token:string;created_at:string;updated_at:string};
type PendingSelection={carrierId:number;key:string};
function denied(code:string):never{throw new CommerceError(code,409);}
export function createMerchandiseShipping(db:Database,gateway?:OdooMerchandiseGateway){
 async function read(account:string,orderId:string){
  const row=await db.prepare("SELECT * FROM merchandise_shipping WHERE organization_id='org_tngo' AND company_id=1 AND website_id=1 AND account_user_id=? AND order_id=?").bind(account,orderId).first<ShippingRow>();
  if(!row)return null;
  const event=await db.prepare("SELECT payload_json,receipt_sha256 FROM merchandise_shipping_events WHERE organization_id='org_tngo' AND account_user_id=? AND order_id=? AND shipping_version=?").bind(account,orderId,row.version).first<{payload_json:string;receipt_sha256:string}>();
  const payload=JSON.stringify({state:row.state,draft:row.draft_json,selection:row.selection_json});
  if(!event||event.payload_json!==payload||event.receipt_sha256!==await sha256Hex(payload))denied("DELIVERY_RECEIPT_INVALID");
  return row;
 }
 async function statements(account:string,parent:ShippingParent,previous:ShippingRow|null,state:string,draft:string,selection:string|null,token=crypto.randomUUID()){
  const version=(previous?.version??0)+1,stamp=new Date().toISOString(),payload=JSON.stringify({state,draft,selection}),receipt=await sha256Hex(payload),event="merch_shipping_"+crypto.randomUUID();
  const guard="EXISTS(SELECT 1 FROM merchandise_orders o WHERE o.id=? AND o.organization_id='org_tngo' AND o.company_id=1 AND o.website_id=1 AND o.mode='test' AND o.account_user_id=? AND o.version=? AND o.operation_token=? AND o.status IN ('preparing','outcome_unknown','quoted') AND NOT EXISTS(SELECT 1 FROM merchandise_payment_operations p WHERE p.order_id=o.id))";
  const mutation=previous
   ?db.prepare("UPDATE merchandise_shipping SET state=?,draft_json=?,selection_json=?,version=version+1,operation_token=?,updated_at=? WHERE order_id=? AND organization_id='org_tngo' AND account_user_id=? AND version=? AND operation_token=? AND "+guard).bind(state,draft,selection,token,stamp,parent.id,account,previous.version,previous.operation_token,parent.id,account,parent.version,parent.operation_token)
   :db.prepare("INSERT INTO merchandise_shipping(order_id,organization_id,company_id,website_id,account_user_id,version,state,draft_json,selection_json,operation_token,created_at,updated_at) SELECT ?,'org_tngo',1,1,?,1,?,?,?,?,?,? WHERE "+guard).bind(parent.id,account,state,draft,selection,token,stamp,stamp,parent.id,account,parent.version,parent.operation_token);
  return {token,version,items:[
   mutation,
   db.prepare("INSERT INTO merchandise_shipping_events(id,organization_id,order_id,account_user_id,shipping_version,action,receipt_sha256,payload_json,created_at) SELECT ?,'org_tngo',?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM merchandise_shipping WHERE order_id=? AND account_user_id=? AND version=? AND operation_token=?)").bind(event,parent.id,account,version,state,receipt,payload,stamp,parent.id,account,version,token),
   db.prepare("SELECT json(CASE WHEN EXISTS(SELECT 1 FROM merchandise_shipping s JOIN merchandise_shipping_events e ON e.order_id=s.order_id AND e.account_user_id=s.account_user_id AND e.shipping_version=s.version WHERE s.order_id=? AND s.organization_id='org_tngo' AND s.account_user_id=? AND s.version=? AND s.operation_token=? AND e.id=? AND e.receipt_sha256=?) THEN '{}' ELSE 'shipping conflict' END)").bind(parent.id,account,version,token,event,receipt),
  ]};
 }
 async function change(account:string,parent:ShippingParent,previous:ShippingRow|null,state:string,draft:string,selection:string|null){
  const write=await statements(account,parent,previous,state,draft,selection);
  try{await db.batch(write.items);}catch{
   // Recover acknowledgement loss only for this request's exact audited token.
   const current=await read(account,parent.id);
   if(!current||current.version!==write.version||current.operation_token!==write.token)denied("DELIVERY_CHANGED");
   return current;
  }
  const result=await read(account,parent.id);if(!result||result.version!==write.version||result.operation_token!==write.token)denied("DELIVERY_CHANGED");return result;
 }
 function publicState(row:ShippingRow|null){
  if(!row)return null;
  const draft=JSON.parse(row.draft_json) as NativeMerchandiseDraft,selection=row.selection_json?JSON.parse(row.selection_json) as Partial<NativeMerchandiseRate>:null;
  return {version:row.version,state:row.state,address:draft.deliveryAddress,
   confirmationConfigured:Boolean(gateway?.shippingConfirmationConfigured),
   rate:["rate_ready","confirmation_pending","applied"].includes(row.state)&&selection?{carrier:selection.carrierName!,amountMinor:selection.deliveryPriceMinor!,currency:"USD" as const}:null};
 }
 async function register(account:string,parent:ShippingParent,draft:NativeMerchandiseDraft){
  const previous=await read(account,parent.id);
  if(previous)return previous;
  return change(account,parent,null,"awaiting_delivery",JSON.stringify(draft),null);
 }
 async function requireRow(account:string,parent:ShippingParent,expected:number,allowApplied=false){
  if(!gateway)denied("NATIVE_DELIVERY_NOT_CONFIGURED");
  const row=await read(account,parent.id);
  if(!row||!Number.isSafeInteger(expected)||row.version!==expected||(row.state==="applied"&&!allowApplied))denied("DELIVERY_CHANGED");
  return row;
 }
 async function choices(account:string,parent:ShippingParent,expected:number){
  let row=await requireRow(account,parent,expected,true);
  const basket=JSON.parse(parent.basket_json) as MerchandiseLine[];
  if(row.state==="confirmation_pending")denied("DELIVERY_CONFIRMATION_PENDING");
  // Refresh only a new explicit options request, never an in-flight confirmation.
  // A changed native draft discards the old selected rate and requires review.
  const prior=JSON.parse(row.draft_json) as NativeMerchandiseDraft;
  const current=row.state==="applied"
   ?await gateway!.renewShippingDraft(account,prior,basket,JSON.parse(row.selection_json!) as NativeMerchandiseRate,"tngo:merchandise:shipping:"+parent.id+":"+(row.version-1))
   :await gateway!.refreshShippingDraft(account,prior,basket);
  if(!current||!("stage" in current))denied("NATIVE_DELIVERY_ORDER_CHANGED");
  if(row.state==="applied"||JSON.stringify(current)!==row.draft_json)row=await change(account,parent,row,"awaiting_delivery",JSON.stringify(current),null);
  const draft=JSON.parse(row.draft_json) as NativeMerchandiseDraft;
  const carriers=await gateway!.shippingChoices(account,draft,basket);
  return Promise.all(carriers.map(async carrier=>({key:await sha256Hex(JSON.stringify([parent.id,draft.orderFingerprint,draft.addressFingerprint,carrier])),name:carrier.name})));
 }
 async function rate(account:string,parent:ShippingParent,expected:number,carrierKey:string){
  let row=await requireRow(account,parent,expected);
  if(row.state==="confirmation_pending")denied("DELIVERY_CONFIRMATION_PENDING");
  if(typeof carrierKey!=="string"||!/^[a-f0-9]{64}$/.test(carrierKey))denied("DELIVERY_CARRIER_REQUIRED");
  const draft=JSON.parse(row.draft_json) as NativeMerchandiseDraft,basket=JSON.parse(parent.basket_json) as MerchandiseLine[];
  const carriers=await gateway!.shippingChoices(account,draft,basket);
  let carrierId:number|null=null;
  for(const carrier of carriers)if(await sha256Hex(JSON.stringify([parent.id,draft.orderFingerprint,draft.addressFingerprint,carrier]))===carrierKey)carrierId=carrier.carrierId;
  if(!carrierId)denied("NATIVE_CARRIER_CHANGED");
  const previous=row.selection_json?JSON.parse(row.selection_json) as PendingSelection:null;
  const allowCreate=row.state!=="rate_pending"||previous?.key!==carrierKey;
  if(allowCreate)row=await change(account,parent,row,"rate_pending",row.draft_json,JSON.stringify({carrierId,key:carrierKey}));
  try{
   const result=await gateway!.shippingRate(account,draft,basket,carrierId,allowCreate);
   if(result)row=await change(account,parent,row,"rate_ready",row.draft_json,JSON.stringify(result));
  }catch(error){if(error instanceof CommerceError)throw error;throw new CommerceError("NATIVE_OUTCOME_UNKNOWN",503);}
  return row;
 }
 async function confirm(account:string,parent:ShippingParent,expected:number){
  let row=await requireRow(account,parent,expected);
  if(!gateway!.shippingConfirmationConfigured)denied("NATIVE_DELIVERY_CONFIRM_NOT_CONFIGURED");
  if(!["rate_ready","confirmation_pending"].includes(row.state)||!row.selection_json)denied("DELIVERY_RATE_REQUIRED");
  const allowConfirm=row.state==="rate_ready",draft=JSON.parse(row.draft_json) as NativeMerchandiseDraft,selected=JSON.parse(row.selection_json) as NativeMerchandiseRate,basket=JSON.parse(parent.basket_json) as MerchandiseLine[];
  if(allowConfirm)row=await change(account,parent,row,"confirmation_pending",row.draft_json,row.selection_json);
  try{
   const quote=await gateway!.applyShipping(account,draft,basket,selected,allowConfirm,"tngo:merchandise:shipping:"+parent.id+":"+row.version);
   return {row,quote,applied:quote?await statements(account,parent,row,"applied",row.draft_json,row.selection_json):null};
  }catch(error){
   if(allowConfirm&&error instanceof CommerceError&&"deliveryMutationRejected" in error&&error.deliveryMutationRejected===true){
    await change(account,parent,row,"awaiting_delivery",row.draft_json,null);
   }
   if(error instanceof CommerceError)throw error;
   throw new CommerceError("NATIVE_OUTCOME_UNKNOWN",503);
  }
 }
 return {read,publicState,register,choices,rate,confirm};
}
