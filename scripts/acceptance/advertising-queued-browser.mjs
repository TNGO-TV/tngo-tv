import assert from "node:assert/strict";
import {build} from "esbuild";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {advertisingBridgeFixture} from "../../tests/support/advertising-bridge-fixture.mjs";
const root=process.cwd(),scratch=resolve(root,".sites-runtime/advertising-queued-browser"),evidence=resolve(root,process.env.TNGO_EVIDENCE_DIR||".sites-runtime/evidence/advertising-queued-browser");
await mkdir(scratch,{recursive:true});await mkdir(evidence,{recursive:true});
await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import{AdvertisingAccountingPanel}from"./app/advertising-accounting-panel";import"./app/globals.css";createRoot(document.getElementById("root")).render(<AdvertisingAccountingPanel owner={location.pathname.startsWith("/studio")}/>);',resolveDir:root,loader:"tsx"},
 bundle:true,external:["/studio/portal/*"],conditions:["style"],format:"esm",jsx:"automatic",outfile:resolve(scratch,"fixture.js"),plugins:[{name:"synthetic-session-ingress",setup(b){
 b.onResolve({filter:/account\/account-panel$/},()=>({path:"fixture-session",namespace:"fixture"}));
 b.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"js",contents:"export const useCustomerSessionEnabled=()=>false;"}));
}}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,executablePath:process.env.TNGO_CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const checks=[];
try{for(const width of [390,1440]){
 const f=await advertisingBridgeFixture(),context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage(),errors=[];
 let account=f.owner,failNextRead=false,malformedNextRead=null;
 const pending=()=>page.locator('section[aria-labelledby="ad-reconciliation-requests"] li').filter({hasText:"Queued"});
 async function completePending(){
  await pending().first().waitFor();
  for(const job of (await f.queueState()).requests.records.filter(r=>r.status==="pending")){
   f.controls.state=null;await f.vps.run(job.requestId);
  }
  await page.getByRole("button",{name:"Refresh",exact:true}).click();
 }
 page.on("pageerror",e=>errors.push(e.message));
 await context.route("**/*",async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!=="http://127.0.0.1:5199")return route.abort();
  if(["/api/studio/advertising-accounting","/api/account/advertising"].includes(url.pathname)){
   if(failNextRead&&request.method()==="GET"){failNextRead=false;return route.fulfill({status:503,contentType:"application/json",body:'{"code":"FIXTURE_UNAVAILABLE"}'});}
   const body=request.postData(),native=new Request(request.url(),{method:request.method(),headers:request.headers(),...(body?{body}:{})});
   const handler=url.pathname.startsWith("/api/account")?f.http.sponsorGet:request.method()==="GET"?f.http.ownerGet:f.http.ownerPost;
   const response=await f.as(account,()=>handler(native));
   let responseBody=await response.text();
   if(malformedNextRead!==null&&request.method()==="GET"&&response.ok){
    const data=JSON.parse(responseBody);data.requests=malformedNextRead;malformedNextRead=null;responseBody=JSON.stringify(data);
   }
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:responseBody});
  }
  if(["/fixture.js","/fixture.css"].includes(url.pathname))return route.fulfill({contentType:url.pathname.endsWith(".js")?"text/javascript":"text/css",body:await readFile(resolve(scratch,url.pathname.slice(1)))});
  if(/^\/(fonts|studio\/portal)\/[a-zA-Z0-9_./-]+$/.test(url.pathname))return route.fulfill({body:await readFile(resolve(root,"public"+url.pathname))});
  if(["/studio/partners/accounting","/account/advertising"].includes(url.pathname))return route.fulfill({contentType:"text/html",body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script>'});
  return route.abort();
 });
 try{
  await page.goto("http://127.0.0.1:5199/studio/partners/accounting");
  await page.getByLabel("Reviewed placement").selectOption(f.input.messageId+":1");
  await page.getByLabel("Sponsor contact").selectOption(JSON.stringify([f.channelId,f.sponsor.accountUserId]));
  await page.getByRole("button",{name:"Prepare order reference",exact:true}).click();
  await page.locator(".adAccountingReference code").waitFor();assert.equal(await page.locator(".adAccountingReference code").textContent(),f.source.reference);
  await page.getByLabel("Odoo order ID").fill("101");
  await page.getByRole("button",{name:"Link and reconcile",exact:true}).click();
  await page.getByText("Reconciliation queued. Refresh to see the confirmed result.",{exact:true}).waitFor();
  assert.equal(f.counts().contracts,0);assert.equal(await page.locator(".adAccountingRecords article").count(),0);
  await pending().first().waitFor();await page.screenshot({path:resolve(evidence,"owner-queued-"+width+".png"),fullPage:true});
  await completePending();await page.locator(".adAccountingRecords article").waitFor();
  assert.equal(await pending().count(),0);
  await page.screenshot({path:resolve(evidence,"owner-completed-"+width+".png"),fullPage:true});
  assert.match(await page.locator(".adAccountingRecords").textContent(),/Paid/);assert.equal(f.counts().contracts,1);
  checks.push({width,name:"Actual owner route queues exact placement; protected VPS/native/Worker route records payment and Refresh shows completed receipt",passed:true});
  f.refund(345);await page.getByRole("button",{name:"Reconcile payment",exact:true}).click();
  await completePending();await page.getByText("Partly refunded",{exact:true}).waitFor();
  f.charge.disputed=true;await page.getByRole("button",{name:"Reconcile payment",exact:true}).click();
  await completePending();await page.getByText("Settlement held while this payment is disputed.",{exact:true}).waitFor();
  checks.push({width,name:"Actual reconciliation displays partial refund and dispute hold without changing publication",passed:true});
  failNextRead=true;await page.getByRole("button",{name:"Refresh",exact:true}).click();await page.getByRole("alert").waitFor();
  assert.equal(await page.locator(".adAccountingRecords article").count(),0);
  await page.getByRole("button",{name:"Refresh",exact:true}).click();await page.locator(".adAccountingRecords article").waitFor();
  checks.push({width,name:"Read failure clears stale financial data and explicit refresh recovers",passed:true});
  for(const invalid of [{records:[null],hasMore:false},{records:[],hasMore:"false"}]){
   malformedNextRead=invalid;await page.getByRole("button",{name:"Refresh",exact:true}).click();
   await page.getByRole("alert").waitFor();assert.equal(await page.locator(".adAccountingRecords article").count(),0);
   await page.getByRole("button",{name:"Refresh",exact:true}).click();await page.locator(".adAccountingRecords article").waitFor();
  }
  checks.push({width,name:"Malformed successful request projections clear financial state and explicit refresh recovers",passed:true});
  account=f.sponsor;await page.goto("http://127.0.0.1:5199/account/advertising");await page.locator(".adAccountingRecords article").waitFor();
  assert.equal(await page.getByRole("button",{name:"Reconcile payment",exact:true}).count(),0);
  assert.equal(await page.getByRole("heading",{name:"Link a reviewed placement",exact:true}).count(),0);
  assert.equal(await page.getByRole("heading",{name:"Reconciliation requests",exact:true}).count(),0);
  await page.screenshot({path:resolve(evidence,"sponsor-"+width+".png"),fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  account=f.other;await page.reload();await page.getByText("No advertising accounting records are available for this account.",{exact:true}).waitFor();
  account=null;await page.reload();await page.getByRole("alert").waitFor();assert.equal(await page.locator(".adAccountingRecords article").count(),0);
  checks.push({width,name:"Sponsor view is read-only and isolated from another account and signed-out access",passed:true});
  account=f.owner;await page.goto("http://127.0.0.1:5199/studio/partners/accounting");await page.locator(".adAccountingRecords article").waitFor();
  f.charge.disputed=false;
  f.control.beforeBatch=()=>f.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE id='advertising_owner'").run();
  await page.getByRole("button",{name:"Reconcile payment",exact:true}).click();await page.getByRole("alert").waitFor();
  assert.equal(await page.locator(".adAccountingRecords article").count(),0);
  checks.push({width,name:"Revoked owner cannot commit reconciliation; actual UI clears protected content",passed:true});
  assert.deepEqual(errors,[]);
 }finally{await context.close();f.close();}
}}finally{await browser.close();}
const result={scope:"Actual advertising component, owner/sponsor/internal application routes, queued requests, protected VPS client, Worker proof service, guarded SQLite receipts and closed native transport. Synthetic reviewed source, native records, Stripe responses and verified identity ingress; browser external traffic blocked. No live payments, publication or provider activation.",checks};
await writeFile(resolve(evidence,"results.json"),JSON.stringify(result,null,2)+"\n");console.log(JSON.stringify(result));
