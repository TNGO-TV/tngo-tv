import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {load,studiosFixture} from "../helpers/studios-fixture.mjs";
export const account="clerk:user_merchA",other="clerk:user_merchB",stamp="2026-10-08T00:00:00.000Z";
export async function merchandiseFixture(t){
 const f=await studiosFixture();t.after(()=>f.close());
 const policy=await load("lib/domain/commerce-policy.ts");
 const domain=await load("lib/domain/merchandise.ts",policy);
 const crypto=await load("lib/server/crypto.ts");
 const source={storefront:"creator:approved-creator",storefrontKey:"approved-shirt",productId:11,channelId:"creator-one",title:"Synthetic native shirt",kind:"creator_merchandise",revision:stamp,unitPriceMinor:2500,currency:"USD"};
 let current=structuredClone(source);
 const resolve=async lines=>lines.map(line=>{if(!current||line.storefront!==current.storefront||line.storefrontKey!==current.storefrontKey)throw new policy.CommerceError("CART_PRODUCT_UNAVAILABLE",409);return {...current,...line};});
 const records={
  "product.pricelist":[{id:9,company_id:1,currency_id:2,active:true}],
  "res.currency":[{id:2,name:"USD"},{id:3,name:"ZAR"}],
  "product.product":[{id:11,company_id:1,website_id:1,website_published:true,active:true,sale_ok:true,write_date:"2026-10-08 00:00:00",free_qty:10}],
  "sale.order":[],"sale.order.line":[],
  "payment.provider":[{id:77,company_id:1,active:true,code:"stripe"}],
  "payment.transaction":[],"account.move":[],"stock.picking":[],"ir.attachment":[],
 };
 const stripe={
  "/v1/account":{id:"acct_merchFixture",object:"account"},
  "/v1/balance":{object:"balance",livemode:false},
 };
 const stripeCalls=[];
 const calls=[],control={lostCreate:false,lostCheckout:false,checkoutCalls:0};
 function domainMatch(row,domain){return domain.every(([field,op,value])=>{
  const actual=row[field];
  if(op==="=")return actual===value;
  if(op==="in")return Array.isArray(actual)?actual.some(v=>value.includes(v)):value.includes(actual);
  assert.fail("Unexpected native search operation");
 });}
 const transport={
  testProviderId:77,stripeAccountId:"acct_merchFixture",stripeRead:async path=>{stripeCalls.push(path);assert.ok(stripe[path],"Unexpected Stripe fixture path "+path);return structuredClone(stripe[path]);},checkoutOrigins:["https://checkout.fixture.test"],
  customer:async value=>value===account?{accountUserId:account,companyId:1,websiteId:1,partnerId:101,shippingPartnerId:102,pricelistId:9,currency:"USD",stripeCustomerId:"cus_merchFixture"}:null,
  rpc:async(model,method,args)=>{
   calls.push({model,method,args:structuredClone(args)});
   assert.deepEqual(args.context,{allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true});
   if(method==="create"){
    assert.equal(model,"sale.order");assert.equal(args.vals_list.length,1);
    const value=args.vals_list[0];assert.equal(value.company_id,1);assert.equal(value.website_id,1);
    assert.equal(value.order_line[0][2].price_unit,undefined,"Odoo owns pricing, not application create parameters");
    records[model].push({id:200,company_id:1,website_id:1,partner_id:101,partner_shipping_id:102,client_order_ref:value.client_order_ref,state:"draft",currency_id:2,amount_untaxed:55,amount_tax:4.4,amount_total:59.4,order_line:[201,202],invoice_ids:[],picking_ids:[],write_date:"2026-10-08 00:00:00"});
    records["sale.order.line"].push({id:201,order_id:200,product_id:11,product_uom_qty:value.order_line[0][2].product_uom_qty,price_unit:25,price_subtotal:50,price_tax:4,price_total:54,is_delivery:false},{id:202,order_id:200,product_id:99,product_uom_qty:1,price_unit:5,price_subtotal:5,price_tax:.4,price_total:5.4,is_delivery:true});
    if(control.lostCreate){control.lostCreate=false;throw Error("lost native response");}return [200];
   }
   let selected=method==="read"?records[model].filter(row=>args.ids.includes(row.id)):records[model].filter(row=>domainMatch(row,args.domain));
   if(method==="search_read"){
    assert.equal(args.order,"id asc");
    assert.ok(Number.isSafeInteger(args.limit)&&args.limit>0);
    selected=selected.toSorted((a,b)=>a.id-b.id).slice(0,args.limit);
   }
   return selected.map(row=>Object.fromEntries(["id",...args.fields].filter(key=>key in row).map(key=>[key,structuredClone(row[key])])));
  },
  createTestCheckout:async input=>{
   assert.equal(input.mode,"test");assert.equal(input.totalMinor,5940);assert.equal(input.currency,"USD");control.checkoutCalls++;
   records["payment.transaction"].push({id:300,company_id:1,partner_id:101,sale_order_ids:[200],reference:input.reference,amount:59.4,currency_id:2,state:"pending",provider_id:77,provider_reference:"pi_merchFixture",operation:"online_redirect",source_transaction_id:false,write_date:"2026-10-08 00:00:00"});
   assert.equal(input.stripeAccountId,"acct_merchFixture");assert.equal(input.stripeCustomerId,"cus_merchFixture");
   stripe["/v1/payment_intents/pi_merchFixture"]={id:"pi_merchFixture",object:"payment_intent",livemode:false,customer:"cus_merchFixture",currency:"usd",amount:5940,amount_received:0,status:"requires_payment_method",latest_charge:null,description:input.reference,client_secret:"synthetic-never-public"};
   if(control.lostCheckout)throw Error("lost checkout response");
   return {transactionId:300,url:"https://checkout.fixture.test/test-order",expiresAt:new Date(Date.now()+3600000).toISOString()};
  },
 };
 const proof=await load("lib/server/merchandise-payment-proof.ts",policy);
 const binary=await load("lib/server/odoo-binary-value.ts");
 const checkoutPreparation=await load("lib/server/odoo-online-merchandise-checkout.ts",policy);
 const native=await load("lib/server/odoo-merchandise-native.ts",{...policy,...domain,...proof,...binary,...checkoutPreparation});
 const gateway=native.createOdooMerchandiseGateway(transport);
 const shipping=await load("lib/server/merchandise-shipping.ts",{...policy,...domain,...crypto});
 const api=await load("lib/server/merchandise-commerce.ts",{...policy,...domain,...crypto,...shipping,resolveMerchandiseLines:resolve});
 const service=api.createMerchandiseCommerce({db:f.db,gateway,resolve});
 const basket=[{storefront:source.storefront,storefrontKey:source.storefrontKey,quantity:2}];
 async function save(){
  const cart=await service.cart(account);
  return service.saveCart(account,{accountScope:cart.accountScope,expectedVersion:cart.version,lines:basket});
 }
 async function prepare(){
  const cart=await service.cart(account);
  return service.prepare(account,{accountScope:cart.accountScope,expectedCartVersion:cart.version,idempotencyKey:"fixture-order-key"});
 }
 async function paid(){
  records["payment.transaction"][0].state="done";
  Object.assign(stripe["/v1/payment_intents/pi_merchFixture"],{status:"succeeded",amount_received:5940,latest_charge:"ch_merchFixture"});
  stripe["/v1/charges/ch_merchFixture"]={id:"ch_merchFixture",object:"charge",livemode:false,customer:"cus_merchFixture",payment_intent:"pi_merchFixture",currency:"usd",amount:5940,paid:true,captured:true,status:"succeeded",amount_refunded:0,disputed:false};
  records["sale.order"][0].state="sale";records["sale.order"][0].invoice_ids=[400];records["sale.order"][0].picking_ids=[500];
  records["account.move"].push({id:400,company_id:1,partner_id:101,currency_id:2,move_type:"out_invoice",state:"posted",payment_state:"paid",amount_residual:0,amount_total:59.4,reversed_entry_id:false});
  records["stock.picking"].push({id:500,company_id:1,partner_id:102,sale_id:200,state:"assigned",picking_type_code:"outgoing"});
 }
 async function refund(amount=10){
  records["payment.transaction"].push({id:301,company_id:1,partner_id:101,sale_order_ids:[200],reference:"refund-fixture",amount:-amount,currency_id:2,state:"done",provider_id:77,provider_reference:"re_merchFixture",operation:"refund",source_transaction_id:300,write_date:"2026-10-08 00:01:00"});
  records["account.move"].push({id:401,company_id:1,partner_id:101,currency_id:2,move_type:"out_refund",state:"posted",payment_state:"paid",amount_residual:0,amount_total:amount,reversed_entry_id:400});
  records["sale.order"][0].invoice_ids.push(401);
  stripe["/v1/charges/ch_merchFixture"].amount_refunded=Math.round(amount*100);
  stripe["/v1/refunds/re_merchFixture"]={id:"re_merchFixture",object:"refund",charge:"ch_merchFixture",payment_intent:"pi_merchFixture",currency:"usd",amount:Math.round(amount*100),status:"succeeded"};
 }
 function attachInvoice(invoiceId=400){
  const invoice=records["account.move"].find(row=>row.id===invoiceId);assert.ok(invoice);
  const bytes=Buffer.from("%PDF-1.7\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
  const attachment={id:invoiceId+500,company_id:1,res_model:"account.move",res_id:invoiceId,type:"binary",url:false,public:false,mimetype:"application/pdf",file_size:bytes.length,checksum:createHash("sha1").update(bytes).digest("hex"),write_date:"2026-10-08 00:01:00"};
  records["ir.attachment"].push(attachment);
  Object.assign(invoice,{invoice_pdf_report_id:attachment.id,invoice_pdf_report_file:{content:bytes.toString("base64"),size:bytes.length},write_date:"2026-10-08 00:01:00"});
  return {invoice,attachment,bytes};
 }
 return {...f,policy,domain,native,proof,stripe,stripeCalls,api,service,gateway,transport,records,calls,control,source,basket,save,prepare,paid,refund,attachInvoice,setSource:v=>current=v};
}
