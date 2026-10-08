import assert from "node:assert/strict";
import {execFile,spawn} from "node:child_process";
import {promisify} from "node:util";
import {mock} from "node:test";
import {creatorPostingFixture} from "../../tests/support/creator-native-posting-fixture.mjs";
const CONTAINER="tngo-creator-online20-20261008-runtime",exec=promisify(execFile);
const {stdout}=await exec("docker",["exec",CONTAINER,"cat","/var/lib/odoo/tngo-creator-private.json"],{maxBuffer:50000});
const native=JSON.parse(stdout);assert.equal(native.database,"tngo_creator_online20_acceptance");
const cleanups=[],f=await creatorPostingFixture({mock,after:fn=>cleanups.push(fn)}),events=[],checks=[];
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
 const transport=f.deps.createCreatorNativePostingTransport({getApiKey:async()=>native.apiKey,actionId:native.actionId,fetch:isolatedFetch,timeoutMs:15000});
 const service=f.deps.createCreatorNativePostingService({db:f.db,configuration:async()=>native.config,customer:async()=>f.customer,transport});
 const offset=Math.floor(Date.now()/1000)%86400;
 const initial=f.complete(f.created.subscriptionId,{periodOffset:offset});await f.body(await f.notify("invoice.paid",initial.invoice));
 const invoiceId=initial.invoice.id;
 const result=await service.execute(invoiceId);assert.equal(result.status,"posted");assert.equal(result.replayed,false);
 const mapping=await f.mappings.get(invoiceId);assert.equal(mapping.nativeInvoiceId,result.result.nativeInvoiceId);
 const replay=await service.execute(invoiceId);assert.equal(replay.replayed,true);
 checks.push("actual_committed_provider_source","authenticated_native_json2_post","durable_paired_mapping","native_receipt_replay");
 const renewed=f.complete(f.created.subscriptionId,{periodOffset:offset+30*86400});await f.body(await f.notify("invoice.paid",renewed.invoice));
 loseNext=true;await assert.rejects(service.execute(renewed.invoice.id),{code:"CREATOR_POSTING_OUTCOME_UNKNOWN"});
 assert.equal(await f.mappings.get(renewed.invoice.id),null);
 const recovered=await service.execute(renewed.invoice.id);assert.equal(recovered.replayed,true);
 assert.notEqual(recovered.result.nativeInvoiceId,result.result.nativeInvoiceId);
 assert.equal(recovered.result.partnerId,result.result.partnerId);
 assert.equal(events.filter(row=>row.path.endsWith("/ir.actions.server/run")).length,2);
 checks.push("renewal_new_native_invoice_existing_account","actual_commit_lost_response","read_only_recovery_without_duplicate_post");
 const request=await service.prepare(renewed.invoice.id);
 const denied=f.deps.createCreatorNativePostingTransport({getApiKey:async()=>"deliberately-invalid-synthetic-key",actionId:native.actionId,fetch:isolatedFetch});
 await assert.rejects(denied.lookup(request),{code:"CREATOR_POSTING_AUTH_UNAVAILABLE"});
 checks.push("native_invalid_bearer_denied");
 console.log("TNGO_CREATOR_AUTHENTICATED_JSON2="+JSON.stringify({checks,passed:checks.length,events,
  source:"Actual committed synthetic subscription event in migrated SQLite through production service/transport into actual isolated native Odoo20",
  network:"internal Docker only; no host ports",syntheticCredentialsOnly:true,nativePosting:"actual",nativePaymentReconciliation:"not performed or claimed"}));
}finally{for(const fn of cleanups.reverse())await fn();mock.restoreAll();}
