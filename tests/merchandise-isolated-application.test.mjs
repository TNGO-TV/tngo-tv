import test from "node:test";
import {AsyncLocalStorage} from "node:async_hooks";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {protectedMerchandiseRuntimeFixture} from "./support/merchandise-protected-runtime-fixture.mjs";
import {creditRuntimeFixture} from "./support/merchandise-credit-runtime-fixture.mjs";
const ORIGIN="https://tngo-tv-testing.zenas-capetown.chatgpt.site",UUID="aff2f581-1fb0-4b2d-b93a-286a0c4386bd";
async function fixture(t,credit=false){
 const f=credit?await creditRuntimeFixture(t):await protectedMerchandiseRuntimeFixture(t),deps={...f.deps};
 if(!deps.createMerchandiseAccountMappings)Object.assign(deps,await load("lib/server/merchandise-account-mappings.ts",deps));
 if(!deps.createReviewedMerchandiseRuntime)Object.assign(deps,await load("lib/server/merchandise-reviewed-runtime.ts",deps));
 const owner=f.owner??{accountUserId:"clerk:user_isolateowner",email:"isolateowner@fixture.test",provider:"clerk"};
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 if(!credit){
  f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('isolate_owner','org_tngo',?,'owner','active')").run(owner.email);
  await asOwner(()=>deps.createMerchandiseAccountMappings({db:f.db}).provision({accountUserId:f.account,expectedRevision:0,requestId:"isolated-provision-001",reason:"Synthetic isolated account",approvedAccount:f.control.record}));
 }
 Object.assign(deps,await load("lib/server/odoo-bridge-body.ts"),{
  getD1:()=>assert.fail("isolated HTTP must use supplied database"),
  requireStudioOwner:async(request)=>{
   const context=deps.getCustomerContext();
   if(!context?.canUseOwnerMembership||context.user?.accountUserId!==owner.accountUserId)return {response:Response.json({code:"FORBIDDEN"},{status:403})};
   if(request.headers.get("origin")!==ORIGIN)return {response:Response.json({code:"ORIGIN_DENIED"},{status:403})};
   return {actor:owner.email};
  }
 });
 for(const file of ["merchandise-http","merchandise-payment-http","merchandise-refund-http","merchandise-credit-http","merchandise-customer-routes"])Object.assign(deps,await load("lib/server/"+file+".ts",deps));
 const api=await load("lib/server/merchandise-isolated-application.ts",{...deps,AsyncLocalStorage});
 const control={proof:{nativeDatabaseUuid:UUID,applicationDatabaseUuid:UUID},attestations:0,credentials:0,calls:[],onCredential:null,onFetch:null};
 const configuration={...f.configuration,origin:ORIGIN,
  ...(!credit?{refund:{claimActionId:15,processActionId:16,modelId:2,administratorGroupId:3},credit:{claimActionId:17,applyActionId:18,modelId:2,administratorGroupId:3}}:
   {checkout:{actionId:811,modelId:91,administratorGroupId:5},processing:{claimActionId:812,processActionId:813,modelId:91,administratorGroupId:5},completion:{actionId:814,modelId:91,administratorGroupId:5}})};
 const options={db:f.db,configuration,creditLineKeySecret:new Uint8Array(32).fill(7),resolve:async lines=>lines.map(line=>({...f.source,...line})),
  assertEnvironment:async db=>{assert.equal(db,f.db);control.attestations++;return structuredClone(control.proof);},
  getOdooKey:async()=>{control.credentials++;await control.onCredential?.();return "synthetic-key";},
  getStripeTestKey:async()=>{control.credentials++;await control.onCredential?.();return "sk_test_synthetic";},
  fetch:async(input,init)=>{
   const url=new URL(input);control.calls.push(url.origin);await control.onFetch?.();
   if(credit)return Response.json([{id:11,account_type:"asset_receivable"}]);
   if(url.origin==="https://api.stripe.com")return Response.json(await f.transport.stripeRead(url.pathname));
   assert.equal(url.origin,"https://tngo-tv-qa-20261008.odoo.com");
   const [model,method]=url.pathname.slice("/json/2/".length).split("/"),args=JSON.parse(init.body);
   const aliases={x_tngo_delivery_confirmation:"tngo_delivery_confirmation",x_tngo_merchandise_test_order:"tngo_merchandise_test_order"},fields=args.fields;
   assert.ok(["read","search_read"].includes(method));args.fields=fields.map(field=>aliases[field]??field);
   const result=await f.transport.rpc(model,method,args);
   return Response.json(result.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[Object.entries(aliases).find(([native,canonical])=>canonical===key&&fields.includes(native))?.[0]??key,value]))));
  }};
 const app=api.createIsolatedMerchandiseApplication(options);
 const request=(path,body,method=body===undefined?"GET":"POST",origin=ORIGIN)=>new Request(origin+path,{method,headers:{origin,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const paymentPath="/api/account/merchandise/orders/"+f.order.orderId+"/payment";
 const begin=()=>f.asUser(()=>app.fetch(request(paymentPath,{action:"begin",accountScope:f.order.accountScope,expectedVersion:f.order.version})));
 return {...f,deps,api,control,configuration,options,app,request,begin,owner,asOwner,paymentPath};
}
test("actual shared customer route and reviewed payment journal use fixed-copy reads and one supplied storage",async t=>{
 const f=await fixture(t);
 const order=await f.asUser(()=>f.app.fetch(f.request("/api/account/merchandise/orders/"+f.order.orderId)));
 assert.equal(order.status,200);assert.equal((await order.json()).orderId,f.order.orderId);
 const response=await f.begin();assert.equal(response.status,200,await response.clone().text());
 assert.equal((await response.json()).operation.phase,"accepted");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n,1);
 assert.ok(f.control.calls.includes("https://tngo-tv-qa-20261008.odoo.com"));assert.ok(!f.control.calls.includes("https://tngo-tv.odoo.com"));
});
test("a replacement UUID or mismatched app storage refuses before credentials and native requests",async t=>{
 for(const side of ["nativeDatabaseUuid","applicationDatabaseUuid"]){
  const f=await fixture(t);f.control.proof[side]="old-copy";const response=await f.begin();
  assert.equal(response.status,409);assert.equal((await response.json()).code,"MERCHANDISE_ISOLATED_DATABASE_CHANGED");assert.equal(f.control.credentials,0);assert.equal(f.control.calls.length,0);
 }
});
test("UUID revocation during credential lookup prevents any request",async t=>{
 const f=await fixture(t);f.control.onCredential=()=>{f.control.proof.nativeDatabaseUuid="changed";};
 const response=await f.begin();assert.equal(response.status,409);assert.equal(f.control.calls.length,0);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n,0);
});
test("UUID revocation after a native read prevents accepting the payment operation",async t=>{
 const f=await fixture(t);f.control.onFetch=()=>{f.control.proof.applicationDatabaseUuid="changed";};
 const response=await f.begin();assert.ok(response.status>=400);assert.equal(f.control.calls.length,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n,0);
});
test("caller never accepts request-selected host, UUID, identity or signed-out authority",async t=>{
 const f=await fixture(t);
 assert.equal((await f.app.fetch(f.request(f.paymentPath,{}))).status,401);
 assert.equal((await f.asUser(()=>f.app.fetch(f.request(f.paymentPath,{},"POST","https://tngo.tv")))).status,400);
 assert.equal((await f.asUser(()=>f.app.fetch(f.request(f.paymentPath,{databaseUuid:UUID})))).status,400);
 assert.equal(f.control.credentials,0);assert.equal(f.control.calls.length,0);
});
test("captured source configuration cannot be redirected by later mutation",async t=>{
 const f=await fixture(t);f.options.configuration.origin="https://tngo.tv";f.options.getOdooKey=()=>assert.fail("mutated loader");f.options.fetch=()=>assert.fail("mutated transport");
 assert.equal((await f.begin()).status,200);
 assert.throws(()=>f.api.createIsolatedMerchandiseApplication({...f.options,databaseUuid:UUID}));
});
test("same concrete caller reaches owner credit preview and saved refund through protected journals",async t=>{
 const f=await fixture(t,true),base={accountUserId:f.account};
 let response=await f.asOwner(()=>f.app.fetch(f.request("/api/studio/merchandise-credits",{...base,action:"preview",refundOperationId:f.refund.operationId,expectedRefundVersion:f.refund.version})));
 assert.equal(response.status,200,await response.clone().text());assert.equal((await response.json()).preview.refundAmountMinor,f.refundInput.amountMinor);
 response=await f.asOwner(()=>f.app.fetch(f.request("/api/studio/merchandise-refunds",{...base,action:"get",operationId:f.refund.operationId})));
 assert.equal(response.status,200);assert.equal((await response.json()).operationId,f.refund.operationId);
 response=await f.asUser(()=>f.app.fetch(f.request("/api/studio/merchandise-credits",{...base,action:"preview",refundOperationId:f.refund.operationId,expectedRefundVersion:f.refund.version})));
 assert.equal(response.status,403);assert.equal(f.creditControl.applies,0);
});

test("cart mutations use the captured isolated catalogue resolver and never its default",async t=>{
 const f=await fixture(t);let calls=0;
 const options={...f.options,resolve:async lines=>{calls++;return lines.map(line=>({...f.source,...line}));}};
 const app=f.api.createIsolatedMerchandiseApplication(options);
 options.resolve=()=>assert.fail("mutated catalogue resolver");
 const read=()=>f.asUser(()=>app.fetch(f.request("/api/account/merchandise/cart")));
 const cart=await (await read()).json();
 const response=await f.asUser(()=>app.fetch(f.request("/api/account/merchandise/cart",{accountScope:cart.accountScope,expectedVersion:cart.version,lines:f.basket},"PUT")));
 assert.equal(response.status,200,await response.clone().text());assert.ok(calls>0);
 const {resolve,...missing}=f.options;void resolve;
 assert.throws(()=>f.api.createIsolatedMerchandiseApplication(missing),/MERCHANDISE_ISOLATED_CONFIGURATION_INVALID/);
});

test("identity changes while attesting cannot switch the customer of an in-flight request",async t=>{
 const f=await fixture(t);let changed=false;
 const app=f.api.createIsolatedMerchandiseApplication({...f.options,assertEnvironment:async()=>{
  if(!changed){changed=true;const context=f.deps.getCustomerContext();context.user={...context.user,accountUserId:"clerk:user_other"};}
  return structuredClone(f.control.proof);
 }});
 const response=await f.asUser(()=>app.fetch(f.request("/api/account/merchandise/cart")));
 assert.equal(response.status,401);assert.equal(f.control.credentials,0);assert.equal(f.control.calls.length,0);
});
