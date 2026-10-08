import assert from "node:assert/strict";
import {build} from "esbuild";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {studiosFixture} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/helpers/studios-fixture.mjs";
const root="/srv/ammosync/workspaces/tngo-next15-integration-20261008",scratch="/srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008/.sites-runtime/partner-review-independent/browser-build",evidence="/srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008/.sites-runtime/partner-review-independent";
await mkdir(scratch,{recursive:true});await mkdir(evidence,{recursive:true});
await build({stdin:{contents:'import React from"react";import{createRoot}from"react-dom/client";import Page from"./app/studio/partners/page";import"./app/globals.css";import"./app/v11.css";createRoot(document.getElementById("root")).render(<Page/>);',resolveDir:root,loader:"tsx"},bundle:true,conditions:["style"],format:"esm",jsx:"automatic",external:["/studio/portal/*"],outfile:resolve(scratch,"fixture.js"),plugins:[{name:"next-link-boundary",setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:"link",namespace:"fixture"}));b.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"tsx",resolveDir:root,contents:'import React from"react";export default function Link({children,...props}){return <a {...props}>{children}</a>}'}));}}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({headless:true,executablePath:process.env.TNGO_CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const checks=[];
try{for(const width of [390]){
 const f=await studiosFixture(),context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];
 page.on("pageerror",error=>errors.push(error.message));let failSave=false; let releasePatch; let signalPending; const pending=new Promise(resolve=>signalPending=resolve); const held=new Promise(resolve=>releasePatch=resolve);
 await context.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!=="http://127.0.0.1:5198")return route.abort();
  if(url.pathname.startsWith("/api/studio/partner-messages")){
   if(failSave&&req.method()==="PATCH"){failSave=false;return route.fulfill({status:503,contentType:"application/json",body:'{"message":"Temporary fixture failure."}'});}
   const body=req.postData(),request=new Request(req.url(),{method:req.method(),headers:req.headers(),...(body?{body}:{})});
   const id=url.pathname.split("/")[4],handler=id?f.routes.partner:f.routes.partners;
   const response=await handler[req.method()](request,{params:Promise.resolve({messageId:id})}); if(req.method()==="PATCH"){signalPending();await held;}
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }
  if(["/fixture.js","/fixture.css"].includes(url.pathname))return route.fulfill({contentType:url.pathname.endsWith(".js")?"text/javascript":"text/css",body:await readFile(resolve(scratch,url.pathname.slice(1)))});
  if(/^\/(?:studio\/portal|branding)\/[a-zA-Z0-9_.-]+$/.test(url.pathname))return route.fulfill({body:await readFile(resolve(root,"public"+url.pathname))});
  if(url.pathname==="/studio/partners")return route.fulfill({contentType:"text/html",body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script>'});
  return route.abort();
 });
 try{
  await page.goto("http://127.0.0.1:5198/studio/partners");
  const card=page.locator(".partnerRegistryGrid article").filter({has:page.getByRole("heading",{name:"TNGO Origin launch signal",exact:true})});
  await card.getByRole("button",{name:"Edit",exact:true}).click();
  const save=page.getByRole("button",{name:"Save audited change",exact:true}),consent=page.getByRole("checkbox");
  await consent.check();await save.click();await pending;
  const filename="new-artwork-selected-while-saving.png";
  await page.locator('input[type="file"]').setInputFiles({name:filename,mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZgAAAABJRU5ErkJggg==","base64")});
  const before=await page.locator(".partnerArtworkDrop b").textContent();
  assert.equal(before,filename);
  releasePatch();await page.getByRole("status").filter({hasText:"Partner message saved"}).waitFor();
  const after=await page.locator(".partnerArtworkDrop b").textContent();
  console.log(JSON.stringify({width,selectedFilenameBeforeReply:before,selectedFilenameAfterReply:after,fileInputStillHasName:await page.locator('input[type="file"]').evaluate(el=>el.files[0]?.name??null),savedAsset:f.raw.prepare("SELECT desktop_asset_id FROM partner_messages WHERE id='partner_house_origin_v11'").get().desktop_asset_id}));
  await page.screenshot({path:resolve(evidence,"pending-file-after.png"),fullPage:true});
  assert.equal(after,filename,"A pending response must not silently discard a newly selected artwork draft");
  assert.deepEqual(errors,[]);
 }finally{await context.close();f.close();}
}}finally{await browser.close();}
const result={scope:"Actual owner React form, routes, validation, audit/outbox and migrated SQLite. Synthetic owner identity ingress; no live advertising, media upload or external requests.",checks};
await writeFile(resolve(evidence,"results.json"),JSON.stringify(result,null,2)+"\n");console.log(JSON.stringify(result));
