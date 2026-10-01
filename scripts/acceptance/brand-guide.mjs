import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir,readFile,writeFile,access} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=process.cwd(),scratch=resolve(root,'.sites-runtime/brand-guide'),evidence=resolve(root,process.argv[2]||'docs/testing/evidence/BRAND-GUIDE');
await mkdir(scratch,{recursive:true});await mkdir(evidence,{recursive:true});
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import Guide from './app/brand-channel-guide/page';import{PolicyFooter}from'./app/legal/policy-footer';import{AppLifecycle}from'./app/install/app-lifecycle';createRoot(document.getElementById('root')).render(<><Guide/><PolicyFooter/><AppLifecycle/></>);`,resolveDir:root,loader:'tsx'},bundle:true,format:'esm',jsx:'automatic',outfile:resolve(scratch,'fixture.js'),plugins:[{name:'guide-fixture',setup(b){
 b.onResolve({filter:/site-header$/},()=>({path:'header',namespace:'fixture'}));b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'tsx',resolveDir:root,contents:a.path==='header'?`export const SiteHeader=()=>null;`:`import React from 'react';export default function Link(p){return <a {...p}/>}`}));
}}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,TMPDIR:scratch}});const results=[];
try{for(const width of [320,390,768,1440]){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
 const path=new URL(route.request().url()).pathname;
 if(path==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:await readFile(resolve(scratch,'fixture.js'))});
 if(path==='/style.css')return route.fulfill({contentType:'text/css; charset=utf-8',body:(await Promise.all(['app/globals.css','app/legal/legal.css','app/v11.css','app/broadcast.css','app/brand-channel-guide/setup-guide.css','app/brand-typography.css'].map(p=>readFile(resolve(root,p),'utf8')))).join('\n')});
 if(path==='/brand-channel-guide')return route.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#090c09;--display:Arial;--site-header-height:0px}</style><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>'});
 return route.abort();});
 await page.goto('http://127.0.0.1:5197/brand-channel-guide');await page.locator('h1').waitFor();
 assert.equal(await page.locator('table').count(),0);assert.equal(await page.locator('.setupAsset').count(),3);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const broken=await page.locator('.setupNavigation a').evaluateAll(a=>a.filter(x=>!document.getElementById(x.hash.slice(1))).length);assert.equal(broken,0);
 await page.locator('.setupReference summary').click();assert.equal(await page.locator('.setupOptionalAsset:visible').count(),6);
 for(const href of await page.locator('a[href$=".svg"]').evaluateAll(a=>a.map(x=>x.getAttribute('href'))))await access(resolve(root,'public','.'+href));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.locator('.setupReference summary').click();
 if(width===390||width===1440)await page.screenshot({path:resolve(evidence,`guide-${width}.png`),fullPage:true});
 const footer=await page.locator('.legalFooter');
 const sizes=await page.evaluate(()=>({links:[...document.querySelectorAll('.legalFooter a,.siteFooterHelp a')].map(a=>({font:parseFloat(getComputedStyle(a).fontSize),height:a.getBoundingClientRect().height,color:getComputedStyle(a).color})),body:parseFloat(getComputedStyle(document.querySelector('.setupSectionHeading>p:not(.setupEyebrow)')).fontSize)}));
 assert.equal(sizes.links.length,7);assert.ok(sizes.links.every(a=>a.font===13&&a.font<sizes.body&&a.height>=32));
 assert.equal(await footer.locator('a').count(),6);
 await page.keyboard.press('Tab');await footer.locator('a').first().focus();assert.equal(await footer.locator('a').first().evaluate(a=>getComputedStyle(a).outlineStyle),'solid');
 await footer.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(evidence,`footer-${width}.png`)});
 assert.deepEqual(errors,[]);results.push({width,noTables:true,requiredCards:3,optionalCards:6,templatesExist:true,sectionLinks:true,noOverflow:true,footer:sizes});await context.close();
}}finally{await browser.close();await writeFile(resolve(evidence,'browser.json'),JSON.stringify({scope:'Actual guide, global CSS, policy footer and app lifecycle; isolated header/link; no production requests',results},null,2)+'\n');}
console.log(JSON.stringify({passed:true,checks:results.length}));
