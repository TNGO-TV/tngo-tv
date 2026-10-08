import assert from "node:assert/strict";
import {execFile,spawn} from "node:child_process";
import {promisify} from "node:util";
import {load} from "../../tests/helpers/studios-fixture.mjs";
import {mock} from "node:test";
import {creatorBridgeFixture} from "../../tests/support/creator-posting-bridge-fixture.mjs";
const CONTAINER="tngo-settlement-online20-20261008-runtime",exec=promisify(execFile);
const {stdout}=await exec("docker",["exec",CONTAINER,"cat","/var/lib/odoo/tngo-creator-private.json"],{maxBuffer:50000});
const native=JSON.parse(stdout);assert.equal(native.database,"tngo_creator_online20_acceptance");
const cleanups=[],f=await creatorBridgeFixture({mock,after:fn=>cleanups.push(fn)}),events=[],checks=[];
let loseNext=false;
async function isolatedFetch(url,options){
 const path=new URL(url);assert.equal(path.origin,"https://tngo-tv.odoo.com");
 const response=await new Promise((resolve,reject)=>{
  const child=spawn("docker",["exec","-i",CONTAINER,"python3","/tngo-tests/odoo-online-creator-http.py"],{stdio:["pipe","pipe","pipe"]});
  let output="";child.stdout.on("data",chunk=>output+=chunk);child.stderr.resume();
  child.on("error",reject);child.on("close",code=>code===0?resolve(JSON.parse(output)):reject(Error("Isolated native HTTP helper failed")));
  child.stdin.end(JSON.stringify({path:path.pathname,headers:options.headers,body:options.body}));
 });
 events.push({path:path.pathname,status:response.status});
 if(path.pathname.endsWith("/ir.actions.server/run")&&response.status===200&&loseNext){loseNext=false;throw Error("Synthetic native acknowledgement discarded");}
 return new Response(response.body,{status:response.status,headers:{"content-type":response.contentType}});
}
try{
 for(const file of ["lib/domain/creator-settlement-bridge.ts","lib/server/creator-native-settlement-transport.ts","lib/server/creator-settlement-bridge.ts","lib/server/creator-settlement-bridge-client.ts","lib/server/creator-settlement-vps-bridge.ts"])Object.assign(f.deps,await load(file,f.deps));
 const descriptor={schemaVersion:1,actionId:native.actionId,actionCodeSha256:f.deps.CREATOR_POSTING_ACTION_SHA256,config:native.config};
 f.bridgeControl.descriptor=descriptor;
 const initial=f.complete(f.created.subscriptionId,{periodOffset:Math.floor(Date.now()/1000)%86400});
 await f.body(await f.notify("invoice.paid",initial.invoice));f.invoiceId=initial.invoice.id;
 f.refund=async amount=>{initial.charge.amount_refunded=amount;await f.body(await f.notify("charge.refunded",initial.charge));};
 const bridge=f.deps.createCreatorPostingVpsBridge({...f.bridgeOptions,getApiKey:async()=>native.apiKey,nativeFetch:isolatedFetch});
 assert.equal((await bridge.run(f.invoiceId)).status,"posted");
 const settlementDescriptor={schemaVersion:1,actionId:native.settlementActionId,actionCodeSha256:f.deps.CREATOR_SETTLEMENT_ACTION_SHA256,config:native.settlementConfig};
 const worker=f.deps.createCreatorSettlementBridgeService({db:f.db});let lostWorker=false;
 const client=f.deps.createCreatorSettlementBridgeClient({origin:"https://tngo.tv",token:"d".repeat(64),timeoutMs:120000,fetch:async(url,init)=>{
  assert.equal(url,"https://tngo.tv/api/internal/odoo/creator-settlements");const input=JSON.parse(init.body);
  try{const value=await worker.handle(input);if(input.operation==="confirm"&&lostWorker){lostWorker=false;throw Error("lost Worker reply");}return Response.json(value);}
  catch(e){if(e.message==="lost Worker reply")throw e;return Response.json({code:e.code},{status:e.status??409});}
 }});
 let state=null;const journal={transaction:async fn=>fn({read:async()=>structuredClone(state),write:async v=>{state=structuredClone(v);}})};
 const opts={origin:"https://tngo.tv",client,descriptor:async()=>settlementDescriptor,journal,getApiKey:async()=>native.apiKey,nativeFetch:isolatedFetch};
 const settlement=f.deps.createCreatorSettlementVpsBridge(opts);
 loseNext=true;await assert.rejects(settlement.run(f.invoiceId),{code:"CREATOR_SETTLEMENT_OUTCOME_UNKNOWN"});
 checks.push("native_payment_commit_lost_reply_preserved");
 lostWorker=true;await assert.rejects(settlement.run(f.invoiceId),{code:"CREATOR_SETTLEMENT_BRIDGE_UNAVAILABLE"});
 assert.equal(state.pending.operation,"confirm");const first=(await client.read(f.invoiceId)).confirmation;assert.equal(first.paidMinor,10000);
 assert.equal((await settlement.run(f.invoiceId)).replayed,true);assert.equal(state.pending,null);
 checks.push("actual_native_descriptor_and_payment_double_read","lost_worker_ack_exact_recovery_no_repayment");
 await f.refund(123);assert.equal((await settlement.run(f.invoiceId)).status,"settled");
 const partial=(await client.read(f.invoiceId)).confirmation;assert.equal(partial.refundedMinor,123);assert.equal(partial.creditNoteIds.length,1);
 await f.refund(10000);assert.equal((await settlement.run(f.invoiceId)).status,"settled");
 const full=(await client.read(f.invoiceId)).confirmation;assert.equal(full.refundedMinor,10000);assert.equal(full.creditNoteIds.length,2);assert.equal(full.paymentId,first.paymentId);
 assert.equal((await settlement.run(f.invoiceId)).replayed,true);
 const mapping=await f.deps.createSettledCreatorInvoiceMappings(f.db).get(f.invoiceId);assert.deepEqual(mapping.creditNoteIds,full.creditNoteIds);
 checks.push("actual_native_partial_credit_and_refund_payment_123","actual_native_remaining_credit_and_refund_payment_9877","full_refund_replay_no_duplicate","paired_credit_mapping_for_current_account");
 const reader=f.deps.createNativeCreatorInvoiceReader({mappings:f.deps.createSettledCreatorInvoiceMappings(f.db),read:async r=>{
  const response=await isolatedFetch("https://tngo-tv.odoo.com/json/2/"+r.model+"/"+r.method,{headers:{authorization:"Bearer "+native.apiKey,"content-type":"application/json"},body:JSON.stringify(r.args)});
  assert.equal(response.status,200);return response.json();
 }});
 assert.equal((await f.deps.observeNativeCreatorInvoice(f.db,reader,f.invoiceId)).status,"observed");
 const history=await f.asUser(()=>f.deps.getCustomerNativeInvoiceHistory(f.db,f.user.accountUserId));
 assert.equal(history.records[0].native.reconciliation,"matched");assert.equal(history.records[0].native.refundedMinor,10000);
 assert.equal(events.filter(r=>r.path.endsWith("/ir.actions.server/run")).length,4);
 checks.push("actual_reader_credit_reconciliation_to_customer_history","one_native_post_three_settlement_actions_no_duplicate");
 console.log("TNGO_CREATOR_SETTLEMENT_NATIVE_JSON2="+JSON.stringify({checks,passed:checks.length,events:events.length,
  native:"Actual authenticated JSON2, imported native Odoo20 actions, PostgreSQL, payment/credit reconciliation",worker:"Actual migrated SQLite service/client/VPS; HTTP response wrapper is synthetic; actual route is Command-owned",syntheticCredentialsOnly:true,providerDispatch:false,hostPorts:false}));
}finally{for(const fn of cleanups.reverse())await fn();mock.restoreAll();}
