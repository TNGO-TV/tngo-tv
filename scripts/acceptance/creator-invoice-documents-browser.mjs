import assert from "node:assert/strict";
import {mock} from "node:test";
import {build} from "esbuild";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {creatorDocumentFixture} from "../../tests/support/creator-invoice-document-fixture.mjs";
const root=process.cwd(),output=resolve(root,process.env.TNGO_EVIDENCE_DIR||".sites-runtime/creator-invoice-documents-browser");
await mkdir(output,{recursive:true});
await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import NativeInvoicePanel from "./app/account/billing/native-invoice-panel";import"./app/globals.css";import"./app/account/billing/billing.css";createRoot(document.getElementById("root")).render(<main className="customerBilling"><h1>Billing history</h1><NativeInvoicePanel/></main>);',resolveDir:root,loader:"tsx"},
 bundle:true,conditions:["style"],format:"esm",jsx:"automatic",outfile:resolve(output,"fixture.js"),external:["/studio/portal/*"],plugins:[{name:"synthetic-verified-session",setup(b){
 b.onResolve({filter:/^@clerk\/react$/},()=>({path:"clerk",namespace:"fixture"}));b.onResolve({filter:/account-panel$/},()=>({path:"enabled",namespace:"fixture"}));
 b.onLoad({filter:/.*/,namespace:"fixture"},args=>({loader:"js",resolveDir:root,contents:args.path==="enabled"?"export const useCustomerSessionEnabled=()=>true;":'import{useSyncExternalStore}from"react";const subscribe=f=>{window.addEventListener("fixture-auth",f);return()=>window.removeEventListener("fixture-auth",f)};export function useAuth(){return useSyncExternalStore(subscribe,()=>window.__auth)}'}));
 }}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,executablePath:process.env.TNGO_CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]}),checks=[];
try{for(const width of [390,1440]){
 const cleanups=[],f=await creatorDocumentFixture({after:fn=>cleanups.push(fn),mock}),context=await browser.newContext({viewport:{width,height:1000},acceptDownloads:true}),page=await context.newPage();
 let identity=f.user,failHistory=false,malformedHistory=null,hold=false,release,held,downloads=0;const errors=[];
 page.on("download",()=>downloads++);page.on("pageerror",error=>errors.push(error.message));
 await context.route("**/*",async route=>{
  const request=route.request(),url=new URL(request.url());if(url.origin!=="http://127.0.0.1:5200")return route.abort();
  if(url.pathname==="/account/billing")return route.fulfill({contentType:"text/html",body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.__auth={isLoaded:true,isSignedIn:true,userId:"creator",sessionId:"session1"}</script><script type="module" src="/fixture.js"></script>'});
  if(["/fixture.js","/fixture.css"].includes(url.pathname))return route.fulfill({contentType:url.pathname.endsWith(".js")?"text/javascript":"text/css",body:await readFile(resolve(output,url.pathname.slice(1)))});
  if(url.pathname.startsWith("/studio/portal/"))return route.fulfill({body:await readFile(resolve(root,"public"+url.pathname))});
  if(url.pathname==="/api/account/invoices"){
   if(malformedHistory!==null){const body=JSON.stringify(malformedHistory);malformedHistory=null;return route.fulfill({status:200,contentType:"application/json",body});}
   if(failHistory){failHistory=false;return route.fulfill({status:503,contentType:"application/json",body:'{"code":"INVOICE_HISTORY_UNAVAILABLE"}'});}
   const data=await f.as(identity,()=>f.deps.getCustomerNativeInvoiceHistory(f.db,identity.accountUserId));
   return route.fulfill({contentType:"application/json",body:JSON.stringify(data)});
  }
  if(url.pathname==="/api/account/invoices/"+f.remote.invoice.id+"/document"){
   const native=new Request("https://tngo.tv"+url.pathname,{method:request.method(),headers:{origin:"https://tngo.tv"}});
   const response=await f.as(identity,()=>f.POST(native,f.remote.invoice.id)),body=Buffer.from(await response.arrayBuffer());
   if(hold){hold=false;held?.();await new Promise(resolve=>{release=resolve;});}
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body}).catch(()=>{});
  }
  return route.abort();
 });
 try{
  await page.goto("http://127.0.0.1:5200/account/billing");
  await page.getByRole("button",{name:"Download invoice PDF",exact:true}).waitFor();
  const downloaded=page.waitForEvent("download");await page.getByRole("button",{name:"Download invoice PDF",exact:true}).click();
  const item=await downloaded,path=await item.path();assert.deepEqual(await readFile(path),f.bytes);assert.match(item.suggestedFilename(),/^tngo-creator-test-invoice-in_/);
  await page.getByText("Invoice PDF download started.",{exact:true}).waitFor();
  checks.push({width,name:"Actual Creator invoice UI downloads exact verified private PDF through actual handlers",passed:true});
  f.invoice.invoice_pdf_report_id=false;
  await page.getByRole("button",{name:"Download invoice PDF",exact:true}).click();await page.getByRole("alert").waitFor();assert.equal(downloads,1);
  f.invoice.invoice_pdf_report_id=[901,"Invoice PDF"];
  await page.getByRole("button",{name:"Refresh invoices",exact:true}).click();await page.getByRole("button",{name:"Download invoice PDF",exact:true}).waitFor();
  checks.push({width,name:"Missing native report returns no bytes; explicit refresh recovers",passed:true});
  failHistory=true;await page.getByRole("button",{name:"Refresh invoices",exact:true}).click();await page.getByRole("alert").waitFor();assert.equal(await page.getByText("TEST/2026/001",{exact:true}).count(),0);
  await page.getByRole("button",{name:"Refresh invoices",exact:true}).click();await page.getByText("TEST/2026/001",{exact:true}).waitFor();
  await page.screenshot({path:resolve(output,"creator-invoice-"+width+".png"),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  checks.push({width,name:"Read failure clears protected invoice state; responsive recovery has no overflow",passed:true});
  const validHistory=await f.as(identity,()=>f.deps.getCustomerNativeInvoiceHistory(f.db,identity.accountUserId));
  for(const invalid of [{},{...validHistory,records:[{invoiceId:"in_invalid",status:"observed",native:{}}]},
   {...validHistory,records:[...validHistory.records,...validHistory.records]},
   {...validHistory,records:validHistory.records.map(r=>({...r,native:{...r.native,totalMinor:"10000"}}))}]){
   malformedHistory=invalid;await page.getByRole("button",{name:"Refresh invoices",exact:true}).click();
   await page.getByRole("alert").waitFor();assert.equal(await page.getByText("TEST/2026/001",{exact:true}).count(),0);
   assert.equal(await page.getByRole("button",{name:"Download invoice PDF",exact:true}).count(),0);
   await page.getByRole("button",{name:"Refresh invoices",exact:true}).click();
   await page.getByText("TEST/2026/001",{exact:true}).waitFor();
  }
  checks.push({width,name:"Malformed successful history responses clear private data without crashing and refresh recovers",passed:true});
  hold=true;const waiting=new Promise(resolve=>{held=resolve;});
  await page.getByRole("button",{name:"Download invoice PDF",exact:true}).click();await waiting;
  identity={...f.user,accountUserId:"clerk:user_otherdocument"};
  await page.evaluate(()=>{window.__auth={isLoaded:true,isSignedIn:true,userId:"other",sessionId:"session2"};window.dispatchEvent(new Event("fixture-auth"));});
  await page.getByText("No Creator invoice records are available yet.",{exact:true}).waitFor();release();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(downloads,1);assert.equal(await page.getByText("TEST/2026/001",{exact:true}).count(),0);
  checks.push({width,name:"Account/session switch aborts held PDF response and removes the former account's invoice",passed:true});
  await page.evaluate(()=>{window.__auth={isLoaded:true,isSignedIn:false,userId:null,sessionId:null};window.dispatchEvent(new Event("fixture-auth"));});
  await page.getByText("Sign in to view your invoices.",{exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:"Download invoice PDF",exact:true}).count(),0);
  assert.deepEqual(errors,[]);
 }finally{release?.();await context.close();for(const fn of cleanups.reverse())await fn();mock.restoreAll();}
}}finally{await browser.close();}
const result={scope:"Actual Creator invoice component and API/service/native transport with migrated SQLite and synthetic verified Clerk session, existing Creator provider receipts, Odoo records and PDF. External traffic blocked. No live provider/account/native invoice mutation.",checks};
await writeFile(resolve(output,"results.json"),JSON.stringify(result,null,2)+"\n");console.log(JSON.stringify(result));
