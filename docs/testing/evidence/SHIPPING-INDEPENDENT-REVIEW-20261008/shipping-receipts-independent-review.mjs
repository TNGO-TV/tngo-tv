import assert from "node:assert/strict";
import {shippingFixture} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/support/merchandise-shipping-fixture.mjs";
import {account} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/support/merchandise-fixture.mjs";
const results=[];
async function scenario(name,run){const cleanup=[];const f=await shippingFixture({after:fn=>cleanup.push(fn)});try{await run(f);results.push({name,passed:true});}finally{for(const fn of cleanup)await fn();}}
for(const corrupt of ["missing event","row selection","event payload"])await scenario("Shipping "+corrupt+" corruption rejects before native traffic",async f=>{
 const order=await f.rate(await f.start()),calls=f.calls.length;
 if(corrupt==="missing event")f.raw.exec("DELETE FROM merchandise_shipping_events");
 if(corrupt==="row selection")f.raw.exec("UPDATE merchandise_shipping SET selection_json='{}'");
 if(corrupt==="event payload")f.raw.exec("UPDATE merchandise_shipping_events SET payload_json='{}'");
 await assert.rejects(f.options(order),e=>e.code==="DELIVERY_RECEIPT_INVALID");
 assert.equal(f.calls.length,calls);assert.equal(f.control.guardCalls,0);
});
for(const state of ["rate_pending","confirmation_pending"])await scenario("Ignored "+state+" audit rolls back before native mutation",async f=>{
 const order=state==="rate_pending"?await f.start():await f.rate(await f.start());
 const before=f.raw.prepare("SELECT version,state FROM merchandise_shipping").get(),wizards=f.control.wizardCreates;
 f.raw.exec("CREATE TRIGGER review_ignore BEFORE INSERT ON merchandise_shipping_events WHEN NEW.action='"+state+"' BEGIN SELECT RAISE(IGNORE); END");
 await assert.rejects(state==="rate_pending"?f.rate(order):f.confirm(order),e=>e.code==="DELIVERY_CHANGED");
 assert.deepEqual(f.raw.prepare("SELECT version,state FROM merchandise_shipping").get(),before);
 assert.equal(f.control.wizardCreates,wizards);assert.equal(f.control.guardCalls,0);
});
await scenario("Ignored ready-rate audit preserves pending receipt and reuses exact native wizard on recovery",async f=>{
 const initial=await f.start();
 f.raw.exec("CREATE TRIGGER review_ignore BEFORE INSERT ON merchandise_shipping_events WHEN NEW.action='rate_ready' BEGIN SELECT RAISE(IGNORE); END");
 await assert.rejects(f.rate(initial),e=>e.code==="DELIVERY_CHANGED");
 const pending=await f.service.getOrder(account,initial.orderId);assert.equal(pending.status,"rate_pending");assert.equal(f.control.wizardCreates,1);
 f.raw.exec("DROP TRIGGER review_ignore");
 const retry=await f.rate(pending);assert.equal(retry.status,"rate_ready");assert.equal(f.control.wizardCreates,1);
});
console.log(JSON.stringify({scope:"Actual shipping service/adapter and migrated SQLite; synthetic native records; no provider calls.",results},null,2));
