import test from "node:test";
import assert from "node:assert/strict";
import {merchandiseAccountMappingFixture} from "./support/merchandise-account-mapping-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await merchandiseAccountMappingFixture(t),deps={...f.deps,...await load("lib/server/odoo-bridge-body.ts")};
 const owner={accountUserId:"clerk:user_routeowner",email:"routeowner@fixture.test",provider:"clerk"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('route_owner','org_tngo',?,'owner','active')").run(owner.email);
 const state={sessions:0,fail:false};
 const route=await load("app/api/studio/merchandise-account-mappings/route.ts",{...deps,
  requireStudioOwner:async request=>{
   const context=deps.getCustomerContext();
   if(!context?.user)return {response:Response.json({code:"ACCOUNT_REQUIRED"},{status:401})};
   if(context.user.accountUserId!==owner.accountUserId||context.canUseOwnerMembership!==true)return {response:Response.json({code:"FORBIDDEN"},{status:403})};
   if(request.headers.get("origin")!=="https://tngo.tv")return {response:Response.json({code:"ORIGIN_DENIED"},{status:403})};
   return {actor:context.user.email};
  },getD1:()=>({withSession:hint=>{assert.equal(hint,"first-primary");state.sessions++;if(state.fail)throw Error("private database credential must not escape");return f.db;}})});
 const input={action:"provision",...f.input,requestId:"route-provision-001"};
 const request=(body=input,headers={},query="")=>new Request("https://tngo.tv/api/studio/merchandise-account-mappings"+query,{method:"POST",headers:{"content-type":"application/json",origin:"https://tngo.tv",...headers},body:JSON.stringify(body)});
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 const dispatch=(req=request())=>asOwner(()=>route.POST(req));
 return {...f,deps,route,owner,state,input,request,dispatch,asOwner};
}
test("actual owner mapping route provisions, inspects, replays and revokes paired receipts",async t=>{
 const f=await fixture(t),first=await f.dispatch();assert.equal(first.status,200);assert.equal(first.headers.get("cache-control"),"private, no-store");
 assert.deepEqual(await first.json(),{revision:1,status:"active",replayed:false});
 assert.equal((await(await f.dispatch()).json()).replayed,true);
 assert.equal((await f.dispatch(f.request({action:"inspect",accountUserId:f.account}))).status,200);
 const revoked=await f.dispatch(f.request({action:"revoke",accountUserId:f.account,expectedRevision:1,requestId:"route-revoke-0001",reason:"Withdraw native mapping authority"}));
 assert.equal(revoked.status,200);assert.equal((await revoked.json()).status,"revoked");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='merchandise_account_mapping'").get().n,2);assert.equal(f.control.prepareCalls,0);
});
test("anonymous/customer/foreign origin and invalid envelopes never open mapping database session",async t=>{
 const f=await fixture(t);
 assert.equal((await f.route.POST(f.request())).status,401);
 assert.equal((await f.asUser(()=>f.route.POST(f.request()))).status,403);
 assert.equal((await f.dispatch(f.request(undefined,{origin:"https://foreign.test"}))).status,403);
 for(const [body,headers,query,status] of [[null,{},"",400],[{action:["inspect"],accountUserId:f.account},{},"",400],[{action:"rpc"},{},"",400],[{action:"inspect",accountUserId:f.account,nativeId:1},{},"",400],
  [f.input,{},"?actor=owner",400],[f.input,{"content-type":"text/plain"},"",400],[f.input,{"content-encoding":"gzip"},"",400],[{x:"a".repeat(9000)},{},"",413]]){
  const response=await f.dispatch(f.request(body,headers,query));assert.equal(response.status,status);assert.equal(response.headers.get("cache-control"),"private, no-store");
 }
 assert.equal(f.state.sessions,0);
});
test("membership revoked at commit and forged native/account scope cannot provision",async t=>{
 const f=await fixture(t);
 const forged=structuredClone(f.input);forged.approvedAccount.binding.accountUserId="clerk:user_foreign";
 assert.notEqual((await f.dispatch(f.request(forged))).status,200);
 f.control.beforeBatch=()=>f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='route_owner'").run();
 assert.notEqual((await f.dispatch()).status,200);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='merchandise_account_mapping'").get().n,0);
});
test("mapping route sanitizes unexpected failures",async t=>{
 const f=await fixture(t);f.state.fail=true;
 const response=await f.dispatch();assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:"MERCHANDISE_MAPPING_UNAVAILABLE"});
});
