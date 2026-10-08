import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {writeFile} from "node:fs/promises";
const {merchandiseFixture,account}=await import(pathToFileURL(resolve(process.cwd(),"tests/support/merchandise-fixture.mjs")));
test("previous paid allocation remains publicly verified after an exact current dispute is rejected",async t=>{
 const f=await merchandiseFixture(t);await f.save();let order=await f.prepare();
 order=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 await f.paid();order=await f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 assert.equal(order.paymentVerified,true);assert.equal(order.status,"paid");
 f.stripe["/v1/charges/ch_merchFixture"].disputed=true;
 await assert.rejects(f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),{code:"MERCHANDISE_STRIPE_PAYMENT_UNVERIFIED"});
 const after=await f.service.getOrder(account,order.orderId);
 assert.equal(after.paymentVerified,true);assert.equal(after.status,"paid");assert.deepEqual(after.allocation,order.allocation);
 await writeFile(new URL("./before-snapshot.json",import.meta.url),JSON.stringify({before:order,after},null,2)+"\n");
});
