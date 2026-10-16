import { build } from "../tngo-brands/node_modules/esbuild/lib/main.js";
import { createServer } from "node:http";
import { readFile, mkdir, readdir, writeFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { chromium } from "./browser-tools/node_modules/playwright/index.mjs";
const root=resolve("tngo-brands"), out=resolve("brands-evidence/render");
await mkdir(out,{recursive:true});
const entry=`
import React from "react";import{createRoot}from"react-dom/client";
import{BrandPageTemplate}from"./app/brands/brand-page-template";
import{BrandsHeader}from"./app/brands/brands-header";
import{BrandsFooter}from"./app/brands/brands-footer";
import Directory from"./app/brands/page";
import{launchManufacturerChannels}from"./lib/domain/manufacturer-channels";
const slug=location.pathname.split("/")[2],channel=launchManufacturerChannels.find(x=>x.slug===slug);
async function run(){const body=channel?<BrandPageTemplate channel={channel}/>:await Directory();createRoot(document.getElementById("root")).render(<><BrandsHeader/>{body}<BrandsFooter/></>);}run();
`;
const bundle=await build({stdin:{contents:entry,resolveDir:root,loader:"tsx"},outfile:out+"/fixture.js",bundle:true,write:false,format:"esm",platform:"browser",jsx:"automatic",plugins:[{name:"isolated-boundaries",setup(b){
b.onResolve({filter:/^next\/(link|navigation)$/},a=>({path:a.path,namespace:"fixture"}));
b.onResolve({filter:/account\/account-panel$/},()=>({path:"account",namespace:"fixture"}));
b.onResolve({filter:/server\/founding-brand-channels$/},()=>({path:"catalogue",namespace:"fixture"}));
b.onResolve({filter:/product-analytics$/},()=>({path:"analytics",namespace:"fixture"}));
b.onResolve({filter:/^posthog-js$/},()=>({path:"posthog",namespace:"fixture"}));
b.onLoad({filter:/.*/,namespace:"fixture"},a=>({loader:"jsx",contents:a.path==="next/link"?'import React from "react";export default function Link({children,prefetch,...props}){return <a {...props}>{children}</a>}':a.path==="next/navigation"?'export function usePathname(){return location.pathname}':a.path==="account"?'import React from "react";export function AccountNavigation(){return <><a href="/sign-in">Sign in</a><a className="join" href="/sign-up">Join TNGO</a></>}':a.path==="catalogue"?'export {launchManufacturerChannels as channels} from "'+root+'/lib/domain/manufacturer-channels.ts";import {launchManufacturerChannels} from "'+root+'/lib/domain/manufacturer-channels.ts";export async function getVerifiedFoundingBrandChannels(){return launchManufacturerChannels}':a.path==="analytics"?'export function captureProductEvent(){};export function flaresRollout(){return null}':'export default {getFeatureFlag(){},onFeatureFlags(){}}',resolveDir:root}));
}}]});
for(const f of bundle.outputFiles) await writeFile(f.path,f.contents);
const manifest=JSON.parse(await readFile(root+"/data/official-channel-media.json","utf8"));
const html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+["globals.css","v11.css","broadcast.css","brand-typography.css","brands/brands-baseline.css"].map(x=>'<link rel="stylesheet" href="/styles/'+x+'">').join("")+'<link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>';
const requests=[],errors=[],results=[];
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,"http://localhost");requests.push(u.pathname);
if(u.pathname.endsWith("/official-media")){const slug=u.pathname.split("/")[4];res.setHeader("content-type","application/json");return res.end(JSON.stringify({items:manifest.items.filter(x=>x.channelSlug===slug&&x.mediaKind==="image")}));}
if(u.pathname.endsWith("/flares")){res.setHeader("content-type","application/json");return res.end('{"items":[]}');}
let file=["/fixture.js","/fixture.css"].includes(u.pathname)?out+u.pathname:u.pathname.startsWith("/styles/")?root+"/app/"+u.pathname.slice(8):root+"/public"+u.pathname;
if(u.pathname==="/brands"||u.pathname.startsWith("/brands/")&&!extname(u.pathname)){res.setHeader("content-type","text/html");return res.end(html);}
if(!resolve(file).startsWith(root)&&!resolve(file).startsWith(out))throw Error("invalid path");
const data=await readFile(file);res.setHeader("content-type",({".js":"text/javascript",".css":"text/css",".webp":"image/webp",".png":"image/png",".ttf":"font/ttf",".svg":"image/svg+xml"})[extname(file)]||"application/octet-stream");res.end(data);
}catch(e){res.statusCode=404;res.end("Not found");}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({executablePath:resolve("brands-evidence/browser-bin/chromium"),headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
try{const page=await browser.newPage();page.on("pageerror",e=>errors.push(e.message));
await page.route("**/*",route=>route.request().url().startsWith(origin)?route.continue():route.abort());
for(const [label,width,height] of [["phone",390,844],["laptop",1440,1000],["tv",1920,1080]]){
await page.setViewportSize({width,height});
await page.goto(origin+"/brands");await page.locator(".brandsDirectoryRows a").first().waitFor();await page.screenshot({path:out+"/directory-"+label+".jpg",type:"jpeg",quality:82,fullPage:true});
for(const slug of ["pof-usa","hardy-rifles","archon-firearms","grayboe-rifle-stocks"]){await page.goto(origin+"/brands/"+slug);await page.locator(".brandGallerySlot img").nth(3).waitFor();await page.evaluate(()=>document.fonts.ready);
const geometry=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,films:[...document.querySelectorAll(".brandVideoSection--films .brandVideoPlaceholder")].map(n=>({w:n.clientWidth,h:n.clientHeight})),stories:[...document.querySelectorAll(".brandVideoSection--stories .brandVideoPlaceholder")].map(n=>({w:n.clientWidth,h:n.clientHeight})),photos:document.querySelectorAll(".brandGallerySlot img").length,videos:document.querySelectorAll("video").length,sections:[...document.querySelectorAll("main>section")].map(n=>n.id||n.className)}));
if(geometry.overflow||geometry.films.length!==3||geometry.photos!==4||geometry.videos)throw Error("layout invariant "+slug+" "+label+" "+JSON.stringify(geometry));
for(const f of geometry.films)if(Math.abs(f.w/f.h-16/9)>.025)throw Error("film ratio");
for(const f of geometry.stories)if(Math.abs(f.w/f.h-9/16)>.015)throw Error("story ratio");
const rails=await page.evaluate(()=>[...document.querySelectorAll(".brandVideoRail")].map(n=>{n.scrollLeft=n.scrollWidth;return {max:n.scrollWidth-n.clientWidth,scroll:n.scrollLeft,lastRight:n.lastElementChild.getBoundingClientRect().right,viewportRight:n.getBoundingClientRect().right};}));
for(const r of rails)if(r.max>1&&(r.scroll<=0||r.lastRight>r.viewportRight+21))throw Error("unreachable final card");
await page.locator(".brandVideoSection--films .brandVideoRail").focus();await page.keyboard.press("ArrowRight");
await page.locator(".brandContactActions").getByRole("button",{name:"Dealers",exact:true}).click();
if(await page.locator("input[name=subject]").inputValue()!=="Dealer enquiry")throw Error("Dealer enquiry subject missing");
if(!await page.locator(".brandContactForm").isVisible())throw Error("Enquiry form unavailable");
await page.locator(".brandContactDetails summary").click();
if(await page.locator(".brandsFooter nav a").count()!==4)throw Error("Missing policy links");
await page.locator("#brand-contact").scrollIntoViewIfNeeded();const bottom=await page.locator("#brand-contact").isVisible();
await page.evaluate(()=>{document.querySelectorAll(".brandVideoRail").forEach(n=>n.scrollLeft=0);document.activeElement?.blur();document.documentElement.style.scrollBehavior="auto";scrollTo(0,0)});await page.waitForFunction(()=>scrollY===0);await page.screenshot({path:out+"/"+slug+"-"+label+".jpg",type:"jpeg",quality:82,fullPage:true});
if(label==="phone"){await page.getByRole("button",{name:"Open menu",exact:true}).click();if(!await page.locator("#brands-navigation").isVisible())throw Error("Menu inaccessible");await page.keyboard.press("Escape");if(await page.locator("#brands-navigation").isVisible())throw Error("Menu did not close");}
results.push({slug,label,width,height,...geometry,rails,contactReachable:bottom,phoneMenu:label==="phone"?"open/Escape close verified":"not applicable"});
}
}
if(requests.some(x=>/playback|\.mp4|\.m3u8/.test(x)))throw Error("video request in placeholder build");
await writeFile(out+"/results.json",JSON.stringify({kind:"isolated component browser fixture; not production Odoo/D1/auth acceptance",results,errors,videoRequests:0},null,2));
console.log(JSON.stringify({cases:results.length,pageErrors:errors,videoRequests:0,output:out}));
}finally{await browser.close();await new Promise(r=>server.close(r));}

