import test from "node:test";
import assert from "node:assert/strict";
import {merchandiseFixture,account,other} from "./support/merchandise-fixture.mjs";
const charge="/v1/charges/ch_merchFixture";
const input=order=>({accountScope:order.accountScope,expectedVersion:order.version});
async function ready(t){
 const f=await merchandiseFixture(t);await f.save();let order=await f.prepare();
 order=await f.service.checkout(account,order.orderId,input(order));await f.paid();
 order=await f.service.refresh(account,order.orderId,input(order));return {...f,order};
}
const events=f=>f.raw.prepare("SELECT * FROM merchandise_order_events ORDER BY order_version").all();
test("a verified merchandise dispute creates an immutable held receipt and an honest order/list state",async t=>{
 const f=await ready(t),before=events(f);
 assert.equal(f.order.settlementStatus,"unreleased");
 f.stripe[charge].disputed=true;
 const held=await f.service.refresh(account,f.order.orderId,input(f.order));
 assert.equal(held.status,"disputed");assert.equal(held.settlementStatus,"held");assert.equal(held.paymentVerified,true);
 assert.equal(held.version,f.order.version+1);assert.deepEqual(held.allocation,f.order.allocation);
 assert.deepEqual(events(f).slice(0,-1),before);
 assert.equal(JSON.parse(f.raw.prepare("SELECT settlement_json FROM merchandise_orders").get().settlement_json).disputed,true);
 assert.equal((await f.service.orders(account)).orders[0].status,"disputed");
 assert.deepEqual((await f.service.orders(other)).orders,[]);
 assert.doesNotMatch(JSON.stringify(held),/acct_|cus_|pi_|ch_merchFixture|provider_reference/);
 const repeat=await f.service.refresh(account,held.orderId,input(held));
 assert.equal(repeat.version,held.version);assert.equal(events(f).length,before.length+1);
});
test("partial and full refunds retain conservation while a dispute holds settlement",async t=>{
 for(const [amount,refunded,remaining] of [[10,1000,4940],[59.4,5940,0]])await t.test(String(amount),async t=>{
  const f=await ready(t);await f.refund(amount);f.stripe[charge].disputed=true;
  const held=await f.service.refresh(account,f.order.orderId,input(f.order));
  assert.equal(held.status,"disputed");assert.equal(held.settlementStatus,"held");assert.equal(held.refund.amountMinor,refunded);
  assert.deepEqual(held.allocation,f.policy.allocateGrossRevenue("merchandise",5940,refunded));
  assert.equal(held.allocation.platformMinor+held.allocation.participantMinor,remaining);
 });
});
test("cleared and reopened disputes create separate receipts and unchanged refresh is idempotent",async t=>{
 const f=await ready(t);await f.refund();let order=f.order;
 for(const disputed of [true,false,true,false]){
  f.stripe[charge].disputed=disputed;
  const next=await f.service.refresh(account,order.orderId,input(order));
  assert.equal(next.version,order.version+1);assert.equal(next.settlementStatus,disputed?"held":"unreleased");
  assert.equal(next.status,disputed?"disputed":"partially_refunded");order=next;
  assert.equal((await f.service.refresh(account,order.orderId,input(order))).version,order.version);
 }
});
test("malformed or drifting provider proof cannot clear an existing held receipt",async t=>{
 for(const bad of [undefined,null,"false",0])await t.test(String(bad),async t=>{
  const f=await ready(t);f.stripe[charge].disputed=true;
  const held=await f.service.refresh(account,f.order.orderId,input(f.order)),before=events(f);
  f.stripe[charge].disputed=bad;
  await assert.rejects(f.service.refresh(account,held.orderId,input(held)),{code:"MERCHANDISE_STRIPE_PAYMENT_UNVERIFIED"});
  assert.equal((await f.service.getOrder(account,held.orderId)).settlementStatus,"held");assert.deepEqual(events(f),before);
 });
 const f=await ready(t),read=f.transport.stripeRead;let count=0;
 f.transport.stripeRead=async path=>{const result=await read(path);if(path===charge&&++count===2)result.disputed=true;return result;};
 await assert.rejects(f.service.refresh(account,f.order.orderId,input(f.order)),{code:"MERCHANDISE_PROVIDER_PROOF_CHANGED"});
 assert.equal((await f.service.getOrder(account,f.order.orderId)).version,f.order.version);
});
test("a stale non-disputed refresh cannot overwrite the competing committed hold",async t=>{
 const f=await ready(t);f.records["stock.picking"][0].state="done";let observed,release;
 const arrived=new Promise(resolve=>observed=resolve),gate=new Promise(resolve=>release=resolve);
 const stale=f.api.createMerchandiseCommerce({db:f.db,gateway:{...f.gateway,settlement:async(...args)=>{
  const result=await f.gateway.settlement(...args);observed();await gate;return result;
 }}});
 const pending=stale.refresh(account,f.order.orderId,input(f.order));
 await arrived;f.stripe[charge].disputed=true;
 const held=await f.service.refresh(account,f.order.orderId,input(f.order));const before=events(f);release();
 await assert.rejects(pending,{code:"ORDER_CHANGED"});
 assert.equal((await f.service.getOrder(account,held.orderId)).settlementStatus,"held");assert.deepEqual(events(f),before);
});
test("a failed atomic receipt batch rolls back the hold and retries once with a complete receipt",async t=>{
 const f=await ready(t),before=events(f),batch=f.db.batch.bind(f.db);f.stripe[charge].disputed=true;
 f.db.batch=statements=>batch([...statements,f.db.prepare("SELECT json('forced invalid receipt')")]);
 await assert.rejects(f.service.refresh(account,f.order.orderId,input(f.order)),{code:"ORDER_CHANGED"});
 assert.equal((await f.service.getOrder(account,f.order.orderId)).version,f.order.version);assert.deepEqual(events(f),before);
 f.db.batch=batch;const held=await f.service.refresh(account,f.order.orderId,input(f.order));
 assert.equal(held.settlementStatus,"held");assert.equal(events(f).length,before.length+1);
});
