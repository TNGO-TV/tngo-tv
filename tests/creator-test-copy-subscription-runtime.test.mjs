import test from "node:test";
import assert from "node:assert/strict";
import {creatorTestCopyRuntimeFixture} from "./support/creator-test-copy-runtime-fixture.mjs";
test("isolated QA copy runtime observes approved monthly mapping through closed JSON2 and paired receipts",async t=>{
 const f=await creatorTestCopyRuntimeFixture(t);assert.deepEqual(Object.keys(f.runtime).sort(),["observeAccount","observeOwner"]);
 assert.deepEqual(await f.observe(),{status:"observed",replayed:false,disposition:"draft_only"});assert.equal(f.requests.length,16);assert.equal(f.count(),1);
 assert.equal((await f.asOwner(()=>f.runtime.observeOwner(f.created.subscriptionId,1))).replayed,true);assert.equal(f.count(),1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_entitlements").get().n,0);
 const receipts=JSON.stringify(f.raw.prepare("SELECT payload_json FROM audit_events WHERE action='creator.native_subscription.observed'").all());assert.doesNotMatch(receipts,/synthetic_recurring_runtime_key|authorization|accessGranted/);
});
test("missing Clerk session, foreign account, stale revision and owner privilege fail before credentials",async t=>{
 const f=await creatorTestCopyRuntimeFixture(t);
 await assert.rejects(f.runtime.observeAccount(f.created.subscriptionId,1));
 await assert.rejects(f.deps.withCustomerContext({user:f.user,clerkSessionPresent:false},()=>f.runtime.observeAccount(f.created.subscriptionId,1)));
 await assert.rejects(f.deps.withCustomerContext({user:{...f.user,accountUserId:"clerk:user_foreign"},clerkSessionPresent:true},()=>f.runtime.observeAccount(f.created.subscriptionId,1)));
 await assert.rejects(f.asUser(()=>f.runtime.observeOwner(f.created.subscriptionId,1)));await assert.rejects(f.asUser(()=>f.runtime.observeAccount(f.created.subscriptionId,2)));
 assert.equal(f.runtimeControl.credentials,0);assert.equal(f.requests.length,0);
});
test("captured runtime configuration cannot be replaced after construction or expanded with native actions",async t=>{
 const f=await creatorTestCopyRuntimeFixture(t);f.options.getApiKey=async()=>assert.fail("replaced credential provider");f.options.fetch=async()=>assert.fail("replaced destination");assert.equal((await f.observe()).status,"observed");
 for(const extra of [{origin:"https://foreign.example.test"},{read:()=>{}},{model:"sale.order"},{method:"create"},{timeoutMs:0}])assert.throws(()=>f.deps.createCreatorTestCopyRuntime({...f.options,...extra}));
});
test("session or owner authority lost during credential lookup prevents native request",async t=>{
 for(const owner of [false,true]){
  const f=await creatorTestCopyRuntimeFixture(t),context={user:owner?f.owner:f.user,clerkSessionPresent:true,canUseOwnerMembership:owner};
  f.runtimeControl.onCredential=()=>{context.clerkSessionPresent=false;};
  await assert.rejects(f.deps.withCustomerContext(context,()=>owner?f.runtime.observeOwner(f.created.subscriptionId,1):f.runtime.observeAccount(f.created.subscriptionId,1)));
  assert.equal(f.requests.length,0);assert.equal(f.count(),0);
 }
});
test("authority revoked during native response cannot persist observation",async t=>{
 const f=await creatorTestCopyRuntimeFixture(t),context={user:f.user,clerkSessionPresent:true};f.runtimeControl.onFetch=()=>{context.clerkSessionPresent=false;};
 await assert.rejects(f.deps.withCustomerContext(context,()=>f.runtime.observeAccount(f.created.subscriptionId,1)));assert.equal(f.requests.length,1);assert.equal(f.count(),0);
});
test("mapping revocation or owner removal during fixed native reads prevents observation",async t=>{
 for(const kind of ["mapping","owner"]){
  const f=await creatorTestCopyRuntimeFixture(t);let changed=false;
  f.runtimeControl.onFetch=async()=>{if(changed)return;changed=true;if(kind==="mapping")await f.asOwner(()=>f.mappings.revoke({subscriptionId:f.created.subscriptionId,expectedRevision:1,requestId:"runtime-revoke-001",reason:"Withdraw synthetic mapping during observation"}));else f.raw.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='runtime_owner'").run();};
  await assert.rejects(f.asOwner(()=>f.runtime.observeOwner(f.created.subscriptionId,1)));assert.equal(f.count(),0);
 }
});
for(const kind of ["missing-plan","missing-field","company3","wrong-price","automatic-token","changed-second-read"])test("unsupported or changed native recurring contract fails closed: "+kind,async t=>{
 const f=await creatorTestCopyRuntimeFixture(t);let reads=0;
 if(kind==="missing-plan")f.runtimeControl.response=model=>model==="sale.subscription.plan"?Response.json({error:"sale_subscription unavailable"},{status:404}):Response.json([f.rows[model]]);
 if(kind==="missing-field")delete f.rows["sale.order.line"].subscription_plan_id;
 if(kind==="company3")f.rows["sale.order"].company_id=3;
 if(kind==="wrong-price")f.rows["sale.order"].amount_total=99;
 if(kind==="automatic-token")f.rows["sale.order"].payment_token_id=801;
 if(kind==="changed-second-read")f.runtimeControl.onFetch=model=>{if(model==="sale.order"&&++reads===2)f.rows[model].subscription_state="3_progress";};
 await assert.rejects(f.observe());assert.equal(f.count(),0);
});
test("transport errors, redirects, malformed and oversized responses are sanitized and never committed",async t=>{
 for(const kind of ["network","redirect","auth","html","oversize","invalid-json"]){
  const f=await creatorTestCopyRuntimeFixture(t);f.runtimeControl.response=()=>{
   if(kind==="network")throw Error("synthetic_recurring_runtime_key private native body");
   if(kind==="redirect"){const response=Response.json([]);Object.defineProperty(response,"url",{value:"https://foreign.example.test"});return response;}
   if(kind==="auth")return Response.json({message:"private native body"},{status:403});
   if(kind==="html")return new Response("private native body",{headers:{"content-type":"text/html"}});
   if(kind==="oversize")return new Response("x".repeat(32769),{headers:{"content-type":"application/json"}});
   return new Response("private native body",{headers:{"content-type":"application/json"}});
  };
  await assert.rejects(f.observe(),error=>{assert.doesNotMatch(String(error),/synthetic_recurring_runtime_key|private native body/);return true;});assert.equal(f.count(),0);
 }
});
test("lost observation commit acknowledgment recovers paired evidence through runtime",async t=>{
 const f=await creatorTestCopyRuntimeFixture(t);f.databaseControl.failAfterCommit=true;assert.equal((await f.observe()).replayed,true);assert.equal(f.count(),1);assert.equal((await f.observe()).replayed,true);
});

test("stalled native response body observes the bounded timeout without saving evidence",async t=>{
 const f=await creatorTestCopyRuntimeFixture(t);let cancelled=false;
 f.runtimeControl.response=()=>new Response(new ReadableStream({cancel(){cancelled=true;}}),{headers:{"content-type":"application/json"}});
 const runtime=f.deps.createCreatorTestCopyRuntime({...f.options,timeoutMs:100});
 await assert.rejects(f.asUser(()=>runtime.observeAccount(f.created.subscriptionId,1)),{code:"CREATOR_RECURRING_TIMEOUT"});assert.equal(cancelled,true);assert.equal(f.count(),0);
});

function websiteRead(f){return {model:"website",method:"read",args:{ids:[1],fields:[...f.deps.CREATOR_TEST_COPY_RECURRING_FIELDS.website],context:{allowed_company_ids:[1],website_id:1,active_test:false}}};}
test("QA transport rejects expanded destinations, native operations and scope before credentials",async t=>{
 const f=await creatorTestCopyRuntimeFixture(t),factory=f.deps.createCreatorTestCopySubscriptionTransport;
 for(const extra of [{origin:"https://tngo-tv.odoo.com"},{url:"https://foreign.example.test"},{fetch:42},{timeoutMs:99}])assert.throws(()=>factory({getApiKey:f.options.getApiKey,...extra}));
 const transport=factory({getApiKey:f.options.getApiKey,fetch:f.options.fetch});
 for(const change of [v=>v.method="create",v=>v.model="res.users",v=>v.args.ids=[2],v=>v.args.context.allowed_company_ids=[3],v=>v.args.context.website_id=2,v=>v.args.fields.push("name"),v=>v.args.ids.push(2),v=>v.origin="https://tngo-tv.odoo.com"]){const value=websiteRead(f);change(value);await assert.rejects(transport.read(value),{code:"CREATOR_RECURRING_OPERATION_NOT_ALLOWED"});}
 assert.equal(f.runtimeControl.credentials,0);assert.equal(f.requests.length,0);
});
test("QA transport captures dependencies and request before asynchronous credential lookup",async t=>{
 const f=await creatorTestCopyRuntimeFixture(t),input=websiteRead(f),options={getApiKey:f.options.getApiKey,fetch:f.options.fetch};
 const transport=f.deps.createCreatorTestCopySubscriptionTransport(options);
 options.getApiKey=async()=>assert.fail("mutated credential callback");options.fetch=async()=>assert.fail("mutated fetch");
 f.runtimeControl.onCredential=()=>{input.model="res.users";input.method="write";input.args.ids=[999];input.args.context.website_id=2;input.args.fields=["password"];};
 assert.deepEqual(await transport.read(input),[{id:1,company_id:1}]);assert.equal(f.requests.length,1);assert.equal(f.requests[0].url,"https://tngo-tv-test-12102026.odoo.com/json/2/website/read");assert.equal(f.count(),0);
});
test("QA transport rejects a response attributed to production",async t=>{
 const f=await creatorTestCopyRuntimeFixture(t);f.runtimeControl.response=()=>{const response=Response.json([]);Object.defineProperty(response,"url",{value:"https://tngo-tv.odoo.com/json/2/sale.order/read"});return response;};
 await assert.rejects(f.observe(),{code:"CREATOR_RECURRING_REDIRECT_REJECTED"});assert.equal(f.count(),0);
});
