import test from "node:test";
import assert from "node:assert/strict";
import {creatorPostingFixture} from "./support/creator-native-posting-fixture.mjs";
test("committed source posts once and creates only a paired receipt-derived exact-account mapping",async t=>{
 const f=await creatorPostingFixture(t),prepared=await f.service.prepare(f.invoiceId);
 assert.equal(f.control.posts,0);assert.equal(prepared.source.accountUserId,f.user.accountUserId);
 assert.equal(await f.mappings.get(f.invoiceId),null);
 const first=await f.service.execute(f.invoiceId),second=await f.service.execute(f.invoiceId);
 assert.equal(first.status,"posted");assert.equal(first.replayed,false);assert.equal(second.replayed,true);assert.equal(f.control.posts,1);
 const mapping=await f.mappings.get(f.invoiceId);assert.equal(mapping.nativeInvoiceId,701);assert.equal(mapping.accountUserId,f.user.accountUserId);
 assert.equal(mapping.productId,301);assert.deepEqual(mapping.creditNoteIds,[]);
 assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE entity_type='creator_native_posting'").get().n,2);
});
test("lost native response recovers exact existing receipt without a second native action",async t=>{
 const f=await creatorPostingFixture(t);f.control.lostPost=true;
 await assert.rejects(f.service.execute(f.invoiceId),{code:"CREATOR_POSTING_OUTCOME_UNKNOWN"});
 assert.equal(f.control.posts,1);assert.equal(await f.mappings.get(f.invoiceId),null);
 const result=await f.service.execute(f.invoiceId);assert.equal(result.replayed,true);assert.equal(f.control.posts,1);
 assert.equal((await f.mappings.get(f.invoiceId)).nativeInvoiceId,701);
});
test("a partial refund before dispatch cannot cause a fresh full-gross native invoice",async t=>{
 const f=await creatorPostingFixture(t);await f.service.prepare(f.invoiceId);await f.refund(100);
 await assert.rejects(f.service.execute(f.invoiceId),{code:"CREATOR_POSTING_SOURCE_CHANGED"});assert.equal(f.control.posts,0);
});
test("an already partial-refunded source is never prepared",async t=>{
 const f=await creatorPostingFixture(t);await f.refund(100);
 await assert.rejects(f.service.prepare(f.invoiceId),{code:"CREATOR_POSTING_SOURCE_INVALID"});assert.equal(f.control.posts,0);
});
test("refund after native posting is recorded as source_changed without claiming native settlement",async t=>{
 const f=await creatorPostingFixture(t),post=f.options.transport.post;
 f.options.transport.post=async request=>{const result=await post(request);await f.refund(100);return result;};
 const result=await f.service.execute(f.invoiceId);assert.equal(result.status,"source_changed");assert.equal(f.control.posts,1);
 assert.equal((await f.mappings.get(f.invoiceId)).nativeInvoiceId,701);
 const again=await f.service.execute(f.invoiceId);assert.equal(again.status,"source_changed");assert.equal(f.control.posts,1);
});
for(const field of ["customer","config"])test("current "+field+" change after preparation prevents native writes",async t=>{
 const f=await creatorPostingFixture(t);await f.service.prepare(f.invoiceId);
 f.control[field]={...f.control[field],...(field==="customer"?{email:"other@example.invalid"}:{revision:2})};
 await assert.rejects(f.service.execute(f.invoiceId),{code:"CREATOR_POSTING_SOURCE_CHANGED"});assert.equal(f.control.posts,0);
});
test("immutable account ownership rejects reassignment during posting and recovers the original account",async t=>{
 const f=await creatorPostingFixture(t),post=f.options.transport.post;
 f.options.transport.post=async request=>{const result=await post(request);f.raw.prepare("UPDATE creator_subscriptions SET account_user_id=? WHERE id=?").run("clerk:user_reassigned",f.created.subscriptionId);return result;};
 await assert.rejects(f.service.execute(f.invoiceId),/cannot change identity/);
 assert.equal(await f.mappings.get(f.invoiceId),null);
 const recovered=await f.service.execute(f.invoiceId);assert.equal(recovered.replayed,true);
 assert.equal((await f.mappings.get(f.invoiceId)).accountUserId,f.user.accountUserId);
});
test("deleted paired request receipt fails closed before further native action",async t=>{
 const f=await creatorPostingFixture(t);await f.service.prepare(f.invoiceId);
 f.raw.prepare("DELETE FROM outbox_events WHERE topic=?").run(f.deps.CREATOR_NATIVE_POSTING_TOPIC);
 await assert.rejects(f.service.execute(f.invoiceId),{code:"CREATOR_POSTING_RECEIPT_UNAVAILABLE"});assert.equal(f.control.posts,0);
});
for(const [model,field,value] of [
 ["account.move","partner_id",999],["account.move","journal_id",999],["account.move","reversed_entry_id",999],
 ["account.move","line_ids",[702,703,704]],["account.move","line_ids",[702,702]],
 ["account.move.line","amount_currency",-99],["account.move.line","balance",-99],["account.move","state","draft"],["account.move","amount_total",99],
 ["account.move.line","product_id",999],["account.move.line","account_id",999],["account.move.line","tax_ids",[1]],
 ["res.partner","x_tngo_creator_account","clerk:user_other"],["res.partner","active",false],
])test("current native "+model+" "+field+" substitution rejects replay",async t=>{
 const f=await creatorPostingFixture(t);await f.service.execute(f.invoiceId);f.rows[model][0][field]=value;
 await assert.rejects(f.service.execute(f.invoiceId),{code:"CREATOR_POSTING_NATIVE_CHANGED"});assert.equal(f.control.posts,1);
});
test("native row change during receipt reread prevents durable mapping",async t=>{
 const f=await creatorPostingFixture(t);let count=0;
 f.control.onCall=(path)=>{if(path==="/json/2/account.move/search_read"&&++count===3)f.rows["account.move"][0].amount_total=99;};
 await assert.rejects(f.service.execute(f.invoiceId),{code:"CREATOR_POSTING_NATIVE_CHANGED"});
 assert.equal(await f.mappings.get(f.invoiceId),null);
});
test("forged source hash and unconfigured action fail before native credentials are read",async t=>{
 const f=await creatorPostingFixture(t),request=await f.service.prepare(f.invoiceId);let keys=0;
 const transport=f.deps.createCreatorNativePostingTransport({getApiKey:async()=>{keys++;return "synthetic";},actionId:424,fetch:async()=>{throw Error("Unexpected");}});
 await assert.rejects(transport.post({...request,source:{...request.source,accountUserId:"clerk:user_other"}}),{code:"CREATOR_POSTING_SOURCE_INVALID"});
 assert.equal(keys,0);assert.throws(()=>f.deps.createCreatorNativePostingTransport({getApiKey:async()=>"synthetic",actionId:0}));
});
test("native provider errors never disclose provider body or credentials",async t=>{
 const f=await creatorPostingFixture(t),request=await f.service.prepare(f.invoiceId);
 const transport=f.deps.createCreatorNativePostingTransport({getApiKey:async()=>"synthetic_private_key",actionId:424,fetch:async()=>new Response("sensitive provider body",{status:500})});
 await assert.rejects(transport.post(request),error=>error.code==="CREATOR_POSTING_NATIVE_UNAVAILABLE"&&!/sensitive|private/.test(error.message));
});

test("native JSONB key reordering preserves exact request/receipt identity",async t=>{
 const f=await creatorPostingFixture(t),post=f.options.transport.post;
 f.options.transport.post=async request=>{
  const result=await post(request);
  f.rows["account.move"][0].x_tngo_creator_posting_receipt=JSON.parse(f.deps.creatorPostingCanonical(f.rows["account.move"][0].x_tngo_creator_posting_receipt));
  return JSON.parse(f.deps.creatorPostingCanonical(result));
 };
 const first=await f.service.execute(f.invoiceId);assert.equal(first.status,"posted");
 const second=await f.service.execute(f.invoiceId);assert.equal(second.replayed,true);assert.equal(f.control.posts,1);
 const request=await f.service.prepare(f.invoiceId);
 assert.deepEqual(await f.deps.validateCreatorNativePostingRequest(JSON.parse(f.deps.creatorPostingCanonical(request))),JSON.parse(f.deps.creatorPostingCanonical(request)));
});

test("provider receipt revocation at the atomic preparation boundary creates no posting request",async t=>{
 const f=await creatorPostingFixture(t);
 f.databaseControl.beforeBatch=()=>f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.creator.billing.inactive'").run();
 await assert.rejects(f.service.prepare(f.invoiceId),{code:"CREATOR_POSTING_SAVE_UNAVAILABLE"});
 assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE entity_type='creator_native_posting'").get().n,0);
 assert.equal(f.control.posts,0);
});
test("lost local commit acknowledgement recovers paired preparation without duplicate native posting",async t=>{
 const f=await creatorPostingFixture(t);f.databaseControl.failAfterCommit=true;
 const result=await f.service.execute(f.invoiceId);assert.equal(result.status,"posted");assert.equal(f.control.posts,1);
 assert.equal((await f.service.execute(f.invoiceId)).replayed,true);
});
test("failed local confirmation outbox rolls back its audit and recovers native outcome on retry",async t=>{
 const f=await creatorPostingFixture(t);await f.service.prepare(f.invoiceId);
 f.databaseControl.skipOutbox=true;
 await assert.rejects(f.service.execute(f.invoiceId),{code:"CREATOR_POSTING_SAVE_UNAVAILABLE"});
 assert.equal(await f.mappings.get(f.invoiceId),null);assert.equal(f.control.posts,1);
 f.databaseControl.skipOutbox=false;
 assert.equal((await f.service.execute(f.invoiceId)).replayed,true);assert.equal(f.control.posts,1);
 assert.equal((await f.mappings.get(f.invoiceId)).nativeInvoiceId,701);
});

for(const [field,value] of [["account_id",999],["partner_id",999],["move_id",999],["balance",99],["amount_currency",99],["display_type","product"]])test("native receivable leg "+field+" mutation rejects replay",async t=>{
 const f=await creatorPostingFixture(t);await f.service.execute(f.invoiceId);f.rows["account.move.line"][1][field]=value;
 await assert.rejects(f.service.execute(f.invoiceId),{code:"CREATOR_POSTING_NATIVE_CHANGED"});assert.equal(f.control.posts,1);
});
