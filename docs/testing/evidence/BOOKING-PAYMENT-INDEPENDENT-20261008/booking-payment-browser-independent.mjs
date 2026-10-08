// Real booking page/components and handlers; synthetic native reader and verified identities.
import assert from "node:assert/strict";
import {mock} from "node:test";
import {build} from "esbuild";
import {fileURLToPath} from "node:url";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ts from "typescript";
import {bookingPaymentFixture} from '/srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008/tests/support/booking-payment-fixture.mjs';
const repo='/srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008/';
const output=process.env.TNGO_EVIDENCE_DIR||repo+".sites-runtime/booking-payment-browser";mkdirSync(output,{recursive:true});
const cleanup=[],f=await bookingPaymentFixture({after:fn=>cleanup.push(fn),mock});
let identity=f.customer,failReads=false,malformedReads=false,holdNextRead=false,releaseRead=null,notifyHeld=null;
function loadPage(file,instructor){
 const source=readFileSync(repo+file,"utf8"),ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const code=ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getFullText(ast)).join("\n");
 const js=ts.transpileModule(code,{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
 const pageModule={exports:{}},deps={React,requireCustomerUser:async()=>identity,
 SiteHeader:()=>React.createElement("header",{style:{padding:20,color:"#A5ADA5",borderBottom:"1px solid #303630",fontSize:12}},
 "ISOLATED ACCEPTANCE · Synthetic native Odoo transport and verified identity · Local migrated SQLite"),
 BookingPanel:()=>React.createElement("div",{id:"booking-root","data-instructor":String(instructor)})};
 new Function("module","exports",...Object.keys(deps),js)(pageModule,pageModule.exports,...Object.values(deps));
 return pageModule.exports.default;
}
const pages={"/account/bookings":loadPage("app/account/bookings/page.tsx",false),
 "/course-studio/bookings":loadPage("app/course-studio/bookings/page.tsx",true)};
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import BookingPanel from'./app/account/bookings/booking-panel';import './app/globals.css';import './app/account/billing/billing.css';const el=document.getElementById('booking-root');createRoot(el).render(<BookingPanel instructor={el.dataset.instructor==='true'}/>);`,resolveDir:repo,loader:"tsx"},
 bundle:true,conditions:["style"],jsx:"automatic",outfile:output+"/fixture.js",define:{"process.env.NODE_ENV":'"production"'},
 external:["/studio/portal/Inter.ttf","/studio/portal/BarlowCondensed-SemiBold.ttf"],plugins:[{name:"unused-session-wrapper",setup(b){
 b.onResolve({filter:/^(@clerk\/react|\.\.\/account-panel)$/},a=>({path:a.path,namespace:"fixture"}));
 b.onLoad({filter:/.*/,namespace:"fixture"},()=>({resolveDir:repo,contents:"import{useSyncExternalStore}from'react';export function useAuth(){return useSyncExternalStore(callback=>{window.addEventListener('fixture-session',callback);return()=>window.removeEventListener('fixture-session',callback)},()=>window.__bookingAuth)}export function useCustomerSessionEnabled(){return true}"}));
 }}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,...(process.env.TNGO_CHROMIUM_EXECUTABLE?{executablePath:process.env.TNGO_CHROMIUM_EXECUTABLE}:{}),args:["--no-sandbox","--disable-dev-shm-usage"]});
const context=await browser.newContext({viewport:{width:1440,height:1000},locale:"en-US",timezoneId:"America/Los_Angeles",serviceWorkers:"block"});
const page=await context.newPage();page.setDefaultTimeout(8000);
const pageErrors=[],routeErrors=[],requests=[],checks=[];page.on("pageerror",e=>pageErrors.push(e.message));
await context.route("**/*",async route=>{
 const req=route.request(),url=new URL(req.url());
 try{
  assert.equal(url.origin,"http://127.0.0.1:5193","External browser network is prohibited");
  if(pages[url.pathname]){
   const markup=renderToStaticMarkup(await pages[url.pathname]());
   return route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"><title>Isolated booking acceptance</title></head><body>${markup}<script>window.__bookingAuth=${JSON.stringify({isLoaded:true,isSignedIn:Boolean(identity),userId:identity?.accountUserId,sessionId:"fixture_"+identity?.accountUserId})}</script><script src="/fixture.js"></script></body></html>`});
  }
  if(["/fixture.js","/fixture.css"].includes(url.pathname))return route.fulfill({contentType:url.pathname.endsWith(".js")?"text/javascript":"text/css",body:readFileSync(output+url.pathname)});
  if(["/studio/portal/Inter.ttf","/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(url.pathname))return route.fulfill({contentType:"font/ttf",body:readFileSync(repo+"public"+url.pathname)});
  const handler=url.pathname==="/api/account/bookings"?f.routes.customer:url.pathname==="/api/academy-studio/bookings"?f.routes.instructor:null;
  assert.ok(handler,"Unexpected fixture URL");
  const request=new Request("https://tngo.tv"+url.pathname+url.search,{method:req.method(),headers:{origin:"https://tngo.tv","content-type":"application/json"},
   ...(req.method()==="POST"?{body:req.postData()}:{})});
  const hold=holdNextRead&&req.method()==="GET";if(hold)holdNextRead=false;
  const prepare=f.db.prepare;let response;
  if(failReads&&req.method()==="GET")f.db.prepare=()=>{throw Error("Synthetic read outage")};
  try{response=await f.as(identity,()=>handler[req.method()](request));}finally{f.db.prepare=prepare;}
  if(malformedReads&&req.method()==="GET")response=Response.json({},{headers:{"cache-control":"private, no-store"}});
  if(hold){notifyHeld?.();await new Promise(resolve=>{releaseRead=resolve;});}
  requests.push({method:req.method(),status:response.status,path:url.pathname,cacheControl:response.headers.get("cache-control")});
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 }catch(e){routeErrors.push(e.message);return route.fulfill({status:500,json:{fixtureError:true}});}
});
const goto=async(instructor=false)=>{
 await page.goto("http://127.0.0.1:5193"+(instructor?"/course-studio/bookings":"/account/bookings"));
 await page.getByRole("button",{name:"Refresh bookings",exact:true}).waitFor();
 await page.evaluate(async()=>{
  const faces=await Promise.all([document.fonts.load("400 16px Inter"),document.fonts.load('600 32px "Barlow Condensed"')]);
  if(!faces.every(g=>g.length&&g.every(f=>f.status==="loaded")))throw Error("Approved fonts not loaded");
 });
};
const refresh=async()=>{const response=page.waitForResponse(r=>r.url().includes("/api/")&&r.request().method()==="GET");await page.getByRole("button",{name:"Refresh bookings",exact:true}).focus();await page.keyboard.press("Enter");await response;};
const shot=async name=>{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:output+"/"+name+".png",fullPage:true});};
try{
 const id=f.bookingId;
 await goto();await page.getByRole("heading",{name:"Confirmed",exact:true}).waitFor();
 await page.getByText("No provider data measurement is recorded yet.",{exact:true}).waitFor();
 await page.getByText("Data charge: unpriced. No tariff or monetary data charge is configured.",{exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:/Reserve|Book now/}).count(),0);
 checks.push("Actual customer page shows verified native status, no fabricated measurements, and unavailable new reservations");

 await f.reconcile();await refresh();await page.getByText("Payment: Paid.",{exact:true}).waitFor();
 await page.getByText("Booking total: $123.45. Paid: $123.45. Refunded: $0.00.",{exact:true}).waitFor();
 await page.getByRole("heading",{name:"Payment — test record",exact:true}).waitFor();
 checks.push("Actual customer payment UI displays exact paid native gross and explicit test record from closed Odoo/Stripe transport and immutable ledger");

 const m=await f.measurement(id,{quantityBytes:2048});await f.usage(m);await refresh();
 await page.getByText("2,048 measured bytes (1 source measurement).",{exact:true}).waitFor();
 const corrected=await f.measurement(id,{sourceVersion:2,quantityBytes:1024});await f.usage(corrected);await refresh();
 await page.getByText("1,024 measured bytes (1 source measurement).",{exact:true}).waitFor();
 assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_usage").get().n,2);
 await shot("customer-desktop");
 checks.push("Provider-backed measurement and correction update displayed totals while preserving both immutable source revisions");

 for(const width of [768,390,320]){await page.setViewportSize({width,height:900});await shot("customer-"+width);}
 await page.getByRole("button",{name:"Request cancellation",exact:true}).click();
 await page.getByRole("status").filter({hasText:"booking remains active until Odoo confirms"}).waitFor();
 await page.getByText("Cancellation requested — awaiting native confirmation.",{exact:true}).waitFor();
 await page.getByRole("heading",{name:"Confirmed",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Request cancellation",exact:true}).count(),0);
 await shot("cancellation-pending-mobile");
 f.status("cancelled");await f.observe();await f.reconcile();await refresh();
 await page.getByRole("heading",{name:"Canceled",exact:true}).waitFor();
 await page.getByText("Cancellation confirmed.",{exact:true}).waitFor();
 await page.getByText("Booking cancellation does not confirm a payment refund.",{exact:true}).waitFor();
 await page.getByText("Payment: Paid.",{exact:true}).waitFor();
 await shot("cancellation-confirmed-mobile");
 checks.push("Request remains pending and original booking active until actual native observation confirms cancellation");

 identity=f.user;await goto(true);
 await page.getByText(/Instructor monthly fee: \$0/).waitFor();
 assert.equal(await page.getByRole("button",{name:"Request cancellation",exact:true}).count(),0);
 await shot("instructor-mobile");
 await page.setViewportSize({width:1440,height:1000});await shot("instructor-desktop");
 checks.push("Instructor view uses current exact-subject membership and preserves zero monthly fee,18% policy and null monetary deductions");

 await page.getByText("Platform share: $22.22. Instructor share: $101.23. These amounts reflect recorded refunds; no payout has been released.",{exact:true}).waitFor();
 f.refund(100);await f.reconcile();await refresh();
 await page.getByText("Payment: Partially refunded.",{exact:true}).waitFor();
 await page.getByText("Platform share: $22.04. Instructor share: $100.41. These amounts reflect recorded refunds; no payout has been released.",{exact:true}).waitFor();
 f.charge.disputed=true;await f.reconcile();await refresh();
 await page.getByText("This payment is disputed. Settlement is on hold.",{exact:true}).waitFor();
 await shot("instructor-disputed");
 f.charge.disputed=false;await f.reconcile();await refresh();await page.getByText("Payment: Partially refunded.",{exact:true}).waitFor();
 assert.equal(await page.getByText("This payment is disputed. Settlement is on hold.",{exact:true}).count(),0);
 checks.push("Actual instructor UI reconciles18% integer gross/refund allocation and dispute hold/clear without releasing payouts");
 f.refund(12245,503);await f.reconcile();await refresh();await page.getByText("Payment: Refunded.",{exact:true}).waitFor();
 await page.getByText("Booking total: $123.45. Paid: $123.45. Refunded: $123.45.",{exact:true}).waitFor();
 assert.equal(await page.getByText("Booking cancellation does not confirm a payment refund.",{exact:true}).count(),0);
 await page.setViewportSize({width:390,height:900});await shot("instructor-refunded-mobile");
 checks.push("Exact full refund conserves gross and displays zero remaining shares at responsive390px");

 malformedReads=true;await refresh();await page.getByRole("alert").waitFor();
 assert.equal(await page.getByRole("region",{name:"Booking payment",exact:true}).count(),0);
 malformedReads=false;await refresh();await page.getByText("Payment: Refunded.",{exact:true}).waitFor();
 assert.equal(await page.getByRole("alert").count(),0);
 checks.push("Malformed HTTP200 history produces a recovery alert and clears stale payment without crashing");
 failReads=true;await refresh();await page.getByRole("alert").filter({hasText:"Your bookings could not load"}).waitFor();
 assert.equal(await page.getByRole("heading",{name:"Canceled",exact:true}).count(),0);
 failReads=false;await refresh();await page.getByRole("heading",{name:"Canceled",exact:true}).waitFor();
 assert.equal(await page.getByRole("alert").count(),0);
 checks.push("API read outage clears stale booking state; Refresh bookings recovers");

 identity=f.customer;await goto();await page.getByText("Payment: Refunded.",{exact:true}).waitFor();
 const held=new Promise(resolve=>{notifyHeld=resolve;});holdNextRead=true;
 await page.getByRole("button",{name:"Refresh bookings",exact:true}).click();await held;
 identity={...f.customer,accountUserId:"clerk:user_switched"};
 await page.evaluate(userId=>{window.__bookingAuth={isLoaded:true,isSignedIn:true,userId,sessionId:"new_session"};window.dispatchEvent(new Event("fixture-session"));},identity.accountUserId);
 await page.getByText("No verified booking records are available for this account.",{exact:true}).waitFor();
 const stale=page.waitForTimeout(100);releaseRead();await stale;
 assert.equal(await page.getByText("Payment: Refunded.",{exact:true}).count(),0);
 checks.push("Actual keyed session wrapper aborts an old customer's pending response across account switch");
 identity=f.user;await goto(true);
 f.raw.prepare("UPDATE channel_memberships SET status='revoked',revoked_by='owner@fixture.test',revoked_at=CURRENT_TIMESTAMP,revocation_reason='Fixture' WHERE channel_id=?").run(f.channelId);
 await refresh();await page.getByText("No verified booking records are available for this account.",{exact:true}).waitFor();
 identity={...f.customer,accountUserId:"clerk:user_other"};await goto();
 await page.getByText("No verified booking records are available for this account.",{exact:true}).waitFor();
 const denied=await page.evaluate(async bookingId=>{
  const r=await fetch("/api/account/bookings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"request_cancellation",bookingId})});
  return r.status;
 },id);
 assert.equal(denied,404);
 identity=null;assert.equal(await page.evaluate(async()=>(await fetch("/api/account/bookings")).status),401);
 checks.push("Instructor revocation removes history; same-email other customer sees no records and cannot cancel; anonymous receives401");

 assert.deepEqual(pageErrors,[]);assert.deepEqual(routeErrors,[]);
 assert.ok(requests.every(r=>r.cacheControl==="private, no-store"));
 writeFileSync(output+"/browser-checks.json",JSON.stringify({passed:checks.length,failed:0,checks,browser:await browser.version(),requests,
  provenance:{actual:["Customer/instructor page renders","BookingPanel/ClerkBookings/BookingWorkspace React","Protected API handlers","Native appointment and booking payment readers/closed JSON2 transport","Migrated SQLite","Audit/outbox","Bundled approved fonts/CSS"],
   synthetic:["Verified identities","Odoo native record transport","Provider measurements","Stripe PI/Charge/refund transport","Shared site header","Database failure"],liveWrites:0,externalBrowserRequests:0,
   notCovered:["Native live reservation","Native live cancellation","Real provider metering","Real Clerk sign-in","Deployed Worker"]},
  pageErrors,routeErrors},null,2)+"\n");
 console.log(JSON.stringify({passed:checks.length,failed:0,output}));
}catch(error){
 await page.screenshot({path:output+"/failure.png",fullPage:true}).catch(()=>{});
 writeFileSync(output+"/failure.json",JSON.stringify({error:error.stack,checks,pageErrors,routeErrors,requests},null,2));throw error;
}finally{await browser.close();mock.reset();for(const fn of cleanup.reverse())await fn();}
