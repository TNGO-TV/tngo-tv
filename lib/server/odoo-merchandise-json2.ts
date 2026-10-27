import {requireOdooEnabled} from './odoo-enabled';
import {validateNativeCreditRequest,validateNativeCreditReview,validateOnlineCreditDescriptor,type OdooOnlineCreditDescriptor} from "./odoo-online-merchandise-credit";
import {validateNativeRefundRequest,validateOnlineRefundDescriptor,type OdooOnlineRefundDescriptor} from "./odoo-online-merchandise-refund";
import {validateNativeCheckoutObservation} from "./odoo-online-merchandise-completion";
import {validateOnlineProcessingDescriptor,validateNativeCheckoutProcessingContext,type OdooOnlineProcessingDescriptor} from "./odoo-online-merchandise-processing";
import {validateOnlineCheckoutDescriptor,validateNativeCheckoutPreparation,type OdooOnlineCheckoutDescriptor} from "./odoo-online-merchandise-checkout";
import {CommerceError} from "../domain/commerce-policy";
import {MAX_MERCHANDISE_INVOICE_BYTES} from "../domain/merchandise";
import type {OdooMerchandiseTransport} from "./odoo-merchandise-native";
import {validateOnlineDeliveryDescriptor,verifyOnlineDeliveryReceipt,type OdooOnlineDeliveryDescriptor} from "./odoo-online-merchandise-delivery";
export type OdooMerchandiseJson2Rpc=(model:string,method:Parameters<OdooMerchandiseTransport["rpc"]>[1]|"run",args:Record<string,unknown>)=>Promise<unknown>;
const ORIGIN="https://tngo-tv.odoo.com";
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const ALIASES:Record<string,string>={tngo_delivery_confirmation:"x_tngo_delivery_confirmation",tngo_merchandise_test_order:"x_tngo_merchandise_test_order"};
const FIELDS:Record<string,readonly string[]>={
 "ir.actions.server":["id","model_id","state","group_ids","code","website_published","binding_model_id","write_date"],
 "ir.model":["id","model"],
 "ir.model.data":["id","res_id","model"],
 "product.pricelist":["id","company_id","currency_id","active"],
 "res.currency":["id","name","decimal_places"],
 "product.product":["id","company_id","website_id","website_published","active","sale_ok","write_date","free_qty"],
 "sale.order":["id","company_id","website_id","partner_id","partner_shipping_id","partner_invoice_id","pricelist_id","transaction_ids","x_tngo_checkout_processing","client_order_ref","state","currency_id","amount_untaxed","amount_tax","amount_total","order_line","write_date","invoice_ids","picking_ids","carrier_id","tngo_delivery_confirmation","tngo_merchandise_test_order","x_tngo_refund_claims","x_tngo_credit_claims"],
 "sale.order.line":["id","order_id","product_id","product_uom_qty","price_unit","price_subtotal","price_tax","price_total","is_delivery","write_date"],
 "payment.provider":["id","company_id","active","code","is_live","stripe_publishable_key"],
 "payment.transaction":["id","company_id","partner_id","sale_order_ids","reference","amount","currency_id","state","provider_id","provider_reference","operation","source_transaction_id","write_date","invoice_ids","payment_id","is_post_processed","is_live"],
 "account.payment":["id","company_id","partner_id","currency_id","payment_transaction_id","payment_type","partner_type","amount","state","move_id","reconciled_invoice_ids","write_date","destination_account_id","invoice_ids"],
 "account.move":["id","company_id","partner_id","commercial_partner_id","currency_id","move_type","state","payment_state","amount_total","amount_residual","reversed_entry_id","invoice_pdf_report_id","invoice_pdf_report_file","write_date","invoice_line_ids","line_ids","journal_id","invoice_date","date","ref","name","reconciled_payment_ids","amount_untaxed","amount_tax"],
 "stock.picking":["id","company_id","partner_id","sale_id","state","picking_type_code"],
 "ir.attachment":["id","company_id","res_model","res_id","type","url","public","mimetype","file_size","checksum","write_date"],
 "res.partner":["id","company_id","parent_id","commercial_partner_id","active","name","street","street2","city","zip","country_id","state_id","write_date"],
 "res.country":["id","name"],
 "delivery.carrier":["id","company_id","website_id","website_published","active","name","product_id","write_date"],
 "choose.delivery.carrier":["id","order_id","partner_id","carrier_id","available_carrier_ids","company_id","currency_id","delivery_price","display_price","write_date"],
 "account.move.line":["id","move_id","company_id","partner_id","currency_id","display_type","product_id","account_id","name","quantity","price_unit","discount","tax_ids","sale_line_ids","price_subtotal","price_total","balance","amount_currency","amount_residual","amount_residual_currency","reconciled","matched_debit_ids","matched_credit_ids","full_reconcile_id","tax_line_id","tax_repartition_line_id","write_date"],
 "account.account":["id","account_type","reconcile","company_ids"],
 "account.full.reconcile":["id","reconciled_line_ids","partial_reconcile_ids"],
 "account.partial.reconcile":["id","debit_move_id","credit_move_id","amount","debit_amount_currency","credit_amount_currency","company_id","write_date"],
};
type Row=Record<string,unknown>;
const object=(value:unknown):value is Row=>!!value&&typeof value==="object"&&!Array.isArray(value);
const exact=(value:unknown,keys:string)=>object(value)&&Object.keys(value).sort().join(" ")===keys.split(" ").sort().join(" ");
const positive=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>0;
const ids=(value:unknown,maximum=100):value is number[]=>Array.isArray(value)&&value.length>0&&value.length<=maximum&&value.every(positive)&&new Set(value).size===value.length;
const deny=():never=>{throw new CommerceError("ODOO_MERCHANDISE_OPERATION_NOT_ALLOWED",400);};
const reference=(value:unknown,checkout=false)=>typeof value==="string"&&new RegExp("^tngo:merchandise:"+(checkout?"checkout:":"")+"merch_[a-f0-9]{64}$").test(value);
const canonical=(value:Row)=>JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))));
function validateDomain(model:string,input:unknown){
 if(model==="ir.model.data"){
  const allowed=[["tngo_merchandise_delivery_qa20261009","confirm_private_copy_delivery","ir.actions.server"],["tngo_merchandise_delivery_copy_online","confirm_private_copy_delivery","ir.actions.server"],["tngo_merchandise_credit_online","claim_test_credit","ir.actions.server"],["tngo_merchandise_credit_online","apply_test_credit","ir.actions.server"],["tngo_merchandise_refund_online","claim_test_refund","ir.actions.server"],["tngo_merchandise_refund_online","process_test_refund","ir.actions.server"],["tngo_merchandise_completion_online","record_test_checkout","ir.actions.server"],["tngo_merchandise_processing_online","claim_test_checkout","ir.actions.server"],["tngo_merchandise_processing_online","process_test_checkout","ir.actions.server"],["tngo_merchandise_checkout_online","prepare_test_checkout","ir.actions.server"],["tngo_merchandise_delivery_online","confirm_test_delivery","ir.actions.server"],["base","group_system","res.groups"]];
  if(!allowed.some(([module,name,recordModel])=>JSON.stringify(input)===JSON.stringify([["module","=",module],["name","=",name],["model","=",recordModel]])))deny();
  return;
 }
 if(!Array.isArray(input)||input.length<3||input.length>6||input.some(item=>!Array.isArray(item)||item.length!==3))deny();
 const parts=input as Array<[string,string,unknown]>,fields=parts.map(item=>item[0]);
 if(new Set(fields).size!==fields.length||!parts.some(([field,op,value])=>field==="company_id"&&op==="="&&value===1))deny();
 for(const [field,operator,value] of parts){
  if(typeof field!=="string"||!["=","in"].includes(operator))deny();
  if(field==="company_id"||field==="website_id"){if(operator!=="="||value!==1)deny();}
  else if(["partner_id","order_id","carrier_id","source_transaction_id","reversed_entry_id"].includes(field)){if(operator!=="="||!positive(value))deny();}
  else if(field==="sale_order_ids"){if(operator!=="in"||!ids(value,1))deny();}
  else if(field==="client_order_ref"){if(operator!=="="||!reference(value))deny();}
  else if(field==="reference"){if(operator!=="="||!reference(value,true))deny();}
  else if(field==="ref"){if(operator!=="="||typeof value!=="string"||!/^tngo:merchandise:credit:merch_[a-f0-9]{64}:[a-f0-9]{64}$/.test(value))deny();}
  else if(field==="state"){if(operator!=="="||value!=="done")deny();}
  else if(field==="move_type"){if(operator!=="="||value!=="out_refund")deny();}
  else if(field==="operation"){if(operator!=="="||value!=="refund")deny();}
  else if(["website_published","active"].includes(field)){if(operator!=="="||value!==true)deny();}
  else deny();
 }
 const keys=fields.sort().join(" "),allowed:Record<string,string[]>={
  "sale.order":["client_order_ref company_id partner_id website_id"],
  "account.move":["company_id ref reversed_entry_id","company_id move_type reversed_entry_id"],
  "delivery.carrier":["active company_id website_id website_published"],
  "choose.delivery.carrier":["carrier_id company_id order_id partner_id"],
  "payment.transaction":["company_id partner_id reference sale_order_ids","company_id partner_id sale_order_ids","company_id partner_id sale_order_ids state","company_id operation partner_id source_transaction_id state","company_id operation source_transaction_id"],
 };
 if(!allowed[model]?.includes(keys))deny();
}
function validateConfirmation(value:unknown,wizardId:number){
 const keys="wizardId nativeOrderId partnerId shippingPartnerId carrierId carrierRevision orderRevision addressRevision wizardRevision orderFingerprint addressFingerprint deliveryPriceMinor currency companyId websiteId operationKey mode";
 if(!exact(value,keys)&&!exact(value,keys+" previousConfirmation"))deny();
 const e=value as Row;
 if(["wizardId","nativeOrderId","partnerId","shippingPartnerId","carrierId"].some(key=>!positive(e[key]))||e.wizardId!==wizardId||e.companyId!==1||e.websiteId!==1||e.currency!=="USD"||e.mode!=="test"||!Number.isSafeInteger(e.deliveryPriceMinor)||Number(e.deliveryPriceMinor)<0)deny();
 for(const key of ["carrierRevision","orderRevision","addressRevision","wizardRevision"])if(typeof e[key]!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(e[key] as string))deny();
 for(const key of ["orderFingerprint","addressFingerprint"])if(typeof e[key]!=="string"||!/^[a-f0-9]{64}$/.test(e[key] as string))deny();
 if(typeof e.operationKey!=="string"||!/^tngo:merchandise:shipping:merch_[a-f0-9]{64}:[1-9][0-9]{0,9}$/.test(e.operationKey))deny();
 const operationKey=e.operationKey as string;
 if("previousConfirmation" in e){
  const prior=e.previousConfirmation;
  if(!exact(prior,"operationKey requestSha256"))deny();
  const p=prior as Row;
  if(typeof p.operationKey!=="string"||!/^tngo:merchandise:shipping:merch_[a-f0-9]{64}:[1-9][0-9]{0,9}$/.test(p.operationKey)||p.operationKey.slice(0,p.operationKey.lastIndexOf(":"))!==operationKey.slice(0,operationKey.lastIndexOf(":"))||typeof p.requestSha256!=="string"||!/^[a-f0-9]{64}$/.test(p.requestSha256))deny();
 }
}
async function validate(model:string,method:string,args:Row,online?:Readonly<OdooOnlineDeliveryDescriptor>,checkout?:Readonly<OdooOnlineCheckoutDescriptor>,processing?:Readonly<OdooOnlineProcessingDescriptor>,completion?:Readonly<OdooOnlineCheckoutDescriptor>,refund?:Readonly<OdooOnlineRefundDescriptor>,credit?:Readonly<OdooOnlineCreditDescriptor>){
 try{args=structuredClone(args);}catch{deny();}
 if(!Object.hasOwn(FIELDS,model)||!object(args)||!object(args.context))deny();
 if(method==="run"&&credit&&model==="ir.actions.server"&&[credit.claimActionId,credit.applyActionId].some(id=>JSON.stringify(args.ids)===JSON.stringify([id]))){
  const applying=(args.ids as number[])[0]===credit.applyActionId;
  if(!exact(args,"ids context")||!exact(args.context,"allowed_company_ids website_id mail_create_nosubscribe mail_create_nolog tracking_disable active_model active_id active_ids tngo_credit"+(applying?" tngo_credit_review":"")))deny();
  const ctx=args.context as Row,base=Object.fromEntries(Object.entries(ctx).filter(([key])=>!["active_model","active_id","active_ids","tngo_credit","tngo_credit_review"].includes(key)));
  if(canonical(base)!==canonical(CONTEXT)||ctx.active_model!=="sale.order"||!positive(ctx.active_id)||!ids(ctx.active_ids,1)||(ctx.active_ids as number[])[0]!==ctx.active_id)deny();
  const input=await validateNativeCreditRequest(ctx.tngo_credit);
  if(input.refund.expected.nativeOrderId!==ctx.active_id)deny();
  if(applying)validateNativeCreditReview(ctx.tngo_credit_review,input);
  return structuredClone(args);
 }
 if(method==="run"&&refund&&model==="ir.actions.server"&&[refund.claimActionId,refund.processActionId].some(id=>JSON.stringify(args.ids)===JSON.stringify([id]))){
  if(!exact(args,"ids context")||!exact(args.context,"allowed_company_ids website_id mail_create_nosubscribe mail_create_nolog tracking_disable active_model active_id active_ids tngo_refund"+((args.ids as number[])[0]===refund.processActionId?" tngo_refund_transaction_id":"")))deny();
  const ctx=args.context as Row,base=Object.fromEntries(Object.entries(ctx).filter(([key])=>!["active_model","active_id","active_ids","tngo_refund","tngo_refund_transaction_id"].includes(key)));
  if(canonical(base)!==canonical(CONTEXT)||ctx.active_model!=="sale.order"||!positive(ctx.active_id)||!ids(ctx.active_ids,1)||(ctx.active_ids as number[])[0]!==ctx.active_id)deny();
  const input=await validateNativeRefundRequest(ctx.tngo_refund);
  if(input.expected.nativeOrderId!==ctx.active_id||((args.ids as number[])[0]===refund.processActionId&&(!positive(ctx.tngo_refund_transaction_id)||ctx.tngo_refund_transaction_id===input.expected.transactionId||input.expected.priorRefunds.some(r=>r[0]===ctx.tngo_refund_transaction_id))))deny();
  return {...structuredClone(args),context:{...structuredClone(ctx),tngo_refund:input}};
 }
 if(method==="run"&&completion&&model==="ir.actions.server"&&JSON.stringify(args.ids)===JSON.stringify([completion.actionId])){
  if(!exact(args,"ids context")||!exact(args.context,"allowed_company_ids website_id mail_create_nosubscribe mail_create_nolog tracking_disable active_model active_id active_ids tngo_checkout tngo_processing tngo_recording"))deny();
  const ctx=args.context as Row,base=Object.fromEntries(Object.entries(ctx).filter(([key])=>!["active_model","active_id","active_ids","tngo_checkout","tngo_processing","tngo_recording"].includes(key)));
  if(canonical(base)!==canonical(CONTEXT)||ctx.active_model!=="sale.order"||!positive(ctx.active_id)||!ids(ctx.active_ids,1)||(ctx.active_ids as number[])[0]!==ctx.active_id)deny();
  const input=await validateNativeCheckoutProcessingContext(ctx.tngo_checkout,ctx.tngo_processing);
  if(input.preparation.expected.nativeOrderId!==ctx.active_id)deny();
  validateNativeCheckoutObservation(ctx.tngo_recording,input.preparation.expected.totalMinor);
  return structuredClone(args);
 }
 if(method==="run"&&processing&&model==="ir.actions.server"&&[processing.claimActionId,processing.processActionId].some(id=>JSON.stringify(args.ids)===JSON.stringify([id]))){
  if(!exact(args,"ids context")||!exact(args.context,"allowed_company_ids website_id mail_create_nosubscribe mail_create_nolog tracking_disable active_model active_id active_ids tngo_checkout tngo_processing"))deny();
  const ctx=args.context as Row,base=Object.fromEntries(Object.entries(ctx).filter(([key])=>!["active_model","active_id","active_ids","tngo_checkout","tngo_processing"].includes(key)));
  if(canonical(base)!==canonical(CONTEXT)||ctx.active_model!=="sale.order"||!positive(ctx.active_id)||!ids(ctx.active_ids,1)||(ctx.active_ids as number[])[0]!==ctx.active_id)deny();
  const input=await validateNativeCheckoutProcessingContext(ctx.tngo_checkout,ctx.tngo_processing);
  if(input.preparation.expected.nativeOrderId!==ctx.active_id)deny();
  return structuredClone(args);
 }
 if(method==="run"&&checkout&&model==="ir.actions.server"&&JSON.stringify(args.ids)===JSON.stringify([checkout.actionId])){
  if(!exact(args,"ids context")||!exact(args.context,"allowed_company_ids website_id mail_create_nosubscribe mail_create_nolog tracking_disable active_model active_id active_ids tngo_checkout"))deny();
  const ctx=args.context as Row,base=Object.fromEntries(Object.entries(ctx).filter(([key])=>!["active_model","active_id","active_ids","tngo_checkout"].includes(key)));
  if(canonical(base)!==canonical(CONTEXT)||ctx.active_model!=="sale.order"||!positive(ctx.active_id)||!ids(ctx.active_ids,1)||(ctx.active_ids as number[])[0]!==ctx.active_id)deny();
  const payload=await validateNativeCheckoutPreparation(ctx.tngo_checkout);
  if(payload.expected.nativeOrderId!==ctx.active_id)deny();
  return {...structuredClone(args),context:{...structuredClone(ctx),tngo_checkout:payload}};
 }
 if(method==="run"){
  if(!online||model!=="ir.actions.server"||!exact(args,"ids context")||!ids(args.ids,1)||(args.ids as number[])[0]!==online.actionId||!exact(args.context,"allowed_company_ids website_id mail_create_nosubscribe mail_create_nolog tracking_disable active_model active_id active_ids tngo_delivery"))deny();
  const ctx=args.context as Row;
  const base=Object.fromEntries(Object.entries(ctx).filter(([key])=>!["active_model","active_id","active_ids","tngo_delivery"].includes(key)));
  if(canonical(base)!==canonical(CONTEXT)||ctx.active_model!=="choose.delivery.carrier"||!positive(ctx.active_id)||!ids(ctx.active_ids,1)||(ctx.active_ids as number[])[0]!==ctx.active_id||!exact(ctx.tngo_delivery,"expected requestSha256 orderSnapshot addressSnapshot"))deny();
  const payload=ctx.tngo_delivery as Row;
  validateConfirmation(payload.expected,ctx.active_id as number);
  if(typeof payload.requestSha256!=="string"||!/^[a-f0-9]{64}$/.test(payload.requestSha256)||!Array.isArray(payload.orderSnapshot)||payload.orderSnapshot.length!==13||!Array.isArray(payload.addressSnapshot)||payload.addressSnapshot.length!==12||JSON.stringify(payload).length>24000)deny();
  return structuredClone(args);
 }
 if(canonical(args.context as Row)!==canonical(CONTEXT))deny();
 if(["ir.actions.server","ir.model","ir.model.data"].includes(model)){
  if((!online&&!checkout&&!processing&&!completion&&!refund&&!credit)||!["read","search_read"].includes(method))deny();
  if(model==="ir.actions.server"&&(method!=="read"||![online?.actionId,checkout?.actionId,processing?.claimActionId,processing?.processActionId,completion?.actionId,refund?.claimActionId,refund?.processActionId,credit?.claimActionId,credit?.applyActionId].some(id=>positive(id)&&JSON.stringify(args.ids)===JSON.stringify([id]))))deny();
  if(model==="ir.model"&&(method!=="read"||![online?.modelId,checkout?.modelId,processing?.modelId,completion?.modelId,refund?.modelId,credit?.modelId].some(id=>positive(id)&&JSON.stringify(args.ids)===JSON.stringify([id]))))deny();
  if(model==="ir.model.data"&&method!=="search_read")deny();
 }
 if(method==="read"||method==="search_read"){
  if(!exact(args,method==="read"?"ids fields context":"domain fields limit order context"))deny();
  if(model==="account.payment"&&(method!=="read"||!refund&&!credit))deny();
  if(["account.move.line","account.account","account.partial.reconcile","account.full.reconcile"].includes(model)&&(method!=="read"||!credit))deny();
  if(model==="account.move"&&method==="search_read"&&!credit)deny();
  if(!Array.isArray(args.fields)||args.fields.length<1||args.fields.length>32||new Set(args.fields).size!==args.fields.length||args.fields.some(field=>typeof field!=="string"||!FIELDS[model].includes(field)))deny();
  if(method==="read"){if(!ids(args.ids))deny();}
  else{
   const accountingSearch=args.limit===21&&(model==="account.move"||model==="payment.transaction");
   if(accountingSearch){
    if(!credit||(args.fields as string[]).length!==1||(args.fields as string[])[0]!=="id"||!Array.isArray(args.domain))deny();
    const keys=(args.domain as unknown[][]).map(v=>Array.isArray(v)?v[0]:null).sort().join(" ");
    if(keys!==(model==="account.move"?"company_id move_type reversed_entry_id":"company_id operation source_transaction_id"))deny();
   }else if(args.limit!==(model==="ir.model.data"||model==="account.move"?2:101))deny();
   if(args.order!=="id asc")deny();validateDomain(model,args.domain);
   if(model==="account.move"&&!accountingSearch&&(args.domain as unknown[][]).some(v=>v[0]==="move_type"))deny();
  }
  if(model==="sale.order"&&(args.fields as string[]).some(field=>Object.hasOwn(ALIASES,field))&&!online)deny();
  if(model==="sale.order"&&(args.fields as string[]).includes("x_tngo_checkout_processing")&&!processing&&!completion&&!refund)deny();
  if(model==="sale.order"&&(args.fields as string[]).some(f=>["x_tngo_refund_claims","x_tngo_credit_claims"].includes(f))&&!credit)deny();
  if(model==="account.payment"&&(args.fields as string[]).some(f=>["invoice_ids","destination_account_id"].includes(f))&&!credit)deny();
 }else if(method==="create"){
  if(!exact(args,"vals_list context")||!Array.isArray(args.vals_list)||args.vals_list.length!==1)deny();
  const value=(args.vals_list as unknown[])[0];
  if(model==="sale.order"){
   const keys="company_id website_id partner_id partner_invoice_id partner_shipping_id pricelist_id client_order_ref order_line";
   if(!exact(value,keys)&&!exact(value,keys+" tngo_merchandise_test_order"))deny();
   const v=value as Row;
   if("tngo_merchandise_test_order" in v&&!online)deny();
   if(v.company_id!==1||v.website_id!==1||!positive(v.partner_id)||v.partner_invoice_id!==v.partner_id||!positive(v.partner_shipping_id)||!positive(v.pricelist_id)||!reference(v.client_order_ref)||("tngo_merchandise_test_order" in v&&v.tngo_merchandise_test_order!==true)||!Array.isArray(v.order_line)||v.order_line.length<1||v.order_line.length>20)deny();
   const products:number[]=[];
   for(const line of v.order_line as unknown[]){
    if(!Array.isArray(line)||line.length!==3||line[0]!==0||line[1]!==0||!exact(line[2],"product_id product_uom_qty"))deny();
    const item=(line as unknown[])[2] as Row;
    if(!positive(item.product_id)||!positive(item.product_uom_qty)||Number(item.product_uom_qty)>20)deny();
    products.push(item.product_id as number);
   }
   if(new Set(products).size!==products.length)deny();
  }else if(model==="choose.delivery.carrier"){
   if(!exact(value,"order_id carrier_id")||!positive((value as Row).order_id)||!positive((value as Row).carrier_id))deny();
  }else deny();
 }else if(model==="choose.delivery.carrier"&&method==="update_price"){
  if(!exact(args,"ids context")||!ids(args.ids,1))deny();
 }else deny();
 const copy=JSON.parse(JSON.stringify(args)) as Row;
 copy.context=structuredClone(CONTEXT);
 if(model==="sale.order"&&online){
  if(Array.isArray(copy.fields))copy.fields=copy.fields.map(field=>ALIASES[field as string]??field);
  if(method==="create")copy.vals_list=(copy.vals_list as Row[]).map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[ALIASES[key]??key,value])));
 }
 return copy;
}
/** Odoo20 Binary.convert_to_read returns {content,size,filename?}; older values
 * remain strings. Preserve the gateway's bounded base64 contract for this field only. */
function invoiceBinary(value:unknown):unknown{
 if(value===false||typeof value==="string")return value;
 if(!exact(value,"content size")&&!exact(value,"content size filename"))throw new CommerceError("ODOO_MERCHANDISE_RESPONSE_INVALID",503);
 const v=value as Row;
 if(typeof v.content!=="string"||v.content.length===0||v.content.length>Math.ceil(MAX_MERCHANDISE_INVOICE_BYTES/3)*4||v.content.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(v.content)||!Number.isSafeInteger(v.size)||Number(v.size)<1||Number(v.size)>MAX_MERCHANDISE_INVOICE_BYTES||("filename" in v&&(typeof v.filename!=="string"||v.filename.length>240||/[\x00-\x1f\x7f]/.test(v.filename))))throw new CommerceError("ODOO_MERCHANDISE_RESPONSE_INVALID",503);
 const padding=v.content.endsWith("==")?2:v.content.endsWith("=")?1:0;
 if(v.content.length/4*3-padding!==v.size)throw new CommerceError("ODOO_MERCHANDISE_RESPONSE_INVALID",503);
 return v.content;
}
/** Fixed merchandise JSON-2 contracts, supplied only by protected server composition.
 * No runtime credential loader, arbitrary endpoint/model/method, automatic retry or activation. */
export type OdooMerchandiseJson2Options={getApiKey:()=>Promise<string>;fetch?:typeof fetch;timeoutMs?:number;onlineDelivery?:OdooOnlineDeliveryDescriptor;onlineCheckout?:OdooOnlineCheckoutDescriptor;onlineProcessing?:OdooOnlineProcessingDescriptor;onlineCompletion?:OdooOnlineCheckoutDescriptor;onlineRefund?:OdooOnlineRefundDescriptor;onlineCredit?:OdooOnlineCreditDescriptor};
export function createOdooMerchandiseJson2(options:OdooMerchandiseJson2Options):OdooMerchandiseJson2Rpc{
 return merchandiseJson2(options,ORIGIN);
}
/** Separate fixed test-copy destination; the caller must attest the current database UUID. */
export function createOdooTestCopyMerchandiseJson2(options:OdooMerchandiseJson2Options):OdooMerchandiseJson2Rpc{
 return merchandiseJson2(options,"https://tngo-tv-qa-20261008.odoo.com");
}
/** Separately pinned activated copy; never accepts an origin supplied by a request. */
export function createOdooCurrentTestCopyMerchandiseJson2(options:OdooMerchandiseJson2Options):OdooMerchandiseJson2Rpc{
 return merchandiseJson2(options,"https://tngo-tv-test-12102026.odoo.com");
}
function merchandiseJson2(options:OdooMerchandiseJson2Options,origin:string):OdooMerchandiseJson2Rpc{
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 if(!options||typeof options.getApiKey!=="function"||Object.keys(options).some(key=>!["getApiKey","fetch","timeoutMs","onlineDelivery","onlineCheckout","onlineProcessing","onlineCompletion","onlineRefund","onlineCredit"].includes(key))||(options.fetch!==undefined&&typeof options.fetch!=="function")||(options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000)))throw new CommerceError("ODOO_MERCHANDISE_CONFIGURATION_INVALID",500);
 const online=options.onlineDelivery===undefined?undefined:validateOnlineDeliveryDescriptor(options.onlineDelivery);
 const checkout=options.onlineCheckout===undefined?undefined:validateOnlineCheckoutDescriptor(options.onlineCheckout);
 const processing=options.onlineProcessing===undefined?undefined:validateOnlineProcessingDescriptor(options.onlineProcessing);
 const completion=options.onlineCompletion===undefined?undefined:validateOnlineCheckoutDescriptor(options.onlineCompletion);
 const refund=options.onlineRefund===undefined?undefined:validateOnlineRefundDescriptor(options.onlineRefund);
 const credit=options.onlineCredit===undefined?undefined:validateOnlineCreditDescriptor(options.onlineCredit);
 const actionIds=[online?.actionId,checkout?.actionId,processing?.claimActionId,processing?.processActionId,completion?.actionId,refund?.claimActionId,refund?.processActionId,credit?.claimActionId,credit?.applyActionId].filter(positive);
 if(new Set(actionIds).size!==actionIds.length)throw new CommerceError("ODOO_MERCHANDISE_CONFIGURATION_INVALID",500);
 const send=options.fetch??fetch;
 return async(model,method,args)=>{
  if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
  const validated=await validate(model,method,args,online,checkout,processing,completion,refund,credit),endpoint=origin+"/json/2/"+model+"/"+method;
  let key:string;try{key=await options.getApiKey();}catch{throw new CommerceError("ODOO_MERCHANDISE_CREDENTIAL_UNAVAILABLE",503);}
  if(typeof key!=="string"||!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key))throw new CommerceError("ODOO_MERCHANDISE_CREDENTIAL_UNAVAILABLE",503);
  const receiptRead=model==="sale.order"&&Array.isArray(validated.fields)&&validated.fields.includes("x_tngo_delivery_confirmation");
  const creditReceiptRead=model==="sale.order"&&Array.isArray(validated.fields)&&validated.fields.some(f=>["x_tngo_refund_claims","x_tngo_credit_claims"].includes(f));
  const maximum=creditReceiptRead?2*1024*1024:receiptRead?12*1024*1024:model==="account.move"&&Array.isArray(validated.fields)&&validated.fields.includes("invoice_pdf_report_file")?Math.ceil(MAX_MERCHANDISE_INVOICE_BYTES/3)*4+65536:262144;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??8000);
  try{
   requireOdooEnabled();
   const response=await send(endpoint,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(validated),redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal});
   if(response.redirected||response.url&&response.url!==endpoint||response.status!==200){
    await response.body?.cancel().catch(()=>{});
    throw new CommerceError(response.status===401||response.status===403?"ODOO_MERCHANDISE_AUTH_UNAVAILABLE":"ODOO_MERCHANDISE_NATIVE_UNAVAILABLE",503);
   }
   if(!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")||!response.body)throw new CommerceError("ODOO_MERCHANDISE_RESPONSE_INVALID",503);
   const length=response.headers.get("content-length");
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>maximum))throw new CommerceError("ODOO_MERCHANDISE_RESPONSE_INVALID",503);
   const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
   try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>maximum)throw new CommerceError("ODOO_MERCHANDISE_RESPONSE_INVALID",503);chunks.push(part.value);}}
   finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const value:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
   if(method==="read"||method==="search_read"){
    const selected=validated.ids as number[]|undefined,fields=validated.fields as string[];
    if(!Array.isArray(value)||value.length>(selected?.length??Number(validated.limit))||value.some(row=>!object(row)||!positive(row.id)||(selected&&!selected.includes(row.id))||Object.keys(row).some(field=>field!=="id"&&!fields.includes(field))||fields.some(field=>!Object.hasOwn(row,field)))||new Set(value.map(row=>row.id)).size!==value.length)throw new CommerceError("ODOO_MERCHANDISE_RESPONSE_INVALID",503);
   }else if(method==="create"){
    if(!positive(value)&&!ids(value,1))throw new CommerceError("ODOO_MERCHANDISE_RESPONSE_INVALID",503);
   }else if(!object(value))throw new CommerceError("ODOO_MERCHANDISE_RESPONSE_INVALID",503);
   if(model==="sale.order"&&online&&Array.isArray(value)&&(method==="read"||method==="search_read")){
    const reverse=Object.fromEntries(Object.entries(ALIASES).map(([canonical,native])=>[native,canonical]));
    return Promise.all(value.map(async row=>{
     const mapped=Object.fromEntries(Object.entries(row).map(([key,item])=>[reverse[key]??key,item]));
     if(Object.hasOwn(mapped,"tngo_delivery_confirmation"))mapped.tngo_delivery_confirmation=await verifyOnlineDeliveryReceipt(mapped.tngo_delivery_confirmation,Number(mapped.id));
     return mapped;
    }));
   }
   if(model==="account.move"&&Array.isArray(value)&&(method==="read"||method==="search_read"))return value.map(row=>Object.hasOwn(row,"invoice_pdf_report_file")?{...row,invoice_pdf_report_file:invoiceBinary(row.invoice_pdf_report_file)}:row);
   return value;
  }catch(error){if(error instanceof CommerceError)throw error;throw new CommerceError(controller.signal.aborted?"ODOO_MERCHANDISE_TIMEOUT":"ODOO_MERCHANDISE_NATIVE_UNAVAILABLE",503);}
  finally{clearTimeout(timer);controller.abort();}
 };
}
