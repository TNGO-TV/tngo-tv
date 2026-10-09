import test from "node:test";
import assert from "node:assert/strict";
import {creatorDocumentFixture} from "./support/creator-invoice-document-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await creatorDocumentFixture(t),deps={...f.deps};
 for(const file of ["creator-native-posting","creator-native-subscription-source","creator-native-subscription-reader","creator-native-subscription-mappings","creator-native-subscription-observation","creator-native-subscription-service","creator-test-copy-subscription-transport","creator-test-copy-subscription-runtime","creator-test-copy-invoice-transport","creator-test-copy-document-transport","creator-test-copy-application"])
  Object.assign(deps,await load("lib/server/"+file+".ts",deps));
 const uuid=deps.CREATOR_TEST_COPY_UUID,control={nativeDatabaseUuid:uuid,applicationDatabaseUuid:uuid,keys:0,calls:[],onFetch:null};
 const options={db:f.db,origin:"https://qa-app.example.test",invoiceMappings:f.options.mappings,
  assertEnvironment:async db=>{assert.equal(db,f.db);return {nativeDatabaseUuid:control.nativeDatabaseUuid,applicationDatabaseUuid:control.applicationDatabaseUuid};},
  getApiKey:async()=>{control.keys++;return "synthetic_copy_key";},fetch:async(url,init)=>{
   assert.equal(new URL(url).origin,"https://tngo-tv-qa-20261008.odoo.com");assert.equal(init.credentials,"omit");assert.equal(init.redirect,"error");assert.equal(init.method,"POST");
   const model=new URL(url).pathname.split("/")[3],args=JSON.parse(init.body);control.calls.push({model,args});await control.onFetch?.();
   return Response.json(args.ids.map(id=>f.native.get(model+":"+id)).filter(Boolean).map(row=>Object.fromEntries(args.fields.map(key=>[key,row[key]]))));
  }};
 const make=()=>deps.createCreatorTestCopyApplication(options);
 return {...f,deps,control,options,make};
}
test("replacement app caller observes invoice, returns scoped history and downloads same native invoice",async t=>{
 const f=await fixture(t);f.invoice.write_date=new Date(Date.parse(f.invoice.write_date.replace(" ","T")+"Z")+1000).toISOString().slice(0,19).replace("T"," ");await f.asUser(async()=>{
  const app=await f.make();assert.equal(app.origin,f.options.origin);
  assert.deepEqual(await app.observeInvoice(f.remote.invoice.id),{status:"observed",replayed:false});
  assert.equal((await app.observeInvoice(f.remote.invoice.id)).replayed,true);
  const history=await app.invoiceHistory();assert.equal(history.records[0].invoiceId,f.remote.invoice.id);assert.equal(history.records[0].native.totalMinor,10000);
  const document=await app.downloadInvoice(f.remote.invoice.id);assert.deepEqual(Buffer.from(document.bytes),f.bytes);
 });assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json WHERE a.action='creator.native_invoice.observed'").get().n,2);assert.ok(f.control.calls.length>0);assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_entitlements").get().n,0);
});
test("replacement app rejects absent session and stale native or storage identity before credentials",async t=>{
 const f=await fixture(t);await assert.rejects(f.make(),{code:"ACCOUNT_REQUIRED"});
 for(const field of ["nativeDatabaseUuid","applicationDatabaseUuid"]){const before=f.control[field];f.control[field]="previous-copy";await assert.rejects(f.asUser(f.make),{code:"CREATOR_TEST_COPY_IDENTITY_CHANGED"});f.control[field]=before;}
 assert.equal(f.control.keys,0);assert.equal(f.control.calls.length,0);
});
test("replacement app rejects foreign invoice ownership before credential or native record read",async t=>{
 const f=await fixture(t);await f.deps.withCustomerContext({user:{...f.user,accountUserId:"clerk:user_foreign"},clerkSessionPresent:true},async()=>{
  const app=await f.make();await assert.rejects(app.observeInvoice(f.remote.invoice.id),{code:"CREATOR_INVOICE_NOT_FOUND"});await assert.rejects(app.downloadInvoice(f.remote.invoice.id),{code:"CREATOR_INVOICE_NOT_FOUND"});
 });assert.equal(f.control.keys,0);assert.equal(f.control.calls.length,0);
});
test("replacement change during native response is rejected with no new receipt",async t=>{
 const f=await fixture(t),before=f.raw.prepare("SELECT count(*) n FROM audit_events").get().n;
 await f.asUser(async()=>{const app=await f.make();f.control.onFetch=()=>{f.control.nativeDatabaseUuid="replacement-changed";};await assert.rejects(app.observeInvoice(f.remote.invoice.id));});
 assert.equal(f.control.calls.length,1);assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events").get().n,before);
});
test("replacement caller captures trusted callbacks before any caller mutation",async t=>{
 const f=await fixture(t);await f.asUser(async()=>{const app=await f.make();f.options.getApiKey=async()=>assert.fail("changed key");f.options.assertEnvironment=async()=>assert.fail("changed binding");f.options.fetch=async()=>assert.fail("changed destination");assert.equal((await app.observeInvoice(f.remote.invoice.id)).status,"observed");});
});

test("same replacement application caller reaches approved recurring mapping and paired subscription receipt",async t=>{
 const f=await fixture(t),d=f.deps,account=f.user.accountUserId;
 f.native.set("sale.order:701",{id:701,company_id:1,website_id:1,partner_id:401,currency_id:2,pricelist_id:201,plan_id:101,is_subscription:true,subscription_state:"3_progress",state:"sale",client_order_ref:await d.nativeCreatorSubscriptionReference(f.created.subscriptionId),order_line:[801],amount_untaxed:100,amount_tax:0,amount_total:100,payment_token_id:false,start_date:false,end_date:false,next_invoice_date:false});
 f.native.set("sale.order.line:801",{id:801,order_id:701,product_id:301,product_uom_qty:1,price_unit:100,price_subtotal:100,price_total:100,tax_ids:[],recurring_invoice:true,subscription_plan_id:101});
 f.native.set("sale.subscription.plan:101",{id:101,active:true,company_id:1,billing_period_value:1,billing_period_unit:"month",billing_first_day:false,auto_close_limit:15,user_closable_options:"end_of_period",invoice_mail_template_id:false});
 Object.assign(f.native.get("res.partner:401"),{company_id:1,active:true,x_tngo_creator_account:account});
 Object.assign(f.native.get("product.product:301"),{company_id:1,active:true,sale_ok:true,type:"service",recurring_invoice:true,taxes_id:[]});
 Object.assign(f.native.get("res.currency:2"),{active:true});
 f.native.set("product.pricelist:201",{id:201,active:true,company_id:1,currency_id:2});
 const owner={accountUserId:"clerk:user_copyowner",email:"copyowner@fixture.test",provider:"clerk"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('copy_owner','org_tngo',?,'owner','active')").run(owner.email);
 const source=await d.createCommittedCreatorRecurringSource({db:f.db}).get(f.created.subscriptionId),mappings=d.createCreatorRecurringMappings({db:f.db});
 await d.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},()=>mappings.provision({subscriptionId:f.created.subscriptionId,expectedRevision:0,sourceSha256:source.sourceSha256,requestId:"copy-app-mapping-001",reason:"Synthetic replacement application mapping",mapping:{schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",subscriptionId:f.created.subscriptionId,accountUserId:account,nativeOrderId:701,partnerId:401,productId:301,currencyId:2,pricelistId:201,planId:101,revision:1}}));
 await f.asUser(async()=>{const app=await f.make();assert.deepEqual(await app.observeSubscription(f.created.subscriptionId,1),{status:"observed",replayed:false,disposition:"requires_lifecycle_reconciliation"});assert.equal((await app.observeSubscription(f.created.subscriptionId,1)).replayed,true);});
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_entitlements").get().n,0);
});
