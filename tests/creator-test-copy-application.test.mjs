import test from "node:test";
import assert from "node:assert/strict";
import {creatorDocumentFixture} from "./support/creator-invoice-document-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await creatorDocumentFixture(t,{observe:false}),deps={...f.deps};
 for(const file of ["creator-native-posting","creator-native-subscription-source","creator-native-subscription-reader","creator-native-subscription-mappings","creator-native-subscription-observation","creator-native-subscription-service","creator-test-copy-subscription-reader","creator-test-copy-subscription-service","creator-test-copy-subscription-transport","creator-test-copy-subscription-runtime","creator-test-copy-invoice-reader","creator-test-copy-invoice-transport","creator-test-copy-document-transport","creator-test-copy-document-reader","creator-test-copy-native-ownership","creator-test-copy-native-billing","creator-test-copy-application","creator-test-copy-http"])
  Object.assign(deps,await load("lib/server/"+file+".ts",deps));
 Object.assign(f.mapping,{nativeInvoiceId:10,partnerId:62});
 f.native.delete("account.move:501");f.native.set("account.move:10",f.invoice);Object.assign(f.invoice,{id:10,website_id:false,partner_id:62,ref:"S00026",payment_state:"not_paid",amount_residual:100});
 Object.assign(f.native.get("account.move.line:601"),{move_id:10,partner_id:62,sale_line_ids:[801]});f.attachment.res_id=10;
 const partner=f.native.get("res.partner:401");f.native.delete("res.partner:401");Object.assign(partner,{id:62,company_id:false,active:true});f.native.set("res.partner:62",partner);
 Object.assign(f.native.get("product.product:301"),{company_id:1,product_tmpl_id:2886,active:true,sale_ok:true,type:"service",recurring_invoice:true,taxes_id:[]});Object.assign(f.native.get("res.currency:2"),{active:true});
 f.native.set("sale.order:26",{id:26,company_id:1,website_id:false,partner_id:62,currency_id:2,pricelist_id:5,plan_id:3,is_subscription:true,subscription_state:"3_progress",state:"sale",client_order_ref:"TNGO-QA-T10-20261008-UI01-NATIVE-ONLY",order_line:[801],invoice_ids:[10,14],amount_untaxed:100,amount_tax:0,amount_total:100,payment_token_id:false,start_date:"2026-10-08",end_date:"2026-12-07",next_invoice_date:false});
 f.native.set("sale.order.line:801",{id:801,order_id:26,product_id:301,product_uom_qty:1,price_unit:100,price_subtotal:100,price_total:100,tax_ids:[],recurring_invoice:true,subscription_plan_id:3});
 f.native.set("sale.subscription.plan:3",{id:3,active:true,company_id:1,billing_period_value:1,billing_period_unit:"month",billing_first_day:false,auto_close_limit:15,user_closable_options:"end_of_period",invoice_mail_template_id:false});
 f.native.set("product.pricelist:5",{id:5,active:true,company_id:1,currency_id:2});
 const owner={accountUserId:"clerk:user_copyowner",email:"copyowner@fixture.test",provider:"clerk"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('copy_owner','org_tngo',?,'owner','active')").run(owner.email);
 const source=await deps.createCommittedCreatorRecurringSource({db:f.db}).get(f.created.subscriptionId),recurringMappings=deps.createCreatorRecurringMappings({db:f.db});
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 await asOwner(()=>recurringMappings.provision({subscriptionId:f.created.subscriptionId,expectedRevision:0,sourceSha256:source.sourceSha256,requestId:"copy-app-mapping-001",reason:"Synthetic reviewed replacement mapping",mapping:{schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",subscriptionId:f.created.subscriptionId,accountUserId:f.user.accountUserId,nativeOrderId:26,partnerId:62,productId:301,currencyId:2,pricelistId:5,planId:3,revision:1}}));
 const uuid=deps.CREATOR_TEST_COPY_UUID,control={nativeDatabaseUuid:uuid,applicationDatabaseUuid:uuid,keys:0,calls:[],onFetch:null};
 const options={db:f.db,origin:"https://qa-app.example.test",invoiceMappings:f.options.mappings,
  assertEnvironment:async db=>{assert.equal(db,f.db);return {nativeDatabaseUuid:control.nativeDatabaseUuid,applicationDatabaseUuid:control.applicationDatabaseUuid};},
  getApiKey:async()=>{control.keys++;return "synthetic_copy_key";},fetch:async(url,init)=>{
   assert.equal(new URL(url).origin,"https://tngo-tv-qa-20261008.odoo.com");assert.equal(init.credentials,"omit");assert.equal(init.redirect,"error");assert.equal(init.method,"POST");
   const model=new URL(url).pathname.split("/")[3],args=JSON.parse(init.body);control.calls.push({model,args});await control.onFetch?.();
   return Response.json(args.ids.map(id=>f.native.get(model+":"+id)).filter(Boolean).map(row=>Object.fromEntries(args.fields.map(key=>[key,row[key]]))));
  }};
 const make=()=>deps.createCreatorTestCopyApplication(options);
 return {...f,deps,control,options,make,recurringMappings,asOwner};
}
test("replacement app caller observes invoice, returns scoped history and downloads same native invoice",async t=>{
 const f=await fixture(t);f.invoice.write_date=new Date(Date.parse(f.invoice.write_date.replace(" ","T")+"Z")+1000).toISOString().slice(0,19).replace("T"," ");await f.asUser(async()=>{
  const app=await f.make();assert.equal(app.origin,f.options.origin);
  assert.deepEqual(await app.observeInvoice(f.remote.invoice.id),{status:"observed",replayed:false});
  assert.equal((await app.observeInvoice(f.remote.invoice.id)).replayed,true);
  const history=await app.invoiceHistory();assert.equal(history.records[0].invoiceId,f.remote.invoice.id);assert.equal(history.records[0].native.totalMinor,10000);assert.equal(history.records[0].native.residualMinor,10000);assert.equal(history.records[0].native.reconciliation,"pending");
  const document=await app.downloadInvoice(f.remote.invoice.id);assert.deepEqual(Buffer.from(document.bytes),f.bytes);
 });assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json WHERE a.action='creator.native_invoice.observed'").get().n,1);assert.ok(f.control.calls.length>0);assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_entitlements").get().n,0);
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

test("same replacement application caller uses reviewed ownership without native custom marker",async t=>{
 const f=await fixture(t);
 await f.asUser(async()=>{const app=await f.make();assert.deepEqual(await app.observeSubscription(f.created.subscriptionId,1),{status:"observed",replayed:false,disposition:"requires_lifecycle_reconciliation"});
  const dispatch=f.deps.createCreatorTestCopyHttp(f.options),response=await dispatch(new Request(f.options.origin+"/api/account/subscription",{method:"POST",headers:{origin:f.options.origin,"content-type":"application/json"},body:JSON.stringify({action:"observe_native",subscriptionId:f.created.subscriptionId,expectedRevision:1})}));assert.equal(response.status,200);assert.equal((await response.json()).replayed,true);
 });
 assert.ok(f.control.calls.every(c=>!c.args.fields.includes("x_tngo_creator_account")));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_entitlements").get().n,0);
});
function httpRequest(f,path,body,method){return new Request(f.options.origin+path,{method:method??(body===undefined?"GET":"POST"),headers:{origin:f.options.origin,...(body===undefined?{}:{"content-type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});}
test("isolated HTTP invokes same account invoice observation, history and PDF handlers",async t=>{
 const f=await fixture(t),dispatch=f.deps.createCreatorTestCopyHttp(f.options);
 f.invoice.write_date=new Date(Date.parse(f.invoice.write_date.replace(" ","T")+"Z")+1000).toISOString().slice(0,19).replace("T"," ");
 await f.asUser(async()=>{
  const observed=await dispatch(httpRequest(f,"/api/account/invoices",{action:"observe_native",invoiceId:f.remote.invoice.id}));assert.equal(observed.status,200);assert.equal((await observed.json()).replayed,false);
  const history=await dispatch(httpRequest(f,"/api/account/invoices"));assert.equal(history.status,200);assert.equal((await history.json()).records[0].native.number,"TEST/2026/001");
  const pdf=await dispatch(httpRequest(f,"/api/account/invoices/"+f.remote.invoice.id+"/document",undefined,"POST"));assert.equal(pdf.status,200);assert.equal(pdf.headers.get("content-type"),"application/pdf");assert.deepEqual(Buffer.from(await pdf.arrayBuffer()),f.bytes);
  assert.equal((await dispatch(httpRequest(f,"/api/account/subscription"))).status,200);
 });
});
test("isolated HTTP rejects spoofed selectors, oversized bodies and unsupported lifecycle before native reads",async t=>{
 const f=await fixture(t),dispatch=f.deps.createCreatorTestCopyHttp(f.options);
 assert.equal((await dispatch(httpRequest(f,"/api/account/invoices"))).status,401);
 await f.asUser(async()=>{
  for(const [path,body,status] of [["/api/account/invoices",{action:"observe_native",invoiceId:f.remote.invoice.id,nativeInvoiceId:501},400],["/api/account/subscription",{action:"observe_native",subscriptionId:f.created.subscriptionId,expectedRevision:1,databaseUuid:f.deps.CREATOR_TEST_COPY_UUID},400],["/api/account/subscription",{action:"cancel",subscriptionId:f.created.subscriptionId},503],["/api/account/subscription",{action:"start",acceptedTerms:"unused"},503],["/api/account/invoices",{action:"observe_native",invoiceId:"in_"+"x".repeat(3000)},413]])assert.equal((await dispatch(httpRequest(f,path,body))).status,status);
  assert.equal((await dispatch(httpRequest(f,"/api/account/invoices?accountUserId=clerk:user_foreign"))).status,400);
  assert.equal((await dispatch(httpRequest(f,"/api/account/invoices",undefined,"DELETE"))).status,405);
  assert.equal((await dispatch(httpRequest(f,"/api/account/billing"))).status,404);
  assert.equal((await dispatch(new Request("https://foreign.example.test/api/account/invoices"))).status,403);
 });assert.equal(f.control.calls.length,0);assert.equal(f.control.keys,0);
});
test("isolated HTTP rejects stale copy proof and cross-account invoice without global provider fallback",async t=>{
 const f=await fixture(t),dispatch=f.deps.createCreatorTestCopyHttp(f.options);
 await f.deps.withCustomerContext({user:{...f.user,accountUserId:"clerk:user_foreign"},clerkSessionPresent:true},async()=>{assert.equal((await dispatch(httpRequest(f,"/api/account/invoices",{action:"observe_native",invoiceId:f.remote.invoice.id}))).status,404);});
 f.control.applicationDatabaseUuid="old-copy";
 await f.asUser(async()=>{assert.equal((await dispatch(httpRequest(f,"/api/account/invoices",{action:"observe_native",invoiceId:f.remote.invoice.id}))).status,409);});
 assert.equal(f.control.calls.length,0);assert.equal(f.control.keys,0);
});

test("copy observation refuses foreign site, wrong order lineage and revoked reviewed ownership",async t=>{
 for(const kind of ["website","sale-link","review-revoked"]){
  const f=await fixture(t),before=f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_invoice.observed'").get().n;
  if(kind==="website")f.invoice.website_id=3;
  if(kind==="sale-link")f.native.get("sale.order.line:801").order_id=999;
  if(kind==="review-revoked")await f.asOwner(()=>f.recurringMappings.revoke({subscriptionId:f.created.subscriptionId,expectedRevision:1,requestId:"copy-review-revoke-001",reason:"Withdraw synthetic reviewed ownership"}));
  await assert.rejects(f.asUser(async()=>{const app=await f.make();return app.observeInvoice(f.remote.invoice.id);}));
  assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_invoice.observed'").get().n,before);
 }
});
test("copy invoice14 stays unpaid and absent native PDF stays unavailable",async t=>{
 const f=await fixture(t);f.mapping.nativeInvoiceId=14;f.invoice.id=14;f.native.delete("account.move:10");f.native.set("account.move:14",f.invoice);f.native.get("account.move.line:601").move_id=14;f.invoice.invoice_pdf_report_id=false;
 await f.asUser(async()=>{const app=await f.make();assert.equal((await app.observeInvoice(f.remote.invoice.id)).status,"observed");const h=await app.invoiceHistory();assert.equal(h.records[0].native.paymentState,"not_paid");assert.equal(h.records[0].native.residualMinor,10000);assert.equal(h.records[0].native.reconciliation,"pending");await assert.rejects(app.downloadInvoice(f.remote.invoice.id),{code:"CREATOR_DOCUMENT_UNAVAILABLE"});});
});
