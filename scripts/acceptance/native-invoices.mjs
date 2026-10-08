// Actual billing page, subscription component, protected handlers and migrated database.
// Native Odoo/provider/identity transport is synthetic; all external browser requests are blocked.
import assert from "node:assert/strict";
import {mock} from "node:test";
import {build} from "esbuild";
import {fileURLToPath} from "node:url";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ts from "typescript";
import {nativeInvoiceFixture} from "../../tests/support/odoo-native-invoice-fixture.mjs";
import {load} from "../../tests/helpers/studios-fixture.mjs";
const repo=fileURLToPath(new URL("../../",import.meta.url));
const output=process.env.TNGO_EVIDENCE_DIR||repo+".sites-runtime/native-invoice-browser";mkdirSync(output,{recursive:true});
const cleanup=[],f=await nativeInvoiceFixture({after:fn=>cleanup.push(fn),mock});
let identity=f.user,failNative=false;
const billing=await load("lib/server/customer-billing.ts",{...f.deps,...await load("lib/server/odoo-academy-order-source.ts",f.cryptoHelpers)});
const api=await load("app/api/account/invoices/route.ts",{...f.deps,getD1:()=>f.db});
const file="app/account/billing/page.tsx",ast=ts.createSourceFile(file,readFileSync(repo+file,"utf8"),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const js=ts.transpileModule(ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getFullText(ast)).join("\n"),{
 fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
const pageModule={exports:{}},deps={React,getD1:()=>f.db,requireCustomerUser:async()=>identity,
 getCustomerBillingHistory:billing.getCustomerBillingHistory,
 getCustomerNativeInvoiceHistory:(...args)=>{if(failNative)throw Error("Synthetic native record outage");return f.deps.getCustomerNativeInvoiceHistory(...args);},
 SiteHeader:()=>React.createElement("header",{style:{padding:20,color:"#A5ADA5",fontSize:12}},"ISOLATED ACCEPTANCE · Synthetic Odoo, Stripe and verified identity · Local migrated SQLite"),
 CreatorSubscriptionPanel:()=>React.createElement("div",{id:"subscription-root"})};
new Function("module","exports",...Object.keys(deps),js)(pageModule,pageModule.exports,...Object.values(deps));
await build({stdin:{contents:`import React from'react';import{createRoot}from'react-dom/client';import{CreatorSubscriptionWorkspace}from'./app/account/billing/subscription-panel';import './app/globals.css';import './app/account/billing/billing.css';createRoot(document.getElementById('subscription-root')).render(<CreatorSubscriptionWorkspace/>);`,resolveDir:repo,loader:"tsx"},
 bundle:true,conditions:["style"],jsx:"automatic",outfile:output+"/fixture.js",define:{"process.env.NODE_ENV":'"production"'},
 external:["/studio/portal/Inter.ttf","/studio/portal/BarlowCondensed-SemiBold.ttf"],plugins:[{name:"unused-session-wrapper",setup(b){
 b.onResolve({filter:/^(@clerk\/react|\.\.\/account-panel)$/},a=>({path:a.path,namespace:"fixture"}));
 b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:"export function useAuth(){throw Error('Wrapper not under test')}export function useCustomerSessionEnabled(){return false}"}));
 }}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,...(process.env.TNGO_CHROMIUM_EXECUTABLE?{executablePath:process.env.TNGO_CHROMIUM_EXECUTABLE}:{}),args:["--no-sandbox"]});
const context=await browser.newContext({viewport:{width:1440,height:1000},locale:"en-US",serviceWorkers:"block"});
const page=await context.newPage();page.setDefaultTimeout(8000);
const pageErrors=[],routeErrors=[],requests=[],checks=[];page.on("pageerror",e=>pageErrors.push(e.message));
await context.route("**/*",async route=>{
 const req=route.request(),url=new URL(req.url());
 try{
  assert.equal(url.origin,"http://127.0.0.1:5193","External browser request");
  if(url.pathname==="/account/billing"){
   const html=renderToStaticMarkup(await f.as(identity,()=>pageModule.exports.default()));
   return route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"><title>Isolated native invoice acceptance</title></head><body>${html}<script src="/fixture.js"></script></body></html>`});
  }
  if(["/fixture.js","/fixture.css"].includes(url.pathname))return route.fulfill({contentType:url.pathname.endsWith(".js")?"text/javascript":"text/css",body:readFileSync(output+url.pathname)});
  if(["/studio/portal/Inter.ttf","/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(url.pathname))return route.fulfill({contentType:"font/ttf",body:readFileSync(repo+"public"+url.pathname)});
  const handler=url.pathname==="/api/account/invoices"?api:url.pathname==="/api/account/subscription"?f.routes.account:null;
  assert.ok(handler,"Unexpected fixture route");
  const request=new Request("https://tngo.tv"+url.pathname+url.search,{method:req.method(),headers:{origin:"https://tngo.tv","content-type":"application/json"},
   ...(req.method()==="POST"?{body:req.postData()}:{})});
  const response=await f.as(identity,()=>handler[req.method()](request));
  requests.push({path:url.pathname,method:req.method(),status:response.status,cacheControl:response.headers.get("cache-control")});
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 }catch(error){routeErrors.push(error.message);return route.fulfill({status:500,json:{fixtureError:true}});}
});
const go=async()=>{
 await page.goto("http://127.0.0.1:5193/account/billing");
 await page.getByRole("heading",{name:"Odoo invoice records",exact:true}).waitFor();
 await page.getByRole("button",{name:"Refresh billing",exact:true}).waitFor();
 await page.evaluate(async()=>{
  const fonts=await Promise.all([document.fonts.load("400 16px Inter"),document.fonts.load('600 32px "Barlow Condensed"')]);
  if(!fonts.every(g=>g.length&&g.every(f=>f.status==="loaded")))throw Error("Approved fonts unavailable");
 });
};
const shot=async name=>{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:output+"/"+name+".png",fullPage:true});};
try{
 await go();await page.getByRole("heading",{name:"Invoice not linked",exact:true}).waitFor();
 checks.push("No invoice number or payment match is fabricated before native observation");
 await f.observe();await go();
 await page.getByRole("heading",{name:"TEST/2026/001",exact:true}).waitFor();
 await page.getByText("Payment records match this observation.",{exact:true}).waitFor();
 await shot("linked-desktop");
 for(const width of [768,390,320]){await page.setViewportSize({width,height:900});await shot("linked-"+width);}
 checks.push("Actual BillingPage shows exact native invoice number and verified USD100 source, responsive at1440/768/390/320");
 await f.refund(2500);await go();
 await page.getByText("A newer payment update needs invoice reconciliation.",{exact:true}).waitFor();
 await page.getByText("Payment reconciliation is pending.",{exact:true}).waitFor();
 await shot("refund-pending-mobile");
 f.credit(502,25);await f.observe();await go();
 await page.getByText("Posted credit notes: $25.00",{exact:true}).waitFor();
 await page.getByText("Payment records match this observation.",{exact:true}).waitFor();
 await shot("refund-linked-mobile");
 checks.push("Provider refund first marks old invoice observation pending; scoped native credit read restores exact reconciliation");
 failNative=true;await go();
 await page.getByRole("alert").filter({hasText:"Invoice records could not load"}).waitFor();
 assert.equal(await page.getByRole("heading",{name:"TEST/2026/001",exact:true}).count(),0);
 await page.getByRole("button",{name:"Cancel at period end",exact:true}).click();
 await page.getByRole("status").filter({hasText:"Cancellation is confirmed"}).waitFor();
 await shot("invoice-error-subscription-cancel-mobile");
 failNative=false;await go();await page.getByRole("heading",{name:"TEST/2026/001",exact:true}).waitFor();
 checks.push("Invoice outage hides stale native records while actual subscription cancellation remains functional; reload recovers");
 identity={...f.user,accountUserId:"clerk:user_other"};await go();
 await page.getByText("No Creator invoice records are available yet.",{exact:true}).waitFor();
 const other=await page.evaluate(async()=>{const r=await fetch("/api/account/invoices");return {status:r.status,body:await r.json()};});
 assert.equal(other.status,200);assert.deepEqual(other.body.records,[]);
 identity=null;assert.equal(await page.evaluate(async()=>(await fetch("/api/account/invoices")).status),401);
 checks.push("Same-email other account sees no native invoices and anonymous API is denied");
 assert.deepEqual(pageErrors,[]);assert.deepEqual(routeErrors,[]);
 assert.ok(requests.every(r=>r.cacheControl==="private, no-store"));
 writeFileSync(output+"/browser-checks.json",JSON.stringify({passed:checks.length,failed:0,checks,browser:await browser.version(),requests,pageErrors,routeErrors,
 provenance:{actual:["BillingPage","CreatorSubscriptionWorkspace","Protected invoice/subscription handlers","Native invoice read adapter","Committed source receipts","Migrated SQLite","Approved bundled fonts/CSS"],
 synthetic:["Verified identities","Odoo/Stripe transport","Shared site header","Invoice read failure"],productionWrites:0,externalBrowserRequests:0,
 notCovered:["Live native invoice records","Native invoice creation/posting","Real Clerk login","Live payments","Deployed Worker"]}},null,2)+"\n");
 console.log(JSON.stringify({passed:checks.length,failed:0,output}));
}catch(error){await page.screenshot({path:output+"/failure.png",fullPage:true}).catch(()=>{});
 writeFileSync(output+"/failure.json",JSON.stringify({error:error.stack,checks,pageErrors,routeErrors,requests},null,2));throw error;
}finally{await browser.close();mock.reset();for(const fn of cleanup.reverse())await fn();}
