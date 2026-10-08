import assert from "node:assert/strict";
import {build} from "esbuild";
import {createServer} from "node:http";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {merchandiseFixture,account,other} from "../../tests/support/merchandise-fixture.mjs";
import {load} from "../../tests/helpers/studios-fixture.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url)),out=resolve(root,".sites-runtime/merchandise-browser"),evidence=resolve(root,process.env.TNGO_EVIDENCE_DIR||".sites-runtime/evidence/merchandise-browser");
await mkdir(out,{recursive:true});await mkdir(evidence,{recursive:true});
const cleanups=[];const f=await merchandiseFixture({after:fn=>cleanups.push(fn)});let current=account,configured=false,holdInvoice=false,invoiceHeld=null,releaseInvoice=null;
const publicStore={storefront:f.source.storefront,title:"Fixture Creator",status:"ready",products:[{storefrontKey:f.source.storefrontKey,title:f.source.title,kind:f.source.kind,unitPriceMinor:2500,currency:"USD"}],checkout:"not_configured",inventoryAuthority:"odoo"};
await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import{MerchandiseStore,MerchandiseCart,MerchandiseOrder}from"./app/shop/merchandise-client";import"./app/globals.css";import"./app/shop/shop.css";const store='+JSON.stringify(publicStore)+';window.__fixtureSession={isLoaded:true,userId:"user_merchA",sessionId:"session_a"};window.__switchMerchAccount=()=>{window.__fixtureSession={isLoaded:true,userId:"user_merchB",sessionId:"session_b"};window.dispatchEvent(new Event("fixture-auth"));};window.__fixtureInvoiceAborts=0;const originalFetch=window.fetch;window.fetch=(url,options)=>{if(String(url).endsWith("/invoice"))options?.signal?.addEventListener("abort",()=>window.__fixtureInvoiceAborts++);return originalFetch(url,options);};createRoot(document.getElementById("root")).render(location.pathname.startsWith("/shop/orders/")?<MerchandiseOrder orderId={location.pathname.split("/").at(-1)}/>:location.pathname==="/shop/cart"?<MerchandiseCart/>:<MerchandiseStore store={store}/>);',resolveDir:root,sourcefile:"merchandise-fixture.tsx",loader:"tsx"},bundle:true,plugins:[{name:"fixture-account-session",setup(build){
 build.onResolve({filter:/^@clerk\/react$/},()=>({path:"clerk",namespace:"fixture-session"}));
 build.onResolve({filter:/account-panel$/},()=>({path:"account",namespace:"fixture-session"}));
 build.onLoad({filter:/.*/,namespace:"fixture-session"},args=>({loader:"js",resolveDir:root,contents:args.path==="clerk"?'import{useSyncExternalStore}from"react";export function useAuth(){return useSyncExternalStore(fn=>{window.addEventListener("fixture-auth",fn);return()=>window.removeEventListener("fixture-auth",fn);},()=>window.__fixtureSession);}':'export function useCustomerSessionEnabled(){return true;}'}));
 }}],conditions:["style"],external:["/studio/portal/*"],format:"esm",outdir:out,jsx:"automatic",define:{"process.env.NODE_ENV":'"development"',"process.env":"{}"}});
const crypto=await load("lib/server/crypto.ts");
const requests=await load("lib/server/request.ts",{getD1:()=>f.db,getCustomerContext:()=>({user:current?{accountUserId:current}:null}),...crypto});
const body=await load("lib/server/odoo-bridge-body.ts");
const http=await load("lib/server/merchandise-http.ts",{getD1:()=>f.db,getCustomerContext:()=>({user:current?{accountUserId:current}:null}),...requests,...body,...f.policy,createMerchandiseCommerce:()=>configured?f.service:f.api.createMerchandiseCommerce({db:f.db,resolve:async lines=>lines.map(line=>({...f.source,...line}))})});
const cart=await load("app/api/account/merchandise/cart/route.ts",http),orders=await load("app/api/account/merchandise/orders/route.ts",http),order=await load("app/api/account/merchandise/orders/[orderId]/route.ts",{...http,...f.policy});
const invoice=await load("app/api/account/merchandise/orders/[orderId]/invoice/route.ts",http);
const server=createServer(async(req,res)=>{
 try{
  const base="http://127.0.0.1:"+server.address().port,url=new URL(req.url,base);let response;
  if(url.pathname.startsWith("/api/")){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);const data=Buffer.concat(chunks);
   const request=new Request(url,{method:req.method,headers:req.headers,...(data.length?{body:data}:{})});
   const documentRequest=url.pathname.endsWith("/invoice"),route=documentRequest?invoice:url.pathname.endsWith("/cart")?cart:url.pathname.endsWith("/orders")?orders:order;
   response=await route[req.method](request,{params:Promise.resolve({orderId:url.pathname.split("/").at(documentRequest?-2:-1)})});
   if(documentRequest&&holdInvoice){invoiceHeld?.();await new Promise(done=>{releaseInvoice=done;});}
  }else if(["/stdin.js","/stdin.css"].includes(url.pathname))response=new Response(await readFile(resolve(out,url.pathname.slice(1))),{headers:{"content-type":url.pathname.endsWith(".js")?"text/javascript":"text/css"}});
  else if(["/studio/portal/Inter.ttf","/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(url.pathname))response=new Response(await readFile(resolve(root,"public"+url.pathname)),{headers:{"content-type":"font/ttf"}});
  else response=new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/stdin.css"></head><body><div id="root"></div><script type="module" src="/stdin.js"></script></body></html>',{headers:{"content-type":"text/html"}});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.writeHead(500);res.end(error.message);}
});
await new Promise(done=>server.listen(0,"127.0.0.1",done));const base="http://127.0.0.1:"+server.address().port;
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,...(process.env.TNGO_CHROMIUM_PATH?{executablePath:process.env.TNGO_CHROMIUM_PATH}:{}),args:["--no-sandbox","--disable-dev-shm-usage"]});
const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(6000);
await page.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
const results=[],errors=[],downloads=[];page.on("pageerror",error=>errors.push(error.message));page.on("download",download=>downloads.push(download));
async function scenario(name,fn){try{await fn();results.push({name,passed:true});}catch(error){results.push({name,passed:false,error:error.message,body:(await page.locator("body").innerText()).slice(0,2000)});}}
try{
 await scenario("Public product adds to real saved cart while inactive checkout remains disabled",async()=>{
  await page.goto(base+"/shop/creator/fixture");await page.getByRole("button",{name:"Add to cart"}).click();await page.getByRole("status").filter({hasText:"Cart saved."}).waitFor();
  await page.getByRole("button",{name:"Add to cart"}).click();
  await page.getByRole("link",{name:"Your cart",exact:true}).click();await page.getByRole("heading",{name:"Your cart",exact:true}).waitFor();
  await page.getByRole("spinbutton").waitFor();assert.equal(await page.getByRole("spinbutton").inputValue(),"2");
  assert.equal(await page.getByRole("button",{name:"Review test order"}).isDisabled(),true);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM merchandise_orders").get().n,0);
 });
 await scenario("Configured synthetic native transport quotes tax/delivery then verifies payment and refund",async()=>{
  configured=true;await page.getByRole("button",{name:"Reload cart"}).click();
  await page.getByRole("button",{name:"Review test order"}).click();await page.getByRole("heading",{name:"Review your order",exact:true}).waitFor();
  await page.getByText("$59.40",{exact:true}).waitFor();await page.getByRole("button",{name:"Continue to test checkout"}).click();
  await page.getByRole("link",{name:"Open test checkout"}).waitFor();assert.equal(f.control.checkoutCalls,1);
  await f.paid();await page.getByRole("button",{name:"Refresh order status"}).click();await page.getByRole("heading",{name:"Payment verified",exact:true}).waitFor();
  await f.refund();await page.getByRole("button",{name:"Refresh order status"}).click();await page.getByRole("heading",{name:"Partially refunded",exact:true}).waitFor();
  assert.match(await page.locator("body").innerText(),/Verified refund: \$10.00/);
 });
 await scenario("Native invoice and credit-note download return the exact dedicated PDFs",async()=>{
  const original=f.attachInvoice(),credit=f.attachInvoice(401);
  for(const [label,expected,filename] of [["Invoice 1",original.bytes,"tngo-test-invoice-1.pdf"],["Credit note 1",credit.bytes,"tngo-test-credit-1.pdf"]]){
   const awaited=page.waitForEvent("download");await page.getByRole("button",{name:"Download "+label+" PDF",exact:true}).click();
   const download=await awaited;assert.equal(download.suggestedFilename(),filename);assert.deepEqual(await readFile(await download.path()),expected);
   await page.getByRole("alert").filter({hasText:"Invoice PDF download started."}).waitFor();
  }
 });
 await scenario("Missing native PDF and switched-account invoice requests never download another document",async()=>{
  const before=downloads.length,stored=f.records["account.move"][0].invoice_pdf_report_id;
  f.records["account.move"][0].invoice_pdf_report_id=false;
  await page.getByRole("button",{name:"Download Invoice 1 PDF",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"This invoice PDF is unavailable or changed."}).waitFor();assert.equal(downloads.length,before);
  f.records["account.move"][0].invoice_pdf_report_id=stored;const orderUrl=page.url();current=other;
  await page.getByRole("button",{name:"Download Invoice 1 PDF",exact:true}).click();
  await page.getByRole("alert").filter({hasText:"Your account changed."}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Download Invoice 1 PDF",exact:true}).count(),0);assert.equal(downloads.length,before);
  current=account;await page.goto(orderUrl);await page.getByRole("heading",{name:"Partially refunded",exact:true}).waitFor();
 });
 await scenario("Merchandise order fits desktop and mobile without internal identifiers",async()=>{
  await page.getByRole("heading",{name:"Partially refunded",exact:true}).waitFor();
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:1000});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   assert.doesNotMatch(await page.locator("body").innerText(),/clerk:|nativeOrderId|partnerId|providerId|accountScope/);
   await page.screenshot({path:resolve(evidence,"merchandise-order-"+width+".png"),fullPage:true});
  }
 });
 await scenario("Clerk account switch unmounts an in-flight PDF download and prevents stale download",async()=>{
  const before=downloads.length;holdInvoice=true;const held=new Promise(done=>{invoiceHeld=done;});
  await page.getByRole("button",{name:"Download Invoice 1 PDF",exact:true}).click();await held;current=other;
  await page.evaluate(()=>window.__switchMerchAccount());
  await page.waitForFunction(()=>window.__fixtureInvoiceAborts===1);
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByRole("button",{name:"Download Invoice 1 PDF",exact:true}).count(),0);
  holdInvoice=false;releaseInvoice();releaseInvoice=null;
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  assert.equal(downloads.length,before);
 });
 await scenario("Account switch rejects stale cart mutation and hides the previous cart",async()=>{
  current=account;await page.goto(base+"/shop/cart");await page.getByRole("spinbutton").waitFor();current=other;
  await page.getByRole("button",{name:"Remove",exact:true}).click();await page.getByRole("status").filter({hasText:"Your account changed"}).waitFor();
  assert.equal(await page.getByRole("spinbutton").count(),0);assert.equal((await f.service.cart(other)).lines.length,0);
  assert.equal((await f.service.cart(account)).lines[0].quantity,2);
 });
}finally{
 releaseInvoice?.();await browser.close();await new Promise(done=>server.close(done));for(const cleanup of cleanups)cleanup();
 const report={provenance:"VPS Chromium; actual merchandise components, same-origin/account API handlers, migrated SQLite cart/orders and native Odoo contract adapter. Catalog, Clerk hook/identity ingress and native RPC responses are explicit synthetic fixtures; real keyed session boundary and download abort behavior run. No live native orders/payment/dispatch.",results,browserErrors:errors};
 await writeFile(resolve(evidence,"results.json"),JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report,null,2));
 if(results.some(row=>!row.passed)||errors.length)process.exitCode=1;
}
