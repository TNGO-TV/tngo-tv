import assert from "node:assert/strict";
import test from "node:test";
import {merchandiseFixture,account} from "/srv/ammosync/workspaces/tngo-next15-templates-20261008/tests/support/merchandise-fixture.mjs";
async function ready(t){
 const f=await merchandiseFixture(t);await f.save();let order=await f.prepare();
 order=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 await f.paid();return {f,order};
}
test("REGRESSION: lost acknowledgement after initial local order insert strands preparing order",async t=>{
 const f=await merchandiseFixture(t);await f.save();let lose=true;
 const db={...f.db,batch:async statements=>{
  const result=await f.db.batch(statements);
  if(lose&&statements.some(s=>s.sql.includes("INSERT INTO merchandise_orders"))){lose=false;throw Error("Synthetic acknowledgement lost after commit");}
  return result;
 }};
 const service=f.api.createMerchandiseCommerce({db,gateway:f.gateway,resolve:async lines=>lines.map(line=>({...f.source,...line}))});
 const cart=await service.cart(account),input={accountScope:cart.accountScope,expectedCartVersion:cart.version,idempotencyKey:"review-lost-local-ack"};
 const first=await service.prepare(account,input),retry=await service.prepare(account,input);
 assert.equal(first.status,"quoted");assert.equal(retry.status,"quoted");
 assert.equal(f.calls.filter(c=>c.method==="create").length,1);
 // Desired invariant: a durably unclaimed preparing record can be claimed once on retry.
 assert.equal(retry.status,"quoted","BUG: retries never claim the persisted preparing order although no native create occurred");
});
test("REGRESSION: native checkout with invalid expiry is accepted but leaves no usable checkout link",async t=>{
 const f=await merchandiseFixture(t);await f.save();const order=await f.prepare(),create=f.transport.createTestCheckout;
 f.transport.createTestCheckout=async input=>({...await create(input),expiresAt:"not-a-date"});
 await assert.rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),
  {code:"NATIVE_CHECKOUT_URL_INVALID"},"BUG: invalid expiry should be rejected without authorizing another native checkout");
});
test("REGRESSION: bounded native refund search silently drops the 101st refund",async t=>{
 const {f,order}=await ready(t),rpc=f.transport.rpc;
 for(let i=0;i<101;i++)f.records["payment.transaction"].push({id:1000+i,company_id:1,partner_id:101,sale_order_ids:[],
  reference:"refund-"+i,amount:.01,currency_id:2,state:"done",provider_id:77,operation:"refund",source_transaction_id:300,write_date:"2026-10-08 00:01:00"});
 // Native credit posting trails the final provider refund by one cent.
 f.records["account.move"].push({id:401,company_id:1,partner_id:101,currency_id:2,move_type:"out_refund",
  state:"posted",payment_state:"paid",amount_total:1,reversed_entry_id:400});
 f.records["sale.order"][0].invoice_ids.push(401);
 // Independently enforce the requested native result limit, including the new sentinel.
 f.transport.rpc=async(model,method,args)=>{
  const result=await rpc(model,method,args);
  return method==="search_read"?result.slice(0,args.limit):result;
 };
 await assert.rejects(f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),
  "BUG: truncated refund evidence must be held, not marked verified against only the visible credit total");
});
