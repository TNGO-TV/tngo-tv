import assert from "node:assert/strict";
import test from "node:test";
import {advertisingBridgeFixture as fixture} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/support/advertising-bridge-fixture.mjs";
const ownerUrl="https://tngo.tv/api/studio/advertising-accounting";
const post=(body,headers={})=>new Request(ownerUrl,{method:"POST",headers:{origin:"https://tngo.tv","content-type":"application/json",...headers},body:JSON.stringify(body)});
const countRequests=f=>f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='advertising.accounting.requested'").get().n;
test("actual owner and sponsor routes reject signed-out or sponsor-as-owner identities without queue creation",async t=>{
 const f=await fixture(t);
 for(const identity of [null,f.sponsor,f.other,{...f.owner,accountUserId:f.other.accountUserId}]){
  const read=await f.as(identity,()=>f.http.ownerGet(new Request(ownerUrl)));
  const write=await f.as(identity,()=>f.http.ownerPost(post({action:"link",...f.input})));
  assert.ok([401,403].includes(read.status));assert.ok([401,403].includes(write.status));
 }
 const sponsor=await f.as(null,()=>f.http.sponsorGet(new Request("https://tngo.tv/api/account/advertising")));
 assert.equal(sponsor.status,401);assert.equal(countRequests(f),0);assert.equal(f.calls.length,0);
});
test("actual owner HTTP rejects browser-controlled bridge scope and cross-origin writes",async t=>{
 const f=await fixture(t);
 for(const extra of [{companyId:3},{websiteId:3},{url:"https://foreign.test"},{mapping:f.mapping},{providerProofRefs:{paymentIntentId:"pi_foreign"}},{nativeReader:{}}]){
  const response=await f.asOwner(()=>f.http.ownerPost(post({action:"link",...f.input,...extra})));
  assert.ok(response.status>=400);assert.equal(countRequests(f),0);
 }
 const foreign=await f.asOwner(()=>f.http.ownerPost(post({action:"link",...f.input},{origin:"https://foreign.test"})));
 assert.equal(foreign.status,403);assert.equal(f.calls.length,0);
});
test("actual queued owner route resumes same pending request after native outage without fake completion",async t=>{
 const f=await fixture(t),send=()=>f.asOwner(()=>f.http.ownerPost(post({action:"link",...f.input})));
 const first=await (await send()).json();assert.equal(first.status,"pending");f.control.unavailable=true;
 await assert.rejects(f.vps.run(first.requestId));
 const state=await (await f.asOwner(()=>f.http.ownerGet(new Request(ownerUrl)))).json();
 assert.equal(state.requests.records[0].status,"pending");assert.equal(state.records.length,0);
 const replay=await (await send()).json();assert.equal(replay.requestId,first.requestId);
 f.control.unavailable=false;await f.vps.run(first.requestId);
 const final=await (await f.asOwner(()=>f.http.ownerGet(new Request(ownerUrl)))).json();
 assert.equal(final.requests.records[0].status,"completed");assert.equal(final.records[0].paidMinor,12345);
 assert.equal(f.counts().observations,1);assert.equal(countRequests(f),1);
});
test("same-version creative substitution after actual queue cannot reach native reads",async t=>{
 const f=await fixture(t);
 const response=await f.asOwner(()=>f.http.ownerPost(post({action:"link",...f.input}))),job=await response.json();
 f.raw.prepare("UPDATE partner_messages SET headline=? WHERE id=?").run("Unreviewed substituted creative",f.input.messageId);
 await assert.rejects(f.vps.run(job.requestId));
 assert.equal(f.calls.length,0);assert.equal(f.counts().contracts,0);
});
test("missing publication release proof after queue rejects without provider or accounting effects",async t=>{
 const f=await fixture(t);
 const response=await f.asOwner(()=>f.http.ownerPost(post({action:"link",...f.input}))),job=await response.json();
 f.raw.prepare("DELETE FROM outbox_events WHERE id='advertising_initial_release'").run();
 await assert.rejects(f.vps.run(job.requestId));
 assert.equal(f.calls.length,0);assert.equal(f.counts().contracts,0);
});
test("owner revocation at queued actual HTTP mutation boundary leaves no paired request",async t=>{
 const f=await fixture(t);
 f.control.beforeBatch=()=>f.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE id='advertising_owner'").run();
 const response=await f.asOwner(()=>f.http.ownerPost(post({action:"link",...f.input})));
 assert.ok(response.status>=400);assert.equal(countRequests(f),0);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM outbox_events WHERE topic='tngo.odoo.advertising.request.inactive'").get().n,0);
});
test("missing completed observation receipt cannot be acknowledged or republish the creative",async t=>{
 const f=await fixture(t),job=await f.enqueue();await f.vps.run(job.requestId);
 const publicBefore=f.raw.prepare("SELECT id,payload_json FROM outbox_events WHERE topic NOT LIKE '%.inactive' ORDER BY id").all();
 const id=f.raw.prepare("SELECT id FROM advertising_accounting_observations").get().id;
 f.raw.prepare("DELETE FROM outbox_events WHERE id=?").run(id);
 await assert.rejects(f.bridge.handle(f.controls.observations[0]));
 assert.equal(f.counts().observations,1);
 assert.deepEqual(f.raw.prepare("SELECT id,payload_json FROM outbox_events WHERE topic NOT LIKE '%.inactive' ORDER BY id").all(),publicBefore);
});
