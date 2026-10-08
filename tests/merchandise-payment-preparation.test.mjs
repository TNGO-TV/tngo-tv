import test from "node:test";
import assert from "node:assert/strict";
import {merchandiseFixture,account} from "./support/merchandise-fixture.mjs";
async function fixture(t){
 const f=await merchandiseFixture(t);await f.save();const order=await f.prepare();
 f.records["res.partner"]=[{id:102,company_id:1,parent_id:101,active:true,name:"Synthetic customer",street:"Test street",street2:false,city:"Test city",zip:"1000",country_id:5,state_id:false,write_date:"2026-10-08 00:00:00"}];
 f.records["res.country"]=[{id:5,name:"Test country"}];
 const row=f.raw.prepare("SELECT native_json,basket_json FROM merchandise_orders WHERE id=?").get(order.orderId);
 const quote=JSON.parse(row.native_json),basket=JSON.parse(row.basket_json);
 const create=(method=88,receipt=null)=>f.gateway.checkoutPreparation(account,quote,basket,method,receipt);
 return {...f,order,quote,fullBasket:basket,create};
}
test("accepted native quote becomes exact preparation with no transaction or provider mutation",async t=>{
 const f=await fixture(t),before=f.calls.length,result=await f.create();
 assert.equal(result.preparation.expected.operationKey,"tngo:merchandise:checkout:"+f.order.orderId);
 assert.equal(result.preparation.expected.totalMinor,5940);assert.equal(result.preparation.expected.providerId,77);
 assert.equal(result.stripeAccountId,"acct_merchFixture");assert.equal(result.stripeCustomerId,"cus_merchFixture");
 assert.equal(result.preparation.orderSnapshot.length,13);assert.equal(result.preparation.addressSnapshot.length,12);
 assert.equal(f.records["payment.transaction"].length,0);assert.equal(f.control.checkoutCalls,0);
 assert.ok(f.calls.slice(before).every(call=>["read","search_read"].includes(call.method)));
 assert.doesNotMatch(JSON.stringify(result),/clientSecret|client_secret|sk_test/);
 assert.deepEqual(await f.create(),result);
});
test("unreviewed quote, foreign address and invalid payment method reject before preparation",async t=>{
 for(const mode of ["price","revision","partner","method","scope"])await t.test(mode,async t=>{
  const f=await fixture(t);
  if(mode==="price")f.quote.totalMinor++;
  if(mode==="revision")f.quote.revision="2026-10-08T00:01:00.000Z";
  if(mode==="partner")f.records["res.partner"][0].parent_id=999;
  if(mode==="scope")f.quote.partnerId=999;
  await assert.rejects(f.create(mode==="method"?0:88));assert.equal(f.records["payment.transaction"].length,0);
 });
});
test("customer, order or address changing during snapshot prevents an accepted native request",async t=>{
 for(const mode of ["customer","order","address"])await t.test(mode,async t=>{
  const f=await fixture(t),rpc=f.transport.rpc,customer=f.transport.customer;let seen=false;
  f.transport.rpc=async(model,method,args)=>{
   const result=await rpc(model,method,args);
   if(!seen&&model==="res.partner"){
    seen=true;
    if(mode==="customer")f.transport.customer=async a=>({...await customer(a),stripeCustomerId:"cus_replaced"});
    if(mode==="order")f.records["sale.order"][0].write_date="2026-10-08 00:01:00";
    if(mode==="address")f.records["res.partner"][0].street="Changed street";
   }
   return result;
  };
  await assert.rejects(f.create());assert.equal(f.records["payment.transaction"].length,0);
 });
});
test("delivery receipt remains bound to the immutable local order",async t=>{
 const f=await fixture(t),receipt={operationKey:"tngo:merchandise:shipping:"+f.order.orderId+":2",requestSha256:"a".repeat(64)};
 assert.deepEqual((await f.create(88,receipt)).preparation.expected.deliveryConfirmation,receipt);
 await assert.rejects(f.create(88,{...receipt,operationKey:"tngo:merchandise:shipping:merch_"+"f".repeat(64)+":2"}));
});
