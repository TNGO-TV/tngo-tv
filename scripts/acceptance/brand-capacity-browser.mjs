import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brandCapabilitiesFixture } from "../../tests/helpers/brand-capabilities-fixture.mjs";
import { load } from "../../tests/helpers/studios-fixture.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const out=resolve(root,".sites-runtime/brand-capacity-ui");
const evidence=resolve(root,process.env.TNGO_EVIDENCE_DIR||".sites-runtime/evidence/brand-capacity-ui");
await mkdir(out,{recursive:true});await mkdir(evidence,{recursive:true});
await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import{BrandCapacityPanel}from"./app/studio/brands/capacity/capacity-panel";import"./app/globals.css";createRoot(document.getElementById("root")).render(<main style={{padding:16}}><h1>Brand capacity</h1><BrandCapacityPanel/></main>);',resolveDir:root,sourcefile:"capacity-browser-fixture.tsx",loader:"tsx"},bundle:true,conditions:["style"],external:["/studio/portal/*"],format:"esm",outdir:out,outfile:undefined,jsx:"automatic",define:{"process.env.NODE_ENV":'"development"'}});
const f=await brandCapabilitiesFixture();let actor="owner@fixture.test";let failNext=false;
const {requireSameOrigin}=await load("lib/server/request.ts",{getD1:()=>f.db,getCustomerContext:()=>null,...await load("lib/server/crypto.ts")});
const owner=await load("lib/server/studio.ts",{getD1:()=>f.db,apiError:f.deps.apiError,requireSameOrigin,requireActor:()=>({actor,response:null}),ownerIdentityAllowed:()=>true});
const collection=await load("app/api/studio/brand-capabilities/route.ts",{...f.deps,...owner});
const individual=await load("app/api/studio/brand-capabilities/[slug]/route.ts",{...f.deps,...f.helper,...owner});
const server=createServer(async(req,res)=>{
 try{
  const base="http://127.0.0.1:"+server.address().port;
  const url=new URL(req.url,base);let response;
  if(url.pathname.startsWith("/api/")){
   if(failNext){failNext=false;response=Response.json({message:"Temporary fixture transport error."},{status:503});}
   else {
    const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks);
    const request=new Request(url,{method:req.method,headers:req.headers,...(body.length?{body}: {})});
    const route=url.pathname==="/api/studio/brand-capabilities"?collection:individual;
    response=await route[req.method](request,{params:Promise.resolve({slug:url.pathname.split("/").at(-1)})});
   }
  }else if(url.pathname==="/stdin.js"||url.pathname==="/stdin.css"){
   response=new Response(await readFile(resolve(out,url.pathname.slice(1))),{headers:{"content-type":url.pathname.endsWith(".js")?"text/javascript":"text/css"}});
  }else if(["/studio/portal/Inter.ttf","/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(url.pathname)){
   response=new Response(await readFile(resolve(root,"public"+url.pathname)),{headers:{"content-type":"font/ttf"}});
  }else if(url.pathname==="/"){
   response=new Response('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/stdin.css"></head><body><div id="root"></div><script type="module" src="/stdin.js"></script></body></html>',{headers:{"content-type":"text/html"}});
  }else response=new Response(null,{status:404});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.writeHead(500);res.end(String(error.message));}
});
await new Promise(done=>server.listen(0,"127.0.0.1",done));const base="http://127.0.0.1:"+server.address().port;
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,...(process.env.TNGO_CHROMIUM_PATH?{executablePath:process.env.TNGO_CHROMIUM_PATH}:{}),args:["--no-sandbox","--disable-dev-shm-usage"]});
const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(5000);
await page.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
const results=[];const errors=[];page.on("pageerror",error=>errors.push(error.message));
async function scenario(name,fn){try{await fn();results.push({name,passed:true});}catch(error){results.push({name,passed:false,error:error.message,body:(await page.locator("body").innerText()).slice(0,2000)});}}
try{
 await scenario("Initial transport failure retries into owner-scoped saved data",async()=>{
  failNext=true;await page.goto(base);await page.getByRole("alert").waitFor();await page.getByRole("button",{name:"Retry",exact:true}).click();
  await page.getByRole("combobox",{name:/Brand workspace/}).selectOption("cap-brand");
  assert.equal(await page.getByRole("combobox",{name:/Capacity setting/}).inputValue(),"standard");
  assert.match(await page.locator(".brandCapacity").innerText(),/Unconfirmed fallback/);
  assert.match(await page.locator(".brandCapacity").innerText(),/fallback policy is not confirmed/);
 });
 await scenario("Premium save persists one audited revision and survives reload",async()=>{
  await page.getByRole("combobox",{name:/Capacity setting/}).selectOption("premium");await page.getByRole("textbox",{name:/^Reason/}).fill("Owner browser acceptance for Premium capacity");
  assert.equal(await page.getByRole("combobox",{name:/Brand workspace/}).isDisabled(),true);
  await page.getByRole("button",{name:"Save capacity",exact:true}).click();await page.getByRole("status").filter({hasText:"Brand capacity saved"}).waitFor();
  assert.deepEqual({...f.raw.prepare("SELECT plan,version FROM brand_capabilities WHERE channel_id='cap-brand'").get()},{plan:"premium",version:1});
  assert.equal(f.raw.prepare("SELECT count(*) n FROM channel_audit_events WHERE action='brand_capabilities.configured'").get().n,1);
  assert.equal(f.raw.prepare("SELECT publishing_status FROM channels WHERE id='cap-brand'").get().publishing_status,"draft");
  await page.reload();await page.getByRole("combobox",{name:/Brand workspace/}).selectOption("cap-brand");
  assert.equal(await page.getByRole("combobox",{name:/Capacity setting/}).inputValue(),"premium");
 });
 await scenario("Concurrent revision preserves draft and requires refreshed saved state",async()=>{
  await page.getByRole("textbox",{name:/^Reason/}).fill("Retain this reason through a version conflict");
  await f.save(1,"standard");
  await page.getByRole("button",{name:"Save capacity",exact:true}).click();await page.getByRole("alert").waitFor();
  assert.match(await page.getByRole("alert").innerText(),/changed/i);
  assert.equal(await page.getByRole("textbox",{name:/^Reason/}).inputValue(),"Retain this reason through a version conflict");
  assert.equal(await page.getByRole("combobox",{name:/Capacity setting/}).inputValue(),"premium");
  await page.getByRole("button",{name:"Refresh saved state",exact:true}).click();await page.getByRole("status").filter({hasText:"Saved state refreshed"}).waitFor();
  assert.equal(await page.getByRole("textbox",{name:/^Reason/}).inputValue(),"Retain this reason through a version conflict");
  await page.getByRole("button",{name:"Save capacity",exact:true}).click();await page.getByRole("status").filter({hasText:"Brand capacity saved"}).waitFor();
  assert.equal(f.raw.prepare("SELECT version FROM brand_capabilities WHERE channel_id='cap-brand'").get().version,3);
 });
 await scenario("Revoked owner cannot save or reload other workspace records",async()=>{
  const before=f.raw.prepare("SELECT version FROM brand_capabilities WHERE channel_id='cap-brand'").get().version;
  await page.getByRole("textbox",{name:/^Reason/}).fill("Revoked owner must not change saved data");actor="editor@fixture.test";
  await page.getByRole("button",{name:"Save capacity",exact:true}).click();await page.getByRole("alert").waitFor();
  assert.equal(f.raw.prepare("SELECT version FROM brand_capabilities WHERE channel_id='cap-brand'").get().version,before);
  page.once("dialog",dialog=>dialog.accept());await page.reload();await page.getByRole("alert").waitFor();
  assert.equal(await page.getByRole("combobox",{name:/Brand workspace/}).count(),0);actor="owner@fixture.test";
 });
 await scenario("Mobile controls fit viewport and keyboard reaches visible focus targets",async()=>{
  await page.setViewportSize({width:390,height:844});await page.goto(base);await page.getByRole("combobox",{name:/Brand workspace/}).selectOption("cap-brand");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.getByRole("combobox",{name:/Brand workspace/}).focus();await page.keyboard.press("Tab");
  assert.equal(await page.getByRole("combobox",{name:/Capacity setting/}).evaluate(el=>el===document.activeElement),true);
  await page.screenshot({path:resolve(evidence,"mobile.png"),fullPage:true});
  await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:resolve(evidence,"desktop.png"),fullPage:true});
 });
 assert.deepEqual(errors,[]);
}finally{
 await browser.close();await new Promise(done=>server.close(done));f.close();
 const report={provenance:"VPS Chromium with actual React capacity panel, approved global/component CSS, actual API/owner middleware and migrated in-memory SQLite. Verified identity ingress is a synthetic fixture; all external requests blocked. No production service or customer data.",results,browserErrors:errors};
 await writeFile(resolve(evidence,"results.json"),JSON.stringify(report,null,2)+"\n");
 console.log(JSON.stringify(report,null,2));if(results.some(result=>!result.passed)||errors.length)process.exitCode=1;
}
