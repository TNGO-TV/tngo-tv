import assert from "node:assert/strict";
import {merchandiseFixture,account} from "/srv/ammosync/workspaces/tngo-next15-templates-20261008/tests/support/merchandise-fixture.mjs";
const results=[];
for(const scenario of ["extra_order","mapping_changed_during_proof","native_changed_during_proof"]){
 const f=await merchandiseFixture({after(){}});try{
 await f.save();const order=await f.prepare(),create=f.transport.createTestCheckout,read=f.transport.stripeRead,customer=f.transport.customer;
 let changed=false;
 if(scenario==="extra_order")f.transport.createTestCheckout=async input=>{const result=await create(input);f.records["payment.transaction"][0].sale_order_ids=[200,999];return result;};
 if(scenario==="mapping_changed_during_proof"){
  f.transport.stripeRead=async path=>{if(path.startsWith("/v1/payment_intents/"))changed=true;return read(path);};
  f.transport.customer=async account=>{const value=await customer(account);return changed?{...value,stripeCustomerId:"cus_foreign"}:value;};
 }
 if(scenario==="native_changed_during_proof"){
  f.transport.stripeRead=async path=>{if(path.startsWith("/v1/payment_intents/"))f.records["payment.transaction"][0].sale_order_ids=[999];return read(path);};
 }
 let result,error;try{result=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});}catch(e){error=e.code;}
 results.push({scenario,status:result?.status,checkoutUrlIssued:Boolean(result?.checkoutUrl),error,checkoutCalls:f.control.checkoutCalls});
 }finally{f.close();}
}
console.log(JSON.stringify(results,null,2));
