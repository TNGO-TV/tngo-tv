import assert from "node:assert/strict";
import {shippingFixture} from "/srv/ammosync/workspaces/tngo-next15-templates-20261008/tests/support/merchandise-shipping-fixture.mjs";
import {account,other} from "/srv/ammosync/workspaces/tngo-next15-templates-20261008/tests/support/merchandise-fixture.mjs";
const results=[];
async function run(name,fn){const cleanup=[];const f=await shippingFixture({after:cb=>cleanup.push(cb)});try{await fn(f);results.push({name,passed:true});}finally{for(const cb of cleanup)await cb();}}
const rejected=(fn,code)=>assert.rejects(fn,error=>error.code===code);
await run("Another account and stale account scope cannot reselect an applied order",async f=>{
 const o=await f.confirm(await f.rate(await f.start())),calls=f.calls.length;
 await rejected(()=>f.service.delivery(other,o.orderId,f.body(o),"options"),"ACCOUNT_CHANGED");
 const scope=await f.api.merchandiseAccountScope(other);
 await rejected(()=>f.service.delivery(other,o.orderId,{...f.body(o),accountScope:scope},"options"),"ORDER_NOT_FOUND");
 assert.equal(f.calls.length,calls);assert.equal(f.control.guardCalls,1);
});
await run("Three exact reviewed reselections preserve receipt history and strip authority from public state",async f=>{
 let o=await f.confirm(await f.rate(await f.start())),receipts=[structuredClone(f.records["sale.order"][0].tngo_delivery_confirmation)];
 for(const price of [6,7,8]){
  const stale=o;o=(await f.options(o)).order;assert.equal(o.totals,null);
  await rejected(()=>f.confirm(stale),"DELIVERY_CHANGED");
  f.control.rate=price;o=await f.rate(o);o=await f.confirm(o);
  assert.equal(o.totals.shippingMinor,price*100);
  const receipt=f.records["sale.order"][0].tngo_delivery_confirmation;
  assert.deepEqual(receipt.history,receipts);
  receipts.push(Object.fromEntries(Object.entries(structuredClone(receipt)).filter(([key])=>key!=="history")));
  assert.doesNotMatch(JSON.stringify(o),/previousConfirmation|requestSha256|operationKey|partnerId|Fingerprint/);
 }
 assert.equal(f.control.guardCalls,4);assert.equal(f.records["sale.order.line"].filter(r=>r.is_delivery).length,1);
});
await run("Native prior receipt substitution after options prevents confirmation before native mutation",async f=>{
 let o=await f.confirm(await f.rate(await f.start()));o=(await f.options(o)).order;o=await f.rate(o);
 f.records["sale.order"][0].tngo_delivery_confirmation.requestSha256="f".repeat(64);
 await rejected(()=>f.confirm(o),"NATIVE_DELIVERY_RECEIPT_INVALID");
 assert.equal(f.control.guardCalls,1);assert.equal((await f.service.getOrder(account,o.orderId)).delivery.state,"awaiting_delivery");
});
await run("A lost reselection claim acknowledgement recovers only its audited revision",async f=>{
 let o=await f.confirm(await f.rate(await f.start()));
 const batch=f.db.batch.bind(f.db);let lost=false;
 f.db.batch=async items=>{const result=await batch(items);if(!lost){lost=true;throw new Error("synthetic lost acknowledgement");}return result;};
 o=(await f.options(o)).order;assert.equal(lost,true);assert.equal(o.delivery.state,"awaiting_delivery");
 f.db.batch=batch;f.control.rate=6;o=await f.rate(o);o=await f.confirm(o);
 assert.equal(o.totals.shippingMinor,600);assert.equal(f.control.guardCalls,2);
 assert.equal(f.records["sale.order"][0].tngo_delivery_confirmation.history.length,1);
});
await run("Native payment inserted after reviewed rate blocks re-selection before guard mutation",async f=>{
 let o=await f.confirm(await f.rate(await f.start()));o=(await f.options(o)).order;o=await f.rate(o);
 f.records["payment.transaction"].push({id:305,company_id:1,partner_id:101,sale_order_ids:[200],state:"draft"});
 await rejected(()=>f.confirm(o),"NATIVE_DELIVERY_PAYMENT_STARTED");assert.equal(f.control.guardCalls,1);
});
await run("Competing checkout readiness loses to reselection without creating payment",async f=>{
 const o=await f.confirm(await f.rate(await f.start()));let changed=false;const read=f.transport.stripeRead;
 f.transport.stripeRead=async path=>{if(!changed){changed=true;await f.options(o);}return read(path);};
 await rejected(()=>f.service.checkout(account,o.orderId,{accountScope:o.accountScope,expectedVersion:o.version}),"ORDER_CHANGED");
 assert.equal(f.control.checkoutCalls,0);assert.equal((await f.service.getOrder(account,o.orderId)).delivery.state,"awaiting_delivery");
});
console.log(JSON.stringify({scope:"Actual shipping and checkout services, native adapter, migrated SQLite; synthetic native and payment ingress. No real Odoo/Postgres or provider execution.",results},null,2));
