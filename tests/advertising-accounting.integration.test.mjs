import assert from "node:assert/strict";
import test from "node:test";
import {advertisingFixture} from "./support/advertising-accounting-fixture.mjs";
test("review-bound native advertising link retains one contract and 18% gross allocation on replay",async t=>{
 const f=await advertisingFixture(t),a=await f.link(),b=await f.link();
 assert.equal(b.replayed,true);assert.equal(a.contractId,b.contractId);
 assert.deepEqual(f.counts(),{contracts:1,observations:1,audits:2,outbox:2});
 const state=(await f.state()).records[0];
 assert.equal(state.grossMinor,12345);assert.equal(state.platformMinor,2222);assert.equal(state.participantMinor,10123);assert.equal(state.paymentState,"paid");
 assert.equal(state.settlement,"unreleased");assert.equal(state.currentReviewedRevision,true);
 const records=JSON.stringify(f.raw.prepare("SELECT payload_json FROM audit_events WHERE entity_type='advertising_contract'").all());
 assert.doesNotMatch(records,/MUST_NOT_LEAK|fixture_odoo_key|cus_advertising/);
 assert.equal(f.raw.prepare("SELECT version FROM partner_messages WHERE id=?").get(f.input.messageId).version,1);
});
test("refund partition conserves allocation, disputes hold, and historical withdrawal never republishes",async t=>{
 const f=await advertisingFixture(t),first=await f.link();
 f.refund(1);await f.reconcile(first.contractId);f.refund(2,503);await f.reconcile(first.contractId);
 let row=(await f.state()).records[0],expected=f.deps.allocateGrossRevenue("advertising",12345,3);
 assert.equal(row.platformMinor,expected.platformMinor);assert.equal(row.participantMinor,expected.participantMinor);
 f.charge.disputed=true;await f.reconcile(first.contractId);assert.equal((await f.state()).records[0].settlement,"held");
 f.raw.prepare("UPDATE partner_messages SET status='paused',version=2 WHERE id=?").run(f.input.messageId);
 f.charge.disputed=false;f.refund(12342,504);await f.reconcile(first.contractId);
 row=(await f.state()).records[0];assert.equal(row.paymentState,"refunded");assert.equal(row.platformMinor,0);assert.equal(row.currentReviewedRevision,false);
 assert.equal(f.raw.prepare("SELECT status FROM partner_messages WHERE id=?").get(f.input.messageId).status,"paused");
 assert.throws(()=>f.raw.prepare("UPDATE advertising_accounting_observations SET refunded_minor=0").run(),/immutable/);
});
test("missing review, changed review content and browser money/scope injection fail before linkage",async t=>{
 const f=await advertisingFixture(t);
 for(const change of [{grossMinor:1},{companyId:2},{currency:"ZAR"},{contentSha256:"a".repeat(64)},{messageVersion:2},{sponsorAccountUserId:f.other.accountUserId}]){
  await assert.rejects(f.asOwner(()=>f.service.link(f.owner,{...f.input,...change})));
 }
 const unreviewed=await advertisingFixture(t,{reviewed:false});
 await assert.rejects(unreviewed.link(),/REVIEW_REQUIRED/);assert.equal(f.counts().contracts,0);
});
for(const mutation of ["owner","sponsor","review"])test("link commit rechecks "+mutation+" authority/source",async t=>{
 const f=await advertisingFixture(t);
 f.control.beforeBatch=()=>{
  if(mutation==="owner")f.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE id='advertising_owner'").run();
  if(mutation==="sponsor")f.raw.prepare("UPDATE channel_memberships SET status='suspended',suspended_at='2026-01-01',suspended_by='owner' WHERE id='advertising_member'").run();
  if(mutation==="review")f.raw.prepare("UPDATE partner_messages SET version=2 WHERE id=?").run(f.input.messageId);
 };
 await assert.rejects(f.link());assert.deepEqual(f.counts(),{contracts:0,observations:0,audits:0,outbox:0});
});
for(const skipAt of [1,2])test("missing link audit/outbox rolls back all state, skipped index "+skipAt,async t=>{
 const f=await advertisingFixture(t);f.control.skipAt=skipAt;await assert.rejects(f.link());assert.equal(f.counts().contracts,0);
});
test("lost committed link acknowledgement recovers exactly once",async t=>{
 const f=await advertisingFixture(t);f.control.commitThenThrow=true;await f.link();await f.link();
 assert.deepEqual(f.counts(),{contracts:1,observations:1,audits:2,outbox:2});
});
test("account view exact subject isolation and HTTP owner/origin/body boundaries",async t=>{
 const f=await advertisingFixture(t);await f.link();
 assert.equal((await f.as(f.sponsor,()=>f.service.sponsorDashboard(f.sponsor))).records.length,1);
 assert.equal((await f.as(f.other,()=>f.service.sponsorDashboard(f.other))).records.length,0);
 const request=(body,origin="https://tngo.tv")=>new Request("https://tngo.tv/api/studio/advertising-accounting",{method:body?"POST":"GET",headers:{origin,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await f.as(f.other,()=>f.http.ownerGet(request()))).status,403);
 assert.equal((await f.as(null,()=>f.http.sponsorGet(request()))).status,401);
 assert.equal((await f.asOwner(()=>f.http.ownerPost(request({action:"link",...f.input},"https://evil.test")))).status,403);
 assert.equal((await f.asOwner(()=>f.http.ownerPost(request({action:"reconcile",contractId:"missing",providerFlag:true})))).status,400);
 const response=await f.as(f.sponsor,()=>f.http.sponsorGet(request()));assert.equal(response.headers.get("cache-control"),"private, no-store");
 assert.doesNotMatch(await response.text(),/cus_advertising|partnerId|mapping_json|@advertising/);
});
for(const [key,field,value]of [
 ["sale.order:101","company_id",[2,"Other"]],["sale.order:101","website_id",[2,"Other"]],["sale.order:101","partner_id",[402,"Other"]],
 ["sale.order:101","client_order_ref","wrong"],["sale.order.line:201","product_id",[302,"Other"]],["account.move:501","amount_total",999],
 ["account.move.line:601","sale_line_ids",[202]],["payment.provider:801","active",false],["res.currency:2","decimal_places",3],
 ["payment.transaction:701","sale_order_ids",[101,102]],["payment.transaction:701","provider_reference","pi_other"],
])test("native scope rejects "+key+"."+field,async t=>{
 const f=await advertisingFixture(t);f.native.get(key)[field]=value;await assert.rejects(f.link());assert.equal(f.counts().contracts,0);
});
test("unproved Stripe dispute/payment/refund evidence cannot be treated as paid",async t=>{
 const f=await advertisingFixture(t);f.charge.disputed=undefined;await assert.rejects(f.link(),/STRIPE_PAYMENT_UNVERIFIED/);
 f.charge.disputed=false;f.charge.amount_refunded=1;await assert.rejects(f.link(),/REFUND_RECONCILIATION/);
 f.charge.amount_refunded=0;f.intent.livemode=true;await assert.rejects(f.link(),/STRIPE_PAYMENT_UNVERIFIED/);
});
test("native changes during sequential reads and oversized refund searches fail closed",async t=>{
 const f=await advertisingFixture(t);let reads=0;
 f.control.onRead=r=>{if(r.model==="sale.order"&&++reads===2)f.native.get("sale.order:101").amount_total=999;};
 await assert.rejects(f.link(),/NATIVE_SOURCE_CHANGED/);f.control.onRead=null;f.native.get("sale.order:101").amount_total="123.45";
 for(let i=0;i<101;i++)f.native.set("payment.transaction:"+(1000+i),{...f.native.get("payment.transaction:701"),id:1000+i,source_transaction_id:[701,"Payment"],operation:"refund",amount:0});
 await assert.rejects(f.link(),/NATIVE_SET_UNVERIFIED/);
});
test("paid/refund evidence never regresses and immutable contracts cannot be reassigned",async t=>{
 const f=await advertisingFixture(t),linked=await f.link();f.refund(100);await f.reconcile(linked.contractId);
 f.native.delete("account.move:502");f.native.delete("payment.transaction:802");f.charge.amount_refunded=0;
 await assert.rejects(f.reconcile(linked.contractId),/STALE_OBSERVATION/);
 assert.throws(()=>f.raw.prepare("UPDATE advertising_accounting_contracts SET sponsor_account_user_id=?").run(f.other.accountUserId),/immutable/);
 assert.throws(()=>f.raw.prepare("DELETE FROM advertising_accounting_contracts").run(),/retained/);
});

test("concurrent identical links and observation retries retain one receipt each",async t=>{
 const f=await advertisingFixture(t),results=await Promise.all([f.link(),f.link()]);
 assert.equal(results[0].contractId,results[1].contractId);assert.deepEqual(f.counts(),{contracts:1,observations:1,audits:2,outbox:2});
 f.charge.disputed=true;f.control.commitThenThrow=true;
 await f.reconcile(results[0].contractId);await f.reconcile(results[0].contractId);
 assert.deepEqual(f.counts(),{contracts:1,observations:2,audits:3,outbox:3});
});
for(const skipAt of [1,2])test("missing observation receipt rolls back financial state at "+skipAt,async t=>{
 const f=await advertisingFixture(t),linked=await f.link(),before=f.counts();
 f.charge.disputed=true;f.control.skipAt=skipAt;await assert.rejects(f.reconcile(linked.contractId));assert.deepEqual(f.counts(),before);
});
test("reconciliation current-owner revocation commits neither observation nor events",async t=>{
 const f=await advertisingFixture(t),linked=await f.link(),before=f.counts();f.charge.disputed=true;
 f.control.beforeBatch=()=>f.raw.prepare("UPDATE organization_memberships SET role='brand_editor' WHERE id='advertising_owner'").run();
 await assert.rejects(f.reconcile(linked.contractId),/OWNER_REQUIRED/);assert.deepEqual(f.counts(),before);
});
test("native ZAR transaction accounting is explicit and changes no company fiscal configuration",async t=>{
 const f=await advertisingFixture(t);f.mapping.currency="ZAR";f.native.get("res.currency:2").name="ZAR";f.intent.currency="zar";f.charge.currency="zar";
 await f.link();const state=(await f.state()).records[0];assert.equal(state.currency,"ZAR");assert.equal(state.platformMinor,2222);
 assert.equal(JSON.parse(f.raw.prepare("SELECT allocation_json FROM advertising_accounting_observations").get().allocation_json).currency,"ZAR");
 assert.ok(f.calls.every(call=>["read","search_read"].includes(call.method)));
});
test("pending native payment produces pending accounting and no collected revenue",async t=>{
 const f=await advertisingFixture(t);f.native.get("payment.transaction:701").state="pending";
 f.native.get("account.move:501").payment_state="not_paid";f.native.get("account.move:501").amount_residual="123.45";
 await f.link();const row=(await f.state()).records[0];assert.equal(row.paymentState,"pending");assert.equal(row.paidMinor,0);assert.equal(row.settlement,"pending");
});
test("server-only native mappings are rechecked across reads and cannot silently switch sponsor",async t=>{
 const f=await advertisingFixture(t);let changed=false;
 f.control.onRead=()=>{if(!changed){changed=true;f.control.mapping={...f.mapping,revision:2};}};
 await assert.rejects(f.link(),/SPONSOR_MAPPING_CHANGED/);assert.equal(f.counts().contracts,0);
});

for(const value of ["1.00","0","-0.00","-1.001","-1e2",null])test("native refunds require a canonical strictly negative amount: "+value,async t=>{
 const f=await advertisingFixture(t);f.refund(100);
 f.native.get("payment.transaction:802").amount=value;
 await assert.rejects(f.link(),/NATIVE_REFUND_UNVERIFIED/);assert.equal(f.counts().contracts,0);
});

test("resolved and reopened disputes append new sequences even when native timestamps and provider snapshots repeat",async t=>{
 const f=await advertisingFixture(t),linked=await f.link();
 f.charge.disputed=true;await f.reconcile(linked.contractId);
 assert.equal((await f.state()).records[0].settlement,"held");
 f.charge.disputed=false;await f.reconcile(linked.contractId);
 assert.equal((await f.state()).records[0].settlement,"unreleased");
 assert.equal(f.counts().observations,3);
 assert.equal((await f.reconcile(linked.contractId)).replayed,true);
 assert.equal(f.counts().observations,3);
 f.charge.disputed=true;f.control.commitThenThrow=true;await f.reconcile(linked.contractId);
 assert.equal((await f.state()).records[0].settlement,"held");assert.equal(f.counts().observations,4);
});

for(const relation of [[999],[101,999],[101,101]])test("refund cannot contradict parent order relation "+JSON.stringify(relation),async t=>{
 const f=await advertisingFixture(t);f.refund(100);f.native.get("payment.transaction:802").sale_order_ids=relation;
 await assert.rejects(f.link());assert.equal(f.counts().contracts,0);
});
test("native child refund may inherit the verified order exclusively through source_transaction_id",async t=>{
 const f=await advertisingFixture(t);f.refund(100);f.native.get("payment.transaction:802").sale_order_ids=[];
 await f.link();assert.equal((await f.state()).records[0].refundedMinor,100);
});
