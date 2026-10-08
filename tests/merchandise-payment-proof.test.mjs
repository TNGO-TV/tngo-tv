import test from "node:test";
import assert from "node:assert/strict";
import {merchandiseFixture,account} from "./support/merchandise-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
const rejects=(promise,code)=>assert.rejects(promise,error=>error.code===code);
async function prepared(t){const f=await merchandiseFixture(t);await f.save();const order=await f.prepare();return {...f,order,input:{accountScope:order.accountScope,expectedVersion:order.version}};}
async function paid(t){const f=await prepared(t);f.order=await f.service.checkout(account,f.order.orderId,f.input);await f.paid();f.input={accountScope:f.order.accountScope,expectedVersion:f.order.version};return f;}
test("installed native active/code contract plus independent Stripe proof enables only the test bridge",async t=>{
 const f=await prepared(t),order=await f.service.checkout(account,f.order.orderId,f.input);
 assert.equal(order.status,"payment_pending");
 const native=f.calls.filter(call=>call.model==="payment.provider");
 assert.ok(native.length);for(const call of native)assert.deepEqual(call.args.fields,["company_id","active","code"]);
 assert.ok(f.stripeCalls.includes("/v1/account"));assert.ok(f.stripeCalls.includes("/v1/balance"));
 assert.doesNotMatch(JSON.stringify(order),/acct_|cus_|pi_|client_secret|synthetic-never-public/);
});
for(const [name,mutate,code] of [
 ["unconfigured reader",f=>f.transport.stripeRead=undefined,"MERCHANDISE_PROVIDER_PROOF_REQUIRED"],
 ["unconfigured account",f=>f.transport.stripeAccountId=undefined,"MERCHANDISE_PROVIDER_PROOF_REQUIRED"],
 ["live Stripe balance",f=>f.stripe["/v1/balance"].livemode=true,"MERCHANDISE_TEST_PROVIDER_UNVERIFIED"],
 ["wrong Stripe account",f=>f.stripe["/v1/account"].id="acct_foreign","MERCHANDISE_TEST_PROVIDER_UNVERIFIED"],
 ["inactive native provider",f=>f.records["payment.provider"][0].active=false,"NATIVE_TEST_PROVIDER_UNVERIFIED"],
 ["no Stripe native extension",f=>f.records["payment.provider"][0].code="custom","NATIVE_TEST_PROVIDER_UNVERIFIED"],
 ["wrong native company",f=>f.records["payment.provider"][0].company_id=2,"NATIVE_TEST_PROVIDER_UNVERIFIED"],
])test(name+" blocks checkout before any native write",async t=>{
 const f=await prepared(t);mutate(f);
 await rejects(f.service.checkout(account,f.order.orderId,f.input),code);
 assert.equal(f.control.checkoutCalls,0);assert.equal((await f.service.getOrder(account,f.order.orderId)).status,"quoted");
});
for(const [name,mutate] of [
 ["live intent",f=>f.stripe["/v1/payment_intents/pi_merchFixture"].livemode=true],
 ["foreign customer",f=>f.stripe["/v1/payment_intents/pi_merchFixture"].customer="cus_foreign"],
 ["wrong amount",f=>f.stripe["/v1/payment_intents/pi_merchFixture"].amount=100],
 ["wrong currency",f=>f.stripe["/v1/payment_intents/pi_merchFixture"].currency="zar"],
 ["another order reference",f=>f.stripe["/v1/payment_intents/pi_merchFixture"].description="another-order"],
])test(name+" after creation holds an ambiguous checkout without another write",async t=>{
 const f=await prepared(t),create=f.transport.createTestCheckout;f.transport.createTestCheckout=async input=>{const result=await create(input);mutate(f);return result;};
 await rejects(f.service.checkout(account,f.order.orderId,f.input),"MERCHANDISE_STRIPE_PAYMENT_UNVERIFIED");
 const current=await f.service.getOrder(account,f.order.orderId);assert.equal(current.status,"checkout_pending");assert.equal(current.checkoutUrl,null);
 await rejects(f.service.checkout(account,current.orderId,{accountScope:current.accountScope,expectedVersion:current.version}),"ORDER_NOT_QUOTED");assert.equal(f.control.checkoutCalls,1);
});
for(const [name,mutate] of [
 ["live charge",f=>f.stripe["/v1/charges/ch_merchFixture"].livemode=true],
 ["missing dispute flag",f=>delete f.stripe["/v1/charges/ch_merchFixture"].disputed],
 ["uncaptured charge",f=>f.stripe["/v1/charges/ch_merchFixture"].captured=false],
 ["foreign charge customer",f=>f.stripe["/v1/charges/ch_merchFixture"].customer="cus_foreign"],
 ["another PaymentIntent",f=>f.stripe["/v1/charges/ch_merchFixture"].payment_intent="pi_other"],
 ["unreceived intent amount",f=>f.stripe["/v1/payment_intents/pi_merchFixture"].amount_received=0],
])test(name+" cannot become payment-verified",async t=>{
 const f=await paid(t);mutate(f);await rejects(f.service.refresh(account,f.order.orderId,f.input),"MERCHANDISE_STRIPE_PAYMENT_UNVERIFIED");
 assert.equal((await f.service.getOrder(account,f.order.orderId)).paymentVerified,false);
});
test("native negative refund matches a positive exact Stripe refund and credit note",async t=>{
 const f=await paid(t);await f.refund();
 assert.equal(f.records["payment.transaction"][1].amount,-10);
 const result=await f.service.refresh(account,f.order.orderId,f.input);
 assert.equal(result.refund.amountMinor,1000);assert.equal(result.status,"partially_refunded");
});
for(const amount of [10,0,-0,NaN,-.001,-Infinity])test("invalid native refund amount "+String(amount)+" is rejected",async t=>{
 const f=await paid(t);await f.refund();f.records["payment.transaction"][1].amount=amount;
 await assert.rejects(f.service.refresh(account,f.order.orderId,f.input));
 assert.equal((await f.service.getOrder(account,f.order.orderId)).paymentVerified,false);
});
for(const [name,mutate] of [
 ["foreign charge",f=>f.stripe["/v1/refunds/re_merchFixture"].charge="ch_other"],
 ["foreign intent",f=>f.stripe["/v1/refunds/re_merchFixture"].payment_intent="pi_other"],
 ["wrong amount",f=>f.stripe["/v1/refunds/re_merchFixture"].amount=1],
 ["pending refund",f=>f.stripe["/v1/refunds/re_merchFixture"].status="pending"],
 ["charge totals incomplete",f=>f.stripe["/v1/charges/ch_merchFixture"].amount_refunded=999],
])test("refund "+name+" remains unverified",async t=>{
 const f=await paid(t);await f.refund();mutate(f);
 await rejects(f.service.refresh(account,f.order.orderId,f.input),"MERCHANDISE_STRIPE_REFUND_UNVERIFIED");
 assert.equal((await f.service.getOrder(account,f.order.orderId)).paymentVerified,false);
});
test("provider object drift between reads cannot persist settlement",async t=>{
 const f=await paid(t),read=f.transport.stripeRead;let count=0;
 f.transport.stripeRead=async path=>{const result=await read(path);if(path==="/v1/charges/ch_merchFixture"&&++count===2)result.amount_refunded=1;return result;};
 await rejects(f.service.refresh(account,f.order.orderId,f.input),"MERCHANDISE_PROVIDER_PROOF_CHANGED");
 assert.equal((await f.service.getOrder(account,f.order.orderId)).paymentVerified,false);
});
test("native customer mapping change during independent proof cannot persist settlement",async t=>{
 const f=await paid(t),read=f.transport.stripeRead,customer=f.transport.customer;let changed=false;
 f.transport.stripeRead=async path=>{if(path==="/v1/charges/ch_merchFixture")changed=true;return read(path);};
 f.transport.customer=async account=>{const result=await customer(account);return changed?{...result,stripeCustomerId:"cus_foreign"}:result;};
 await rejects(f.service.refresh(account,f.order.orderId,f.input),"NATIVE_CUSTOMER_CHANGED");
});
test("closed Stripe transport uses GET, rejects live keys/path injection, and sanitizes read failures",async()=>{
 const policy=await load("lib/domain/commerce-policy.ts"),{createMerchandiseStripeRead}=await load("lib/server/stripe-merchandise-read.ts",policy);
 let calls=0,keys=0;
 const read=createMerchandiseStripeRead({getTestKey:async()=>{keys++;return "sk_test_synthetic";},fetch:async(url,options)=>{
  calls++;assert.equal(url,"https://api.stripe.com/v1/balance");assert.equal(options.method,"GET");assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");
  return new Response(JSON.stringify({object:"balance",livemode:false}),{headers:{"content-type":"application/json"}});
 }});
 assert.deepEqual(await read("/v1/balance"),{object:"balance",livemode:false});
 for(const path of ["https://evil.test/","/v1/customers","/v1/balance?x=1","/v1/charges/ch_x/../../refunds","/v1/refunds/re_x?limit=5"])await rejects(read(path),"MERCHANDISE_STRIPE_PATH_INVALID");
 assert.equal(calls,1);assert.equal(keys,1);
 const live=createMerchandiseStripeRead({getTestKey:async()=>"sk_live_synthetic",fetch:async()=>{throw Error("must not fetch");}});
 await rejects(live("/v1/balance"),"MERCHANDISE_STRIPE_TEST_KEY_REQUIRED");
 const failed=createMerchandiseStripeRead({getTestKey:async()=>"sk_test_synthetic",fetch:async()=>{throw Error("sensitive upstream detail");}});
 await rejects(failed("/v1/balance"),"MERCHANDISE_STRIPE_READ_UNAVAILABLE");
});

test("checkout native transaction cannot cover an additional order",async t=>{
 const f=await prepared(t),create=f.transport.createTestCheckout;
 f.transport.createTestCheckout=async input=>{const result=await create(input);f.records["payment.transaction"][0].sale_order_ids=[200,999];return result;};
 await rejects(f.service.checkout(account,f.order.orderId,f.input),"NATIVE_CHECKOUT_UNVERIFIED");
 const current=await f.service.getOrder(account,f.order.orderId);assert.equal(current.status,"checkout_pending");assert.equal(current.checkoutUrl,null);
});
test("native transaction substitution during Stripe checkout proof cannot expose a URL",async t=>{
 const f=await prepared(t),read=f.transport.stripeRead;
 f.transport.stripeRead=async path=>{const result=await read(path);if(path.startsWith("/v1/payment_intents/"))f.records["payment.transaction"][0].sale_order_ids=[999];return result;};
 await rejects(f.service.checkout(account,f.order.orderId,f.input),"NATIVE_CHECKOUT_UNVERIFIED");
 assert.equal((await f.service.getOrder(account,f.order.orderId)).checkoutUrl,null);assert.equal(f.control.checkoutCalls,1);
});
test("native invoice drift during independent settlement proof cannot persist a fresh paid receipt",async t=>{
 const f=await paid(t),read=f.transport.stripeRead;
 f.transport.stripeRead=async path=>{const result=await read(path);if(path.startsWith("/v1/charges/"))f.records["account.move"][0].state="cancel";return result;};
 await rejects(f.service.refresh(account,f.order.orderId,f.input),"NATIVE_SETTLEMENT_SOURCE_CHANGED");
 assert.equal((await f.service.getOrder(account,f.order.orderId)).paymentVerified,false);
});
test("another native provider cannot reuse the configured Stripe test proof",async t=>{
 const f=await paid(t);f.records["payment.provider"].push({id:78,company_id:1,active:true,code:"stripe"});f.records["payment.transaction"][0].provider_id=78;
 await rejects(f.service.refresh(account,f.order.orderId,f.input),"NATIVE_TEST_PROVIDER_UNVERIFIED");
});

test("parent transition cannot return another request's later version as its own receipt",async t=>{
 const f=await merchandiseFixture(t);await f.save();const batch=f.db.batch;let inject=true,winner;
 f.db.batch=async statements=>{
  const result=await batch(statements);
  if(inject&&statements.some(statement=>statement.sql.startsWith("UPDATE merchandise_orders SET")&&statement.args[0]==="quoted")){
   inject=false;const local=f.raw.prepare("SELECT id FROM merchandise_orders").get(),current=await f.service.getOrder(account,local.id);
   winner=await f.service.checkout(account,local.id,{accountScope:current.accountScope,expectedVersion:current.version});
  }
  return result;
 };
 await rejects(f.prepare(),"ORDER_CHANGED");
 const current=await f.service.getOrder(account,winner.orderId);
 assert.equal(current.version,winner.version);assert.equal(current.status,"payment_pending");
 assert.equal(f.calls.filter(call=>call.model==="sale.order"&&call.method==="create").length,1);
});
