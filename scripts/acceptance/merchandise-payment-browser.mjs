import assert from "node:assert/strict";
import {build} from "esbuild";
import {readFile,writeFile,mkdir,mkdtemp} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {reviewedPaymentFixture} from "../../tests/support/merchandise-reviewed-payment-fixture.mjs";
import {load} from "../../tests/helpers/studios-fixture.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url)),scratch=await mkdtemp("/var/tmp/tngo-payment-browser-"),out=resolve(scratch,"bundle"),evidence=resolve(root,process.env.TNGO_EVIDENCE_DIR||".sites-runtime/evidence/payment-browser");
await mkdir(out,{recursive:true});await mkdir(evidence,{recursive:true});
const cleanups=[],f=await reviewedPaymentFixture({after:fn=>cleanups.push(fn)}),runtime=await f.make(),origin=runtime.origin;let current=f.account;
const deps={...f.deps,...await load("lib/server/odoo-bridge-body.ts")};
const requestDeps=deps;
const http=await load("lib/server/merchandise-http.ts",{...deps,...requestDeps,getD1:()=>({withSession:hint=>{assert.equal(hint,"first-primary");return f.db;}}),createMerchandiseCommerce:f.api.createMerchandiseCommerce});
const paymentHttp=await load("lib/server/merchandise-payment-http.ts",{...deps,...requestDeps,getD1:()=>({withSession:hint=>{assert.equal(hint,"first-primary");return f.db;}})});
const merchandise=http.createMerchandiseHttp(()=>runtime),payment=paymentHttp.createMerchandisePaymentHttp(()=>runtime.payments);
const asCurrent=fn=>deps.withCustomerContext({user:{...f.user,accountUserId:current},clerkSessionPresent:true},fn);
await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import{MerchandiseOrder}from"./app/shop/merchandise-client";import"./app/globals.css";import"./app/shop/shop.css";window.__fixtureSession={isLoaded:true,userId:"user_merchA",sessionId:"session_a"};window.__switch=()=>{window.__fixtureSession={isLoaded:true,userId:"user_other",sessionId:"session_b"};window.dispatchEvent(new Event("fixture-auth"));};createRoot(document.getElementById("root")).render(<MerchandiseOrder orderId={'+JSON.stringify(f.order.orderId)+'}/>);',resolveDir:root,sourcefile:"payment-browser.tsx",loader:"tsx"},bundle:true,plugins:[{name:"synthetic-clerk-ingress",setup(b){
 b.onResolve({filter:new RegExp("^@clerk/react$")},()=>({path:"clerk",namespace:"fixture"}));b.onResolve({filter:/account-panel$/},()=>({path:"account",namespace:"fixture"}));
 b.onLoad({filter:/.*/,namespace:"fixture"},a=>({loader:"js",resolveDir:root,contents:a.path==="clerk"?'import{useSyncExternalStore}from"react";export function useAuth(){return useSyncExternalStore(fn=>{window.addEventListener("fixture-auth",fn);return()=>window.removeEventListener("fixture-auth",fn);},()=>window.__fixtureSession);}':'export function useCustomerSessionEnabled(){return true;}'}));
 }}],conditions:["style"],external:["/studio/portal/*"],format:"esm",outdir:out,jsx:"automatic",define:{"process.env.NODE_ENV":'"development"',"process.env":"{}"}});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.TNGO_CHROMIUM_PATH,env:{...process.env,TMPDIR:scratch},args:["--disable-dev-shm-usage"]}),page=await browser.newPage({viewport:{width:1440,height:1000}});
page.setDefaultTimeout(6000);const errors=[],results=[];page.on("pageerror",e=>errors.push(e.message));
const stripeScript='window.__stripeConfirms=0;window.__stripeDestroys=0;window.Stripe=()=>({elements:()=>({create:()=>{let changed,target;return {on:(event,fn)=>{if(event==="change")changed=fn;},mount:node=>{target=node;node.innerHTML="<label>Synthetic test payment details<input aria-label=\\"Synthetic test payment details\\"></label>";node.querySelector("input").addEventListener("input",()=>changed?.({complete:true}));},destroy:()=>{window.__stripeDestroys++;if(target)target.innerHTML="";}};}}),confirmPayment:async options=>{window.__stripeConfirms++;if(window.__holdConfirm)await new Promise(resolve=>window.__releaseConfirm=resolve);return {};}});';
await page.route("**/*",async route=>{
 const req=route.request(),url=new URL(req.url());
 if(req.url()==="https://js.stripe.com/v3/")return route.fulfill({status:200,contentType:"application/javascript",body:stripeScript});
 if(url.origin!==origin)return route.abort();
 let response;
 try{
  if(url.pathname.startsWith("/api/")){
   const request=new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.postData()?{body:req.postData()}:{})});
   response=await asCurrent(()=>url.pathname.endsWith("/payment")?payment(request,f.order.orderId):merchandise(request,(service,account)=>service.getOrder(account,f.order.orderId)));
  }else if(["/stdin.js","/stdin.css"].includes(url.pathname))response=new Response(await readFile(resolve(out,url.pathname.slice(1))),{headers:{"content-type":url.pathname.endsWith(".js")?"application/javascript":"text/css"}});
  else if(url.pathname.endsWith(".ttf"))response=new Response(await readFile(resolve(root,"public"+url.pathname)),{headers:{"content-type":"font/ttf"}});
  else response=new Response('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/stdin.css"></head><body><div id="root"></div><script type="module" src="/stdin.js"></script></body></html>',{headers:{"content-type":"text/html"}});
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 }catch(error){return route.fulfill({status:500,contentType:"application/json",body:JSON.stringify({code:error.code||"SYNTHETIC_SERVER_FAILURE"})});}
});
async function scenario(name,fn){try{await fn();results.push({name,passed:true});return true;}catch(error){results.push({name,passed:false,error:error.message,body:(await page.locator("body").innerText()).slice(0,1500)});return false;}}
try{
 const recovered=await scenario("lost native preparation resumes the same retained operation after lease expiry",async()=>{
  f.control.lose="prepare";await page.goto(origin+"/shop/orders/"+f.order.orderId);await page.getByRole("button",{name:"Continue to test checkout"}).click();
  await page.getByRole("alert").waitFor();assert.equal(f.control.nativeTransactions,1);assert.equal(f.control.prepareCalls,1);
  await page.getByRole("button",{name:"Continue to test checkout"}).click();await page.getByRole("alert").waitFor();assert.equal(f.control.prepareCalls,1);
  f.control.now+=120001;await page.getByRole("button",{name:"Continue to test checkout"}).click();
  await page.getByRole("form",{name:"Secure test payment"}).waitFor();assert.equal(f.control.nativeTransactions,1);assert.equal(f.control.intents,1);
 });
 if(recovered){
  await scenario("browser confirmation alone cannot mark the order paid",async()=>{
   await page.getByLabel("Synthetic test payment details").fill("synthetic");await page.getByRole("button",{name:"Confirm test payment"}).click();
   await page.getByText("Payment confirmation is pending. Check the order status again shortly.").waitFor();assert.equal(f.paidState().status,"quoted");assert.equal(f.paidReceipts(),0);
  });
  await scenario("account switch destroys payment form and ignores late confirmation callback",async()=>{
   await page.getByRole("button",{name:"Continue to test checkout"}).click();await page.getByLabel("Synthetic test payment details").fill("synthetic");
   await page.evaluate(()=>window.__holdConfirm=true);await page.getByRole("button",{name:"Confirm test payment"}).click();await page.waitForFunction(()=>typeof window.__releaseConfirm==="function");
   const calls=f.review.completions;current="clerk:user_other";await page.evaluate(()=>window.__switch());await page.getByRole("alert").waitFor();await page.evaluate(()=>window.__releaseConfirm());await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   assert.equal(await page.getByRole("form",{name:"Secure test payment"}).count(),0);assert.equal(f.review.completions,calls);assert.ok(await page.evaluate(()=>window.__stripeDestroys>0));
  });
  await scenario("fresh server accounting proof updates customer status without persisting a secret",async()=>{
   current=f.account;await page.goto(origin+"/shop/orders/"+f.order.orderId);f.review.paid=true;await page.getByRole("button",{name:"Refresh order status"}).click();
   await page.getByRole("heading",{name:"Payment verified",exact:true}).waitFor();assert.equal(f.paidReceipts(),1);assert.doesNotMatch(f.durable(),/_secret_|clientSecret/);
   for(const width of [1440,390]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:resolve(evidence,"verified-"+width+".png"),fullPage:true});}
   assert.doesNotMatch(await page.locator("body").innerText(),/_secret_|pi_journalfixture|clerk:user_/);
   assert.deepEqual(await page.evaluate(()=>({local:Object.keys(localStorage),session:Object.keys(sessionStorage)})),{local:[],session:[]});
  });
 }
}finally{
 await browser.close();for(const cleanup of cleanups)cleanup();
 const report={provenance:"Sandboxed VPS Chromium; actual React payment components, reviewed runtime, owner mapping, payment journal, same-origin HTTP and SQLite accounting. Clerk ingress, Stripe SDK and native/provider effects are synthetic. No real charge, provider SDK network or configured tenant acceptance.",results,browserErrors:errors};
 await writeFile(resolve(evidence,"results.json"),JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report,null,2));if(results.some(r=>!r.passed)||errors.length)process.exitCode=1;
}
