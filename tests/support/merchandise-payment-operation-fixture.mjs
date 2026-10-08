import assert from "node:assert/strict";
import {AsyncLocalStorage} from "node:async_hooks";
import {createHash} from "node:crypto";
import {shippingFixture} from "./merchandise-shipping-fixture.mjs";
import {account} from "./merchandise-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
const hash=v=>createHash("sha256").update(typeof v==="string"?v:JSON.stringify(v)).digest("hex");
export async function paymentOperationFixture(t){
 const f=await shippingFixture(t);let order=await f.start();order=await f.rate(order);order=await f.confirm(order);assert.equal(order.delivery.state,"applied");
 const context=await load("lib/server/customer-context.ts",{AsyncLocalStorage});
 const deps={...f.policy,...f.domain,...f.deps,...context};
 for(const file of ["lib/server/creator-native-posting.ts","lib/server/merchandise-shipping.ts","lib/server/odoo-online-merchandise-checkout.ts","lib/server/merchandise-payment-operation-source.ts","lib/server/merchandise-payment-operations.ts"])Object.assign(deps,await load(file,deps));
 const user={accountUserId:account,email:"merchandise@fixture.test",provider:"clerk"},asUser=fn=>context.withCustomerContext({user,clerkSessionPresent:true},fn);
 const binding={accountUserId:account,companyId:1,websiteId:1,mode:"test",currency:"USD",partnerId:101,shippingPartnerId:102,providerId:77,paymentMethodId:44,stripeAccountId:"acct_merchFixture",stripeCustomerId:"cus_merchFixture",publishableKey:"pk_test_fixture",revision:1};
 const control={now:Date.now(),binding,builds:0,beforeBatch:null,skipOutbox:false,failAfterCommit:false,hook:null,lose:null,prepareCalls:0,claimCalls:0,processCalls:0,nativeTransactions:0,intents:0};
 let tail=Promise.resolve();const db={prepare:f.db.prepare,batch(statements){const pending=tail.then(async()=>{
  const hook=control.beforeBatch;control.beforeBatch=null;if(hook)await hook();f.raw.exec("BEGIN IMMEDIATE");
  try{const results=[];for(const s of statements)results.push(control.skipOutbox&&s.sql.includes("INSERT INTO outbox_events")?{meta:{changes:0}}:await s.run());f.raw.exec("COMMIT");
   if(control.failAfterCommit){control.failAfterCommit=false;throw Error("Synthetic lost save acknowledgment");}return results;
  }catch(e){if(f.raw.isTransaction)f.raw.exec("ROLLBACK");throw e;}
 });tail=pending.catch(()=>{});return pending;}};
 let accepted=null,claimed=false,intent=null;
 const adapters={binding:async()=>structuredClone(control.binding),buildPreparation:async()=>{
  control.builds++;const o=f.records["sale.order"][0],a=f.records["res.partner"][0],revision=v=>new Date(v.replace(" ","T")+"Z").toISOString();
  const orderSnapshot=[o.id,1,1,o.partner_id,o.partner_shipping_id,o.client_order_ref,o.state,"USD",Math.round(o.amount_untaxed*100),Math.round(o.amount_tax*100),Math.round(o.amount_total*100),revision(o.write_date),
   f.records["sale.order.line"].toSorted((a,b)=>a.id-b.id).map(l=>[l.id,l.order_id,l.product_id,l.product_uom_qty,Math.round(l.price_unit*100),Math.round(l.price_subtotal*100),Math.round(l.price_tax*100),Math.round(l.price_total*100),l.is_delivery])];
  const addressSnapshot=[a.id,a.company_id,a.parent_id,a.active,a.name,a.street,a.street2||"",a.city,a.zip,a.country_id,a.state_id,revision(a.write_date)];
  const receipt=o.tngo_delivery_confirmation,expected={nativeOrderId:200,partnerId:101,shippingPartnerId:102,providerId:77,paymentMethodId:44,totalMinor:Math.round(o.amount_total*100),orderRevision:revision(o.write_date),addressRevision:revision(a.write_date),orderFingerprint:hash(orderSnapshot),addressFingerprint:hash(addressSnapshot),deliveryConfirmation:{operationKey:receipt.operationKey,requestSha256:receipt.requestSha256},currency:"USD",companyId:1,websiteId:1,operationKey:"tngo:merchandise:checkout:"+order.orderId,mode:"test"};
  return {preparation:{expected,requestSha256:hash(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))),orderSnapshot,addressSnapshot},stripeAccountId:binding.stripeAccountId,stripeCustomerId:binding.stripeCustomerId};
 },prepare:async p=>{control.prepareCalls++;await control.hook?.("prepare",p);if(!accepted){accepted=structuredClone(p);control.nativeTransactions++;}else assert.deepEqual(p,accepted);
  if(control.lose==="prepare"){control.lose=null;throw Error("Synthetic lost native preparation reply");}
  return {operationKey:p.expected.operationKey,nativeOrderId:200,transactionId:701,prepared:true,mode:"test"};
 },claim:async input=>{control.claimCalls++;assert.deepEqual(input.preparation,accepted);assert.equal(input.transactionId,701);await control.hook?.("claim",input);claimed=true;
  if(control.lose==="claim"){control.lose=null;throw Error("Synthetic lost native claim reply");}
  return {nativeOrderId:200,transactionId:701,preparationSha256:input.preparation.requestSha256,claimed:true,mode:"test"};
 },process:async input=>{control.processCalls++;assert.ok(claimed);assert.deepEqual(input.preparation,accepted);await control.hook?.("process",input);
  if(!intent){intent="pi_journalfixture";control.intents++;}
  if(control.lose==="process"){control.lose=null;throw Error("Synthetic lost pi_secret_provider reply");}
  return {nativeOrderId:200,transactionId:701,paymentIntentId:intent,mode:"test",clientSecret:intent+"_secret_synthetic",publishableKey:binding.publishableKey,status:"requires_payment_method",returnUrl:"https://tngo-tv.odoo.com/payment/stripe/return?reference="+encodeURIComponent(input.preparation.expected.operationKey)};
 }};
 const service=deps.createMerchandisePaymentOperations({db,adapters,now:()=>control.now});
 const input={orderId:order.orderId,expectedOrderVersion:order.version};
 const begin=()=>asUser(()=>service.begin(account,input));
 const advance=op=>asUser(()=>service.advance(account,op.operationId,op.version));
 const get=id=>asUser(()=>service.get(account,id));
 const durable=()=>JSON.stringify({operations:f.raw.prepare("SELECT * FROM merchandise_payment_operations").all(),audit:f.raw.prepare("SELECT * FROM audit_events WHERE entity_type='merchandise_payment_operation'").all(),outbox:f.raw.prepare("SELECT * FROM outbox_events WHERE aggregate_type='merchandise_payment_operation'").all()});
 return {...f,order,deps,user,asUser,account,binding,control,db,adapters,service,input,begin,advance,get,durable};
}
