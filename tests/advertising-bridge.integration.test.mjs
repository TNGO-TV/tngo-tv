import assert from "node:assert/strict";
import test from "node:test";
import {advertisingFixture} from "./support/advertising-accounting-fixture.mjs";
import {load} from "./helpers/studios-fixture.mjs";
async function fixture(t){
 const f=await advertisingFixture(t),deps={...f.deps,retrieveStripeTestObject:()=>{throw Error("No live provider");}};
 for(const file of ["lib/server/booking-payment-proof.ts","lib/server/advertising-accounting-bridge.ts","lib/server/advertising-accounting-bridge-client.ts","lib/server/advertising-accounting-vps-bridge.ts"])
  Object.assign(deps,await load(file,deps));
 const controls={beforeProof:null,afterObserve:null,observations:[],requests:[],state:null},token="f".repeat(64);
 const bridge=deps.createAdvertisingBridgeService({db:f.db,stripeRead:async path=>{const hook=controls.beforeProof;controls.beforeProof=null;if(hook)await hook(path);assert.ok(f.stripe.has(path));return structuredClone(f.stripe.get(path));}});
 const queue=deps.createAdvertisingAccountingService({db:f.db,queueEnabled:true});
 const http=deps.createAdvertisingAccountingHttp({db:f.db,queueEnabled:true});
 const client=deps.createAdvertisingBridgeClient({origin:"https://tngo.tv",token,fetch:async(url,init)=>{
  assert.equal(url,"https://tngo.tv/api/internal/odoo/advertising-accounting");assert.equal(init.headers.authorization,"Bearer "+token);assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  assert.doesNotMatch(init.body,/fixture_odoo_key|MUST_NOT_LEAK/);
  const body=JSON.parse(init.body);controls.requests.push(body);if(body.operation==="observe")controls.observations.push(body);
  try{const result=await bridge.handle(body);if(body.operation==="observe"&&controls.afterObserve)await controls.afterObserve();return Response.json(result);}
  catch(e){if(e.code)return Response.json({code:e.code},{status:e.status??503});throw e;}
 }});
 let tail=Promise.resolve();
 const journal={transaction(fn){const task=tail.then(()=>fn({read:async()=>structuredClone(controls.state),write:async value=>{controls.state=structuredClone(value);}}));tail=task.catch(()=>{});return task;}};
 const vps=deps.createAdvertisingVpsBridge({origin:"https://tngo.tv",client,mappings:{get:async()=>f.control.mapping},journal,getApiKey:async()=>"fixture_odoo_key",nativeFetch:f.nativeFetch});
 const enqueue=()=>f.asOwner(()=>queue.link(f.owner,f.input));
 const state=()=>f.asOwner(()=>queue.ownerDashboard(f.owner));
 return {...f,deps,bridge,queue,http,client,vps,controls,enqueue,queueState:state,journal};
}
test("actual owner HTTP queues then VPS native reads/Worker proof commit exact accounting receipt",async t=>{
 const f=await fixture(t);
 const response=await f.asOwner(()=>f.http.ownerPost(new Request("https://tngo.tv/api/studio/advertising-accounting",{method:"POST",headers:{origin:"https://tngo.tv","content-type":"application/json"},body:JSON.stringify({action:"link",...f.input})})));
 assert.equal(response.status,200);const request=await response.json();assert.equal(request.status,"pending");
 assert.equal(f.counts().contracts,0);assert.equal((await f.queueState()).requests.records[0].status,"pending");
 await f.vps.run(request.requestId);
 const state=await f.queueState();assert.equal(state.records[0].paymentState,"paid");assert.equal(state.records[0].platformMinor,2222);
 assert.equal(state.requests.records[0].status,"completed");assert.equal(f.controls.state.pending,null);
 assert.equal((await f.as(f.other,()=>f.queue.sponsorDashboard(f.other))).records.length,0);
 assert.doesNotMatch(JSON.stringify(state),/fixture_odoo_key|MUST_NOT_LEAK|stripeCustomerId|cus_advertising/);
 assert.ok(f.calls.every(v=>["read","search_read"].includes(v.method)));
});
test("duplicate concurrent owner requests share pending job; completed unchanged reconciliation can run again",async t=>{
 const f=await fixture(t),requests=await Promise.all([f.enqueue(),f.enqueue()]);
 assert.equal(requests[0].requestId,requests[1].requestId);await f.vps.run(requests[0].requestId);
 const id=(await f.queueState()).records[0].contractId;
 const first=await f.asOwner(()=>f.queue.reconcile(f.owner,id));f.controls.state=null;await f.vps.run(first.requestId);
 const next=await f.asOwner(()=>f.queue.reconcile(f.owner,id));assert.notEqual(first.requestId,next.requestId);
 assert.equal(f.counts().observations,1);
});
test("refund/dispute/cleared/reopened states retain exact proof and 18 percent conservation",async t=>{
 const f=await fixture(t),job=await f.enqueue();await f.vps.run(job.requestId);
 const id=(await f.queueState()).records[0].contractId;
 for(const value of ["refund","dispute","clear","reopen"]){
  if(value==="refund")f.refund(123);else f.charge.disputed=value!=="clear";
  const request=await f.asOwner(()=>f.queue.reconcile(f.owner,id));f.controls.state=null;await f.vps.run(request.requestId);
 }
 const row=(await f.queueState()).records[0];assert.equal(row.refundedMinor,123);assert.equal(row.settlement,"held");
 assert.equal(row.platformMinor+row.participantMinor,12345-123);assert.equal(f.counts().observations,5);
 assert.ok(f.controls.observations.at(-1).providerProofRefs.refundIds.includes("re_fixture502"));
});
test("pending order requires no provider calls and no fake collected revenue",async t=>{
 const f=await fixture(t);f.native.get("payment.transaction:701").state="pending";f.native.get("account.move:501").payment_state="not_paid";f.native.get("account.move:501").amount_residual="123.45";
 const job=await f.enqueue();await f.vps.run(job.requestId);assert.equal((await f.queueState()).records[0].paidMinor,0);
 assert.equal(f.controls.requests.filter(v=>v.operation==="payment-proof").length,0);
});
test("lost observe acknowledgement retries durable envelope without native reread or a second ledger event",async t=>{
 const f=await fixture(t),job=await f.enqueue();f.controls.afterObserve=()=>{throw Error("synthetic lost response");};
 await assert.rejects(f.vps.run(job.requestId));assert.ok(f.controls.state.pending);const count=f.calls.length;
 f.controls.afterObserve=null;assert.equal((await f.vps.run(job.requestId)).replayed,true);assert.equal(f.calls.length,count);assert.equal(f.counts().observations,1);
});
for(const mutation of ["owner","review","sponsor"])test("current "+mutation+" revocation after queue blocks native read/commit",async t=>{
 const f=await fixture(t),job=await f.enqueue();
 if(mutation==="owner")f.raw.prepare("UPDATE organization_memberships SET role='brand_editor' WHERE id='advertising_owner'").run();
 if(mutation==="review")f.raw.prepare("UPDATE partner_messages SET version=2 WHERE id=?").run(f.input.messageId);
 if(mutation==="sponsor")f.raw.prepare("UPDATE channel_memberships SET status='suspended',suspended_at='2026-01-01',suspended_by='owner' WHERE id='advertising_member'").run();
 await assert.rejects(f.vps.run(job.requestId));assert.equal(f.calls.length,0);assert.equal(f.counts().contracts,0);
});
test("owner revocation during provider proof returns no proof and commits no accounting",async t=>{
 const f=await fixture(t),job=await f.enqueue();f.controls.beforeProof=()=>f.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE id='advertising_owner'").run();
 await assert.rejects(f.vps.run(job.requestId));assert.equal(f.counts().contracts,0);
});
test("review changes during native reads cannot complete first link",async t=>{
 const f=await fixture(t),job=await f.enqueue();f.control.onRead=()=>f.raw.prepare("UPDATE partner_messages SET version=2 WHERE id=?").run(f.input.messageId);
 await assert.rejects(f.vps.run(job.requestId));assert.equal(f.counts().contracts,0);
});
test("historical accounting reconciliation continues after creative withdrawal without publishing",async t=>{
 const f=await fixture(t),job=await f.enqueue();await f.vps.run(job.requestId);
 f.raw.prepare("UPDATE partner_messages SET status='paused',version=2 WHERE id=?").run(f.input.messageId);f.refund(100);
 const request=await f.asOwner(async()=>f.queue.reconcile(f.owner,(await f.queueState()).records[0].contractId));f.controls.state=null;await f.vps.run(request.requestId);
 assert.equal((await f.queueState()).records[0].refundedMinor,100);assert.equal(f.raw.prepare("SELECT status FROM partner_messages WHERE id=?").get(f.input.messageId).status,"paused");
});
test("immutable protected sponsor mapping cannot be replaced after proof or across pending journal retry",async t=>{
 const f=await fixture(t),job=await f.enqueue();f.controls.afterObserve=()=>{throw Error("lost");};await assert.rejects(f.vps.run(job.requestId));
 f.control.mapping={...f.mapping,revision:2};await assert.rejects(f.vps.run(job.requestId),/MAPPING_ALREADY_BOUND/);assert.equal(f.counts().observations,1);
});
test("forged RPC and account/native/provider fields are rejected before evidence reads",async t=>{
 const f=await fixture(t),job=await f.enqueue();
 for(const change of [{model:"sale.order"},{accountUserId:f.other.accountUserId},{url:"https://evil.test"},{operation:"create"}])
  await assert.rejects(f.bridge.handle({operation:"read",requestId:job.requestId,...change}));
 assert.equal(f.calls.length,0);
});
test("minimal proof excludes client secret and rejects foreign Stripe customer",async t=>{
 const f=await fixture(t),job=await f.enqueue(),source=await f.client.read(job.requestId);
 const body={operation:"payment-proof",requestId:job.requestId,requestSha256:source.requestSha256,mapping:f.mapping,providerProofRefs:{paymentIntentId:f.intent.id,refundIds:[]}};
 const proof=await f.bridge.handle(body);assert.deepEqual(Object.keys(proof).sort(),["charge","intent","refunds"]);assert.doesNotMatch(JSON.stringify(proof),/MUST_NOT_LEAK|client_secret/);
 f.intent.customer="cus_other";await assert.rejects(f.bridge.handle(body),/PROVIDER_PROOF_UNAVAILABLE/);
});
test("observe independently refreshes provider proof and rejects stale dispute claim",async t=>{
 const f=await fixture(t),job=await f.enqueue();f.controls.afterObserve=()=>{throw Error("lost");};await assert.rejects(f.vps.run(job.requestId));
 const first=f.controls.state.pending;
 // Start a different reconciliation request, retaining a synthetic old native observation.
 f.controls.afterObserve=null;await f.vps.run(job.requestId);const id=(await f.queueState()).records[0].contractId;
 const next=await f.asOwner(()=>f.queue.reconcile(f.owner,id)),snapshot=await f.client.read(next.requestId);
 f.charge.disputed=true;
 // Change only source hash to prevent an already-committed historical acknowledgement path.
 await assert.rejects(f.bridge.handle({...first,requestId:next.requestId,requestSha256:snapshot.requestSha256,observation:{...first.observation,sourceSha256:"b".repeat(64)}}),/PROVIDER_PROOF_MISMATCH/);
 assert.equal(f.counts().observations,1);
});
for(const field of ["amount","payment_intent","charge","status","currency"])test("individual native refund requires exact Stripe "+field,async t=>{
 const f=await fixture(t);f.refund(100);const value=f.stripe.get("/v1/refunds/re_fixture502");value[field]=field==="amount"?101:"foreign";
 const job=await f.enqueue();await assert.rejects(f.vps.run(job.requestId));assert.equal(f.counts().contracts,0);
});
test("duplicate native refund provider identity rejects before saved accounting",async t=>{
 const f=await fixture(t);f.refund(100);f.refund(100,503);f.native.get("payment.transaction:803").provider_reference="re_fixture502";
 await assert.rejects(f.link(),/NATIVE_REFUND_UNVERIFIED/);assert.equal(f.counts().contracts,0);
});
for(const skipAt of [0,1])test("partial request receipt rolls back, skipped batch index "+skipAt,async t=>{
 const f=await fixture(t);f.control.skipAt=skipAt;await assert.rejects(f.enqueue());
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='advertising.accounting.requested'").get().n,0);
});
test("unconfigured public composition stays unavailable and never claims queued success",async t=>{
 const f=await fixture(t),service=f.deps.createAdvertisingAccountingService({db:f.db});
 await assert.rejects(f.asOwner(()=>service.link(f.owner,f.input)),/NATIVE_READER_UNAVAILABLE/);
 assert.equal((await f.asOwner(()=>service.ownerDashboard(f.owner))).canReconcile,false);
});


test("new reconciliation cannot mistake the previous accepted snapshot for a fresh provider observation",async t=>{
 const f=await fixture(t),job=await f.enqueue();await f.vps.run(job.requestId);
 const old=f.controls.observations[0],id=(await f.queueState()).records[0].contractId;
 const next=await f.asOwner(()=>f.queue.reconcile(f.owner,id)),snapshot=await f.client.read(next.requestId);f.charge.disputed=true;
 await assert.rejects(f.bridge.handle({...old,requestId:next.requestId,requestSha256:snapshot.requestSha256}),/PROVIDER_PROOF_MISMATCH/);
 assert.equal((await f.queueState()).requests.records.find(v=>v.requestId===next.requestId).status,"pending");assert.equal(f.counts().observations,1);
});
test("old completed job acknowledgement never rolls a newer dispute state back",async t=>{
 const f=await fixture(t),job=await f.enqueue();await f.vps.run(job.requestId);const old=f.controls.observations[0];
 const id=(await f.queueState()).records[0].contractId;f.charge.disputed=true;
 const next=await f.asOwner(()=>f.queue.reconcile(f.owner,id));f.controls.state=null;await f.vps.run(next.requestId);
 const replay=await f.bridge.handle(old);assert.equal(replay.replayed,true);
 assert.equal((await f.queueState()).records[0].settlement,"held");assert.equal(f.counts().observations,2);
});
for(const kind of ["owner","source"])test("queue SQL guards reject "+kind+" changes before commit",async t=>{
 const f=await fixture(t);f.control.beforeBatch=()=>{
  if(kind==="owner")f.raw.prepare("UPDATE organization_memberships SET role='brand_editor' WHERE id='advertising_owner'").run();
  else f.raw.prepare("UPDATE partner_messages SET version=2 WHERE id=?").run(f.input.messageId);
 };
 await assert.rejects(f.enqueue());assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='advertising.accounting.requested'").get().n,0);
});
test("lost request acknowledgement recovers exactly one paired pending request",async t=>{
 const f=await fixture(t);f.control.commitThenThrow=true;const a=await f.enqueue(),b=await f.enqueue();
 assert.equal(a.requestId,b.requestId);assert.equal(a.replayed,true);assert.equal((await f.queueState()).requests.records.length,1);
});
for(const skipAt of [0,1])test("partial first-use mapping receipt rolls back and never authorizes provider proof "+skipAt,async t=>{
 const f=await fixture(t),job=await f.enqueue();f.control.skipAt=skipAt;
 await assert.rejects(f.vps.run(job.requestId));assert.equal(f.counts().contracts,0);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='advertising.mapping.bound'").get().n,0);
});
test("missing original request receipt rejects before native reads",async t=>{
 const f=await fixture(t),job=await f.enqueue();f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(job.requestId);
 await assert.rejects(f.vps.run(job.requestId));assert.equal(f.calls.length,0);
});
test("invalid and oversized closed client responses fail without response-body passthrough",async t=>{
 const f=await fixture(t),id="ad_request_"+"a".repeat(64);
 for(const response of [()=>new Response("PRIVATE_PROVIDER_BODY",{status:503}),()=>Response.json({secret:"PRIVATE_PROVIDER_BODY"}),()=>new Response("x".repeat(32769),{headers:{"content-type":"application/json"}})]){
  const client=f.deps.createAdvertisingBridgeClient({origin:"https://tngo.tv",token:"a".repeat(64),fetch:async()=>response()});
  await assert.rejects(client.read(id),e=>{assert.doesNotMatch(e.message,/PRIVATE_PROVIDER_BODY/);return true;});
 }
});
test("corrupt journal fails closed instead of discarding unconfirmed work",async t=>{
 const f=await fixture(t),job=await f.enqueue();f.controls.state={schemaVersion:1,origin:"https://tngo.tv",requestId:job.requestId,pending:false};
 await assert.rejects(f.vps.run(job.requestId));assert.equal(f.calls.length,0);assert.equal(f.controls.state.pending,false);
});
test("duplicate refund IDs and expired uncommitted observation cannot become accounting evidence",async t=>{
 const f=await fixture(t),job=await f.enqueue(),snapshot=await f.client.read(job.requestId);
 const native=await f.reader.get(f.source,101),body={operation:"observe",requestId:job.requestId,requestSha256:snapshot.requestSha256,...native,providerProofRefs:{paymentIntentId:f.intent.id,refundIds:[]}};
 await assert.rejects(f.bridge.handle({...body,providerProofRefs:{paymentIntentId:f.intent.id,refundIds:["re_same","re_same"]}}));
 await assert.rejects(f.bridge.handle({...body,observation:{...body.observation,sourceUpdatedAt:new Date(Date.now()-1000000).toISOString(),observedAt:new Date(Date.now()-1000000).toISOString()}}),/OBSERVATION_EXPIRED/);
 assert.equal(f.counts().contracts,0);
});
test("native payment reference must match independent Stripe intent description",async t=>{
 const f=await fixture(t);f.intent.description="another transaction";
 await assert.rejects(f.link(),/STRIPE_PAYMENT_UNVERIFIED/);assert.equal(f.counts().contracts,0);
});
