import assert from "node:assert/strict";
import {creatorRecurringFixture} from "./creator-recurring-mapping-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function creatorTestCopyRuntimeFixture(t){
 const f=await creatorRecurringFixture(t),deps={...f.deps};
 Object.assign(f.mapping,{nativeOrderId:26,partnerId:62,planId:3,pricelistId:5});
 Object.assign(f.rows["sale.order"],{id:26,partner_id:62,plan_id:3,pricelist_id:5,client_order_ref:"TNGO-QA-T10-20261008-UI01-NATIVE-ONLY"});
 Object.assign(f.rows["sale.order.line"],{order_id:26,subscription_plan_id:3});Object.assign(f.rows["sale.subscription.plan"],{id:3});
 Object.assign(f.rows["res.partner"],{id:62});delete f.rows["res.partner"].x_tngo_creator_account;
 Object.assign(f.rows["product.product"],{product_tmpl_id:2886});Object.assign(f.rows["product.pricelist"],{id:5});
 for(const file of ["lib/server/creator-native-subscription-mappings.ts","lib/server/creator-test-copy-subscription-reader.ts","lib/server/creator-test-copy-subscription-service.ts","lib/server/creator-test-copy-subscription-transport.ts","lib/server/creator-test-copy-subscription-runtime.ts"])Object.assign(deps,await load(file,deps));
 const owner={accountUserId:"clerk:user_runtimeowner",email:"runtimeowner@fixture.test",provider:"clerk"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('runtime_owner','org_tngo',?,'owner','active')").run(owner.email);
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 const mappings=deps.createCreatorRecurringMappings({db:f.db});
 const provision={subscriptionId:f.created.subscriptionId,expectedRevision:0,sourceSha256:f.source.sourceSha256,requestId:"runtime-provision-001",reason:"Reviewed synthetic recurring runtime records",mapping:f.mapping};
 await asOwner(()=>mappings.provision(provision));
 const requests=[],runtimeControl={credentials:0,onCredential:null,onFetch:null,response:null};
 const options={db:f.db,getApiKey:async()=>{runtimeControl.credentials++;await runtimeControl.onCredential?.();return "synthetic_recurring_runtime_key";},fetch:async(url,init)=>{
  const target=new URL(url),model=target.pathname.split("/")[3],args=JSON.parse(init.body);requests.push({url,method:init.method,model,args});
  assert.equal(target.origin,"https://tngo-tv-qa-20261008.odoo.com");assert.equal(target.pathname,"/json/2/"+model+"/read");assert.equal(init.method,"POST");assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");assert.equal(init.credentials,"omit");assert.equal(init.headers.authorization,"Bearer synthetic_recurring_runtime_key");
  assert.deepEqual(args.context,{allowed_company_ids:[1],website_id:1,active_test:false});assert.deepEqual(args.fields,[...deps.CREATOR_TEST_COPY_RECURRING_FIELDS[model]]);assert.equal(args.ids.length,1);
  await runtimeControl.onFetch?.(model,args);if(runtimeControl.response)return runtimeControl.response(model,args);
  return Response.json([Object.fromEntries(args.fields.map(k=>[k,structuredClone(f.rows[model][k])]))]);
 }};
 const runtime=deps.createCreatorTestCopyRuntime(options),observe=()=>f.asUser(()=>runtime.observeAccount(f.created.subscriptionId,1));
 const count=()=>f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_subscription.observed'").get().n;
 return {...f,deps,owner,asOwner,mappings,provision,requests,runtimeControl,options,runtime,observe,count};
}
