import {CommerceError} from "../domain/commerce-policy";
import type {NativeDeliveryConfirmation} from "./odoo-merchandise-native";
export const ONLINE_DELIVERY_SOURCE_SHA256="7ae3eaecd30002638edc7b92a084a3974e47735be9be4e6bd90c7c0371edef2e";
export type OdooOnlineDeliveryDescriptor={actionId:number;modelId:number;administratorGroupId:number};
export type OdooOnlineDeliveryRpc=(model:string,method:"read"|"search_read"|"run",args:Record<string,unknown>)=>Promise<unknown>;
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
type Row=Record<string,unknown>;
const object=(value:unknown):value is Row=>!!value&&typeof value==="object"&&!Array.isArray(value);
const positive=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>0;
const keys=(value:Row)=>Object.keys(value).sort().join(" ");
function fail(code:string):never{throw new CommerceError(code,409);}
const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),byte=>byte.toString(16).padStart(2,"0")).join("");
const relation=(value:unknown):number=>{const n=Array.isArray(value)?value[0]:value;return positive(n)?n:fail("NATIVE_ID_INVALID");};
const nullable=(value:unknown)=>value===false?null:relation(value);
const money=(value:unknown)=>{if(typeof value!=="number"||!Number.isFinite(value)||value<0)fail("NATIVE_AMOUNT_INVALID");const n=Math.round((value as number)*100);return Number.isSafeInteger(n)&&Math.abs((value as number)*100-n)<=0.000001?n:fail("NATIVE_AMOUNT_INVALID");};
function revision(value:unknown){
 if(typeof value!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d{1,3}Z?)?$/.test(value))fail("NATIVE_REVISION_INVALID");
 const text=value as string,date=new Date(text.includes("T")?text:text.replace(" ","T")+"Z");
 if(!Number.isFinite(date.getTime()))fail("NATIVE_REVISION_INVALID");
 return date.toISOString();
}
export function validateOnlineDeliveryDescriptor(value:unknown):Readonly<OdooOnlineDeliveryDescriptor>{
 if(!object(value)||keys(value)!=="actionId administratorGroupId modelId"||!Object.values(value).every(positive))fail("NATIVE_ONLINE_ACTION_NOT_CONFIGURED");
 return Object.freeze({...value as Row}) as Readonly<OdooOnlineDeliveryDescriptor>;
}
function expectedCopy(input:NativeDeliveryConfirmation){
 const value:unknown=structuredClone(input);
 const basic="addressFingerprint addressRevision carrierId carrierRevision companyId currency deliveryPriceMinor mode nativeOrderId operationKey orderFingerprint orderRevision partnerId shippingPartnerId websiteId wizardId wizardRevision";
 if(!object(value)||![basic,basic.split(" ").concat("previousConfirmation").sort().join(" ")].includes(keys(value)))fail("INVALID_DELIVERY_REQUEST");
 const e=value as unknown as NativeDeliveryConfirmation;
 if(![e.wizardId,e.nativeOrderId,e.partnerId,e.shippingPartnerId,e.carrierId].every(positive)||e.companyId!==1||e.websiteId!==1||e.currency!=="USD"||e.mode!=="test"||!Number.isSafeInteger(e.deliveryPriceMinor)||e.deliveryPriceMinor<0)fail("INVALID_DELIVERY_REQUEST");
 if(!/^tngo:merchandise:shipping:merch_[a-f0-9]{64}:[1-9][0-9]{0,9}$/.test(e.operationKey)||![e.orderFingerprint,e.addressFingerprint].every(v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v)))fail("INVALID_DELIVERY_REQUEST");
 for(const v of [e.carrierRevision,e.orderRevision,e.addressRevision,e.wizardRevision])if(typeof v!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)||revision(v)!==v)fail("INVALID_DELIVERY_REQUEST");
 if("previousConfirmation" in e&&(!object(e.previousConfirmation)||keys(e.previousConfirmation)!=="operationKey requestSha256"||!/^tngo:merchandise:shipping:merch_[a-f0-9]{64}:[1-9][0-9]{0,9}$/.test(e.previousConfirmation.operationKey)||e.previousConfirmation.operationKey.slice(0,e.previousConfirmation.operationKey.lastIndexOf(":"))!==e.operationKey.slice(0,e.operationKey.lastIndexOf(":"))||!/^[a-f0-9]{64}$/.test(e.previousConfirmation.requestSha256)))fail("INVALID_DELIVERY_REQUEST");
 return e;
}
/** Fixed installed XML-action contract. No credential loader, configuration discovery,
 * arbitrary action, mutation retry or current-tenant activation is provided here. */
export const PRIVATE_COPY_DELIVERY_SOURCE_SHA256="f63cce0b7ecacf311892c0e3539024b0d5a5db41d39cc3ecec612570768f6098";
export function createOdooOnlineDeliveryBridge(rpc:OdooOnlineDeliveryRpc,descriptor:OdooOnlineDeliveryDescriptor){
 return deliveryBridge(rpc,descriptor,{module:"tngo_merchandise_delivery_online",name:"confirm_test_delivery",sha256:ONLINE_DELIVERY_SOURCE_SHA256});
}
export function createOdooPrivateCopyDeliveryBridge(rpc:OdooOnlineDeliveryRpc,descriptor:OdooOnlineDeliveryDescriptor){
 return deliveryBridge(rpc,descriptor,{module:"tngo_merchandise_delivery_copy_online",name:"confirm_private_copy_delivery",sha256:PRIVATE_COPY_DELIVERY_SOURCE_SHA256});
}
export const CURRENT_PRIVATE_COPY_DELIVERY_SOURCE_SHA256="efc4916140d4f9692c93d703b808a6464a5599c028c37bd8c3c96938d1d2a0e2";
export function createOdooCurrentPrivateCopyDeliveryBridge(rpc:OdooOnlineDeliveryRpc,descriptor:OdooOnlineDeliveryDescriptor){
 return deliveryBridge(rpc,descriptor,{module:"tngo_merchandise_delivery_qa20261009",name:"confirm_private_copy_delivery",sha256:CURRENT_PRIVATE_COPY_DELIVERY_SOURCE_SHA256});
}
function deliveryBridge(rpc:OdooOnlineDeliveryRpc,descriptor:OdooOnlineDeliveryDescriptor,profile:{module:string;name:string;sha256:string}){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const fixed=validateOnlineDeliveryDescriptor(descriptor);
 async function read(model:string,ids:number[],fields:string[]):Promise<Row[]>{
  const value=await rpc(model,"read",{ids,fields,context:structuredClone(CONTEXT)});
  if(!Array.isArray(value)||value.length!==ids.length||value.some(row=>!object(row)||!positive(row.id)||!ids.includes(row.id)||fields.some(field=>!Object.hasOwn(row,field)))||new Set(value.map(row=>row.id)).size!==ids.length)fail("NATIVE_RESPONSE_INVALID");
  return value as Row[];
 }
 async function xmlid(module:string,name:string,model:string,id:number){
  const value=await rpc("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name],["model","=",model]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(CONTEXT)});
  if(!Array.isArray(value)||value.length!==1||!object(value[0])||value[0].res_id!==id||value[0].model!==model)fail("NATIVE_ONLINE_ACTION_CHANGED");
 }
 async function actionEvidence(){
  await xmlid(profile.module,profile.name,"ir.actions.server",fixed.actionId);
  await xmlid("base","group_system","res.groups",fixed.administratorGroupId);
  const [action]=await read("ir.actions.server",[fixed.actionId],["model_id","state","group_ids","code","website_published","binding_model_id","write_date"]);
  const [model]=await read("ir.model",[fixed.modelId],["model"]);
  if(relation(action.model_id)!==fixed.modelId||model.model!=="choose.delivery.carrier"||action.state!=="code"||JSON.stringify(action.group_ids)!==JSON.stringify([fixed.administratorGroupId])||action.website_published!==false||action.binding_model_id!==false||typeof action.code!=="string"||await hash(action.code.trim())!==profile.sha256)fail("NATIVE_ONLINE_ACTION_CHANGED");
  return revision(action.write_date);
 }
 return async(input:NativeDeliveryConfirmation)=>{
  if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
  const expected=expectedCopy(input),actionRevision=await actionEvidence();
  const [order]=await read("sale.order",[expected.nativeOrderId],["company_id","website_id","partner_id","partner_shipping_id","client_order_ref","state","currency_id","amount_untaxed","amount_tax","amount_total","order_line","write_date","tngo_merchandise_test_order"]);
  if(relation(order.company_id)!==1||relation(order.website_id)!==1||relation(order.partner_id)!==expected.partnerId||relation(order.partner_shipping_id)!==expected.shippingPartnerId||order.client_order_ref!=="tngo:merchandise:"+expected.operationKey.split(":")[3]||!["draft","sent"].includes(String(order.state))||order.tngo_merchandise_test_order!==true)fail("NATIVE_DELIVERY_ORDER_CHANGED");
  const [currency]=await read("res.currency",[relation(order.currency_id)],["name"]);
  if(currency.name!=="USD")fail("NATIVE_CURRENCY_MISMATCH");
  if(!Array.isArray(order.order_line)||!order.order_line.length||order.order_line.length>21||!order.order_line.every(positive)||new Set(order.order_line).size!==order.order_line.length)fail("NATIVE_LINES_CHANGED");
  const lines=await read("sale.order.line",order.order_line as number[],["order_id","product_id","product_uom_qty","price_unit","price_subtotal","price_tax","price_total","is_delivery"]);
  const lineValues=lines.toSorted((a,b)=>relation(a.id)-relation(b.id)).map(line=>{
   if(relation(line.order_id)!==expected.nativeOrderId||!positive(line.product_uom_qty)||typeof line.is_delivery!=="boolean")fail("NATIVE_LINES_CHANGED");
   return [relation(line.id),relation(line.order_id),relation(line.product_id),line.product_uom_qty,money(line.price_unit),money(line.price_subtotal),money(line.price_tax),money(line.price_total),line.is_delivery];
  });
  const orderSnapshot=[relation(order.id),1,1,expected.partnerId,expected.shippingPartnerId,order.client_order_ref,order.state,"USD",money(order.amount_untaxed),money(order.amount_tax),money(order.amount_total),revision(order.write_date),lineValues];
  const [address]=await read("res.partner",[expected.shippingPartnerId],["company_id","parent_id","active","name","street","street2","city","zip","country_id","state_id","write_date"]);
  if(address.active!==true||![null,1].includes(nullable(address.company_id))||(expected.shippingPartnerId!==expected.partnerId&&nullable(address.parent_id)!==expected.partnerId))fail("NATIVE_DELIVERY_ADDRESS_CHANGED");
  for(const field of ["name","street","city","zip"])if(typeof address[field]!=="string"||(address[field] as string).length>240||!(address[field] as string).trim())fail("NATIVE_DELIVERY_ADDRESS_CHANGED");
  if(address.street2!==false&&(typeof address.street2!=="string"||address.street2.length>240))fail("NATIVE_DELIVERY_ADDRESS_CHANGED");
  const addressSnapshot=[relation(address.id),nullable(address.company_id),nullable(address.parent_id),address.active,address.name,address.street,address.street2||"",address.city,address.zip,relation(address.country_id),nullable(address.state_id),revision(address.write_date)];
  if(await hash(JSON.stringify(orderSnapshot))!==expected.orderFingerprint||await hash(JSON.stringify(addressSnapshot))!==expected.addressFingerprint||revision(order.write_date)!==expected.orderRevision||revision(address.write_date)!==expected.addressRevision)fail("NATIVE_DELIVERY_RATE_CHANGED");
  const requestSha256=await hash(JSON.stringify(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))));
  if(await actionEvidence()!==actionRevision)fail("NATIVE_ONLINE_ACTION_CHANGED");
  const result=await rpc("ir.actions.server","run",{ids:[fixed.actionId],context:{...structuredClone(CONTEXT),active_model:"choose.delivery.carrier",active_id:expected.wizardId,active_ids:[expected.wizardId],tngo_delivery:{expected,requestSha256,orderSnapshot,addressSnapshot}}});
  // Native errors, lost replies and malformed outcomes remain ambiguous; never
  // classify them as a pre-mutation rejection or automatically repeat the action.
  if(!object(result)||keys(result)!=="applied mode nativeOrderId operationKey"||result.applied!==true||result.mode!=="test"||result.nativeOrderId!==expected.nativeOrderId||result.operationKey!==expected.operationKey)fail("NATIVE_DELIVERY_CONFIRMATION_UNVERIFIED");
  return result;
 };
}

/** Verify complete native receipt evidence, then discard its private snapshots
 * before passing the existing canonical receipt DTO to the merchandise gateway. */
export async function verifyOnlineDeliveryReceipt(value:unknown,orderId:number):Promise<unknown>{
 if(value===false||value===null)return value;
 if(!positive(orderId)||!object(value)||!["operationKey request requestSha256 result","history operationKey request requestSha256 result"].includes(keys(value)))fail("NATIVE_DELIVERY_RECEIPT_INVALID");
 const receipt=value as Row,history=receipt.history??[];
 if(!Array.isArray(history)||history.length>99)fail("NATIVE_DELIVERY_RECEIPT_INVALID");
 const entries=[...history,Object.fromEntries(Object.entries(receipt).filter(([key])=>key!=="history"))];
 const cleaned:Row[]=[];const seen=new Set<string>();let reference:string|undefined;
 for(const raw of entries){
  if(!object(raw)||keys(raw)!=="operationKey request requestSha256 result"||!object(raw.request)||keys(raw.request)!=="addressSnapshot expected orderSnapshot requestSha256")fail("NATIVE_DELIVERY_RECEIPT_INVALID");
  const entry=raw as Row,request=entry.request as Row;
  let expected:NativeDeliveryConfirmation;
  try{expected=expectedCopy(request.expected as NativeDeliveryConfirmation);}catch{fail("NATIVE_DELIVERY_RECEIPT_INVALID");}
  const currentReference=expected.operationKey.slice(0,expected.operationKey.lastIndexOf(":"));
  if(expected.nativeOrderId!==orderId||entry.operationKey!==expected.operationKey||seen.has(expected.operationKey)||reference&&reference!==currentReference)fail("NATIVE_DELIVERY_RECEIPT_INVALID");
  reference=currentReference;seen.add(expected.operationKey);
  const prior=cleaned.at(-1);
  if(prior?expected.previousConfirmation?.operationKey!==prior.operationKey||expected.previousConfirmation?.requestSha256!==prior.requestSha256:expected.previousConfirmation!==undefined)fail("NATIVE_DELIVERY_RECEIPT_INVALID");
  if(!Array.isArray(request.orderSnapshot)||request.orderSnapshot.length!==13||!Array.isArray(request.addressSnapshot)||request.addressSnapshot.length!==12||entry.requestSha256!==request.requestSha256||await hash(JSON.stringify(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))))!==entry.requestSha256||await hash(JSON.stringify(request.orderSnapshot))!==expected.orderFingerprint||await hash(JSON.stringify(request.addressSnapshot))!==expected.addressFingerprint)fail("NATIVE_DELIVERY_RECEIPT_INVALID");
  const orderSnapshot=request.orderSnapshot as unknown[],addressSnapshot=request.addressSnapshot as unknown[];
  if(orderSnapshot[0]!==orderId||orderSnapshot[1]!==1||orderSnapshot[2]!==1||orderSnapshot[3]!==expected.partnerId||orderSnapshot[4]!==expected.shippingPartnerId||orderSnapshot[5]!=="tngo:merchandise:"+expected.operationKey.split(":")[3]||orderSnapshot[7]!=="USD"||orderSnapshot[11]!==expected.orderRevision||addressSnapshot[0]!==expected.shippingPartnerId||addressSnapshot[11]!==expected.addressRevision)fail("NATIVE_DELIVERY_RECEIPT_INVALID");
  const result=entry.result;
  if(!object(result)||keys(result)!=="applied mode nativeOrderId operationKey"||result.applied!==true||result.mode!=="test"||result.nativeOrderId!==orderId||result.operationKey!==expected.operationKey)fail("NATIVE_DELIVERY_RECEIPT_INVALID");
  cleaned.push({operationKey:entry.operationKey,requestSha256:entry.requestSha256,result:structuredClone(result)});
 }
 const current=cleaned.pop()!;
 return {...current,...(cleaned.length?{history:cleaned}:{})};
}
