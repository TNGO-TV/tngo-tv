import assert from "node:assert/strict";
import {execFile,spawn} from "node:child_process";
import {promisify} from "node:util";
import {mock} from "node:test";
import {creatorBridgeFixture} from "../../tests/support/creator-posting-bridge-fixture.mjs";
const CONTAINER="tngo-creator-online20-20261008-runtime",exec=promisify(execFile);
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
 const descriptor={schemaVersion:1,actionId:native.actionId,actionCodeSha256:f.deps.CREATOR_POSTING_ACTION_SHA256,config:native.config};
 f.bridgeControl.descriptor=descriptor;
 const opts={...f.bridgeOptions,getApiKey:async()=>native.apiKey,nativeFetch:isolatedFetch};
 const bridge=f.deps.createCreatorPostingVpsBridge(opts);
 const offset=Math.floor(Date.now()/1000)%86400;
 const initial=f.complete(f.created.subscriptionId,{periodOffset:offset});await f.body(await f.notify("invoice.paid",initial.invoice));
 const invoiceId=initial.invoice.id;
 const first=await bridge.run(invoiceId);assert.equal(first.status,"posted");
 const mapping=await f.mappings.get(invoiceId);assert.ok(mapping);assert.equal(mapping.accountUserId,f.user.accountUserId);
 const replay=await bridge.run(invoiceId);assert.equal(replay.replayed,true);
 checks.push("actual_native_action_xmlid_code_group_model_verified","actual_native_company_config_and_website_verified",
  "committed_worker_source_to_authenticated_native_post","paired_worker_confirmation_and_mapping","exact_replay");
 const renewed=f.complete(f.created.subscriptionId,{periodOffset:offset+30*86400});await f.body(await f.notify("invoice.paid",renewed.invoice));
 let renewalState=null;
 const renewalJournal={transaction:async fn=>fn({read:async()=>structuredClone(renewalState),write:async v=>{renewalState=structuredClone(v);}})};
 const second=f.deps.createCreatorPostingVpsBridge({...opts,journal:renewalJournal});
 loseNext=true;await assert.rejects(second.run(renewed.invoice.id),{code:"CREATOR_POSTING_OUTCOME_UNKNOWN"});
 assert.equal(await f.mappings.get(renewed.invoice.id),null);
 f.bridgeControl.loseConfirm=true;await assert.rejects(second.run(renewed.invoice.id),{code:"CREATOR_BRIDGE_UNAVAILABLE"});
 assert.equal(renewalState.pending.operation,"confirm");
 const recovered=await second.run(renewed.invoice.id);assert.equal(recovered.replayed,true);
 const secondMapping=await f.mappings.get(renewed.invoice.id);assert.notEqual(secondMapping.nativeInvoiceId,mapping.nativeInvoiceId);
 assert.equal(secondMapping.partnerId,mapping.partnerId);assert.equal(events.filter(r=>r.path.endsWith("/ir.actions.server/run")).length,2);
 checks.push("renewal_reuses_marked_native_customer","native_commit_lost_ack_recovered_without_duplicate","worker_commit_lost_ack_exact_pending_recovered");
 const transport=f.deps.createCreatorNativePostingTransport({getApiKey:async()=>"deliberately-invalid-synthetic-key",actionId:native.actionId,fetch:isolatedFetch});
 await assert.rejects(transport.verifyDescriptor(descriptor),{code:"CREATOR_POSTING_AUTH_UNAVAILABLE"});
 checks.push("native_invalid_bearer_denied_before_descriptor_or_dispatch");
 console.log("TNGO_CREATOR_BRIDGE_NATIVE_JSON2="+JSON.stringify({checks,passed:checks.length,events,
  source:"Actual migrated SQLite Worker service -> closed client -> VPS dispatcher -> authenticated pinned native Odoo20 -> paired Worker confirmation",
  workerHttp:"Synthetic HTTP Response wrapping the actual service; root separately verifies the actual internal route",
  nativeHttp:"Actual authenticated JSON2 through private container loopback",network:"internal Docker only; no host ports",
  syntheticCredentialsOnly:true,nativePosting:"actual",nativePaymentReconciliation:"not performed or claimed"}));
}finally{for(const fn of cleanups.reverse())await fn();mock.restoreAll();}
