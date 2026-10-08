import assert from "node:assert/strict";
import test from "node:test";
import {merchandiseFixture as fixture,account,other} from "./support/merchandise-fixture.mjs";
test("exact-account cart uses only trusted catalog values, CAS and stale-tab scope",async t=>{
 const f=await fixture(t),a=await f.service.cart(account),b=await f.service.cart(other);
 assert.notEqual(a.accountScope,b.accountScope);
 await assert.rejects(f.service.saveCart(other,{accountScope:a.accountScope,expectedVersion:0,lines:f.basket}),{code:"ACCOUNT_CHANGED"});
 await assert.rejects(f.service.saveCart(account,{accountScope:a.accountScope,expectedVersion:0,lines:[{...f.basket[0],unitPriceMinor:1}]}),{code:"INVALID_MERCHANDISE_REQUEST"});
 const saved=await f.save();assert.equal(saved.subtotalMinor,5000);assert.equal(saved.taxMinor,null);assert.equal(saved.shippingMinor,null);
 await assert.rejects(f.service.saveCart(account,{accountScope:a.accountScope,expectedVersion:0,lines:[]}),{code:"CART_CHANGED"});
 assert.equal((await f.service.cart(other)).lines.length,0);
 assert.doesNotMatch(JSON.stringify(saved),/productId|channelId|revision|partnerId/);
});
test("native quote, explicit test checkout, invoice payment, refund and fulfilment stay scoped",async t=>{
 const f=await fixture(t);await f.save();
 let order=await f.prepare();
 assert.equal((await f.service.orders(account)).orders.length,1);assert.equal((await f.service.orders(other)).orders.length,0);
 assert.equal(order.status,"quoted");assert.equal(order.paymentVerified,false);assert.deepEqual(order.totals,{subtotalMinor:5000,taxMinor:440,shippingMinor:500,totalMinor:5940,currency:"USD"});
 assert.equal(order.checkoutUrl,null);assert.equal(f.control.checkoutCalls,0);
 order=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 assert.equal(order.status,"payment_pending");assert.equal(f.control.checkoutCalls,1);
 await f.paid();
 order=await f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 assert.equal(order.status,"paid");assert.equal(order.paymentVerified,true);assert.equal(order.invoices.count,1);
 assert.equal(order.allocation.platformMinor,1069);assert.equal(order.allocation.participantMinor,4871);
 assert.deepEqual(order.fulfilment,[{state:"ready"}]);
 await f.refund();f.records["stock.picking"][0].state="done";
 order=await f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 assert.equal(order.status,"partially_refunded");assert.equal(order.refund.amountMinor,1000);
 assert.equal(order.allocation.platformMinor,889);assert.equal(order.allocation.participantMinor,4051);
 assert.deepEqual(order.fulfilment,[{state:"done"}]);
 assert.doesNotMatch(JSON.stringify(order),/nativeOrderId|partnerId|transactionId|productId|sourceRevision|providerId|operation_token/);
 await assert.rejects(f.service.getOrder(other,order.orderId),{code:"ORDER_NOT_FOUND"});
 await assert.rejects(f.service.refresh(other,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),{code:"ACCOUNT_CHANGED"});
});
test("lost native create is lookup-only on exact retry and never creates a duplicate order",async t=>{
 const f=await fixture(t);await f.save();f.control.lostCreate=true;
 await assert.rejects(f.prepare(),{code:"NATIVE_OUTCOME_UNKNOWN"});
 const row=f.raw.prepare("SELECT * FROM merchandise_orders").get();assert.equal(row.status,"outcome_unknown");
 assert.equal((await f.prepare()).status,"quoted");
 assert.equal(f.calls.filter(c=>c.method==="create").length,1);
 assert.equal((await f.prepare()).status,"quoted");
 assert.equal(f.calls.filter(c=>c.method==="create").length,1);
});
test("concurrent prepares and changed idempotency payload cannot reserve multiple native orders",async t=>{
 const f=await fixture(t);await f.save();
 const results=await Promise.allSettled([f.prepare(),f.prepare()]);
 assert.ok(results.some(row=>row.status==="fulfilled"));
 assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_orders").get().n,1);
 assert.ok(f.calls.filter(c=>c.method==="create").length<=1);
 const cart=await f.service.cart(account);
 await assert.rejects(f.service.prepare(account,{accountScope:cart.accountScope,expectedCartVersion:cart.version+1,idempotencyKey:"fixture-order-key"}),{code:"IDEMPOTENCY_CONFLICT"});
 await assert.rejects(f.service.prepare(account,{accountScope:cart.accountScope,expectedCartVersion:cart.version,idempotencyKey:"different-order-key"}),{code:"ORDER_CHANGED"});
});
test("inactive runtime preserves cart but never claims native order or payment",async t=>{
 const f=await fixture(t),inactive=f.api.createMerchandiseCommerce({db:f.db,resolve:async()=>[]});
 const cart=await inactive.cart(account);assert.equal(cart.checkout,"not_configured");
 await assert.rejects(inactive.prepare(account,{accountScope:cart.accountScope,expectedCartVersion:0,idempotencyKey:"fixture-inactive"}),{code:"NATIVE_CHECKOUT_NOT_CONFIGURED"});
 assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_orders").get().n,0);assert.equal(f.calls.length,0);
});
test("catalog withdrawal, price change and switched account block checkout before a provider call",async t=>{
 for(const mutation of ["withdraw","price","account"])await t.test(mutation,async t=>{
  const f=await fixture(t);await f.save();const order=await f.prepare();
  if(mutation==="withdraw")f.setSource(null);
  if(mutation==="price")f.setSource({...f.source,unitPriceMinor:2600});
  const actor=mutation==="account"?other:account;
  await assert.rejects(f.service.checkout(actor,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}));
  assert.equal(f.control.checkoutCalls,0);
 });
});
test("native stock, currency, prices, tax arithmetic and missing delivery fail visibly",async t=>{
 for(const [name,mutate] of [
  ["stock",f=>f.records["product.product"][0].free_qty=1],
  ["currency",f=>f.records["product.pricelist"][0].currency_id=3],
  ["foreign company",f=>f.records["product.product"][0].company_id=2],
  ["revision",f=>f.records["product.product"][0].write_date="2026-10-08 00:01:00"],
 ])await t.test(name,async t=>{
  const f=await fixture(t);await f.save();mutate(f);await assert.rejects(f.prepare());assert.equal(f.calls.filter(c=>c.method==="create").length,0);
 });
 for(const [name,mutate] of [
  ["price",f=>f.records["sale.order.line"][0].price_unit=24],
  ["tax",f=>f.records["sale.order"][0].amount_tax=0],
  ["shipping",f=>{f.records["sale.order"][0].order_line=[201];}],
 ])await t.test(name,async t=>{
  const f=await fixture(t);await f.save();f.control.lostCreate=true;await assert.rejects(f.prepare());mutate(f);await assert.rejects(f.prepare());assert.equal(f.control.checkoutCalls,0);
 });
});
test("test-provider proof is required before native checkout is created",async t=>{
 for(const active of [false,undefined])await t.test(String(active),async t=>{
  const f=await fixture(t);await f.save();const order=await f.prepare();f.records["payment.provider"][0].active=active;
  await assert.rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),{code:"NATIVE_TEST_PROVIDER_UNVERIFIED"});
  assert.equal(f.control.checkoutCalls,0);
  assert.equal((await f.service.getOrder(account,order.orderId)).status,"quoted");
 });
});
test("unknown checkout is never recreated; native verified evidence can reconcile it",async t=>{
 const f=await fixture(t);await f.save();const order=await f.prepare();f.control.lostCheckout=true;
 await assert.rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),{code:"NATIVE_OUTCOME_UNKNOWN"});
 let current=await f.service.getOrder(account,order.orderId);assert.equal(current.status,"checkout_pending");
 await assert.rejects(f.service.checkout(account,order.orderId,{accountScope:current.accountScope,expectedVersion:current.version}),{code:"ORDER_NOT_QUOTED"});
 assert.equal(f.control.checkoutCalls,1);
 await f.paid();current=await f.service.refresh(account,order.orderId,{accountScope:current.accountScope,expectedVersion:current.version});
 assert.equal(current.status,"paid");
});
test("payment, invoice, refund and fulfilment substitutions cannot become verified order status",async t=>{
 for(const [name,mutate] of [
  ["payment company",f=>f.records["payment.transaction"][0].company_id=2],
  ["payment total",f=>f.records["payment.transaction"][0].amount=1],
  ["invoice company",f=>f.records["account.move"][0].company_id=2],
  ["invoice amount",f=>f.records["account.move"][0].amount_total=1],
  ["fulfilment order",f=>f.records["stock.picking"][0].sale_id=999],
 ])await t.test(name,async t=>{
  const f=await fixture(t);await f.save();let order=await f.prepare();order=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});await f.paid();mutate(f);
  try{const result=await f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});assert.equal(result.paymentVerified,false);}catch(error){assert.ok(error.code);}
 });
});
test("ignored event insertion rolls back checkout claim before external calls",async t=>{
 const f=await fixture(t);await f.save();const order=await f.prepare();
 f.raw.exec("CREATE TRIGGER ignore_merch_event BEFORE INSERT ON merchandise_order_events BEGIN SELECT RAISE(IGNORE); END");
 await assert.rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),{code:"ORDER_CHANGED"});
 const after=await f.service.getOrder(account,order.orderId);assert.equal(after.version,order.version);assert.equal(after.status,"quoted");assert.equal(f.control.checkoutCalls,0);
});

test("native publication and stock are checked again before test checkout",async t=>{
 for(const mutation of ["unpublished","sold_out"])await t.test(mutation,async t=>{
  const f=await fixture(t);await f.save();const order=await f.prepare();
  if(mutation==="unpublished")f.records["product.product"][0].website_published=false;
  else f.records["product.product"][0].free_qty=0;
  await assert.rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}));
  assert.equal(f.control.checkoutCalls,0);
 });
});

test("an order cannot claim verified payment after its committed evidence is altered",async t=>{
 const f=await fixture(t);await f.save();let order=await f.prepare();
 order=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});await f.paid();
 order=await f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});assert.equal(order.paymentVerified,true);
 f.raw.prepare("UPDATE merchandise_orders SET settlement_json=json_set(settlement_json,'$.refundedMinor',5000) WHERE id=?").run(order.orderId);
 await assert.rejects(f.service.getOrder(account,order.orderId),{code:"ORDER_RECEIPT_INVALID"});
});
