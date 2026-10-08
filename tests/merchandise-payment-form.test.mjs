import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
const domain=await load("lib/domain/merchandise-payment-session.ts");
const {createMerchandisePaymentForm}=await load("lib/client/merchandise-payment.ts",domain);
const scope={orderId:"merch_"+"a".repeat(64),accountScope:"b".repeat(64),orderVersion:2,origin:"https://testing.example.test"};
const session={schemaVersion:1,...scope,mode:"test",paymentIntentId:"pi_fixture",clientSecret:"pi_fixture_secret_synthetic",publishableKey:"pk_test_synthetic",status:"requires_payment_method",appReturnUrl:scope.origin+"/shop/orders/"+scope.orderId};delete session.origin;
function fixture(confirm=async()=>({})){
 const events={},calls=[],ready=[];let pending=0,destroyed=0;
 const element={mount:target=>calls.push({mount:target}),destroy:()=>destroyed++,on:(event,callback)=>events[event]=callback};
 const elements={create:kind=>{assert.equal(kind,"payment");return element;}};
 const stripe={elements:options=>{assert.deepEqual(options,{clientSecret:session.clientSecret});return elements;},confirmPayment:async options=>{calls.push(options);return confirm(options);}};
 const factory=key=>{assert.equal(key,session.publishableKey);return stripe;};
 const form=createMerchandisePaymentForm(session,scope,factory,async()=>pending++,value=>ready.push(value));
 return {form,events,calls,ready,factory,get pending(){return pending;},get destroyed(){return destroyed;}};
}
test("transient payment session binds exact account, order, version and app return destination",()=>{
 assert.deepEqual(domain.validateMerchandisePaymentSession(session,scope),session);
 for(const change of [{accountScope:"c".repeat(64)},{orderId:"merch_"+"d".repeat(64)},{orderVersion:3},{mode:"live"},{publishableKey:"pk_live_synthetic"},{clientSecret:"pi_other_secret_synthetic"},{status:"canceled"},{extra:true}])assert.throws(()=>domain.validateMerchandisePaymentSession({...session,...change},scope),/PAYMENT_SESSION_INVALID/);
 for(const appReturnUrl of ["https://evil.test/shop/orders/"+scope.orderId,session.appReturnUrl+"?client_secret=synthetic",session.appReturnUrl+"#status",session.appReturnUrl+"/",session.appReturnUrl.replace("https:","http:"),session.appReturnUrl.replace("https://","https://user:pass@")])assert.throws(()=>domain.validateMerchandisePaymentSession({...session,appReturnUrl},scope));
 assert.throws(()=>domain.validateMerchandisePaymentSession(session,{...scope,origin:scope.origin+"/"}));
});
test("confirmation uses exact accepted secret and return URL then requests server reconciliation only",async()=>{
 const f=fixture();f.form.mount("synthetic element");f.events.change({complete:true});assert.deepEqual(f.ready,[true]);
 await f.form.submit();assert.equal(f.pending,1);assert.equal(f.calls[1].clientSecret,session.clientSecret);assert.equal(f.calls[1].redirect,"if_required");assert.deepEqual(f.calls[1].confirmParams,{return_url:session.appReturnUrl});
 f.form.destroy();f.form.destroy();assert.equal(f.destroyed,1);f.events.change({complete:false});assert.deepEqual(f.ready,[true]);await assert.rejects(f.form.submit());
});
test("duplicate submission and response after unmount cannot reconcile another account",async()=>{
 let finish;const f=fixture(()=>new Promise(resolve=>finish=resolve));const first=f.form.submit();await assert.rejects(f.form.submit());f.form.destroy();finish({});await first;assert.equal(f.pending,0);
});
test("provider error is sanitized and cannot advance order status",async()=>{
 const f=fixture(async()=>({error:{message:session.clientSecret}}));await assert.rejects(f.form.submit(),error=>error.message==="PAYMENT_DETAILS_REQUIRED");assert.equal(f.pending,0);
 const g=fixture(async()=>{throw new Error(session.clientSecret);});await assert.rejects(g.form.submit(),error=>error.message==="PAYMENT_CONFIRMATION_UNAVAILABLE");assert.equal(g.pending,0);
});
test("already submitted intents never create another payment form",()=>{
 for(const status of ["processing","succeeded"])assert.throws(()=>createMerchandisePaymentForm({...session,status},scope,()=>assert.fail("factory invoked"),async()=>{},()=>{}),/PAYMENT_ALREADY_SUBMITTED/);
});
test("invalid scoped response never loads provider elements",()=>{
 assert.throws(()=>createMerchandisePaymentForm({...session,orderVersion:1},scope,()=>assert.fail("factory invoked"),async()=>{},()=>{}));
});
