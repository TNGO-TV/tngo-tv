/** Cloud loopback acceptance only. Public captures use repository migrations, no media fixtures.
 * A separate isolated component harness tests controls; it is never captured as public evidence. */
import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createServer} from "node:http";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {build} from "esbuild";
const {chromium}=await import(pathToFileURL(process.env.TNGO_PLAYWRIGHT_MODULE||"/opt/codex/cua_node/lib/node_modules/playwright/index.mjs").href);
const root=process.env.TNGO_BRANDS_PREVIEW||"http://127.0.0.1:5197";
assert.ok(new URL(root).hostname==="127.0.0.1","acceptance never targets production");
const evidence=resolve("docs/testing/evidence/BRANDS-20261023");
await mkdir(evidence,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
const context=await browser.newContext({serviceWorkers:"block"});
await context.addInitScript(()=>sessionStorage.setItem("tngo-age-confirmed","yes"));
const page=await context.newPage(),errors=[],results=[];
page.on("pageerror",e=>errors.push(e.message));
const screens=[
 {key:"brands",path:"/brands",name:"Brands",frames:["54:2","54:53","54:99"]},
 {key:"pof-usa",path:"/brands/pof-usa",name:"POF USA",frames:["94:2441","94:2665","94:2940"]},
 {key:"hardy-rifles",path:"/brands/hardy-rifles",name:"Hardy Rifles",frames:["94:3167","94:3391","94:3666"]},
 {key:"archon-firearms",path:"/brands/archon-firearms",name:"Archon Firearms",frames:["94:3893","94:4117","94:4392"]},
 {key:"grayboe",path:"/brands/grayboe-rifle-stocks",name:"Grayboe",frames:["94:4619","94:4843","94:5118"]},
];
try{
 const entryContext=await browser.newContext({serviceWorkers:"block"});
 try{
  const entry=await entryContext.newPage();await entry.route("**/assets/*.js",route=>route.abort());
  await entry.goto(root+"/brands",{waitUntil:"load"});
  assert.equal(await entry.locator("dialog.age").evaluate(element=>element.matches(":modal")),true,"native age gate is modal before hydration");
  assert.equal(await entry.locator("dialog.age button").isDisabled(),true,"entry still requires hydrated interaction");
  await writeFile(resolve(evidence,"age-entry-browser.json"),JSON.stringify({scope:"Built Worker with external JavaScript deliberately blocked",nativeModalBeforeHydration:true,entryDisabledBeforeHydration:true},null,2)+"\n");
 }finally{await entryContext.close();}
 for(const screen of screens){
  for(const width of [360,390,430,768,1024,1440,1920]){
   await page.setViewportSize({width,height:width<768?844:1080});
   await page.goto(root+screen.path,{waitUntil:"load"});
   await page.locator(".age").waitFor({state:"detached"});
   await page.evaluate(()=>document.fonts.ready);
   const fontFiles=await page.evaluate(()=>performance.getEntriesByType("resource").map(entry=>new URL(entry.name).pathname).filter(path=>path.startsWith("/fonts/")));
   assert.ok(fontFiles.length>=3,"Brands preloads its three font weights");
   assert.ok(fontFiles.every(path=>/^\/fonts\/PlusJakartaSans-Brands-(400|700|800)(-Latin)?\.woff2$/.test(path)),"Brands downloads only three static weights");
   assert.equal(await page.evaluate(()=>performance.getEntriesByType("resource").some(entry=>/\/assets\/account-panel-.*\.js/.test(entry.name))),false,"Unconfigured public preview must not download the account SDK");
   await page.locator("h1").filter({hasText:screen.name}).waitFor();
   assert.equal(await page.locator("main h1").textContent(),screen.name);
   if(screen.key!=="brands"){
    const banner=await page.locator(".channelBanner").boundingBox();
    const identity=await page.locator(".channelIdentity").boundingBox();
    assert.ok(Math.abs(banner.height-width*(width<768?16/9:9/16))<.1,"banner retains device ratio without media");
    assert.ok(Math.abs(banner.y+banner.height-identity.y-identity.height-(width<768?20:64))<.1,"identity is inset within lower banner");
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,"no document overflow");
   const header=await page.locator(".foundationsHeader").boundingBox();
   assert.equal(header.height,width<768?64:88,"native header height");
   const content=await page.locator(screen.key==="brands"?".brandsList":".channelContent").evaluate(e=>({left:parseFloat(getComputedStyle(e).paddingLeft),right:parseFloat(getComputedStyle(e).paddingRight)}));
   if(width<768)assert.deepEqual(content,{left:20,right:20});
   assert.equal(await page.locator(".channelRow").count(),0,"local catalogue contains no published, playable media");
   if(screen.key!=="brands")assert.equal(await page.evaluate(()=>performance.getEntriesByType("resource").some(entry=>/\/assets\/channel-media[^/]*\.js/.test(entry.name))),false,"empty channels do not download the media-row client module");
   assert.equal(await page.locator("main").getByText(/placeholder|TNGO Test|16:9|1200×1200|^Title$|^Label$/i).count(),0);
   const broken=await page.locator("main img").evaluateAll(images=>images.filter(i=>i.complete&&!i.naturalWidth).map(i=>i.getAttribute("src")));
   assert.deepEqual(broken,[]);
   if(screen.key==="brands"){
    const center=await page.locator('.brandsCarouselTile[data-position="0"]').boundingBox();
    const side=await page.locator('.brandsCarouselTile[data-position="1"]').boundingBox();
    assert.ok(center.height>side.height&&center.width>side.width,"centre tile is largest");
   }
   if([390,1440,1920].includes(width)){
    await page.screenshot({path:resolve(evidence,screen.key+"-"+width+".png"),fullPage:true});
    if(width===390){
     await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"}));
     await page.screenshot({path:resolve(evidence,screen.key+"-390-bottom.png")});
    }
   }
   results.push({screen:screen.key,width,headerHeight:header.height,gutters:content,overflow:false,emptyRowsHidden:true});
  }
 }
 await page.setViewportSize({width:390,height:844});
 await page.goto(root+"/brands",{waitUntil:"load"});
 await page.locator(".age").waitFor({state:"detached"});
 const center=page.locator('.brandsCarouselTile[data-position="0"]');
 await center.focus();const original=await center.getAttribute("href");
 await page.keyboard.press("ArrowRight");
 await page.waitForFunction(()=>document.activeElement?.getAttribute("data-position")==="0"&&document.querySelector(".brandsCarouselProgress")?.getAttribute("aria-valuenow")==="2");
 assert.notEqual(await center.getAttribute("href"),original);
 const destination=await center.getAttribute("href");
 await page.keyboard.press("Enter");await page.waitForURL(root+destination);
 await page.goBack({waitUntil:"load"});await page.locator(".age").waitFor({state:"detached"});
 const beforeSwipe=await page.locator(".brandsCarouselProgress").getAttribute("aria-valuenow");
 const cdp=await context.newCDPSession(page);
 await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:310,y:300}]});
 await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:130,y:302}]});
 await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await page.waitForFunction(value=>document.querySelector(".brandsCarouselProgress")?.getAttribute("aria-valuenow")!==value,beforeSwipe);
 const links=await page.locator(".brandsList a").evaluateAll(a=>a.map(x=>new URL(x.href).pathname));
 assert.deepEqual(links,screens.slice(1).map(s=>s.path));
 assert.deepEqual(errors,[]);
 await writeFile(resolve(evidence,"public-browser.json"),JSON.stringify({runtime:"Node 22.23.4; local built Worker; Chromium",origin:root,source:"Repository migrations and existing official logos. No media/rights records added.",checks:results,carousel:{keyboardFocus:true,enterNavigation:true,touchSwipe:true,allBrandLinks:true},pageErrors:errors},null,2)+"\n");

 // Component-only harness: synthetic metadata and denied playback; never published or screenshot.
 const temp="/tmp/tngo-brands-component-harness";await mkdir(temp,{recursive:true});
 const entry=`import React from "react";import{createRoot}from"react-dom/client";import{ChannelRow,ChannelFlares}from "./app/channels/channel-media";
 const items=Array.from({length:14},(_,i)=>({id:"control-"+i,title:"Private control fixture "+i,image:"/image-unavailable",href:"/watch/control-"+i,width:1920,height:1080,playbackEndpoint:"/denied-playback/"+i}));
 createRoot(document.getElementById("app")).render(<main className="channelContent"><ChannelRow title="Films" kind="film" items={items} slug="private-control"/><ChannelRow title="Stories" kind="story" items={items.map(i=>({...i,width:1080,height:1920}))} slug="private-control"/><ChannelFlares name="Private control" slug="private-control" items={items.map(i=>({id:i.id,body:i.title,alt:"",imagePath:i.image,width:1080,height:1350,counts:{hit:0,miss:0,flip:0,bunker:0}}))}/></main>);`;
 await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:"tsx"},bundle:true,splitting:true,format:"esm",outdir:temp,entryNames:"entry",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'}});
 const css=await readFile("app/channels/channel-page.css","utf8");
 const server=createServer(async(req,res)=>{
  if(req.url.startsWith("/denied-playback")){res.writeHead(404,{"content-type":"application/json"});res.end('{"error":"UNPUBLISHED"}');return;}
  if(req.url==="/"){res.writeHead(200,{"content-type":"text/html"});res.end('<style>:root{--text:white;--page:#0b0d0c;--deep:#050605;--accent:#c5da20;--panel:#151816}*{box-sizing:border-box}body{margin:0}'+css+'</style><div id="app"></div><script type="module" src="/entry.js"></script>');return;}
  try{const path=resolve(temp,"."+new URL(req.url,"http://localhost").pathname);assert.ok(path.startsWith(temp+"/"));res.setHeader("content-type","text/javascript");res.end(await readFile(path));}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(5199,"127.0.0.1",r));
 try{
  const harness=await context.newPage(),requests=[];harness.on("request",r=>requests.push(r.url()));
  for(const width of [360,390,430,768,1024,1440,1920]){
   await harness.setViewportSize({width,height:844});await harness.goto("http://127.0.0.1:5199");await harness.locator(".channelTile").first().waitFor();
   for(const kind of ["film","story","flare"]){
    if(kind==="flare"){await harness.locator(".channelDeferredFlares").scrollIntoViewIfNeeded();await harness.locator(".channelRow--flare .channelTile").first().waitFor();}
    const dimensions=await harness.locator(".channelRow--"+kind+" .channelTrack").evaluate(e=>({track:e.clientWidth,tile:e.firstElementChild.getBoundingClientRect().width,gap:parseFloat(getComputedStyle(e).columnGap),count:e.children.length}));
    const count=width<768?1:width<1200?(kind==="story"?3:2):(kind==="story"?6:4);
    assert.ok(Math.abs(dimensions.tile*count+dimensions.gap*(count-1)-dimensions.track)<1,"rows fill the full width");
    assert.equal(dimensions.count,12,"bounded first page");
   }
  }
  assert.equal(requests.filter(u=>u.includes("/denied-playback")).length,0,"no media request before tap");
  await harness.setViewportSize({width:390,height:844});
  const story=harness.locator(".channelRow--story .channelTile").first();
  await story.scrollIntoViewIfNeeded();await story.click();
  await harness.locator("dialog[open]").waitFor();await harness.locator(".filmPlayerRetry").waitFor();
  assert.ok(requests.some(u=>u.includes("/denied-playback/0")),"tile tap starts playback without a second Play tap");
  await harness.locator(".channelClose").focus();await harness.keyboard.press("ArrowDown");
  await harness.waitForFunction(()=>document.querySelector("dialog")?.getAttribute("aria-label")==="Private control fixture 1");
  await harness.locator(".channelClose").click();assert.equal(await harness.locator("dialog").count(),0);
  assert.equal(await story.evaluate(e=>document.activeElement===e),true,"close restores invoking tile focus");
  await harness.close();
  await writeFile(resolve(evidence,"component-browser.json"),JSON.stringify({scope:"Isolated synthetic component harness only; denied playback; no provider, publication or screenshots",rowWidths:[360,390,430,768,1024,1440,1920],rowsFill:true,maxTiles:12,noMediaBeforeTap:true,tapStartsPlayback:true,storyNext:true,closeRestoresFocus:true},null,2)+"\n");
 }finally{await new Promise(r=>server.close(r));}
 console.log("Public screens and isolated component controls passed.");
}finally{await browser.close();}
