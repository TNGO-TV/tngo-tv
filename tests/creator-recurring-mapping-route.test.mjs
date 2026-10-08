import test from "node:test";
import assert from "node:assert/strict";
import {creatorRecurringFixture} from "./support/creator-recurring-mapping-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await creatorRecurringFixture(t),deps={...f.deps,...await load("lib/server/odoo-bridge-body.ts")};
 Object.assign(deps,await load("lib/server/creator-native-subscription-mappings.ts",deps));
 const owner={accountUserId:"clerk:user_routeowner",email:"routeowner@fixture.test",provider:"clerk"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('route_owner','org_tngo',?,'owner','active')").run(owner.email);
 const state={sessions:0,fail:false};
 const route=await load("app/api/studio/creator-recurring-mappings/route.ts",{...deps,
  requireStudioOwner:async request=>{
   const context=deps.getCustomerContext();
   if(!context?.user)return {response:Response.json({code:"ACCOUNT_REQUIRED"},{status:401})};
   if(context.user.accountUserId!==owner.accountUserId||context.canUseOwnerMembership!==true)return {response:Response.json({code:"FORBIDDEN"},{status:403})};
   if(request.headers.get("origin")!=="https://tngo.tv")return {response:Response.json({code:"ORIGIN_DENIED"},{status:403})};
   return {actor:context.user.email};
  },getD1:()=>({withSession:hint=>{assert.equal(hint,"first-primary");state.sessions++;if(state.fail)throw Error("private database credential must not escape");return f.db;}})});
 const input={action:"provision",subscriptionId:f.created.subscriptionId,expectedRevision:0,sourceSha256:f.source.sourceSha256,requestId:"route-provision-001",reason:"Reviewed native Creator records",mapping:f.mapping};
 const request=(body=input,headers={},query="")=>new Request("https://tngo.tv/api/studio/creator-recurring-mappings"+query,{method:"POST",headers:{"content-type":"application/json",origin:"https://tngo.tv",...headers},body:JSON.stringify(body)});
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 const dispatch=(req=request())=>asOwner(()=>route.POST(req));
 return {...f,deps,route,owner,state,input,request,dispatch,asOwner};
}
test("actual owner mapping route provisions, inspects, replays and revokes paired receipts",async t=>{
 const f=await fixture(t),first=await f.dispatch();assert.equal(first.status,200);assert.equal(first.headers.get("cache-control"),"private, no-store");
 assert.deepEqual(await first.json(),{revision:1,status:"active",replayed:false});
 assert.equal((await(await f.dispatch()).json()).replayed,true);
 assert.equal((await f.dispatch(f.request({action:"inspect",subscriptionId:f.created.subscriptionId}))).status,200);
 const revoked=await f.dispatch(f.request({action:"revoke",subscriptionId:f.created.subscriptionId,expectedRevision:1,requestId:"route-revoke-0001",reason:"Withdraw native mapping authority"}));
 assert.equal(revoked.status,200);assert.equal((await revoked.json()).status,"revoked");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='creator_recurring_mapping'").get().n,2);assert.equal(f.calls.length,0);
});
test("anonymous/customer/foreign origin and invalid envelopes never open mapping database session",async t=>{
 const f=await fixture(t);
 assert.equal((await f.route.POST(f.request())).status,401);
 assert.equal((await f.asUser(()=>f.route.POST(f.request()))).status,403);
 assert.equal((await f.dispatch(f.request(undefined,{origin:"https://foreign.test"}))).status,403);
 for(const [body,headers,query,status] of [[null,{},"",400],[{action:["inspect"],subscriptionId:f.created.subscriptionId},{},"",400],[{action:"rpc"},{},"",400],[{action:"inspect",subscriptionId:f.created.subscriptionId,nativeId:1},{},"",400],
  [f.input,{},"?actor=owner",400],[f.input,{"content-type":"text/plain"},"",400],[f.input,{"content-encoding":"gzip"},"",400],[{x:"a".repeat(9000)},{},"",413]]){
  const response=await f.dispatch(f.request(body,headers,query));assert.equal(response.status,status);assert.equal(response.headers.get("cache-control"),"private, no-store");
 }
 assert.equal(f.state.sessions,0);
});
test("membership revoked at commit and forged native/account scope cannot provision",async t=>{
 const f=await fixture(t);
 const forged=structuredClone(f.input);forged.mapping.accountUserId="clerk:user_foreign";
 assert.equal((await f.dispatch(f.request(forged))).status,400);
 f.databaseControl.beforeBatch=()=>f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='route_owner'").run();
 assert.notEqual((await f.dispatch()).status,200);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='creator_recurring_mapping'").get().n,0);
});
test("mapping route sanitizes unexpected failures",async t=>{
 const f=await fixture(t);f.state.fail=true;
 const response=await f.dispatch();assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:"CREATOR_MAPPING_UNAVAILABLE"});
});
