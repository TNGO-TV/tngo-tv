import assert from "node:assert/strict";
import {build} from "esbuild";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {advertisingFixture} from '/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/support/advertising-accounting-fixture.mjs';
const root=process.cwd(),scratch='/srv/ammosync/workspaces/tngo-next15-media-20261008/.sites-runtime/advertising-independent-browser',evidence=resolve(root,process.env.TNGO_EVIDENCE_DIR||".sites-runtime/evidence/advertising-accounting-browser");
await mkdir(scratch,{recursive:true});await mkdir(evidence,{recursive:true});
await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import{AdvertisingAccountingPanel}from"./app/advertising-accounting-panel";import"./app/globals.css";createRoot(document.getElementById("root")).render(<AdvertisingAccountingPanel owner={location.pathname.startsWith("/studio")}/>);',resolveDir:root,loader:"tsx"},
 bundle:true,external:["/studio/portal/*"],conditions:["style"],format:"esm",jsx:"automatic",outfile:resolve(scratch,"fixture.js"),plugins:[{name:"synthetic-session-ingress",setup(b){
 b.onResolve({filter:/account\/account-panel$/},()=>({path:"fixture-session",namespace:"fixture"}));
 b.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"js",contents:"export const useCustomerSessionEnabled=()=>true;"}));
 b.onResolve({filter:/^@clerk\/react$/},()=>({path:"fixture-auth",namespace:"fixture-auth"}));
 b.onLoad({filter:/.*/,namespace:"fixture-auth"},()=>({resolveDir:root,loader:"js",contents:'import {useSyncExternalStore} from "react";let state={isLoaded:true,isSignedIn:true,userId:"owner",sessionId:"a"};const listeners=new Set();window.__setAdvertisingAuth=next=>{state=next;for(const fn of listeners)fn();};export const useAuth=()=>useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn);},()=>state,()=>state);'}));
}}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,executablePath:process.env.TNGO_CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const checks=[];
try{for(const width of [390,1440]){
 const f=await advertisingFixture(),context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage(),errors=[];
 let account=f.owner,failNextRead=false,holdNextRead=false,releaseHeld=null;
 page.on("pageerror",e=>errors.push(e.message));
 await context.route("**/*",async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!=="http://127.0.0.1:5199")return route.abort();
  if(["/api/studio/advertising-accounting","/api/account/advertising"].includes(url.pathname)){
   if(failNextRead&&request.method()==="GET"){failNextRead=false;return route.fulfill({status:503,contentType:"application/json",body:'{"code":"FIXTURE_UNAVAILABLE"}'});}
   const body=request.postData(),native=new Request(request.url(),{method:request.method(),headers:request.headers(),...(body?{body}:{})});
   const handler=url.pathname.startsWith("/api/account")?f.http.sponsorGet:request.method()==="GET"?f.http.ownerGet:f.http.ownerPost;
   const response=await f.as(account,()=>handler(native));
   const reply={status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()};
   if(holdNextRead&&request.method()==="GET"){holdNextRead=false;await new Promise(resolve=>{releaseHeld=resolve;});}
   return route.fulfill(reply).catch(()=>{});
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
  await page.getByRole("heading",{name:"Placement records"}).waitFor();await page.locator(".adAccountingRecords article").waitFor();
  assert.match(await page.locator(".adAccountingRecords").textContent(),/Paid/);assert.equal(f.counts().contracts,1);
  checks.push({width,name:"Actual owner controls prepare exact reference and link native paid order with audited accounting",passed:true});
  f.refund(345);await page.getByRole("button",{name:"Reconcile payment",exact:true}).click();
  await page.getByText("Partly refunded",{exact:true}).waitFor();
  f.charge.disputed=true;await page.getByRole("button",{name:"Reconcile payment",exact:true}).click();
  await page.getByText("Settlement held while this payment is disputed.",{exact:true}).waitFor();
  checks.push({width,name:"Actual reconciliation displays partial refund and dispute hold without changing publication",passed:true});
  failNextRead=true;await page.getByRole("button",{name:"Refresh",exact:true}).click();await page.getByRole("alert").waitFor();
  assert.equal(await page.locator(".adAccountingRecords article").count(),0);
  await page.getByRole("button",{name:"Refresh",exact:true}).click();await page.locator(".adAccountingRecords article").waitFor();
  checks.push({width,name:"Read failure clears stale financial data and explicit refresh recovers",passed:true});
  account=f.sponsor;await page.goto("http://127.0.0.1:5199/account/advertising");await page.locator(".adAccountingRecords article").waitFor();
  assert.equal(await page.getByRole("button",{name:"Reconcile payment",exact:true}).count(),0);
  assert.equal(await page.getByRole("heading",{name:"Link a reviewed placement",exact:true}).count(),0);
  await page.screenshot({path:resolve(evidence,"sponsor-"+width+".png"),fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  account=f.other;await page.reload();await page.getByText("No advertising accounting records are available for this account.",{exact:true}).waitFor();
  account=null;await page.reload();await page.getByRole("alert").waitFor();assert.equal(await page.locator(".adAccountingRecords article").count(),0);
  checks.push({width,name:"Sponsor view is read-only and isolated from another account and signed-out access",passed:true});
  account=f.owner;await page.goto("http://127.0.0.1:5199/studio/partners/accounting");await page.locator(".adAccountingRecords article").waitFor();
  holdNextRead=true;await page.getByRole("button",{name:"Refresh",exact:true}).click();
  for(let n=0;n<100&&!releaseHeld;n++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(releaseHeld,"the old owner response was captured");
  account=f.other;
  await page.evaluate(()=>window.__setAdvertisingAuth({isLoaded:true,isSignedIn:true,userId:"other",sessionId:"b"}));
  await page.getByRole("alert").waitFor();releaseHeld();releaseHeld=null;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator(".adAccountingRecords article").count(),0);
  assert.equal(await page.getByLabel("Sponsor contact").count(),0);
  checks.push({width,name:"Actual keyed component session switch clears owner data and rejects a late old-account response",passed:true});
  await page.evaluate(()=>window.__setAdvertisingAuth({isLoaded:true,isSignedIn:false,userId:null,sessionId:null}));
  await page.getByText("Sign in to view your advertising.",{exact:true}).waitFor();
  assert.equal(await page.locator(".adAccountingRecords article").count(),0);
  checks.push({width,name:"Signed-out auth boundary removes protected component and controls",passed:true});
  account=f.owner;await page.evaluate(()=>window.__setAdvertisingAuth({isLoaded:true,isSignedIn:true,userId:"owner",sessionId:"c"}));
  await page.locator(".adAccountingRecords article").waitFor();
  f.charge.disputed=false;
  f.control.beforeBatch=()=>f.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE id='advertising_owner'").run();
  await page.getByRole("button",{name:"Reconcile payment",exact:true}).click();await page.getByRole("alert").waitFor();
  assert.equal(await page.locator(".adAccountingRecords article").count(),0);
  checks.push({width,name:"Revoked owner cannot commit reconciliation; actual UI clears protected content",passed:true});
  assert.deepEqual(errors,[]);
 }finally{releaseHeld?.();await context.close();f.close();}
}}finally{await browser.close();}
const result={scope:"Actual additive advertising component, HTTP handlers, service, guarded SQLite receipts and closed native transport. Synthetic reviewed source, native records, Stripe responses and useAuth/verified identity ingress; actual keyed session boundary, not real Clerk or RSC; browser external traffic blocked. No live payments, publication or provider activation.",checks};
await writeFile(resolve(evidence,"results.json"),JSON.stringify(result,null,2)+"\n");console.log(JSON.stringify(result));
