import test from "node:test";
import assert from "node:assert/strict";
import {creatorSettlementBridgeFixture} from "./support/creator-settlement-bridge-fixture.mjs";
test("settlement posts once, replays and advances cumulative partial/full refunds",async t=>{
 const f=await creatorSettlementBridgeFixture(t);assert.equal((await f.bridge.run(f.invoiceId)).status,"settled");
 assert.equal((await f.bridge.run(f.invoiceId)).replayed,true);assert.equal(f.control.posts,1);
 await f.refund(123);assert.equal((await f.bridge.run(f.invoiceId)).status,"settled");
 await f.refund(10000);assert.equal((await f.bridge.run(f.invoiceId)).status,"settled");
 const state=await f.client.read(f.invoiceId);assert.equal(state.confirmation.refundedMinor,10000);assert.equal(state.confirmation.creditNoteIds.length,2);assert.equal(f.control.posts,3);
 assert.equal(f.journalState().pending,null);assert.equal(f.rows["account.payment"].length,3);
});
test("lost native settlement response recovers without repeating payment",async t=>{
 const f=await creatorSettlementBridgeFixture(t);f.control.lostPost=true;
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_SETTLEMENT_OUTCOME_UNKNOWN"});
 assert.equal((await f.bridge.run(f.invoiceId)).status,"settled");assert.equal(f.control.posts,1);
});
test("lost confirmation plus a newer refund recovers old request before advancing",async t=>{
 const f=await creatorSettlementBridgeFixture(t);f.control.loseConfirm=true;
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_SETTLEMENT_BRIDGE_UNAVAILABLE"});const pending=f.journalState().pending;
 await f.refund(123);assert.equal((await f.bridge.run(f.invoiceId)).status,"source_changed");
 assert.deepEqual(f.requests.filter(v=>v.operation==="confirm").at(-1),pending);assert.equal(f.control.posts,1);
 assert.equal((await f.bridge.run(f.invoiceId)).status,"settled");assert.equal(f.control.posts,2);
});
test("source changes before dispatch hold new settlement",async t=>{
 const f=await creatorSettlementBridgeFixture(t);let once=false;
 f.control.onWorker=async body=>{if(body.operation==="read"&&!once){once=true;await f.refund(123);}};
 await assert.rejects(f.bridge.run(f.invoiceId),{code:"CREATOR_SETTLEMENT_SOURCE_CHANGED"});assert.equal(f.control.posts,0);
});
test("missing paired posting proof prevents preparation",async t=>{
 const f=await creatorSettlementBridgeFixture(t);f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.creator.native-posting.inactive'").run();
 await assert.rejects(f.client.prepare(f.invoiceId,f.descriptor));assert.equal(f.control.posts,0);
});
test("confirmation audit/outbox failure rolls back and recovers exact native result",async t=>{
 const f=await creatorSettlementBridgeFixture(t);f.control.onWorker=b=>{if(b.operation==="confirm")f.databaseControl.skipOutbox=true;};
 await assert.rejects(f.bridge.run(f.invoiceId));assert.equal((await f.client.read(f.invoiceId)).confirmation,null);
 f.control.onWorker=null;f.databaseControl.skipOutbox=false;assert.equal((await f.bridge.run(f.invoiceId)).status,"settled");assert.equal(f.control.posts,1);
});
for(const [model,index,key,value] of [["ir.actions.server",1,"code","invalid"],["res.company",0,"x_tngo_creator_settlement_config",{enabled:false}],["account.journal",0,"company_id",3],["account.payment.method.line",0,"code","stripe"]])test("settlement rejects native authority substitution "+model+" "+key,async t=>{
 const f=await creatorSettlementBridgeFixture(t);(f.metadata[model]??f.rows[model])[index][key]=value;
 await assert.rejects(f.bridge.run(f.invoiceId));assert.equal(f.control.posts,0);
});
test("settlement rejects foreign invoice/payment and unreconciled native amounts",async t=>{
 const f=await creatorSettlementBridgeFixture(t);await f.bridge.run(f.invoiceId);
 for(const [row,key,value]of [[f.invoice,"website_id",3],[f.rows["account.payment"][0],"amount",99],[f.rows["account.move.line"].find(l=>l.id===703),"reconciled",false]]){
  const before=row[key];row[key]=value;await assert.rejects(f.bridge.run(f.invoiceId));row[key]=before;
 }
 assert.equal(f.control.posts,1);
});
test("settlement confirmation rejects arbitrary caller authority and stale new evidence",async t=>{
 const f=await creatorSettlementBridgeFixture(t);f.control.loseConfirm=true;await assert.rejects(f.bridge.run(f.invoiceId));const p=f.journalState().pending;
 for(const body of [{...p,descriptorSha256:"a".repeat(64)},{...p,result:{...p.result,accountUserId:"clerk:user_other"}},{...p,observedAt:new Date(Date.now()-3600000).toISOString()},{operation:"prepare",invoiceId:f.invoiceId,descriptor:f.descriptor,source:{}}])await assert.rejects(f.worker.handle(body));
 assert.equal((await f.worker.handle(p)).replayed,true);
});

test("confirmed settlement credit mapping is paired and account scoped",async t=>{
 const f=await creatorSettlementBridgeFixture(t);await f.bridge.run(f.invoiceId);await f.refund(123);await f.bridge.run(f.invoiceId);
 const mappings=f.deps.createSettledCreatorInvoiceMappings(f.db),m=await mappings.get(f.invoiceId);
 assert.deepEqual(m.creditNoteIds,(await f.client.read(f.invoiceId)).confirmation.creditNoteIds);assert.equal(m.accountUserId,f.user.accountUserId);
 f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.creator.native-settlement.inactive' AND json_extract(payload_json,'$.result.refundedMinor')=123").run();
 await assert.rejects(mappings.get(f.invoiceId));
});
test("concurrent preparation permits one immutable descriptor for a source version",async t=>{
 const f=await creatorSettlementBridgeFixture(t);
 const all=await Promise.allSettled([f.client.prepare(f.invoiceId,f.descriptor),f.client.prepare(f.invoiceId,{...f.descriptor,config:{...f.config,revision:2}})]);
 assert.equal(all.filter(v=>v.status==="fulfilled").length,1);assert.equal(all.filter(v=>v.status==="rejected").length,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='creator.native_invoice.settlement_requested'").get().n,1);
});
for(const local of [false,true])test("revocation during final settlement observation blocks confirmation "+(local?"local":"native"),async t=>{
 const f=await creatorSettlementBridgeFixture(t);let reads=0;
 f.control.onNative=(path,args)=>{if(path==="/json/2/account.move/read"&&args.fields.includes("x_tngo_creator_settlement_receipt")&&++reads===5){
  if(local)f.control.descriptor={...f.descriptor,actionId:426};else f.metadata["res.company"][0].x_tngo_creator_settlement_config={...f.config,enabled:false};
 }};
 await assert.rejects(f.bridge.run(f.invoiceId));assert.equal(reads,6);assert.equal(f.requests.filter(b=>b.operation==="confirm").length,0);assert.equal(f.control.posts,1);
});
test("native bank revocation on pending recovery never confirms stale result",async t=>{
 const f=await creatorSettlementBridgeFixture(t);f.control.loseConfirm=true;await assert.rejects(f.bridge.run(f.invoiceId));
 f.rows["account.payment.method.line"][0].payment_account_id=102;
 await assert.rejects(f.bridge.run(f.invoiceId));assert.equal(f.requests.filter(b=>b.operation==="confirm").length,1);
});
test("settlement parser permits 64 credits and rejects 65 and duplicates",async t=>{
 const f=await creatorSettlementBridgeFixture(t);await f.refund(100);const {request}=await f.client.prepare(f.invoiceId,f.descriptor);
 const result={schemaVersion:1,mode:"test",invoiceId:f.invoiceId,accountUserId:request.source.accountUserId,nativeInvoiceId:701,requestSha256:request.requestSha256,sourceSha256:request.source.sourceSha256,paymentId:900,creditNoteIds:Array.from({length:64},(_,i)=>1000+i),refundPaymentIds:Array.from({length:64},(_,i)=>2000+i),paidMinor:10000,refundedMinor:100};
 assert.equal(f.deps.validateCreatorSettlementResult(result,request).creditNoteIds.length,64);
 assert.throws(()=>f.deps.validateCreatorSettlementResult({...result,creditNoteIds:[...result.creditNoteIds,3000],refundPaymentIds:[...result.refundPaymentIds,4000]},request));
 assert.throws(()=>f.deps.validateCreatorSettlementResult({...result,creditNoteIds:Array(64).fill(1000)},request));
});

test("variable native payment-line response timing preserves stable observation evidence",async t=>{
 const f=await creatorSettlementBridgeFixture(t);let phase=0;
 const fetch=async(url,init)=>{const args=JSON.parse(init.body),path=new URL(url).pathname;
  if(path==="/json/2/account.move/read"&&args.fields.includes("x_tngo_creator_settlement_receipt"))phase++;
  if(path==="/json/2/account.move.line/read"&&args.ids[0]>=1000)await new Promise(resolve=>setTimeout(resolve,(args.ids[0]+phase)%2?8:1));
  return f.nativeFetch(url,init);
 };
 const bridge=f.deps.createCreatorSettlementVpsBridge({...f.bridgeOptions,nativeFetch:fetch});
 assert.equal((await bridge.run(f.invoiceId)).status,"settled");assert.equal((await bridge.run(f.invoiceId)).replayed,true);assert.equal(f.control.posts,1);
});
