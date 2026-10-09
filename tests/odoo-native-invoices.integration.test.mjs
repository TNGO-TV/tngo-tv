import assert from "node:assert/strict";
import test from "node:test";
import {nativeInvoiceFixture} from "./support/odoo-native-invoice-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
test("native Creator invoice is linked to exact committed account/provider evidence with durable replay",async t=>{
 const f=await nativeInvoiceFixture(t);
 assert.equal((await f.history()).records[0].status,"not_linked");
 assert.equal((await f.observe()).replayed,false);
 assert.equal((await f.observe()).replayed,true);
 const h=await f.history();assert.equal(h.records[0].native.number,"TEST/2026/001");
 assert.equal(h.records[0].native.reconciliation,"matched");assert.equal(h.records[0].native.totalMinor,10000);
 assert.ok(!JSON.stringify(h).includes("nativeInvoiceId"));assert.ok(!JSON.stringify(h).includes("partnerId"));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM outbox_events WHERE topic=?").get(f.deps.NATIVE_CREATOR_INVOICE_TOPIC).n,1);
 assert.ok(f.calls.every(v=>v.method==="read"));
});
test("company, website, customer, product, currency and source reference mismatches cannot link invoices",async t=>{
 const mutations=[
  ["invoice company",f=>f.native.get("account.move:501").company_id=2],
  ["invoice website",f=>f.native.get("account.move:501").website_id=2],
  ["invoice customer",f=>f.native.get("account.move:501").partner_id=999],
  ["line product",f=>f.native.get("account.move.line:601").product_id=999],
  ["currency",f=>f.native.get("res.currency:2").name="ZAR"],
  ["source reference",f=>f.native.get("account.move:501").ref="other-source"],
  ["mapping subject",f=>f.control.mapping.accountUserId="clerk:user_other"],
  ["mapping company",f=>f.control.mapping.companyId=2],
  ["unexpected tax",f=>f.native.get("account.move.line:601").tax_ids=[9]],
  ["fractional minor unit",f=>f.native.get("account.move:501").amount_total="100.001"],
 ];
 for(const [name,mutate]of mutations)await t.test(name,async t=>{
  const f=await nativeInvoiceFixture(t);mutate(f);await assert.rejects(f.observe());
  assert.equal(f.raw.prepare("SELECT count(*) n FROM outbox_events WHERE topic=?").get(f.deps.NATIVE_CREATOR_INVOICE_TOPIC).n,0);
 });
});
test("same-email other subject and anonymous identity cannot read linked invoices",async t=>{
 const f=await nativeInvoiceFixture(t);await f.observe();
 const other={...f.user,accountUserId:"clerk:user_other"};
 assert.deepEqual((await f.as(other,()=>f.deps.getCustomerNativeInvoiceHistory(f.db,other.accountUserId))).records,[]);
 await assert.rejects(f.as(other,()=>f.deps.getCustomerNativeInvoiceHistory(f.db,f.user.accountUserId)),/ACCOUNT_REQUIRED/);
 await assert.rejects(f.deps.getCustomerNativeInvoiceHistory(f.db,f.user.accountUserId),/ACCOUNT_REQUIRED/);
});
test("refunds require scoped posted credit evidence and stale observations do not imply reconciliation",async t=>{
 const f=await nativeInvoiceFixture(t);await f.observe();await f.refund(2500);
 let h=await f.history();assert.equal(h.records[0].status,"source_changed");assert.equal(h.records[0].native.reconciliation,"pending");
 await f.observe();assert.equal((await f.history()).records[0].native.reconciliation,"pending");
 f.credit(502,25);await f.observe();h=await f.history();
 assert.equal(h.records[0].native.refundedMinor,2500);assert.equal(h.records[0].native.reconciliation,"matched");
 f.native.get("account.move:502").reversed_entry_id=999;await assert.rejects(f.observe(),/NATIVE_INVOICE_SCOPE_CHANGED/);
});
test("unpaid native invoice and dispute observations stay pending or held without changing provider money",async t=>{
 const f=await nativeInvoiceFixture(t),native=f.native.get("account.move:501");
 native.payment_state="not_paid";native.amount_residual=100;
 await f.observe();assert.equal((await f.history()).records[0].native.reconciliation,"pending");
 f.remote.charge.disputed=true;await f.body(await f.notify("charge.dispute.created",{id:"dp_native",charge:f.remote.charge.id}));
 await f.observe();assert.equal((await f.history()).records[0].native.reconciliation,"held");
 assert.equal(f.raw.prepare("SELECT paid_minor FROM creator_subscription_invoices").get().paid_minor,10000);
});
test("native reads changed mid-observation, unknown mappings and missing committed source receipts are held",async t=>{
 const f=await nativeInvoiceFixture(t);
 f.control.mapping=null;assert.deepEqual(await f.observe(),{status:"not_mapped",replayed:false});
 f.control.mapping=f.mapping;
 let reads=0;f.control.onRead=req=>{if(req.model==="account.move"&&++reads===2)f.native.get("account.move:501").amount_residual=1;};
 await assert.rejects(f.observe(),/NATIVE_INVOICE_SOURCE_CHANGED/);
 f.control.onRead=null;
 f.raw.prepare("UPDATE outbox_events SET payload_json='{}' WHERE topic='tngo.odoo.creator.billing.inactive'").run();
 await assert.rejects(f.source.get(f.remote.invoice.id),/CREATOR_SOURCE_RECEIPT_UNAVAILABLE/);
});
test("receipt loss rolls back, lost acknowledgement and concurrency converge without duplicate native writes",async t=>{
 const f=await nativeInvoiceFixture(t);f.control.skipOutbox=true;
 await assert.rejects(f.observe(),/NATIVE_INVOICE_SAVE_UNAVAILABLE/);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='creator_native_invoice'").get().n,0);
 f.control.skipOutbox=false;f.control.failAfterCommit=true;
 assert.equal((await f.observe()).replayed,true);
 assert.ok((await Promise.all([f.observe(),f.observe()])).every(v=>v.replayed));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='creator_native_invoice'").get().n,1);
});
test("source changes during native reads prevent linking an outdated provider period",async t=>{
 const f=await nativeInvoiceFixture(t);
 const original=f.reader.get;const reader={get:async source=>{const observed=await original(source);await f.refund(1000);return observed;}};
 await assert.rejects(f.deps.observeNativeCreatorInvoice(f.db,reader,f.remote.invoice.id),/CREATOR_SOURCE_CHANGED/);
});
test("native identity change and rollback are rejected; tampered outbox suppresses display",async t=>{
 const f=await nativeInvoiceFixture(t);await f.observe();
 const move=f.native.get("account.move:501");move.write_date="2020-01-01 00:00:00";
 await assert.rejects(f.observe(),/NATIVE_INVOICE_RECONCILIATION_REQUIRED/);
 f.raw.prepare("UPDATE outbox_events SET payload_json='{}' WHERE topic=?").run(f.deps.NATIVE_CREATOR_INVOICE_TOPIC);
 await assert.rejects(f.history(),/NATIVE_INVOICE_RECEIPT_UNAVAILABLE/);
});
test("decimal conversion is exact and native composition is inactive unless adapters are installed",async t=>{
 const f=await nativeInvoiceFixture(t);
 assert.equal(f.deps.nativeUsdMinor("123.45"),12345);assert.equal(f.deps.nativeUsdMinor(0.01),1);
 for(const v of ["1.001",-1,NaN,Infinity,"1e3",0.1+0.2,"9007199254740991"])assert.throws(()=>f.deps.nativeUsdMinor(v));
 const composer=await load("lib/server/odoo-native-commerce.ts",{...f.deps,
  createOdooAppointmentReader:()=>{throw Error("Unexpected booking initialization");},
  observeInstructorBooking:()=>{throw Error("Unexpected booking operation");},
  observeInstructorBookingUsage:()=>{throw Error("Unexpected metering operation");}});
 const inert=composer.createTngoNativeCommerceInterface({db:f.db});
 assert.equal(inert.capabilities.nativeInvoicePosting,"not_enabled");assert.equal(inert.capabilities.remoteCancellation,"not_enabled");
 assert.throws(()=>inert.bookings.observe(1),/NATIVE_BOOKING_READER_UNAVAILABLE/);
 assert.throws(()=>inert.invoices.observe(f.remote.invoice.id),/NATIVE_INVOICE_READER_UNAVAILABLE/);
 const composed=composer.createTngoNativeCommerceInterface({db:f.db,invoices:f.options});
 assert.equal((await composed.invoices.observe(f.remote.invoice.id)).status,"observed");
});

test("full refund reconciles a reversed invoice only with exact posted paid credits",async t=>{
 const f=await nativeInvoiceFixture(t);await f.refund(10000);f.credit(502,100);
 f.native.get("account.move:501").payment_state="reversed";
 await f.observe();assert.equal((await f.history()).records[0].native.reconciliation,"matched");
});
test("protected invoice API denies anonymous and query-based account spoofing",async t=>{
 const f=await nativeInvoiceFixture(t);await f.observe();
 const route=await load("app/api/account/invoices/route.ts",{...f.deps,getD1:()=>f.db,workerSettings:()=>({}),testSiteCreatorBilling:()=>undefined,CommerceError:Error});
 assert.equal((await route.GET(new Request("https://tngo.tv/api/account/invoices"))).status,401);
 const spoof=await f.asUser(()=>route.GET(new Request("https://tngo.tv/api/account/invoices?accountUserId=clerk:user_other")));
 assert.equal(spoof.status,400);
 const response=await f.asUser(()=>route.GET(new Request("https://tngo.tv/api/account/invoices")));
 assert.equal(response.headers.get("cache-control"),"private, no-store");
 assert.equal((await response.json()).records[0].native.number,"TEST/2026/001");
});
test("a concurrent conflicting native identity cannot create a second authoritative binding",async t=>{
 const f=await nativeInvoiceFixture(t),source=await f.source.get(f.remote.invoice.id),observed=await f.reader.get(source);
 const values=[observed,{...observed,nativeInvoiceId:999}];
 const results=await Promise.allSettled(values.map(native=>f.deps.observeNativeCreatorInvoice(f.db,{get:async()=>native},f.remote.invoice.id)));
 assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='creator_native_invoice'").get().n,1);
});
