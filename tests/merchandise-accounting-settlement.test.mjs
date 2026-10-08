import test from "node:test";
import assert from "node:assert/strict";
import {merchandiseFixture,account} from "./support/merchandise-fixture.mjs";
async function paid(t){
 const f=await merchandiseFixture(t);await f.save();let order=await f.prepare();
 order=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 await f.paid();await f.refund();
 for(const move of f.records["account.move"])move.amount_residual=0;
 return {...f,order,refresh:()=>f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version})};
}
for(const [name,mutate] of [
 ["unpaid credit",f=>f.records["account.move"][1].payment_state="not_paid"],
 ["partial credit",f=>f.records["account.move"][1].payment_state="partial"],
 ["credit residual",f=>f.records["account.move"][1].amount_residual=10],
 ["invoice residual",f=>f.records["account.move"][0].amount_residual=1],
 ["missing credit residual",f=>delete f.records["account.move"][1].amount_residual],
 ["negative invoice residual",f=>f.records["account.move"][0].amount_residual=-1],
])test(name+" cannot commit verified merchandise refund accounting",async t=>{
 const f=await paid(t);mutate(f);await assert.rejects(f.refresh());
 assert.equal((await f.service.getOrder(account,f.order.orderId)).paymentVerified,false);
});
test("paid zero-residual native partial credit preserves exact refund and allocation",async t=>{
 const f=await paid(t),result=await f.refresh();assert.equal(result.status,"partially_refunded");assert.equal(result.refund.amountMinor,1000);assert.equal(result.paymentVerified,true);
});
test("residual drift during independent provider proof cannot persist financial evidence",async t=>{
 const f=await paid(t),read=f.transport.stripeRead;
 f.transport.stripeRead=async path=>{const value=await read(path);if(path.startsWith("/v1/refunds/"))f.records["account.move"][1].amount_residual=10;return value;};
 await assert.rejects(f.refresh());assert.equal((await f.service.getOrder(account,f.order.orderId)).paymentVerified,false);
});
