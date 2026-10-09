import test from "node:test";
import assert from "node:assert/strict";
import {creatorTestCopyApplicationFixture as fixture} from "./support/creator-test-copy-application-fixture.mjs";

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
