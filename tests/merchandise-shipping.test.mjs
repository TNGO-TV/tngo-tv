import test from "node:test";
import assert from "node:assert/strict";
import {shippingFixture} from "./support/merchandise-shipping-fixture.mjs";
import {account,other} from "./support/merchandise-fixture.mjs";
const rejects=(promise,code)=>assert.rejects(promise,error=>error.code===code);
test("physical order awaits explicit native delivery; exact rate then atomic native quote unlocks test checkout",async t=>{
 const f=await shippingFixture(t);let order=await f.start();
 assert.equal(order.status,"awaiting_delivery");assert.equal(order.totals,null);assert.equal(order.checkoutUrl,null);
 assert.equal(order.delivery.address.street,"12 Test Way");assert.equal(order.delivery.confirmationConfigured,true);
 await rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),"ORDER_NOT_QUOTED");
 const options=await f.options(order);assert.equal(options.choices.length,1);assert.match(options.choices[0].key,/^[a-f0-9]{64}$/);
 assert.equal(JSON.stringify(options).includes('"carrierId"'),false);
 order=await f.rate(options.order);assert.equal(order.status,"rate_ready");assert.equal(order.delivery.rate.amountMinor,500);
 assert.equal(f.control.guardCalls,0);
 order=await f.confirm(order);assert.equal(order.status,"quoted");assert.equal(order.delivery.state,"applied");
 assert.deepEqual(order.totals,{subtotalMinor:5000,taxMinor:440,shippingMinor:500,totalMinor:5940,currency:"USD"});
 assert.equal(f.control.guardCalls,1);assert.equal(f.control.wizardCreates,1);
 const checkout=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 assert.equal(checkout.status,"payment_pending");assert.equal(f.control.checkoutCalls,1);
 const nativeRequest=f.control.guardRequests[0];assert.match(nativeRequest.orderFingerprint,/^[a-f0-9]{64}$/);assert.equal(nativeRequest.deliveryPriceMinor,500);
 assert.equal(f.calls.some(call=>call.method==="button_confirm"),false);
});
test("inactive native confirmation remains explicit and cannot claim or reserve delivery",async t=>{
 const f=await shippingFixture(t,{configured:false});const order=await f.rate(await f.start());
 assert.equal(order.delivery.confirmationConfigured,false);
 await rejects(f.confirm(order),"NATIVE_DELIVERY_CONFIRM_NOT_CONFIGURED");
 assert.equal((await f.service.getOrder(account,order.orderId)).status,"rate_ready");assert.equal(f.control.guardCalls,0);
});
test("account switch and foreign order are rejected before native traffic",async t=>{
 const f=await shippingFixture(t),order=await f.start(),count=f.calls.length;
 await rejects(f.service.delivery(other,order.orderId,f.body(order),"options"),"ACCOUNT_CHANGED");
 await rejects(f.service.delivery(other,order.orderId,{...f.body(order),accountScope:await f.api.merchandiseAccountScope(other)},"options"),"ORDER_NOT_FOUND");
 assert.equal(f.calls.length,count);
});
test("stale shipping version and injected price cannot select a carrier",async t=>{
 const f=await shippingFixture(t),initial=await f.start(),order=await f.rate(initial);
 await rejects(f.service.delivery(account,order.orderId,f.body(initial,{carrierKey:"a".repeat(64)}),"rate"),"DELIVERY_CHANGED");
 await assert.rejects(f.service.delivery(account,order.orderId,f.body(order,{carrierKey:"a".repeat(64),price:0}),"rate"));
 assert.equal(f.control.guardCalls,0);
});
test("wizard create lost acknowledgement reconciles exact wizard without duplication",async t=>{
 const f=await shippingFixture(t);let order=await f.start();f.control.lostWizardCreate=true;
 await rejects(f.rate(order),"NATIVE_OUTCOME_UNKNOWN");
 order=await f.service.getOrder(account,order.orderId);assert.equal(order.status,"rate_pending");
 order=await f.rate(order);assert.equal(order.status,"rate_ready");assert.equal(f.control.wizardCreates,1);
});
test("native confirmation lost acknowledgement is lookup-only and requires its exact receipt",async t=>{
 const f=await shippingFixture(t);let order=await f.rate(await f.start());f.control.lostConfirm=true;
 await rejects(f.confirm(order),"NATIVE_OUTCOME_UNKNOWN");
 order=await f.service.getOrder(account,order.orderId);assert.equal(order.status,"confirmation_pending");
 order=await f.confirm(order);assert.equal(order.status,"quoted");assert.equal(f.control.guardCalls,1);
});
for(const field of ["operationKey","requestSha256"])test("native receipt "+field+" substitution cannot reconcile",async t=>{
 const f=await shippingFixture(t);let order=await f.rate(await f.start());f.control.lostConfirm=true;
 await rejects(f.confirm(order),"NATIVE_OUTCOME_UNKNOWN");order=await f.service.getOrder(account,order.orderId);
 f.records["sale.order"][0].tngo_delivery_confirmation[field]="substituted";
 await rejects(f.confirm(order),"NATIVE_DELIVERY_RECEIPT_INVALID");assert.equal(f.control.guardCalls,1);
 assert.equal((await f.service.getOrder(account,order.orderId)).status,"confirmation_pending");
});
test("no-response confirmation that made no native change is never blindly replayed",async t=>{
 const f=await shippingFixture(t);let order=await f.rate(await f.start());
 f.transport.confirmTestDelivery=async()=>{f.control.guardCalls++;throw Error("ambiguous before native result");};
 await rejects(f.confirm(order),"NATIVE_OUTCOME_UNKNOWN");order=await f.service.getOrder(account,order.orderId);
 const again=await f.confirm(order);assert.equal(again.status,"confirmation_pending");assert.equal(f.control.guardCalls,1);
});
test("changed native rate at locked confirmation forces a new explicit rate review",async t=>{
 const f=await shippingFixture(t);let order=await f.rate(await f.start());f.control.rate=7;
 await rejects(f.confirm(order),"NATIVE_DELIVERY_RATE_CHANGED");
 order=await f.service.getOrder(account,order.orderId);assert.equal(order.status,"awaiting_delivery");
 assert.equal(f.records["sale.order.line"].some(row=>row.is_delivery),false);
 order=await f.rate(order);assert.equal(order.delivery.rate.amountMinor,700);
 order=await f.confirm(order);assert.equal(order.totals.shippingMinor,700);
});
test("same-second native address changes fail the fingerprint and can be explicitly refreshed",async t=>{
 const f=await shippingFixture(t);let order=await f.rate(await f.start());
 f.records["res.partner"][0].street="99 Changed Street";
 await rejects(f.confirm(order),"NATIVE_DELIVERY_ORDER_CHANGED");
 order=await f.service.getOrder(account,order.orderId);assert.equal(order.status,"awaiting_delivery");
 const options=await f.options(order);assert.equal(options.order.delivery.address.street,"99 Changed Street");
 assert.ok(options.order.delivery.version>order.delivery.version);
 order=await f.rate(options.order);order=await f.confirm(order);assert.equal(order.status,"quoted");
});
test("native address race after application preflight is rejected by the guarded transaction",async t=>{
 const f=await shippingFixture(t);let order=await f.rate(await f.start());
 f.control.beforeGuard=async()=>{f.records["res.partner"][0].street="After preflight";};
 await rejects(f.confirm(order),"NATIVE_DELIVERY_ORDER_CHANGED");
 assert.equal(f.records["sale.order.line"].some(row=>row.is_delivery),false);
 assert.equal((await f.service.getOrder(account,order.orderId)).status,"awaiting_delivery");
});
test("concurrent confirmations have one winning local claim and one native invocation",async t=>{
 const f=await shippingFixture(t),order=await f.rate(await f.start());
 const results=await Promise.allSettled([f.confirm(order),f.confirm(order)]);
 assert.equal(results.filter(row=>row.status==="fulfilled").length,1);
 assert.equal(f.control.guardCalls,1);assert.equal((await f.service.getOrder(account,order.orderId)).status,"quoted");
});
for(const target of ["merchandise_shipping_events","merchandise_order_events"])test("ignored "+target+" applied audit rolls back both parent and shipping transitions",async t=>{
 const f=await shippingFixture(t);let order=await f.rate(await f.start());
 f.control.lostConfirm=true;await rejects(f.confirm(order),"NATIVE_OUTCOME_UNKNOWN");order=await f.service.getOrder(account,order.orderId);
 const clause=target==="merchandise_shipping_events"?"NEW.action='applied'":"NEW.action='quoted'";
 f.raw.exec("CREATE TRIGGER fixture_ignore BEFORE INSERT ON "+target+" WHEN "+clause+" BEGIN SELECT RAISE(IGNORE); END");
 await rejects(f.confirm(order),"ORDER_CHANGED");
 assert.equal((await f.service.getOrder(account,order.orderId)).status,"confirmation_pending");
 assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders").get().status,"outcome_unknown");
 f.raw.exec("DROP TRIGGER fixture_ignore");assert.equal((await f.confirm(order)).status,"quoted");assert.equal(f.control.guardCalls,1);
});
test("ignored initial shipping audit creates no unaudited draft and safely registers on retry",async t=>{
 const f=await shippingFixture(t);f.raw.exec("CREATE TRIGGER fixture_ignore BEFORE INSERT ON merchandise_shipping_events BEGIN SELECT RAISE(IGNORE); END");
 await rejects(f.start(),"DELIVERY_CHANGED");assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM merchandise_shipping").get().n,0);
 f.raw.exec("DROP TRIGGER fixture_ignore");const order=await f.prepare();assert.equal(order.status,"awaiting_delivery");
 assert.equal(f.calls.filter(call=>call.model==="sale.order"&&call.method==="create").length,1);
});
for(const mutation of [
 f=>f.records["res.partner"][0].parent_id=999,
 f=>f.records["res.partner"][0].company_id=2,
 f=>f.records["product.pricelist"][0].currency_id=3,
])test("native account/address/currency scope is never assumed",async t=>{
 const f=await shippingFixture(t);mutation(f);await assert.rejects(f.start());assert.equal(f.control.guardCalls,0);
});
test("native carrier withdrawal and price publication change prevent shipping confirmation",async t=>{
 const f=await shippingFixture(t);const order=await f.rate(await f.start());f.records["delivery.carrier"][0].website_published=false;
 await rejects(f.confirm(order),"NATIVE_CARRIER_CHANGED");assert.equal(f.control.guardCalls,0);
});
test("accepted payment prevents delivery modification",async t=>{
 const f=await shippingFixture(t);const order=await f.rate(await f.start());
 f.records["payment.transaction"].push({id:300,company_id:1,partner_id:101,sale_order_ids:[200],state:"pending"});
 await rejects(f.confirm(order),"NATIVE_DELIVERY_PAYMENT_STARTED");assert.equal(f.control.guardCalls,0);
});
test("native wizard currency and carrier substitution fail closed",async t=>{
 const f=await shippingFixture(t);const order=await f.rate(await f.start());f.records["choose.delivery.carrier"][0].currency_id=3;
 await rejects(f.confirm(order),"NATIVE_DELIVERY_RATE_CHANGED");assert.equal(f.control.guardCalls,0);
});

test("delivery address changed after quote must be reviewed before checkout",async t=>{
 const f=await shippingFixture(t),order=await f.confirm(await f.rate(await f.start()));
 f.records["res.partner"][0].street="Changed after review";
 await rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),"NATIVE_DELIVERY_ORDER_CHANGED");
 assert.equal(f.control.checkoutCalls,0);
});
test("malformed guarded bridge success stays ambiguous and cannot be automatically retried",async t=>{
 const f=await shippingFixture(t);let order=await f.rate(await f.start());
 f.transport.confirmTestDelivery=f.native.guardedMerchandiseDeliveryBridge(async()=>({applied:true,nativeOrderId:999,mode:"test",operationKey:"foreign"}));
 await rejects(f.confirm(order),"NATIVE_DELIVERY_CONFIRMATION_UNVERIFIED");
 order=await f.service.getOrder(account,order.orderId);assert.equal(order.status,"confirmation_pending");
 assert.equal((await f.confirm(order)).status,"confirmation_pending");
});

test("post-confirmation native mutation does not misclassify a committed result as rejected",async t=>{
 const f=await shippingFixture(t);let order=await f.rate(await f.start());
 const native=f.transport.confirmTestDelivery;
 f.transport.confirmTestDelivery=async input=>{const result=await native(input);f.records["res.partner"][0].street="Changed after confirmation";return result;};
 await rejects(f.confirm(order),"NATIVE_DELIVERY_ORDER_CHANGED");
 order=await f.service.getOrder(account,order.orderId);assert.equal(order.status,"confirmation_pending");
 assert.equal(f.control.guardCalls,1);assert.equal(f.records["sale.order.line"].filter(row=>row.is_delivery).length,1);
});

test("lost native draft creation acknowledgement resumes delivery without duplicating the native order",async t=>{
 const f=await shippingFixture(t);f.control.lostCreate=true;
 await rejects(f.start(),"NATIVE_OUTCOME_UNKNOWN");
 assert.equal((await f.prepare()).status,"awaiting_delivery");
 assert.equal(f.calls.filter(call=>call.model==="sale.order"&&call.method==="create").length,1);
});
test("shipping audit commit with lost acknowledgement is recovered by the exact request token",async t=>{
 const f=await shippingFixture(t),batch=f.db.batch;let lose=true;
 f.db.batch=async statements=>{const result=await batch(statements);if(lose&&statements.some(statement=>statement.sql.startsWith("INSERT INTO merchandise_shipping("))){lose=false;throw Error("lost shipping audit response");}return result;};
 const order=await f.start();assert.equal(order.status,"awaiting_delivery");
 assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM merchandise_shipping_events").get().n,1);
});

test("superseded rate request cannot adopt a competing token and overwrite its reviewed carrier",async t=>{
 const f=await shippingFixture(t);
 f.records["delivery.carrier"].push({...f.records["delivery.carrier"][0],id:89,name:"Fixture second delivery",product_id:100});
 const rpc=f.transport.rpc;
 f.transport.rpc=async(model,method,args)=>{const result=await rpc(model,method,args);if(model==="choose.delivery.carrier"&&method==="create")for(const wizard of f.records[model])wizard.available_carrier_ids=[88,89];return result;};
 const initial=await f.start(),options=await f.options(initial),a=options.choices[0],b=options.choices[1];
 const batch=f.db.batch;let inject=true,winner;
 f.db.batch=async statements=>{
  const result=await batch(statements);
  if(inject&&statements.some(statement=>statement.sql.startsWith("UPDATE merchandise_shipping SET"))){
   inject=false;const current=await f.service.getOrder(account,initial.orderId);
   winner=await f.service.delivery(account,initial.orderId,f.body(current,{carrierKey:b.key}),"rate");
  }
  return result;
 };
 await rejects(f.service.delivery(account,initial.orderId,f.body(options.order,{carrierKey:a.key}),"rate"),"DELIVERY_CHANGED");
 const final=await f.service.getOrder(account,initial.orderId);
 assert.equal(final.delivery.rate.carrier,"Fixture second delivery");assert.equal(final.delivery.version,winner.delivery.version);
 assert.equal(f.control.wizardCreates,1);assert.equal(f.control.guardCalls,0);
});

test("applied delivery can be explicitly re-rated after address change and preserves previous receipts",async t=>{
 const f=await shippingFixture(t);let order=await f.confirm(await f.rate(await f.start()));
 const previous=structuredClone(f.records["sale.order"][0].tngo_delivery_confirmation),oldParent=order.version;
 f.records["res.partner"][0].street="34 New Test Way";
 await rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),"NATIVE_DELIVERY_ORDER_CHANGED");
 const options=await f.options(order);order=options.order;
 assert.equal(order.status,"awaiting_delivery");assert.equal(order.totals,null);assert.equal(order.delivery.address.street,"34 New Test Way");
 assert.equal(order.version,oldParent);assert.equal(order.checkoutUrl,null);
 await rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),"DELIVERY_REVIEW_REQUIRED");
 f.control.rate=7;order=await f.rate(order);assert.equal(order.delivery.rate.amountMinor,700);
 order=await f.confirm(order);
 assert.equal(order.status,"quoted");assert.equal(order.totals.shippingMinor,700);assert.equal(order.totals.totalMinor,6156);
 assert.deepEqual(f.records["sale.order"][0].tngo_delivery_confirmation.history,[previous]);
 assert.equal(f.records["sale.order.line"].filter(row=>row.is_delivery).length,1);
 assert.equal(f.control.guardCalls,2);assert.equal(f.control.wizardCreates,1);
 assert.equal(f.control.checkoutCalls,0);
});

test("reselected native confirmation lost acknowledgement remains lookup-only",async t=>{
 const f=await shippingFixture(t);let order=await f.confirm(await f.rate(await f.start()));
 order=(await f.options(order)).order;f.control.rate=6;order=await f.rate(order);f.control.lostConfirm=true;
 await rejects(f.confirm(order),"NATIVE_OUTCOME_UNKNOWN");
 order=await f.service.getOrder(account,order.orderId);assert.equal(order.status,"confirmation_pending");assert.equal(order.totals,null);
 order=await f.confirm(order);assert.equal(order.status,"quoted");assert.equal(order.totals.shippingMinor,600);
 assert.equal(f.control.guardCalls,2);assert.equal(f.records["sale.order"][0].tngo_delivery_confirmation.history.length,1);
});

test("prior native confirmation substitution blocks delivery re-selection",async t=>{
 const f=await shippingFixture(t),order=await f.confirm(await f.rate(await f.start()));
 f.records["sale.order"][0].tngo_delivery_confirmation.requestSha256="b".repeat(64);
 await rejects(f.options(order),"NATIVE_DELIVERY_RECEIPT_INVALID");
 assert.equal((await f.service.getOrder(account,order.orderId)).delivery.state,"applied");
 assert.equal(f.control.guardCalls,1);
});

test("native draft payment blocks delivery re-selection before any rate write",async t=>{
 const f=await shippingFixture(t),order=await f.confirm(await f.rate(await f.start()));
 f.records["payment.transaction"].push({id:301,company_id:1,partner_id:101,sale_order_ids:[200],state:"draft"});
 await rejects(f.options(order),"NATIVE_DELIVERY_PAYMENT_STARTED");
 assert.equal(f.control.guardCalls,1);assert.equal(f.control.wizardCreates,1);
});

test("delivery re-selection claim blocks a checkout already waiting on native readiness",async t=>{
 const f=await shippingFixture(t),order=await f.confirm(await f.rate(await f.start()));
 const read=f.transport.stripeRead;let changed=false;
 f.transport.stripeRead=async path=>{if(!changed){changed=true;await f.options(order);}return read(path);};
 await rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),"ORDER_CHANGED");
 const current=await f.service.getOrder(account,order.orderId);
 assert.equal(current.delivery.state,"awaiting_delivery");assert.equal(current.checkoutUrl,null);assert.equal(f.control.checkoutCalls,0);
});

test("local checkout claim prevents a concurrent delivery options request",async t=>{
 const f=await shippingFixture(t),order=await f.confirm(await f.rate(await f.start()));
 const native=f.transport.createTestCheckout;let rejection;
 f.transport.createTestCheckout=async input=>{try{await f.options(order);}catch(error){rejection=error.code;}return native(input);};
 const result=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 assert.equal(result.status,"payment_pending");assert.equal(rejection,"ORDER_CHANGED");
 assert.equal(result.delivery.state,"applied");assert.equal(f.control.guardCalls,1);
});

test("disabled previously applied carrier cannot reach checkout and allows a new reviewed carrier",async t=>{
 const f=await shippingFixture(t),order=await f.confirm(await f.rate(await f.start()));
 f.records["delivery.carrier"][0].active=false;
 await rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),"NATIVE_DELIVERY_SELECTION_CHANGED");
 f.records["delivery.carrier"].push({...f.records["delivery.carrier"][0],id:89,name:"Replacement carrier",active:true});
 const options=await f.options(order);assert.equal(options.choices.length,1);assert.equal(options.order.status,"awaiting_delivery");
 assert.equal(f.control.checkoutCalls,0);
});
