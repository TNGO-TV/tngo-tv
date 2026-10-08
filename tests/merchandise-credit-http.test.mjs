import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
import {creditRuntimeFixture} from "./support/merchandise-credit-runtime-fixture.mjs";
async function fixture(t){
 const f=await creditRuntimeFixture(t),state={sessions:0,fail:false},deps={...f.deps,...await load("lib/server/odoo-bridge-body.ts")};
 const {createMerchandiseCreditHttp}=await load("lib/server/merchandise-credit-http.ts",{...deps,
  requireStudioOwner:async(request,options)=>{
   assert.equal(options.sameOrigin,true);const c=deps.getCustomerContext();
   if(!c?.user)return {response:Response.json({code:"ACCOUNT_REQUIRED"},{status:401})};
   if(c.user.accountUserId!==f.owner.accountUserId||!c.clerkSessionPresent||!c.canUseOwnerMembership)return {response:Response.json({code:"FORBIDDEN"},{status:403})};
   if(request.headers.get("origin")!==f.configuration.origin)return {response:Response.json({code:"ORIGIN_DENIED"},{status:403})};
   return {actor:c.user.email};
  },getD1:()=>({withSession:hint=>{assert.equal(hint,"first-primary");state.sessions++;if(state.fail)throw Error("private credential must not escape");return f.db;}})});
 const handler=createMerchandiseCreditHttp((db,origin,accountUserId)=>deps.createProtectedMerchandiseRefundRuntime({...f.options,db,accountUserId}));
 const input={action:"begin",accountUserId:f.account,refundOperationId:f.refund.operationId,expectedRefundVersion:f.refund.version,...f.creditInput};
 const request=(body=input,headers={},query="")=>new Request(f.configuration.origin+"/api/studio/merchandise-credits"+query,{method:"POST",headers:{origin:f.configuration.origin,"content-type":"application/json",...headers},body:JSON.stringify(body)});
 const dispatch=req=>f.asOwner(()=>handler(req??request()));
 return {...f,state,input,request,dispatch,handler,createMerchandiseCreditHttp};
}
test("owner HTTP requires explicit allocation and exact draft review before applying credit",async t=>{
 const f=await fixture(t),base={accountUserId:f.account};
 let response=await f.dispatch(f.request({...base,action:"preview",refundOperationId:f.refund.operationId,expectedRefundVersion:f.refund.version}));
 assert.equal(response.status,200);assert.equal((await response.json()).preview.refundAmountMinor,f.refundInput.amountMinor);
 response=await f.dispatch();assert.equal(response.status,200);let op=await response.json();
 const advance=()=>f.dispatch(f.request({...base,action:"advance",creditOperationId:op.creditOperationId,expectedVersion:op.version}));
 response=await advance();assert.equal(response.status,200);op=await response.json();assert.equal(op.phase,"draft_claimed");
 response=await advance();assert.equal(response.status,409);assert.deepEqual(await response.json(),{code:"CREDIT_DRAFT_REVIEW_REQUIRED"});assert.equal(f.creditControl.applies,0);
 response=await f.dispatch(f.request({...base,action:"reviewDraft",creditOperationId:op.creditOperationId,expectedVersion:op.version,...f.creditApproval(op)}));
 assert.equal(response.status,200);op=await response.json();
 response=await advance();assert.equal(response.status,200);op=await response.json();assert.equal(op.phase,"applied");assert.equal(f.creditControl.applications,1);
 response=await f.dispatch(f.request({...base,action:"get",creditOperationId:op.creditOperationId}));assert.deepEqual(await response.json(),op);
 assert.equal(response.headers.get("cache-control"),"private, no-store");assert.equal(response.headers.get("referrer-policy"),"no-referrer");assert.doesNotMatch(JSON.stringify(op),/sk_test_|_secret_|pi_journalfixture/);
 assert.equal(f.refundRow().phase,"provider_observed");
});
test("credit HTTP rejects unauthorized requests and native selectors before opening DB",async t=>{
 const f=await fixture(t);assert.equal((await f.handler(f.request())).status,401);assert.equal((await f.asUser(()=>f.handler(f.request()))).status,403);
 assert.equal((await f.dispatch(f.request(undefined,{origin:"https://foreign.test"}))).status,403);
 for(const [body,headers,query,status] of [[null,{},"",400],[{...f.input,creditId:901},{},"",400],[{...f.input,invoiceId:901},{},"",400],[{...f.input,expectedRefundVersion:0},{},"",400],[{action:"apply"},{},"",400],[f.input,{},"?native=1",400],[f.input,{"content-encoding":"gzip"},"",400],[f.input,{"content-type":"text/plain"},"",400],[{x:"a".repeat(9000)},{},"",413]])
  assert.equal((await f.dispatch(f.request(body,headers,query))).status,status);
 assert.equal(f.state.sessions,0);assert.equal(f.creditControl.claims,0);
});
test("default credit route, missing protected credit configuration and internal errors fail privately",async t=>{
 const f=await fixture(t),closed=f.createMerchandiseCreditHttp();
 let response=await f.asOwner(()=>closed(f.request()));assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:"NATIVE_CREDIT_NOT_CONFIGURED"});assert.equal(f.state.sessions,0);
 const configured=f.createMerchandiseCreditHttp(async()=>({origin:f.configuration.origin}));
 response=await f.asOwner(()=>configured(f.request()));assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:"NATIVE_CREDIT_NOT_CONFIGURED"});
 f.state.fail=true;response=await f.dispatch();assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:"CREDIT_UNAVAILABLE"});
 assert.equal(response.headers.get("cache-control"),"private, no-store");
});
test("foreign configured origin and unsupported method dispatch no credit operation",async t=>{
 const f=await fixture(t),handler=f.createMerchandiseCreditHttp(async()=>({...await f.makeCreditRuntime(),origin:"https://another.example.test"}));
 const response=await f.asOwner(()=>handler(f.request()));assert.equal(response.status,400);assert.deepEqual(await response.json(),{code:"CREDIT_ORIGIN_INVALID"});assert.equal(f.creditControl.prepares,0);
 const method=await f.handler(new Request(f.configuration.origin+"/api/studio/merchandise-credits"));assert.equal(method.status,405);assert.equal(method.headers.get("allow"),"POST");
});
