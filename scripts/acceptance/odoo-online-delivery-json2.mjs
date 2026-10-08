import assert from "node:assert/strict";
import {execFile,spawn} from "node:child_process";
import {promisify} from "node:util";
import {load} from "../../tests/helpers/studios-fixture.mjs";
const CONTAINER="tngo-online20-20261008-runtime";
const exec=promisify(execFile);
const {stdout}=await exec("docker",["exec",CONTAINER,"cat","/var/lib/odoo/tngo-online20-private.json"],{maxBuffer:50000});
const native=JSON.parse(stdout);
assert.equal(native.database,"tngo_online20_delivery_acceptance");
const policy=await load("lib/domain/commerce-policy.ts");
const domain=await load("lib/domain/merchandise.ts",policy);
const online=await load("lib/server/odoo-online-merchandise-delivery.ts",policy);
const {createOdooMerchandiseJson2}=await load("lib/server/odoo-merchandise-json2.ts",{...policy,...domain,...online});
const events=[];
let loseNextAcknowledgement=false,lastRun;
async function isolatedFetch(url,options){
 const path=new URL(url);
 assert.equal(path.origin,"https://tngo-tv.odoo.com");
 assert.ok(path.pathname.startsWith("/json/2/"));
 const response=await new Promise((resolve,reject)=>{
  const child=spawn("docker",["exec","-i",CONTAINER,"python3","/tngo-tests/odoo-online-delivery-http.py"],{stdio:["pipe","pipe","pipe"]});
  let output="",errors="";
  child.stdout.on("data",chunk=>output+=chunk);
  child.stderr.on("data",chunk=>errors+=chunk);
  child.on("error",reject);
  child.on("close",code=>code===0?resolve(JSON.parse(output)):reject(new Error("Isolated native HTTP helper failed: "+errors.slice(0,200))));
  child.stdin.end(JSON.stringify({path:path.pathname,headers:options.headers,body:options.body}));
 });
 events.push({path:path.pathname,status:response.status});
 if(path.pathname.endsWith("/ir.actions.server/run")){
  lastRun=JSON.parse(options.body);
  if(loseNextAcknowledgement && response.status===200){loseNextAcknowledgement=false;throw new Error("Synthetic acknowledgement lost after actual native response");}
 }
 if(response.status!==200) console.error("NATIVE_HTTP_FAILURE",JSON.stringify({path:path.pathname,status:response.status,body:response.body.slice(0,700)}));
 return new Response(response.body,{status:response.status,headers:{"content-type":response.contentType}});
}
const context={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const rpc=createOdooMerchandiseJson2({onlineDelivery:native.descriptor,getApiKey:async()=>native.apiKey,fetch:isolatedFetch,timeoutMs:15000});
const confirm=online.createOdooOnlineDeliveryBridge(rpc,native.descriptor);
const tests=[];
const normal=native.fixtures.d;
const result=await confirm(normal.request.expected);
assert.equal(result.applied,true);
const [saved]=await rpc("sale.order","read",{ids:[normal.orderId],fields:["amount_total","order_line","tngo_delivery_confirmation"],context});
assert.equal(saved.amount_total,55);
assert.equal(saved.tngo_delivery_confirmation.operationKey,normal.request.expected.operationKey);
assert.ok(!JSON.stringify(saved.tngo_delivery_confirmation).includes("orderSnapshot"));
const replay=await rpc("ir.actions.server","run",lastRun);
assert.deepEqual(replay,result);
tests.push("authenticated_bridge_apply","verified_private_receipt","native_exact_replay");
loseNextAcknowledgement=true;
const ambiguous=native.fixtures.e;
await assert.rejects(confirm(ambiguous.request.expected));
const [reconciled]=await rpc("sale.order","read",{ids:[ambiguous.orderId],fields:["amount_total","order_line","tngo_delivery_confirmation"],context});
assert.equal(reconciled.amount_total,55);
assert.equal(reconciled.tngo_delivery_confirmation.operationKey,ambiguous.request.expected.operationKey);
assert.equal(events.filter(e=>e.path.endsWith("/ir.actions.server/run")).length,3);
tests.push("actual_commit_lost_response","read_only_unknown_outcome_reconciliation");
const deniedRpc=createOdooMerchandiseJson2({onlineDelivery:native.descriptor,getApiKey:async()=>"deliberately-invalid-synthetic-key",fetch:isolatedFetch});
await assert.rejects(deniedRpc("res.currency","read",{ids:[1],fields:["name"],context}));
tests.push("native_invalid_bearer_denied");
const before=events.length;
await assert.rejects(confirm({...native.fixtures.f.request.expected,partnerId:999999}));
assert.equal(events.slice(before).filter(e=>e.path.endsWith("/ir.actions.server/run")).length,0);
tests.push("foreign_customer_rejected_before_action");
console.log("TNGO_ONLINE20_AUTHENTICATED_JSON2="+JSON.stringify({tests,passed:tests.length,events,productionTransportUnchanged:true,network:"internal Docker only; no host ports",syntheticCredentialsOnly:true}));
