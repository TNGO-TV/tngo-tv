import assert from "node:assert/strict";
import {build} from "esbuild";
import {createServer} from "node:http";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {merchandiseFixture,account,other} from "../../tests/support/merchandise-fixture.mjs";
import {shippingFixture} from "../../tests/support/merchandise-shipping-fixture.mjs";
import {load} from "../../tests/helpers/studios-fixture.mjs";
const shippingMode=process.env.TNGO_MERCHANDISE_SHIPPING==="1";
const root=fileURLToPath(new URL("../../",import.meta.url)),out=resolve(process.env.TNGO_BROWSER_RUNTIME_DIR||resolve(root,".sites-runtime/merchandise-browser")),evidence=resolve(root,process.env.TNGO_EVIDENCE_DIR||".sites-runtime/evidence/merchandise-browser");
await mkdir(out,{recursive:true});await mkdir(evidence,{recursive:true});
const cleanups=[];const fixtureContext={after:fn=>cleanups.push(fn)};const f=shippingMode?await shippingFixture(fixtureContext,{configured:false}):await merchandiseFixture(fixtureContext);let current=account,configured=shippingMode,holdInvoice=false,invoiceHeld=null,releaseInvoice=null,holdDelivery=false,deliveryHeld=null,releaseDelivery=null;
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
const customerRoutes=await load("lib/server/merchandise-customer-routes.ts",f.policy);
const cart=await load("app/api/account/merchandise/cart/route.ts",{...http,...customerRoutes}),orders=await load("app/api/account/merchandise/orders/route.ts",{...http,...customerRoutes}),order=await load("app/api/account/merchandise/orders/[orderId]/route.ts",{...http,...customerRoutes,...f.policy});
const invoice=await load("app/api/account/merchandise/orders/[orderId]/invoice/route.ts",{...http,...customerRoutes});
const server=createServer(async(req,res)=>{
 try{
  const base="http://127.0.0.1:"+server.address().port,url=new URL(req.url,base);let response;
  if(url.pathname.startsWith("/api/")){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);const data=Buffer.concat(chunks);
   const request=new Request(url,{method:req.method,headers:req.headers,...(data.length?{body:data}:{})});
   const documentRequest=url.pathname.endsWith("/invoice"),route=documentRequest?invoice:url.pathname.endsWith("/cart")?cart:url.pathname.endsWith("/orders")?orders:order;
   response=await route[req.method](request,{params:Promise.resolve({orderId:url.pathname.split("/").at(documentRequest?-2:-1)})});
   if(documentRequest&&holdInvoice){invoiceHeld?.();await new Promise(done=>{releaseInvoice=done;});}
   if(holdDelivery&&data.length&&JSON.parse(data).action==="delivery_options"){deliveryHeld?.();await new Promise(done=>{releaseDelivery=done;});}
  }else if(["/stdin.js","/stdin.css"].includes(url.pathname))response=new Response(await readFile(resolve(out,url.pathname.slice(1))),{headers:{"content-type":url.pathname.endsWith(".js")?"text/javascript":"text/css"}});
  else if(["/studio/portal/Inter.ttf","/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(url.pathname))response=new Response(await readFile(resolve(root,"public"+url.pathname)),{headers:{"content-type":"font/ttf"}});
  else response=new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/stdin.css"></head><body><div id="root"></div><script type="module" src="/stdin.js"></script></body></html>',{headers:{"content-type":"text/html"}});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.writeHead(500);res.end(error.message);}
});
await new Promise(done=>server.listen(0,"127.0.0.1",done));const base="http://127.0.0.1:"+server.address().port;
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,chromiumSandbox:true,...(process.env.TNGO_CHROMIUM_PATH?{executablePath:process.env.TNGO_CHROMIUM_PATH}:{}),args:["--disable-dev-shm-usage"]});
const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(6000);
await page.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
const results=[],errors=[],downloads=[];page.on("pageerror",error=>errors.push(error.message));page.on("download",download=>downloads.push(download));
async function scenario(name,fn){try{await fn();results.push({name,passed:true});}catch(error){results.push({name,passed:false,error:error.message,body:(await page.locator("body").innerText()).slice(0,2000)});}}
try{
 if(shippingMode){
  const initial=await f.start(),orderUrl=base+"/shop/orders/"+initial.orderId;
  await scenario("Initial order read outage offers an explicit working reload control",async()=>{
   let fail=true;const api=base+"/api/account/merchandise/orders/"+initial.orderId;
   const outage=route=>{if(fail&&route.request().method()==="GET"){fail=false;return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({code:"UNAVAILABLE"})});}return route.continue();};
   await page.route(api,outage);await page.goto(orderUrl);
   await page.getByRole("button",{name:"Reload order",exact:true}).click();
   await page.getByRole("heading",{name:"Choose delivery",exact:true}).waitFor();
   await page.unroute(api,outage);
  });
  await scenario("Delivery mutation and recovery-read outage clears private state and can reload",async()=>{
   const api=base+"/api/account/merchandise/orders/"+initial.orderId;let post=true,get=false;
   const outage=route=>{
    if(post&&route.request().method()==="POST"){post=false;get=true;return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({code:"UNAVAILABLE"})});}
    if(get&&route.request().method()==="GET"){get=false;return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({code:"UNAVAILABLE"})});}
    return route.continue();
   };
   await page.route(api,outage);await page.getByRole("button",{name:"Load delivery methods"}).click();
   await page.getByRole("button",{name:"Reload order",exact:true}).waitFor();
   assert.equal(await page.getByText("12 Test Way",{exact:false}).count(),0);
   await page.getByRole("button",{name:"Reload order",exact:true}).click();
   await page.getByRole("heading",{name:"Choose delivery",exact:true}).waitFor();
   await page.unroute(api,outage);assert.equal(f.control.wizardCreates,0);
  });
  await scenario("Physical order exposes explicit delivery address with no invented totals or checkout",async()=>{
   await page.goto(orderUrl);await page.getByRole("heading",{name:"Choose delivery",exact:true}).waitFor();
   assert.equal(await page.getByRole("button",{name:"Continue to test checkout"}).count(),0);
   await page.getByRole("button",{name:"Load delivery methods"}).click();
   await page.getByRole("radio",{name:"Fixture ground delivery"}).check();
   f.control.lostWizardCreate=true;await page.getByRole("button",{name:"Get delivery price"}).click();
   await page.getByRole("heading",{name:"Delivery price pending",exact:true}).waitFor();
   assert.equal(f.control.wizardCreates,1);
   await page.getByRole("button",{name:"Get delivery price"}).click();
   await page.getByRole("heading",{name:"Review delivery price",exact:true}).waitFor();
   assert.equal(f.control.wizardCreates,1);
  });
  await scenario("Native delivery confirmation remains visibly inactive without the installed bridge",async()=>{
   await page.getByRole("checkbox",{name:"I reviewed this delivery method and price."}).check();
   assert.equal(await page.getByRole("button",{name:"Apply delivery method"}).isDisabled(),true);
   await page.getByText("Delivery selection is not connected yet. No delivery method has been applied.").waitFor();
   assert.equal(f.control.guardCalls,0);
   for(const width of [1440,390]){
    await page.setViewportSize({width,height:1000});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    assert.doesNotMatch(await page.locator("body").innerText(),/clerk:|nativeOrderId|partnerId|providerId|accountScope|Fingerprint/);
    await page.screenshot({path:resolve(evidence,"merchandise-delivery-inactive-"+width+".png"),fullPage:true});
   }
  });
  await scenario("Clerk switch hides the private address and ignores a delayed delivery-options response",async()=>{
   holdDelivery=true;const held=new Promise(done=>{deliveryHeld=done;});
   await page.getByRole("button",{name:"Load delivery methods"}).click();await held;current=other;
   await page.evaluate(()=>window.__switchMerchAccount());await page.getByRole("alert").waitFor();
   assert.equal(await page.getByText("12 Test Way",{exact:false}).count(),0);
   holdDelivery=false;releaseDelivery();releaseDelivery=null;
   await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   assert.equal(await page.getByRole("radio").count(),0);assert.equal(f.control.guardCalls,0);
   current=account;f.transport.confirmTestDelivery=f.native.guardedMerchandiseDeliveryBridge(f.transport.rpc);
   f.records["sale.order"][0].tngo_merchandise_test_order=true; // synthetic explicit provisioning only
   await page.goto(orderUrl);await page.getByRole("heading",{name:"Review delivery price",exact:true}).waitFor();
  });
  await scenario("Native price change cannot apply the previously reviewed rate",async()=>{
   f.control.rate=7;
   assert.equal(await page.getByRole("button",{name:"Apply delivery method"}).isDisabled(),true);
   await page.getByRole("checkbox",{name:"I reviewed this delivery method and price."}).check();
   await page.getByRole("button",{name:"Apply delivery method"}).click();
   await page.getByRole("heading",{name:"Choose delivery",exact:true}).waitFor();
   assert.equal(f.records["sale.order.line"].filter(row=>row.is_delivery).length,0);
   await page.getByRole("button",{name:"Load delivery methods"}).click();await page.getByRole("radio",{name:"Fixture ground delivery"}).check();
   await page.getByRole("button",{name:"Get delivery price"}).click();
   await page.getByText("Fixture ground delivery: $7.00 USD",{exact:true}).waitFor();
   assert.equal(await page.getByRole("checkbox",{name:"I reviewed this delivery method and price."}).isChecked(),false);
   await page.screenshot({path:resolve(evidence,"merchandise-delivery-price-review-390.png"),fullPage:true});
  });
  await scenario("Lost native confirmation reply reconciles its receipt without repeating the native write",async()=>{
   f.control.lostConfirm=true;await page.getByRole("checkbox",{name:"I reviewed this delivery method and price."}).check();
   await page.getByRole("button",{name:"Apply delivery method"}).click();
   await page.getByRole("heading",{name:"Delivery confirmation pending",exact:true}).waitFor();
   const calls=f.control.guardCalls;await page.getByRole("button",{name:"Check delivery confirmation"}).click();
   await page.getByRole("heading",{name:"Review your order",exact:true}).waitFor();
   await page.getByText("$61.56",{exact:true}).waitFor();
   assert.equal(f.control.guardCalls,calls);assert.equal(f.control.checkoutCalls,0);
   assert.equal(await page.getByRole("button",{name:"Continue to test checkout"}).isEnabled(),true);
   await page.screenshot({path:resolve(evidence,"merchandise-delivery-applied-390.png"),fullPage:true});
  });
  await scenario("Changed address can be reviewed with a new rate while old receipt remains preserved",async()=>{
   const previous=structuredClone(f.records["sale.order"][0].tngo_delivery_confirmation),calls=f.control.guardCalls;
   f.records["res.partner"][0].street="34 New Test Way";f.control.rate=5;
   await page.getByRole("button",{name:"Continue to test checkout"}).click();
   await page.getByRole("alert").waitFor();assert.equal(f.control.checkoutCalls,0);
   await page.getByRole("button",{name:"Change delivery method",exact:true}).click();
   await page.getByRole("heading",{name:"Choose delivery",exact:true}).waitFor();
   await page.getByText("34 New Test Way",{exact:false}).waitFor();
   assert.equal(await page.getByText("$61.56",{exact:true}).count(),0);
   assert.equal(await page.getByRole("button",{name:"Continue to test checkout"}).count(),0);
   await page.getByRole("radio",{name:"Fixture ground delivery"}).check();
   await page.getByRole("button",{name:"Get delivery price"}).click();
   await page.getByText("Fixture ground delivery: $5.00 USD",{exact:true}).waitFor();
   assert.equal(await page.getByRole("button",{name:"Apply delivery method"}).isDisabled(),true);
   await page.getByRole("checkbox",{name:"I reviewed this delivery method and price."}).check();
   await page.getByRole("button",{name:"Apply delivery method"}).click();
   await page.getByRole("heading",{name:"Review your order",exact:true}).waitFor();
   await page.getByText("$59.40",{exact:true}).waitFor();
   assert.equal(f.control.guardCalls,calls+1);assert.equal(f.control.wizardCreates,1);
   assert.deepEqual(f.records["sale.order"][0].tngo_delivery_confirmation.history,[previous]);
   assert.equal(f.records["sale.order.line"].filter(row=>row.is_delivery).length,1);
   await page.screenshot({path:resolve(evidence,"merchandise-delivery-reselected-390.png"),fullPage:true});
  });
  await scenario("Reconfirmed delivery unlocks exact test checkout and hides re-selection after payment starts",async()=>{
   await page.getByRole("button",{name:"Continue to test checkout"}).click();
   await page.getByRole("link",{name:"Open test checkout"}).waitFor();
   assert.equal(f.control.checkoutCalls,1);
   assert.equal(await page.getByRole("button",{name:"Change delivery method",exact:true}).count(),0);
  });
  await scenario("Cross-origin delivery request is rejected before touching native records",async()=>{
   const latest=await f.service.getOrder(account,initial.orderId),before=f.calls.length;
   const response=await order.POST(new Request(base+"/api/account/merchandise/orders/"+initial.orderId,{method:"POST",headers:{origin:"https://foreign.fixture.test","content-type":"application/json"},body:JSON.stringify({action:"delivery_confirm",...f.body(latest)})}),{params:Promise.resolve({orderId:initial.orderId})});
   assert.equal(response.status,403);assert.equal(f.calls.length,before);
  });
 }else{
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
 await scenario("A verified dispute is visible on mobile and desktop and clears only after fresh proof",async()=>{
  f.stripe["/v1/charges/ch_merchFixture"].disputed=true;
  await page.getByRole("button",{name:"Refresh order status"}).click();
  await page.getByRole("heading",{name:"Payment disputed",exact:true}).waitFor();
  await page.getByRole("status").filter({hasText:"Settlement is on hold."}).waitFor();
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:1000});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   await page.screenshot({path:resolve(evidence,"merchandise-disputed-"+width+".png"),fullPage:true});
  }
  f.stripe["/v1/charges/ch_merchFixture"].disputed=false;
  await page.getByRole("button",{name:"Refresh order status"}).click();
  await page.getByRole("heading",{name:"Partially refunded",exact:true}).waitFor();
  assert.equal(await page.getByText("This payment is disputed. Settlement is on hold.",{exact:true}).count(),0);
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
 }
}finally{
 releaseInvoice?.();releaseDelivery?.();await browser.close();await new Promise(done=>server.close(done));for(const cleanup of cleanups)cleanup();
 const report={mode:shippingMode?"shipping":"merchandise",nativeAddonExecution:"Shipping bridge is a synthetic native contract; actual addon source has separate offline ORM tests. Real Odoo/PostgreSQL execution is not claimed.",provenance:"VPS Chromium; actual merchandise components, same-origin/account API handlers, migrated SQLite cart/orders and native Odoo contract adapter. Catalog, Clerk hook/identity ingress and native RPC responses are explicit synthetic fixtures; real keyed session boundary and download abort behavior run. No live native orders/payment/dispatch.",results,browserErrors:errors};
 await writeFile(resolve(evidence,"results.json"),JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report,null,2));
 if(results.some(row=>!row.passed)||errors.length)process.exitCode=1;
}
