import assert from "node:assert/strict";
import {creatorSubscriptionFixture} from "./creator-subscription-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function creatorRecurringFixture(t){
 const f=await creatorSubscriptionFixture(t),created=await f.body(await f.start()),remote=f.complete(created.subscriptionId);await f.body(await f.notify("invoice.paid",remote.invoice));
 const deps={...f.deps};for(const file of ["lib/server/odoo-native-invoice-reader.ts","lib/server/creator-native-posting.ts","lib/server/creator-native-subscription-source.ts","lib/server/creator-native-subscription-reader.ts","lib/server/creator-native-subscription-transport.ts","lib/server/creator-native-subscription-observation.ts"])Object.assign(deps,await load(file,deps));
 const sources=deps.createCommittedCreatorRecurringSource({db:f.db}),source=await sources.get(created.subscriptionId);
 const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",subscriptionId:created.subscriptionId,accountUserId:f.user.accountUserId,nativeOrderId:501,partnerId:401,productId:301,currencyId:2,pricelistId:201,planId:101,revision:1};
 const rows={
  "sale.order":{id:501,company_id:1,website_id:1,partner_id:401,currency_id:2,pricelist_id:201,plan_id:101,is_subscription:true,subscription_state:"1_draft",state:"draft",client_order_ref:await deps.nativeCreatorSubscriptionReference(created.subscriptionId),order_line:[601],amount_untaxed:100,amount_tax:0,amount_total:100,payment_token_id:false,start_date:false,end_date:false,next_invoice_date:false},
  "sale.order.line":{id:601,order_id:501,product_id:301,product_uom_qty:1,price_unit:100,price_subtotal:100,price_total:100,tax_ids:[],recurring_invoice:true,subscription_plan_id:101},
  "sale.subscription.plan":{id:101,active:true,company_id:1,billing_period_value:1,billing_period_unit:"month",billing_first_day:false,auto_close_limit:15,user_closable_options:"end_of_period",invoice_mail_template_id:false},
  "res.partner":{id:401,active:true,company_id:1,x_tngo_creator_account:f.user.accountUserId},
  "product.product":{id:301,active:true,company_id:1,sale_ok:true,type:"service",recurring_invoice:true,taxes_id:[]},
  "product.pricelist":{id:201,active:true,company_id:1,currency_id:2},"res.currency":{id:2,active:true,name:"USD",decimal_places:2,rounding:0.01},"website":{id:1,company_id:1},
 };
 const control={mapping,onRead:null},calls=[];
 const transport=deps.createCreatorNativeSubscriptionTransport({getApiKey:async()=>"synthetic_subscription_key",fetch:async(url,init)=>{
  assert.equal(new URL(url).origin,"https://tngo-tv.odoo.com");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  const model=new URL(url).pathname.split("/")[3],args=JSON.parse(init.body);calls.push({model,args});await control.onRead?.(model,args);
  assert.deepEqual(args.context,{allowed_company_ids:[1],website_id:1,active_test:false});
  return Response.json([Object.fromEntries(args.fields.map(k=>[k,structuredClone(rows[model][k])]))]);
 }});
 const reader=deps.createNativeCreatorSubscriptionReader({read:transport.read,mappings:{get:async()=>control.mapping}});
 return {...f,databaseControl:f.control,created,remote,deps,sources,source,mapping,rows,control,calls,reader,transport};
}
