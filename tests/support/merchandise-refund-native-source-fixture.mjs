import assert from "node:assert/strict";
import {load} from "../helpers/studios-fixture.mjs";
export async function refundNativeSourceFixture(){
 const deps={};for(const file of ["lib/domain/commerce-policy.ts","lib/server/crypto.ts","lib/server/creator-native-posting.ts","lib/server/merchandise-payment-proof.ts","lib/server/odoo-online-merchandise-checkout.ts","lib/server/odoo-online-merchandise-processing.ts","lib/server/odoo-online-merchandise-refund.ts","lib/server/merchandise-payment-operation-source.ts","lib/server/merchandise-refund-native-source.ts"])Object.assign(deps,await load(file,deps));
 const orderId="merch_"+"a".repeat(64),reference="tngo:merchandise:checkout:"+orderId;
 const binding={accountUserId:"clerk:user_refund",companyId:1,websiteId:1,mode:"test",currency:"USD",partnerId:101,shippingPartnerId:102,providerId:77,paymentMethodId:44,stripeAccountId:"acct_fixture",stripeCustomerId:"cus_fixture",publishableKey:"pk_test_fixture",revision:1};
 const quote={nativeOrderId:200,partnerId:101,shippingPartnerId:102,reference:"tngo:merchandise:"+orderId,revision:"2026-10-08T00:00:00.000Z",currency:"USD",subtotalMinor:10000,taxMinor:0,shippingMinor:0,totalMinor:10000,lines:[{productId:99,quantity:1,unitPriceMinor:10000}]};
 const input={accountUserId:binding.accountUserId,orderId,quote,approvedAccount:{binding,pricelistId:9},paidJournal:{transactionId:701,paymentIntentId:"pi_fixture",preparationSha256:"b".repeat(64)},invoiceId:801,amountMinor:123,operationKey:"tngo:merchandise:refund:"+orderId+":"+"c".repeat(64)};
 const stamp="2026-10-08 00:01:00",records={
  "sale.order":[{id:200,company_id:1,website_id:1,partner_id:101,partner_invoice_id:101,partner_shipping_id:102,pricelist_id:9,client_order_ref:quote.reference,state:"sale",currency_id:2,amount_total:100,invoice_ids:[801],transaction_ids:[701],tngo_merchandise_test_order:true,x_tngo_checkout_processing:{request:{transactionId:701,stripeAccountId:binding.stripeAccountId,stripeCustomerId:binding.stripeCustomerId,stripePublishableKey:binding.publishableKey,preparationSha256:input.paidJournal.preparationSha256},paymentIntentId:"pi_fixture"},write_date:stamp}],
  "payment.transaction":[{id:701,company_id:1,partner_id:101,sale_order_ids:[200],reference,amount:100,currency_id:2,state:"done",provider_id:77,provider_reference:"pi_fixture",operation:"online_direct",source_transaction_id:false,invoice_ids:[801],payment_id:901,is_post_processed:true,is_live:false,write_date:stamp}],
  "account.move":[{id:801,company_id:1,partner_id:101,commercial_partner_id:101,currency_id:2,move_type:"out_invoice",state:"posted",payment_state:"paid",amount_total:100,amount_residual:0,reversed_entry_id:false,write_date:stamp}],
  "payment.provider":[{id:77,company_id:1,active:true,code:"stripe",is_live:false,stripe_publishable_key:binding.publishableKey}],
  "res.partner":[{id:101,company_id:1,parent_id:false,commercial_partner_id:101,active:true},{id:102,company_id:1,parent_id:101,commercial_partner_id:101,active:true}],
  "account.payment":[],
  "product.pricelist":[{id:9,company_id:1,currency_id:2,active:true}],"res.currency":[{id:2,name:"USD"}],
 };
 const provider={account:{object:"account",id:binding.stripeAccountId},balance:{object:"balance",livemode:false},intent:{object:"payment_intent",id:"pi_fixture",livemode:false,customer:binding.stripeCustomerId,currency:"usd",amount:10000,amount_received:10000,status:"succeeded",latest_charge:"ch_fixture",description:reference,client_secret:"pi_fixture_secret_must_never_persist"},charge:{object:"charge",id:"ch_fixture",livemode:false,customer:binding.stripeCustomerId,payment_intent:"pi_fixture",currency:"usd",amount:10000,paid:true,captured:true,status:"succeeded",amount_refunded:0,disputed:false},refunds:[],hasMore:false};
 const mapping={accountUserId:binding.accountUserId,companyId:1,websiteId:1,partnerId:101,shippingPartnerId:102,pricelistId:9,currency:"USD",stripeCustomerId:binding.stripeCustomerId};
 const control={onNative:null,onStripe:null,onCustomer:null,nativeCalls:[],stripeCalls:[],customerCalls:0};
 const transport={testProviderId:77,stripeAccountId:binding.stripeAccountId,checkoutOrigins:[],customer:async()=>{control.customerCalls++;await control.onCustomer?.();return structuredClone(mapping);},rpc:async(model,method,args)=>{
  assert.ok(["read","search_read"].includes(method));assert.deepEqual(args.context,{allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true});control.nativeCalls.push({model,method,args:structuredClone(args)});await control.onNative?.(model,method,args);
  let rows=records[model];if(method==="read")rows=rows.filter(row=>args.ids.includes(row.id));else{assert.equal(args.limit,101);assert.equal(args.order,"id asc");rows=rows.filter(row=>args.domain.every(([key,operator,value])=>operator==="="&&row[key]===value)).toSorted((a,b)=>a.id-b.id).slice(0,args.limit);}
  return rows.map(row=>Object.fromEntries(["id",...args.fields].filter(k=>Object.hasOwn(row,k)).map(k=>[k,structuredClone(row[k])])));
 },stripeRead:async path=>{control.stripeCalls.push(path);await control.onStripe?.(path);const v=path==="/v1/account"?provider.account:path==="/v1/balance"?provider.balance:path==="/v1/payment_intents/pi_fixture"?provider.intent:path==="/v1/charges/ch_fixture"?provider.charge:path==="/v1/refunds?charge=ch_fixture&limit=21"?{object:"list",has_more:provider.hasMore,data:provider.refunds}:provider.refunds.find(r=>path==="/v1/refunds/"+r.id);assert.ok(v,path);return structuredClone(v);}};
 function prior(amount=123){const index=provider.refunds.length,id=702+index,rid="re_prior"+index,credit=802+index;
  records["payment.transaction"].push({...records["payment.transaction"][0],id,amount:-amount/100,reference:"tngo:merchandise:refund:"+orderId+":"+(index+1).toString(16).padStart(64,"0"),operation:"refund",source_transaction_id:701,provider_reference:rid,invoice_ids:[],payment_id:902+index});
  records["account.payment"].push({id:902+index,company_id:1,partner_id:101,currency_id:2,payment_transaction_id:id,payment_type:"outbound",partner_type:"customer",amount:amount/100,state:"reconciled",move_id:1002+index,reconciled_invoice_ids:[credit],invoice_ids:[],write_date:stamp});
  records["sale.order"][0].invoice_ids.push(credit);records["account.move"].push({...records["account.move"][0],id:credit,move_type:"out_refund",amount_total:amount/100,reversed_entry_id:801});provider.refunds.push({object:"refund",id:rid,payment_intent:"pi_fixture",charge:"ch_fixture",amount,currency:"usd",status:"succeeded"});provider.charge.amount_refunded+=amount;
  records["account.move"].push({...records["account.move"][0],id:1002+index,move_type:"entry",amount_total:amount/100,payment_state:"not_paid"});
 }
 const reader=deps.createMerchandiseRefundNativeSource(transport);return {deps,input,records,provider,mapping,control,transport,reader,prior,read:()=>reader.read(input)};
}

/** Real fixed HTTP transports, with all HTTP responses supplied by the synthetic ledger. */
export async function fixedRefundNativeSourceFixture(){
 const f=await refundNativeSourceFixture(),deps=f.deps;
 for(const file of ["lib/domain/merchandise.ts","lib/server/odoo-online-merchandise-delivery.ts","lib/server/odoo-merchandise-json2.ts","lib/server/stripe-merchandise-read.ts"])Object.assign(deps,await load(file,deps));
 const httpCalls=[];
 const rpc=deps.createOdooMerchandiseJson2({getApiKey:async()=>"synthetic-key",onlineDelivery:{actionId:800,modelId:90,administratorGroupId:5},onlineRefund:{claimActionId:804,processActionId:805,modelId:91,administratorGroupId:5},fetch:async(url,options)=>{
  const match=/^https:\/\/tngo-tv\.odoo\.com\/json\/2\/([^/]+)\/(read|search_read)$/.exec(url);assert.ok(match);assert.equal(options.method,"POST");assert.equal(options.redirect,"error");
  const args=JSON.parse(options.body);httpCalls.push({url,args:structuredClone(args)});
  const alias="x_tngo_merchandise_test_order",selected=args.fields.includes(alias);args.fields=args.fields.map(k=>k===alias?"tngo_merchandise_test_order":k);
  const rows=await f.transport.rpc(match[1],match[2],args);
  return Response.json(rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[selected&&k==="tngo_merchandise_test_order"?alias:k,v]))));
 }});
 const stripeRead=deps.createMerchandiseStripeRead({getTestKey:async()=>"sk_test_synthetic",fetch:async(url,options)=>{
  assert.ok(url.startsWith("https://api.stripe.com/v1/"));assert.equal(options.method,"GET");assert.equal(options.redirect,"error");httpCalls.push({url});return Response.json(await f.transport.stripeRead(url.slice("https://api.stripe.com".length)));
 }});
 const reader=deps.createMerchandiseRefundNativeSource({...f.transport,rpc,stripeRead});return {...f,httpCalls,reader,read:()=>reader.read(f.input)};
}
