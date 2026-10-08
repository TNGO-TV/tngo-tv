import assert from "node:assert/strict";
import {advertisingFixture} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/support/advertising-accounting-fixture.mjs";
const results=[];
async function scenario(name,change,{expectReject=true}={}){
 const cleanup=[];const f=await advertisingFixture({after:fn=>cleanup.push(fn)});
 try{await change(f);let outcome;try{await f.link();outcome={status:"fulfilled",records:(await f.state()).records.map(r=>({paidMinor:r.paidMinor,refundedMinor:r.refundedMinor,paymentState:r.paymentState}))};}catch(error){outcome={status:"rejected",code:error.code};}
 results.push({name,expectReject,outcome,counts:f.counts()});
 }finally{for(const fn of cleanup)await fn();}
}
for(const [name,change] of [
 ["Stripe customer substitution",f=>{f.intent.customer="cus_foreign";}],
 ["Stripe charge cross-intent substitution",f=>{f.charge.payment_intent="pi_foreign";}],
 ["Native invoice website substitution",f=>{f.native.get("account.move:501").website_id=[2,"Foreign"];}],
 ["Native provider foreign company",f=>{f.native.get("payment.provider:801").company_id=[2,"Foreign"];}],
 ["Native credit foreign website",f=>{f.refund(100);f.native.get("account.move:502").website_id=[2,"Foreign"];}],
 ["Native refund foreign company",f=>{f.refund(100);f.native.get("payment.transaction:802").company_id=[2,"Foreign"];}],
 ["Native refund foreign-only order relation",f=>{f.refund(100);f.native.get("payment.transaction:802").sale_order_ids=[999];}],
 ["Native refund mixed order relation",f=>{f.refund(100);f.native.get("payment.transaction:802").sale_order_ids=[101,999];}],
])await scenario(name,change);
const cleanup=[];const f=await advertisingFixture({after:fn=>cleanup.push(fn)});
try{
 let outcome;try{await f.as(f.other,()=>f.service.link(f.owner,f.input));outcome="fulfilled";}catch(error){outcome=error.code;}
 assert.equal(outcome,"ADVERTISING_OWNER_REQUIRED");assert.equal(f.calls.length,0);
 results.push({name:"Owner object with another actual request account",outcome,passed:true,nativeCalls:0});
}finally{for(const fn of cleanup)await fn();}
console.log(JSON.stringify({scope:"Actual native advertising reader and migrated SQLite; inert native/Stripe records; no provider calls.",results},null,2));
