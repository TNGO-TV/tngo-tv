import assert from "node:assert/strict";
import test from "node:test";
import {merchandiseFixture as fixture,account} from "./support/merchandise-fixture.mjs";

function serviceWithBatch(f,batch){
 return f.api.createMerchandiseCommerce({db:{...f.db,batch},gateway:f.gateway,resolve:async lines=>lines.map(line=>({...f.source,...line}))});
}
async function request(service,key="resilience-order-key"){
 const cart=await service.cart(account);
 return {accountScope:cart.accountScope,expectedCartVersion:cart.version,idempotencyKey:key};
}
const creates=f=>f.calls.filter(call=>call.method==="create").length;

test("lost initial INSERT acknowledgement recovers one audited native execution claim",async t=>{
 const f=await fixture(t);await f.save();let lose=true;
 const service=serviceWithBatch(f,async statements=>{
  const result=await f.db.batch(statements);
  if(lose&&statements.some(s=>s.sql.includes("INSERT INTO merchandise_orders"))){lose=false;throw Error("Lost INSERT acknowledgement");}
  return result;
 });
 const input=await request(service),order=await service.prepare(account,input);
 assert.equal(order.status,"quoted");assert.equal(creates(f),1);
 assert.equal((await service.prepare(account,input)).status,"quoted");assert.equal(creates(f),1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_order_events WHERE action='outcome_unknown'").get().n,1);
});

test("interrupted preparation before its claim is retryable and concurrent retries create once",async t=>{
 const f=await fixture(t);await f.save();let interrupt=true;
 const service=serviceWithBatch(f,async statements=>{
  if(interrupt&&statements.some(s=>s.sql.startsWith("UPDATE merchandise_orders SET status="))){interrupt=false;throw Error("Interrupted before claim");}
  return f.db.batch(statements);
 });
 const input=await request(service);
 await assert.rejects(service.prepare(account,input),{code:"ORDER_CHANGED"});
 assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders").get().status,"preparing");assert.equal(creates(f),0);
 const results=await Promise.allSettled([service.prepare(account,input),service.prepare(account,input)]);
 assert.ok(results.some(result=>result.status==="fulfilled"&&result.value.status==="quoted"));
 assert.equal((await service.prepare(account,input)).status,"quoted");assert.equal(creates(f),1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_order_events WHERE action='outcome_unknown'").get().n,1);
});

test("a lost acknowledgement of the exact audited claim can be recovered only by its owner request",async t=>{
 const f=await fixture(t);await f.save();let lose=true;
 const service=serviceWithBatch(f,async statements=>{
  const result=await f.db.batch(statements);
  if(lose&&statements.some(s=>s.sql.startsWith("UPDATE merchandise_orders SET status="))){lose=false;throw Error("Lost claim acknowledgement");}
  return result;
 });
 const input=await request(service),order=await service.prepare(account,input);
 assert.equal(order.status,"quoted");assert.equal(creates(f),1);
 assert.equal((await service.prepare(account,input)).status,"quoted");assert.equal(creates(f),1);
});

test("an ignored execution-claim audit leaves preparation retryable without calling native create",async t=>{
 const f=await fixture(t);await f.save();
 f.raw.exec("CREATE TRIGGER ignore_merch_claim BEFORE INSERT ON merchandise_order_events BEGIN SELECT RAISE(IGNORE); END");
 const input=await request(f.service);
 await assert.rejects(f.service.prepare(account,input),{code:"ORDER_CHANGED"});
 assert.equal(f.raw.prepare("SELECT status FROM merchandise_orders").get().status,"preparing");assert.equal(creates(f),0);
 f.raw.exec("DROP TRIGGER ignore_merch_claim");
 assert.equal((await f.service.prepare(account,input)).status,"quoted");assert.equal(creates(f),1);
});

test("unknown native outcome without a visible order remains lookup-only on every retry",async t=>{
 const f=await fixture(t);await f.save();const rpc=f.transport.rpc;let attempts=0;
 f.transport.rpc=async(model,method,args)=>{
  if(method==="create"){attempts++;throw Error("Native acknowledgement unavailable");}
  return rpc(model,method,args);
 };
 const input=await request(f.service);
 await assert.rejects(f.service.prepare(account,input),{code:"NATIVE_OUTCOME_UNKNOWN"});
 assert.equal((await f.service.prepare(account,input)).status,"outcome_unknown");
 assert.equal((await f.service.prepare(account,input)).status,"outcome_unknown");assert.equal(attempts,1);
});

test("malformed or noncanonical checkout expiry never becomes payment_pending or recreates checkout",async t=>{
 for(const expiresAt of ["not-a-date","",null,"2000-01-01T00:00:00.000Z","2099-02-30T00:00:00.000Z","2099-01-01T00:00:00Z"]){
  await t.test(String(expiresAt),async t=>{
   const f=await fixture(t);await f.save();const order=await f.prepare(),create=f.transport.createTestCheckout;
   f.transport.createTestCheckout=async input=>({...await create(input),expiresAt});
   await assert.rejects(f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version}),{code:"NATIVE_CHECKOUT_URL_INVALID"});
   let current=await f.service.getOrder(account,order.orderId);
   assert.equal(current.status,"checkout_pending");assert.equal(current.checkoutUrl,null);assert.equal(current.paymentVerified,false);
   await assert.rejects(f.service.checkout(account,order.orderId,{accountScope:current.accountScope,expectedVersion:current.version}),{code:"ORDER_NOT_QUOTED"});
   assert.equal(f.control.checkoutCalls,1);
   await f.paid();
   current=await f.service.refresh(account,order.orderId,{accountScope:current.accountScope,expectedVersion:current.version});
   assert.equal(current.status,"paid");assert.equal(f.control.checkoutCalls,1);
  });
 }
});

async function refundsFixture(t,count,credit){
 const f=await fixture(t);await f.save();let order=await f.prepare();
 order=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});await f.paid();
 for(let i=0;i<count;i++)f.records["payment.transaction"].push({id:1000+i,company_id:1,partner_id:101,sale_order_ids:[],reference:"refund-"+i,amount:-.01,currency_id:2,state:"done",provider_id:77,provider_reference:"re_refund"+i,operation:"refund",source_transaction_id:300,write_date:"2026-10-08 00:01:00"});
 f.records["account.move"].push({id:401,company_id:1,partner_id:101,currency_id:2,move_type:"out_refund",state:"posted",payment_state:"paid",amount_residual:0,amount_total:credit,reversed_entry_id:400});
 f.records["sale.order"][0].invoice_ids.push(401);
 f.stripe["/v1/charges/ch_merchFixture"].amount_refunded=count;
 for(let i=0;i<count;i++)f.stripe["/v1/refunds/re_refund"+i]={id:"re_refund"+i,object:"refund",charge:"ch_merchFixture",payment_intent:"pi_merchFixture",currency:"usd",amount:1,status:"succeeded"};
 return {f,order,input:{accountScope:order.accountScope,expectedVersion:order.version}};
}

test("a complete 100-refund history verifies but the 101st sentinel holds reconciliation",async t=>{
 const complete=await refundsFixture(t,100,1);
 const verified=await complete.f.service.refresh(account,complete.order.orderId,complete.input);
 assert.equal(verified.status,"partially_refunded");assert.equal(verified.refund.amountMinor,100);
 for(const count of [101,102,200])await t.test(String(count),async t=>{
  const {f,order,input}=await refundsFixture(t,count,1);
  await assert.rejects(f.service.refresh(account,order.orderId,input),{code:"NATIVE_EVIDENCE_INCOMPLETE"});
  const after=await f.service.getOrder(account,order.orderId);
  assert.equal(after.version,order.version);assert.equal(after.status,"payment_pending");
  assert.equal(after.paymentVerified,false);assert.equal(after.refund,null);
  const call=f.calls.findLast(call=>call.method==="search_read"&&call.args.domain.some(([field])=>field==="source_transaction_id"));
  assert.equal(call.args.limit,101);assert.equal(call.args.order,"id asc");
 });
});

test("duplicate native financial record identities cannot be counted twice",async t=>{
 const {f,order,input}=await refundsFixture(t,1,.01),rpc=f.transport.rpc;
 f.transport.rpc=async(model,method,args)=>{
  const result=await rpc(model,method,args);
  return method==="search_read"&&args.domain.some(([field])=>field==="source_transaction_id")?[...result,...result]:result;
 };
 await assert.rejects(f.service.refresh(account,order.orderId,input),{code:"NATIVE_RESPONSE_INVALID"});
 assert.equal((await f.service.getOrder(account,order.orderId)).paymentVerified,false);
});
