import assert from "node:assert/strict";
import {shippingFixture} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/support/merchandise-shipping-fixture.mjs";
import {account} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/support/merchandise-fixture.mjs";
const cleanup=[];const f=await shippingFixture({after:fn=>cleanup.push(fn)});
try{
 f.records["delivery.carrier"].push({...f.records["delivery.carrier"][0],id:89,name:"Fixture second delivery",product_id:100});
 const rpc=f.transport.rpc;
 f.transport.rpc=async(model,method,args)=>{const result=await rpc(model,method,args);if(model==="choose.delivery.carrier"&&method==="create")for(const wizard of f.records[model])wizard.available_carrier_ids=[88,89];return result;};
 const initial=await f.start(),options=await f.options(initial);
 const a=options.choices.find(v=>v.name==="Fixture ground delivery"),b=options.choices.find(v=>v.name==="Fixture second delivery");
 const originalBatch=f.db.batch;let inject=true,winner;
 f.db.batch=async statements=>{
  const result=await originalBatch(statements);
  if(inject&&statements.some(s=>s.sql.startsWith("UPDATE merchandise_shipping SET"))){
   inject=false;
   const current=await f.service.getOrder(account,initial.orderId);
   winner=await f.service.delivery(account,initial.orderId,f.body(current,{carrierKey:b.key}),"rate");
  }
  return result;
 };
 let originalOutcome;try{const value=await f.service.delivery(account,initial.orderId,f.body(options.order,{carrierKey:a.key}),"rate");originalOutcome={status:"fulfilled",delivery:value.delivery};}catch(error){originalOutcome={status:"rejected",code:error.code};}
 const final=await f.service.getOrder(account,initial.orderId);
 console.log(JSON.stringify({competingWinner:winner.delivery,originalOutcome,finalDelivery:final.delivery,wizardCreates:f.control.wizardCreates,guardCalls:f.control.guardCalls},null,2));
 assert.equal(originalOutcome.status,"rejected","Superseded rate request must not adopt the competing request token and overwrite its reviewed rate");
 assert.equal(final.delivery.rate.carrier,"Fixture second delivery");
}finally{for(const fn of cleanup)await fn();}
