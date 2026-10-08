import test from "node:test";
import assert from "node:assert/strict";
import {creatorSubscriptionFixture} from "./support/creator-subscription-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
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
test("recurring observation requires paired committed provider source and preserves native draft state",async t=>{
 const f=await fixture(t),result=await f.reader.get(f.source);assert.equal(result.disposition,"draft_only");assert.equal(result.priceMinor,10000);assert.equal(result.interval,"month");
 assert.equal(result.planPolicy.autoCloseDays,15);assert.equal(result.planPolicy.userCloseTiming,"end_of_period");assert.equal(f.calls.length,16);
 assert.equal("accessGranted"in result,false);assert.equal("canPublish"in result,false);
 f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.creator.billing.inactive'").run();await assert.rejects(f.sources.get(f.created.subscriptionId));
});
for(const [model,field,value] of [["sale.order","company_id",3],["sale.order","partner_id",999],["sale.order","plan_id",999],["sale.order","amount_total",99],["sale.order","payment_token_id",88],["sale.order","client_order_ref","other"],["res.partner","x_tngo_creator_account","clerk:user_other"],["sale.subscription.plan","billing_period_unit","year"],["sale.subscription.plan","billing_period_value",2],["sale.subscription.plan","billing_first_day",true],["product.product","recurring_invoice",false],["sale.order.line","product_uom_qty",2],["sale.order.line","tax_ids",[10]]])test("recurring observation rejects "+model+" "+field,async t=>{
 const f=await fixture(t);f.rows[model][field]=value;await assert.rejects(f.reader.get(f.source));
});
test("native current lifecycle is reported without treating metadata as renewed billing or access",async t=>{
 const f=await fixture(t);Object.assign(f.rows["sale.order"],{state:"sale",subscription_state:"3_progress",start_date:"2026-10-08",next_invoice_date:"2026-11-08"});
 const r=await f.reader.get(f.source);assert.equal(r.disposition,"requires_lifecycle_reconciliation");assert.equal(r.nativeSubscriptionState,"3_progress");
});
test("native plan changes during observation and mapping replacement cannot confirm old evidence",async t=>{
 const f=await fixture(t);let n=0;f.control.onRead=model=>{if(model==="sale.subscription.plan"&&++n===2)f.rows[model].auto_close_limit=30;};await assert.rejects(f.reader.get(f.source));
 f.control.onRead=model=>{if(model==="sale.order.line")f.control.mapping={...f.mapping,revision:2};};await assert.rejects(f.reader.get(f.source));
});
test("foreign mapping or forged source rejects before native reads",async t=>{
 const f=await fixture(t);f.control.mapping={...f.mapping,accountUserId:"clerk:user_other"};await assert.rejects(f.reader.get(f.source));assert.equal(f.calls.length,0);
 await assert.rejects(f.reader.get({...f.source,priceMinor:1}));assert.equal(f.calls.length,0);
});
test("closed native transport rejects arbitrary writes, searches and foreign context",async t=>{
 const f=await fixture(t),good={model:"sale.order",method:"read",args:{ids:[501],fields:f.deps.CREATOR_RECURRING_FIELDS["sale.order"],context:{allowed_company_ids:[1],website_id:1,active_test:false}}};
 for(const v of [{...good,method:"write"},{...good,model:"payment.transaction"},{...good,args:{...good.args,context:{...good.args.context,allowed_company_ids:[3]}}},{...good,args:{...good.args,fields:["id"]}}])await assert.rejects(f.transport.read(v),{code:"CREATOR_RECURRING_OPERATION_NOT_ALLOWED"});
 assert.equal(f.calls.length,0);
});

test("native subscription observation persists paired receipts and exact replay without access effects",async t=>{
 const f=await fixture(t),observe=()=>f.deps.observeNativeCreatorSubscription(f.db,f.reader,f.created.subscriptionId);
 assert.deepEqual(await observe(),{status:"observed",replayed:false,disposition:"draft_only"});assert.equal((await observe()).replayed,true);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM outbox_events WHERE topic='tngo.odoo.creator.native-subscription.inactive'").get().n,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_entitlements").get().n,0);
});
test("native observation source changes and missing outbox cannot commit stale or partial evidence",async t=>{
 const f=await fixture(t);let changed=false;
 f.control.onRead=async model=>{if(model==="sale.order.line"&&!changed){changed=true;f.remote.sub.status="past_due";await f.body(await f.notify("customer.subscription.updated",f.remote.sub));}};
 await assert.rejects(f.deps.observeNativeCreatorSubscription(f.db,f.reader,f.created.subscriptionId),{code:"CREATOR_RECURRING_SOURCE_CHANGED"});
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,0);
 f.control.onRead=null;f.databaseControl.skipOutbox=true;
 await assert.rejects(f.deps.observeNativeCreatorSubscription(f.db,f.reader,f.created.subscriptionId));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,0);
 f.databaseControl.skipOutbox=false;assert.equal((await f.deps.observeNativeCreatorSubscription(f.db,f.reader,f.created.subscriptionId)).status,"observed");
});

test("native observation atomically rejects changed provider receipt and row binding",async t=>{
 for(const change of [
  f=>f.raw.prepare("UPDATE audit_events SET payload_json=json_set(payload_json,'$.tampered',1) WHERE action='creator.subscription.observed'").run(),
  f=>f.raw.prepare("UPDATE creator_subscriptions SET stripe_subscription_id='sub_rebound' WHERE id=?").run(f.created.subscriptionId),
 ]){
  const f=await fixture(t);f.databaseControl.beforeBatch=()=>change(f);
  await assert.rejects(f.deps.observeNativeCreatorSubscription(f.db,f.reader,f.created.subscriptionId));
  assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,0);
 }
});
test("lost save acknowledgment replays paired evidence and missing receipt half fails closed",async t=>{
 const f=await fixture(t),observe=()=>f.deps.observeNativeCreatorSubscription(f.db,f.reader,f.created.subscriptionId);
 f.databaseControl.failAfterCommit=true;assert.equal((await observe()).replayed,true);
 assert.equal((await observe()).replayed,true);
 f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.creator.native-subscription.inactive'").run();
 await assert.rejects(observe(),{code:"CREATOR_RECURRING_RECEIPT_UNAVAILABLE"});
});
test("mapping mutation in place cannot replace captured native authority",async t=>{
 const f=await fixture(t);f.control.onRead=model=>{if(model==='sale.order.line')f.mapping.revision++;};
 await assert.rejects(f.reader.get(f.source),{code:"CREATOR_RECURRING_MAPPING_CHANGED"});
});
