import assert from "node:assert/strict";
import {mock} from "node:test";
import {build} from "esbuild";
import {createServer} from "node:http";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {instructorBookingRouteFixture} from "../../tests/helpers/instructor-booking-route-fixture.mjs";
import {load} from "../../tests/helpers/studios-fixture.mjs";
const root=process.cwd(),scratch=resolve(root,".sites-runtime/instructor-booking-request-browser"),evidence=resolve(root,process.env.TNGO_EVIDENCE_DIR||".sites-runtime/evidence/instructor-booking-request-browser");
await mkdir(scratch,{recursive:true});await mkdir(evidence,{recursive:true});
await build({stdin:{contents:'import React from"react";import{createRoot}from"react-dom/client";import Panel from"./app/instructors/[slug]/availability-panel";import"./app/globals.css";import"./app/v11.css";import"./app/academy/academy.css";import"./app/instructors/[slug]/instructor.css";createRoot(document.getElementById("booking-root")).render(<Panel slug={document.body.dataset.slug}/>);',resolveDir:root,loader:"tsx"},
 bundle:true,format:"esm",jsx:"automatic",conditions:["style"],external:["/studio/portal/*"],outfile:resolve(scratch,"fixture.js"),plugins:[{name:"verified-session-ingress",setup(b){
 b.onResolve({filter:/^@clerk\/react$/},()=>({path:"clerk",namespace:"fixture"}));
 b.onResolve({filter:/account-panel$/},()=>({path:"account",namespace:"fixture"}));
 b.onResolve({filter:/^next\/link$/},()=>({path:"link",namespace:"fixture"}));
 b.onLoad({filter:/.*/,namespace:"fixture"},args=>({loader:"tsx",resolveDir:root,contents:args.path==="account"?'export const useCustomerSessionEnabled=()=>true;':args.path==="link"?'import React from"react";export default function Link(props){return <a {...props}/>}':'import{useEffect,useState}from"react";let state={isLoaded:true,isSignedIn:true,userId:"user_booking",sessionId:"session_a"};const listeners=new Set();window.__setAuth=value=>{state=value;for(const listener of listeners)listener(state)};export function useAuth(){const[value,set]=useState(state);useEffect(()=>{listeners.add(set);return()=>listeners.delete(set)},[]);return value}'}));
 }}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,executablePath:process.env.TNGO_CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
const results=[];
try{for(const width of [390,1440])for(const scenario of ["confirmed","approval-pending","native-lost-reply","http-lost-reply","changed-slot","late-account-reply"]){
 const cleanups=[],f=await instructorBookingRouteFixture({mock,after:fn=>cleanups.push(fn)}),errors=[];
 const availabilityModule=await load("lib/server/instructor-availability.ts",f.deps);
 const availability=availabilityModule.createInstructorAvailability({db:f.db,native:(account,input)=>f.requestOptions.availability.get(account,input),canReserve:true,now:f.requestOptions.now});
 let loseHttp=scenario==="http-lost-reply",entered,release;
 const reached=new Promise(r=>entered=r);
 if(scenario==="native-lost-reply")f.controls.loseAck=true;
 if(scenario==="approval-pending")f.status("request");
 const server=createServer(async(req,res)=>{try{
  const origin="http://127.0.0.1:"+server.address().port,url=new URL(req.url,origin);let response;
  if(url.pathname.startsWith("/api/")){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const request=new Request(url,{method:req.method,headers:req.headers,body:Buffer.concat(chunks)});
   if(url.pathname.endsWith("/availability")){
    response=await f.asCustomer(async()=>Response.json(await availability.get(f.selected.instructorSlug,await request.json()),{headers:{"cache-control":"private, no-store"}}));
   }else{
    response=await f.dispatch(request);
    if(loseHttp){loseHttp=false;response=new Response("<html>private gateway body</html>",{status:502});}
    if(scenario==="late-account-reply"){entered();await new Promise(r=>release=r);}
   }
  }else if(["/fixture.js","/fixture.css"].includes(url.pathname))response=new Response(await readFile(resolve(scratch,url.pathname.slice(1))),{headers:{"content-type":url.pathname.endsWith(".js")?"text/javascript":"text/css"}});
  else if(/^\/studio\/portal\/[a-zA-Z0-9_.-]+\.(ttf|svg|png)$/.test(url.pathname))response=new Response(await readFile(resolve(root,"public"+url.pathname)));
  else response=new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><body data-slug="'+f.selected.instructorSlug+'"><main class="instructorPage"><section style="max-width:960px;margin:auto;padding:24px"><h1>Book an instructor session</h1><div id="booking-root"></div></section></main><script type="module" src="/fixture.js"></script></body></html>',{headers:{"content-type":"text/html"}});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.writeHead(500);res.end("Fixture error");errors.push(error.message);}});
 server.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
 const base="http://127.0.0.1:"+server.address().port,context=await browser.newContext({viewport:{width,height:960}}),page=await context.newPage();
 page.on("pageerror",e=>errors.push(e.message));await context.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
 try{
  await page.goto(base);await page.getByLabel("Starting date",{exact:true}).fill(f.selected.query.startUtc.slice(0,10));
  await page.getByLabel("Time zone",{exact:true}).selectOption("UTC");
  await page.getByRole("button",{name:"Check available times",exact:true}).click();
  await page.getByRole("button",{name:"Reserve time",exact:true}).waitFor();
  if(scenario==="changed-slot")f.controls.availabilityMode="none";
  await page.getByRole("button",{name:"Reserve time",exact:true}).focus();await page.keyboard.press("Enter");
  if(scenario==="late-account-reply"){
   await reached;
   await page.evaluate(()=>window.__setAuth({isLoaded:true,isSignedIn:true,userId:"user_other",sessionId:"session_b"}));
   release();await page.waitForTimeout(100);
   assert.equal(await page.getByRole("link",{name:"View your bookings"}).count(),0);
   assert.equal(await page.getByRole("button",{name:"Check reservation"}).count(),0);
   assert.equal(await page.locator(".instructorSlots li").count(),0);
  }else if(scenario==="changed-slot"){
   await page.getByRole("alert").filter({hasText:"no longer available"}).waitFor();
   assert.equal(f.controls.nativeCalls,0);
   assert.equal(await page.getByRole("button",{name:"Check available times",exact:true}).isEnabled(),true);
   assert.equal(await page.getByRole("button",{name:"Check reservation"}).count(),0);
  }else{
   if(!["confirmed","approval-pending"].includes(scenario)){
    await page.getByRole("button",{name:"Check reservation",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Check available times",exact:true}).isDisabled(),true);
    assert.doesNotMatch(await page.locator("body").innerText(),/private gateway/);
    f.controls.availabilityMode="none";
    await page.getByRole("button",{name:"Check reservation",exact:true}).click();
   }
   await page.getByRole("status").filter({hasText:scenario==="approval-pending"?"Your request is awaiting instructor confirmation.":"Your reservation is confirmed."}).waitFor();
   if(scenario==="approval-pending")assert.equal(await page.getByRole("status").filter({hasText:"Your reservation is confirmed."}).count(),0);
   assert.equal(f.controls.nativeCalls,1);
   assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_operations").get().n,1);
   assert.equal(f.raw.prepare("SELECT count(*) n FROM instructor_booking_records").get().n,1);
   await page.getByRole("link",{name:"View your bookings"}).waitFor();
   assert.equal(await page.getByRole("button",{name:"Reserve time",exact:true}).isDisabled(),true);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:resolve(evidence,scenario+"-"+width+".png"),fullPage:true});
  results.push({width,scenario,passed:true,nativeCalls:f.controls.nativeCalls});
 }finally{release?.();await context.close();await new Promise(r=>server.close(r));for(const close of cleanups.reverse())await close();mock.restoreAll();}
}}finally{await browser.close();}
const report={scope:"Actual React panel, public operations route, native-commerce factory, booking request service, operation journal and migrated SQLite. Native rows/calendar/mutations and verified authentication ingress are synthetic; no actual Enterprise Appointment acceptance or live deployment.",results};
await writeFile(resolve(evidence,"results.json"),JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report));
