import {CommerceError} from "../domain/commerce-policy";
import type {NativeMerchandiseQuote} from "../domain/merchandise";
import type {OdooMerchandiseTransport} from "./odoo-merchandise-native";
import {verifyMerchandiseStripePayment} from "./merchandise-payment-proof";
import {validateMerchandisePaymentBinding} from "./merchandise-payment-operation-source";
import type {ApprovedMerchandiseAccount} from "./merchandise-account-mappings";
import {validateNativeRefundRequest,type NativeRefundRequest} from "./odoo-online-merchandise-refund";
import {creatorPostingCanonical} from "./creator-native-posting";
import {sha256Hex} from "./crypto";
type Row=Record<string,unknown>;
export type MerchandiseRefundNativeSourceInput={accountUserId:string;orderId:string;quote:NativeMerchandiseQuote;approvedAccount:ApprovedMerchandiseAccount;
 paidJournal:{transactionId:number;paymentIntentId:string;preparationSha256:string};invoiceId:number;amountMinor:number;operationKey:string};
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const FIELDS={
 "sale.order":["company_id","website_id","partner_id","partner_invoice_id","partner_shipping_id","pricelist_id","client_order_ref","state","currency_id","amount_total","invoice_ids","transaction_ids","tngo_merchandise_test_order","x_tngo_checkout_processing","write_date"],
 "payment.transaction":["company_id","partner_id","sale_order_ids","reference","amount","currency_id","state","provider_id","provider_reference","operation","source_transaction_id","invoice_ids","payment_id","is_post_processed","is_live","write_date"],
 "account.move":["company_id","partner_id","commercial_partner_id","currency_id","move_type","state","payment_state","amount_total","amount_residual","reversed_entry_id","write_date"],
 "payment.provider":["company_id","active","code","is_live","stripe_publishable_key"],
 "res.partner":["company_id","parent_id","commercial_partner_id","active"],
 "account.payment":["company_id","partner_id","currency_id","payment_transaction_id","payment_type","partner_type","amount","state","move_id","reconciled_invoice_ids","write_date"],
 "product.pricelist":["company_id","currency_id","active"],"res.currency":["name"],
} as const;
type Model=keyof typeof FIELDS;
const stable=creatorPostingCanonical;
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const pid=(v:unknown,prefix:string):v is string=>typeof v==="string"&&new RegExp("^"+prefix+"_[A-Za-z0-9]{1,180}$").test(v);
function fail(code="REFUND_SOURCE_CHANGED"):never{throw new CommerceError(code,409);}
function ref(v:unknown){const n=Array.isArray(v)&&v.length===2&&typeof v[1]==="string"?v[0]:v;if(!positive(n))fail();return n;}
function ids(v:unknown,maximum=20):number[]{if(!Array.isArray(v)||v.length>maximum||!v.every(positive)||new Set(v).size!==v.length)fail("REFUND_SOURCE_INCOMPLETE");return [...v].sort((a,b)=>a-b);}
function minor(v:unknown){if(typeof v!=="number"||!Number.isFinite(v)||v<0)fail();const n=Math.round(v*100);if(!Number.isSafeInteger(n)||n>99999999||Math.abs(v*100-n)>0.000001)fail();return n;}
function revision(v:unknown){if(typeof v!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d{1,3}Z?)?$/.test(v))fail();return v;}
/** New reviewed intent preparation only. Replays must retain the original request,
 * never rebuild priorRefunds after claim. No credentials, native writes or D1 authority are supplied here. */
export function createMerchandiseRefundNativeSource(transport:OdooMerchandiseTransport){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 const rpc=transport.rpc.bind(transport),customer=transport.customer.bind(transport),stripe=transport.stripeRead,providerId=transport.testProviderId,stripeAccountId=transport.stripeAccountId;
 if(typeof stripe!=="function"||!positive(providerId)||!pid(stripeAccountId,"acct"))fail("REFUND_SOURCE_CONFIGURATION_REQUIRED");
 return {async read(raw:MerchandiseRefundNativeSourceInput){
  let input:MerchandiseRefundNativeSourceInput;try{input=structuredClone(raw);}catch{fail("REFUND_SOURCE_INPUT_INVALID");}
  if(!exact(input,"accountUserId orderId quote approvedAccount paidJournal invoiceId amountMinor operationKey")||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(input.accountUserId)||!/^merch_[a-f0-9]{64}$/.test(input.orderId)
   ||!exact(input.approvedAccount,"binding pricelistId")||!positive(input.approvedAccount.pricelistId)||!exact(input.paidJournal,"transactionId paymentIntentId preparationSha256")
   ||!positive(input.paidJournal.transactionId)||!pid(input.paidJournal.paymentIntentId,"pi")||!/^[a-f0-9]{64}$/.test(input.paidJournal.preparationSha256)||!positive(input.invoiceId)||!positive(input.amountMinor))fail("REFUND_SOURCE_INPUT_INVALID");
  const b=validateMerchandisePaymentBinding(input.approvedAccount.binding,input.accountUserId),q=input.quote,j=input.paidJournal;
  if(!object(q)||!positive(q.nativeOrderId)||q.partnerId!==b.partnerId||q.shippingPartnerId!==b.shippingPartnerId||q.reference!=="tngo:merchandise:"+input.orderId||q.currency!=="USD"||!positive(q.totalMinor)||q.totalMinor>99999999||input.amountMinor>q.totalMinor
   ||typeof input.operationKey!=="string"||!new RegExp("^tngo:merchandise:refund:"+input.orderId+":[a-f0-9]{64}$").test(input.operationKey)||b.providerId!==providerId||b.stripeAccountId!==stripeAccountId)fail("REFUND_SOURCE_INPUT_INVALID");
  const mapped=await customer(input.accountUserId);
  if(!mapped||stable(mapped)!==stable({accountUserId:input.accountUserId,companyId:1,websiteId:1,partnerId:b.partnerId,shippingPartnerId:b.shippingPartnerId,pricelistId:input.approvedAccount.pricelistId,currency:"USD",stripeCustomerId:b.stripeCustomerId}))fail("REFUND_SOURCE_MAPPING_CHANGED");
  const observed:Array<{model:Model;method:"read"|"search_read";args:Row;rows:Row[]}>=[];
  async function native(model:Model,selection:number[]|Row,search=false){
   const fields=[...FIELDS[model]],method=search?"search_read" as const:"read" as const,args={...(search?selection as Row:{ids:selection}),fields,context:structuredClone(CONTEXT)};
   const value=await rpc(model,method,args);
   if(!Array.isArray(value)||value.length>(search?20:(selection as number[]).length)||value.some(row=>!exact(row,["id",...fields].join(" "))||!positive(row.id))||new Set(value.map(row=>row.id)).size!==value.length)fail("REFUND_SOURCE_INCOMPLETE");
   if(!search&&(value.length!==(selection as number[]).length||value.some(row=>!(selection as number[]).includes(row.id))))fail("REFUND_SOURCE_INCOMPLETE");
   const rows=(value as Row[]).toSorted((a,b)=>Number(a.id)-Number(b.id));observed.push({model,method,args:structuredClone(args),rows:structuredClone(rows)});return rows;
  }
  const order=(await native("sale.order",[q.nativeOrderId]))[0],currency=ref(order.currency_id);
  if(ref(order.company_id)!==1||ref(order.website_id)!==1||ref(order.partner_id)!==b.partnerId||ref(order.partner_invoice_id)!==b.partnerId||ref(order.partner_shipping_id)!==b.shippingPartnerId||ref(order.pricelist_id)!==input.approvedAccount.pricelistId||order.state!=="sale"||order.tngo_merchandise_test_order!==true||order.client_order_ref!==q.reference||minor(order.amount_total)!==q.totalMinor)fail();
  revision(order.write_date);
  const processing=order.x_tngo_checkout_processing;
  if(!exact(processing,"request paymentIntentId")||processing.paymentIntentId!==j.paymentIntentId||!exact(processing.request,"transactionId stripeAccountId stripeCustomerId stripePublishableKey preparationSha256")
   ||stable(processing.request)!==stable({transactionId:j.transactionId,stripeAccountId:b.stripeAccountId,stripeCustomerId:b.stripeCustomerId,stripePublishableKey:b.publishableKey,preparationSha256:j.preparationSha256}))fail("REFUND_SOURCE_CHECKOUT_CHANGED");
  const orderTxIds=ids(order.transaction_ids);if(!orderTxIds.includes(j.transactionId))fail();
  const txs=await native("payment.transaction",orderTxIds),parent=txs.find(tx=>tx.id===j.transactionId)!;
  const parentReference="tngo:merchandise:checkout:"+input.orderId;
  if(ref(parent.company_id)!==1||ref(parent.partner_id)!==b.partnerId||ref(parent.provider_id)!==b.providerId||ref(parent.currency_id)!==currency||parent.is_live!==false||parent.state!=="done"||parent.operation!=="online_direct"||parent.source_transaction_id!==false||parent.is_post_processed!==true||!positive(ref(parent.payment_id))||minor(parent.amount)!==q.totalMinor||parent.reference!==parentReference||parent.provider_reference!==j.paymentIntentId||stable(ids(parent.sale_order_ids))!==stable([q.nativeOrderId])||stable(ids(parent.invoice_ids))!==stable([input.invoiceId]))fail("REFUND_SOURCE_PARENT_CHANGED");
  revision(parent.write_date);
  const provider=(await native("payment.provider",[b.providerId]))[0],list=(await native("product.pricelist",[input.approvedAccount.pricelistId]))[0],money=(await native("res.currency",[currency]))[0];
  if(ref(provider.company_id)!==1||provider.active!==true||provider.code!=="stripe"||provider.is_live!==false||provider.stripe_publishable_key!==b.publishableKey||ref(list.company_id)!==1||ref(list.currency_id)!==currency||list.active!==true||money.name!=="USD")fail("REFUND_SOURCE_PROVIDER_CHANGED");
  const partners=await native("res.partner",[...new Set([b.partnerId,b.shippingPartnerId])]);
  for(const partner of partners)if(partner.active!==true||partner.company_id!==false&&ref(partner.company_id)!==1||partner.id===b.shippingPartnerId&&b.shippingPartnerId!==b.partnerId&&ref(partner.parent_id)!==b.partnerId)fail("REFUND_SOURCE_CUSTOMER_CHANGED");
  const refunds=await native("payment.transaction",{domain:[["company_id","=",1],["source_transaction_id","=",j.transactionId],["operation","=","refund"]],limit:101,order:"id asc"},true);
  if(refunds.length>19||txs.some(tx=>tx.id!==j.transactionId&&!refunds.some(r=>r.id===tx.id)))fail("REFUND_SOURCE_INCOMPLETE");
  const priorRefunds:Array<[number,string,number]>=[],seen=new Set<string>();
  for(const refund of refunds){
   if(ref(refund.company_id)!==1||ref(refund.partner_id)!==b.partnerId||ref(refund.provider_id)!==b.providerId||ref(refund.currency_id)!==currency||ref(refund.source_transaction_id)!==j.transactionId||refund.operation!=="refund"||refund.state!=="done"||refund.is_live!==false||refund.is_post_processed!==true||!positive(ref(refund.payment_id))||typeof refund.amount!=="number"||refund.amount>=0||!pid(refund.provider_reference,"re")||seen.has(refund.provider_reference)||refund.reference===input.operationKey)fail("REFUND_SOURCE_REFUNDS_UNVERIFIED");
   revision(refund.write_date);priorRefunds.push([Number(refund.id),refund.provider_reference,minor(-refund.amount)]);seen.add(refund.provider_reference);
  }
  const refunded=priorRefunds.reduce((sum,r)=>sum+r[2],0),remainingMinor=q.totalMinor-refunded;if(input.amountMinor>remainingMinor)fail("REFUND_SOURCE_AMOUNT_EXCEEDED");
  const invoiceIds=ids(order.invoice_ids);if(!invoiceIds.includes(input.invoiceId))fail();const invoices=await native("account.move",invoiceIds);
  for(const invoice of invoices){
   if(ref(invoice.company_id)!==1||ref(invoice.partner_id)!==b.partnerId||ref(invoice.currency_id)!==currency||invoice.state!=="posted"||minor(invoice.amount_residual)!==0)fail("REFUND_SOURCE_ACCOUNTING_UNVERIFIED");
   revision(invoice.write_date);
  }
  const originals=invoices.filter(v=>v.move_type==="out_invoice"),credits=invoices.filter(v=>v.move_type==="out_refund");
  if(originals.length!==1||originals[0].id!==input.invoiceId||minor(originals[0].amount_total)!==q.totalMinor||!["paid","reversed"].includes(String(originals[0].payment_state))||credits.length+1!==invoices.length
   ||credits.some(v=>v.payment_state!=="paid"||minor(v.amount_total)===0||ref(v.reversed_entry_id)!==input.invoiceId)||credits.reduce((sum,v)=>sum+minor(v.amount_total),0)!==refunded)fail("REFUND_SOURCE_ACCOUNTING_UNVERIFIED");
  const commercialPartner=ref(partners.find(p=>p.id===b.partnerId)!.commercial_partner_id);
  if(ref(originals[0].commercial_partner_id)!==commercialPartner||credits.some(c=>ref(c.commercial_partner_id)!==commercialPartner))fail("REFUND_SOURCE_ACCOUNTING_UNVERIFIED");
  if(refunds.length){
   const paymentIds=refunds.map(r=>ref(r.payment_id));
   if(new Set(paymentIds).size!==paymentIds.length||paymentIds.includes(ref(parent.payment_id))||credits.length!==refunds.length)fail("REFUND_SOURCE_ACCOUNTING_UNVERIFIED");
   const payments=await native("account.payment",paymentIds),usedCredits=new Set<number>(),moveIds:number[]=[];
   for(const refund of refunds){
    const payment=payments.find(p=>p.id===ref(refund.payment_id))!,amount=minor(-Number(refund.amount)),reconciled=ids(payment.reconciled_invoice_ids);
    if(ref(payment.company_id)!==1||ref(payment.partner_id)!==commercialPartner||ref(payment.currency_id)!==currency||ref(payment.payment_transaction_id)!==refund.id||payment.payment_type!=="outbound"||payment.partner_type!=="customer"||payment.state!=="reconciled"||minor(payment.amount)!==amount||reconciled.length!==1||usedCredits.has(reconciled[0]))fail("REFUND_SOURCE_ACCOUNTING_UNVERIFIED");
    revision(payment.write_date);const credit=credits.find(c=>c.id===reconciled[0]),childInvoices=ids(refund.invoice_ids),moveId=ref(payment.move_id);
    if(!credit||minor(credit.amount_total)!==amount||childInvoices.length>0&&stable(childInvoices)!==stable(reconciled)||moveIds.includes(moveId))fail("REFUND_SOURCE_ACCOUNTING_UNVERIFIED");
    usedCredits.add(reconciled[0]);moveIds.push(moveId);
   }
   if(usedCredits.size!==credits.length)fail("REFUND_SOURCE_ACCOUNTING_UNVERIFIED");
   for(const move of await native("account.move",moveIds))if(ref(move.company_id)!==1||ref(move.currency_id)!==currency||move.move_type!=="entry"||move.state!=="posted")fail("REFUND_SOURCE_ACCOUNTING_UNVERIFIED");
  }
  const providerReads:Array<{path:string;value:Row}>=[];
  function projected(path:string,raw:unknown):Row{
   if(!object(raw))fail("REFUND_SOURCE_PROVIDER_UNVERIFIED");
   const keys=path==="/v1/account"?["id","object"]:path==="/v1/balance"?["object","livemode"]:path.startsWith("/v1/payment_intents/")?["id","object","livemode","customer","currency","amount","amount_received","status","latest_charge","description"]:path.startsWith("/v1/charges/")?["id","object","livemode","customer","payment_intent","currency","amount","paid","captured","status","amount_refunded","disputed"]:["id","object","charge","payment_intent","currency","amount","status"];
   if(keys.some(key=>!Object.hasOwn(raw,key)))fail("REFUND_SOURCE_PROVIDER_UNVERIFIED");return Object.fromEntries(keys.map(key=>[key,raw[key]]));
  }
  const readStripe=async(path:string)=>{const value=projected(path,await stripe!(path));providerReads.push({path,value:structuredClone(value)});return value;};
  const intent=await readStripe("/v1/payment_intents/"+j.paymentIntentId);if(!pid(intent.latest_charge,"ch"))fail("REFUND_SOURCE_PROVIDER_UNVERIFIED");const chargeId=intent.latest_charge;
  const proof=await verifyMerchandiseStripePayment({read:readStripe,stripeAccountId:b.stripeAccountId,stripeCustomerId:b.stripeCustomerId},{reference:parentReference,providerReference:j.paymentIntentId,totalMinor:q.totalMinor,currency:"USD"},true,priorRefunds.map(r=>({providerReference:r[1],amountMinor:r[2]})));
  if(proof.disputed)fail("REFUND_SOURCE_DISPUTED");
  const historyPath="/v1/refunds?charge="+chargeId+"&limit=21";
  async function history(){
   const raw=await stripe!(historyPath);if(!object(raw)||raw.object!=="list"||raw.has_more!==false||!Array.isArray(raw.data)||raw.data.length!==priorRefunds.length||raw.data.length>19)fail("REFUND_SOURCE_PROVIDER_HISTORY_INCOMPLETE");
   const rows=raw.data.map(v=>projected("/v1/refunds/item",v)).toSorted((a,b)=>String(a.id).localeCompare(String(b.id)));
   if(new Set(rows.map(v=>v.id)).size!==rows.length||rows.some(v=>!priorRefunds.some(r=>r[1]===v.id&&r[2]===v.amount)||v.object!=="refund"||v.charge!==chargeId||v.payment_intent!==j.paymentIntentId||v.currency!=="usd"||v.status!=="succeeded"))fail("REFUND_SOURCE_PROVIDER_HISTORY_INCOMPLETE");return {object:"list",has_more:false,data:rows};
  }
  const firstHistory=await history();
  for(const observation of observed){const value=await rpc(observation.model,observation.method,structuredClone(observation.args));if(!Array.isArray(value)||stable(value.toSorted((a,b)=>Number(a.id)-Number(b.id)))!==stable(observation.rows))fail("REFUND_SOURCE_CHANGED");}
  for(const observation of providerReads)if(stable(projected(observation.path,await stripe!(observation.path)))!==stable(observation.value))fail("REFUND_SOURCE_PROVIDER_CHANGED");
  if(stable(await history())!==stable(firstHistory))fail("REFUND_SOURCE_PROVIDER_CHANGED");if(stable(await customer(input.accountUserId))!==stable(mapped))fail("REFUND_SOURCE_MAPPING_CHANGED");
  const expected={nativeOrderId:q.nativeOrderId,partnerId:b.partnerId,transactionId:j.transactionId,invoiceId:input.invoiceId,providerId:b.providerId,paymentIntentId:j.paymentIntentId,chargeId,stripeAccountId:b.stripeAccountId,stripeCustomerId:b.stripeCustomerId,amountMinor:input.amountMinor,parentAmountMinor:q.totalMinor,parentReference,priorRefunds,currency:"USD" as const,companyId:1 as const,websiteId:1 as const,operationKey:input.operationKey,mode:"test" as const};
  const request:NativeRefundRequest=await validateNativeRefundRequest({expected,requestSha256:await sha256Hex(JSON.stringify(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))))});
  return {request,evidence:{schemaVersion:1 as const,nativeSha256:await sha256Hex(stable(observed)),providerSha256:await sha256Hex(stable({reads:providerReads,history:firstHistory})),sourceSha256:await sha256Hex(stable(input)),priorRefunds:structuredClone(priorRefunds),invoiceId:input.invoiceId,creditNoteIds:credits.map(v=>Number(v.id)),remainingMinor,observedAt:new Date().toISOString()}};
 }};
}
