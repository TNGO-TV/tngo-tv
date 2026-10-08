import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {refundRuntimeFixture} from "./support/merchandise-refund-runtime-fixture.mjs";
async function fixture(t){
 const f=await refundRuntimeFixture(t),state={sessions:0,fail:false},deps={...f.deps,...await load("lib/server/odoo-bridge-body.ts")};
 const {createMerchandiseRefundHttp}=await load("lib/server/merchandise-refund-http.ts",{...deps,
  requireStudioOwner:async(request,options)=>{assert.equal(options.sameOrigin,true);const c=deps.getCustomerContext();
   if(!c?.user)return {response:Response.json({code:"ACCOUNT_REQUIRED"},{status:401})};
   if(c.user.accountUserId!==f.owner.accountUserId||!c.clerkSessionPresent||!c.canUseOwnerMembership)return {response:Response.json({code:"FORBIDDEN"},{status:403})};
   if(request.headers.get("origin")!==f.configuration.origin)return {response:Response.json({code:"ORIGIN_DENIED"},{status:403})};return {actor:c.user.email};
  },getD1:()=>({withSession:hint=>{assert.equal(hint,"first-primary");state.sessions++;if(state.fail)throw Error("private credential must never escape");return f.db;}})});
 const handler=createMerchandiseRefundHttp((db,origin,accountUserId)=>deps.createProtectedMerchandiseRefundRuntime({...f.options,db,accountUserId}));
 const input={action:"begin",accountUserId:f.account,...f.refundInput};
 const request=(body=input,headers={},query="")=>new Request(f.configuration.origin+"/api/studio/merchandise-refunds"+query,{method:"POST",headers:{origin:f.configuration.origin,"content-type":"application/json",...headers},body:JSON.stringify(body)});
 const dispatch=req=>f.asOwner(()=>handler(req??request()));
 return {...f,state,input,request,dispatch,handler,createMerchandiseRefundHttp};
}
test("owner HTTP route retains one reviewed refund and advances claim/process through fixed transports",async t=>{
 const f=await fixture(t);let response=await f.dispatch();assert.equal(response.status,200);let op=await response.json();assert.equal(op.phase,"reviewed");
 for(let i=0;i<2;i++){response=await f.dispatch(f.request({action:"advance",accountUserId:f.account,operationId:op.operationId,expectedVersion:op.version}));assert.equal(response.status,200);op=await response.json();}
 assert.equal(op.phase,"provider_observed");assert.equal(f.runtimeControl.children,1);assert.equal(f.runtimeControl.refunds,1);
 const get=await f.dispatch(f.request({action:"get",accountUserId:f.account,operationId:op.operationId}));assert.deepEqual(await get.json(),op);
 assert.equal(get.headers.get("cache-control"),"private, no-store");assert.equal(get.headers.get("referrer-policy"),"no-referrer");
 assert.doesNotMatch(JSON.stringify(op),/sk_test_|_secret_|refundTransactionId|paymentIntentId|refundId|invoiceId/);
});
test("anonymous/customer/foreign-origin and invalid envelopes never acquire refund DB session",async t=>{
 const f=await fixture(t);assert.equal((await f.handler(f.request())).status,401);assert.equal((await f.asUser(()=>f.handler(f.request()))).status,403);
 assert.equal((await f.dispatch(f.request(undefined,{origin:"https://foreign.test"}))).status,403);
 for(const [body,headers,query,status] of [[null,{},"",400],[{...f.input,invoiceId:901},{},"",400],[{...f.input,providerId:77},{},"",400],[{action:"apply"},{},"",400],[f.input,{},"?native=1",400],[f.input,{"content-encoding":"gzip"},"",400],[f.input,{"content-type":"text/plain"},"",400],[{x:"a".repeat(9000)},{},"",413]])assert.equal((await f.dispatch(f.request(body,headers,query))).status,status);
 assert.equal(f.state.sessions,0);assert.equal(f.runtimeControl.keys,0);
});
test("unconfigured refund route and unexpected failures are private and sanitized",async t=>{
 const f=await fixture(t),closed=f.createMerchandiseRefundHttp();let response=await f.asOwner(()=>closed(f.request()));
 assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:"NATIVE_REFUND_NOT_CONFIGURED"});assert.equal(f.state.sessions,0);
 f.state.fail=true;response=await f.dispatch();assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:"REFUND_UNAVAILABLE"});
 assert.equal(response.headers.get("cache-control"),"private, no-store");
});
test("foreign configured app origin is rejected before refund source or effect",async t=>{
 const f=await fixture(t),handler=f.createMerchandiseRefundHttp(async()=>{const runtime=await f.makeRuntime();return {...runtime,origin:"https://another.example.test"};});
 const response=await f.asOwner(()=>handler(f.request()));assert.equal(response.status,400);assert.deepEqual(await response.json(),{code:"REFUND_ORIGIN_INVALID"});assert.equal(f.runtimeControl.keys,0);assert.equal(f.refundRow(),undefined);
 const method=await f.handler(new Request(f.configuration.origin+"/api/studio/merchandise-refunds"));assert.equal(method.status,405);assert.equal(method.headers.get("allow"),"POST");
});
