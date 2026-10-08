// Isolated Course Studio panel runner. Every request must be handled by a scenario.
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
export async function panelFixture(checkpoint,component,modulePath){
 const repo=fileURLToPath(new URL('../../',import.meta.url)),output=process.env.TNGO_EVIDENCE_DIR||`/tmp/tngo-academy-${checkpoint}`;mkdirSync(output,{recursive:true});
 await build({external:['/studio/portal/Inter.ttf','/studio/portal/BarlowCondensed-SemiBold.ttf'],stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{${component}}from'./${modulePath}';import './app/globals.css';import './app/course-studio/course-studio.css';const root=createRoot(document.getElementById('root'));window.changed=0;window.show=props=>root.render(<main className="csShell" style={{display:'block',padding:24}}><div key={props.course.id}><${component} {...props} onChanged={async()=>{window.changed++}}/></div></main>);window.unmount=()=>root.unmount();`,resolveDir:repo,loader:'tsx'},bundle:true,conditions:['style'],outfile:output+'/fixture.js',jsx:'automatic'});
 const{chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const results=[];
 return{output,results,async scenario(width,name,props,run){
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();page.setDefaultTimeout(3500);const errors=[],requests=[];let handler=route=>route.fulfill({json:{cover:null,uploads:[]}});page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1')return route.abort();if(url.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>'});if(url.pathname==='/fixture.js'||url.pathname==='/fixture.css')return route.fulfill({contentType:url.pathname.endsWith('.js')?'text/javascript':'text/css',body:readFileSync(output+url.pathname)});if(['/studio/portal/Inter.ttf','/studio/portal/BarlowCondensed-SemiBold.ttf'].includes(url.pathname))return route.fulfill({contentType:'font/ttf',body:readFileSync(repo+'public'+url.pathname)});if(url.searchParams.has('image'))return route.fulfill({contentType:'image/png',body:readFileSync(repo+'public/tngo-logo.png')});requests.push(route.request());return handler(route);});
  const show=async next=>{await page.evaluate(p=>window.show(p),{...props,...next});};
  const until=async fn=>{for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,20));}assert.ok(fn(),'expected fixture requests');};
  try{await page.goto('http://127.0.0.1:5193/fixture');await assertApprovedFixtureFonts(page);await page.waitForFunction(()=>!!window.show);await run({page,requests,show,until,handle:fn=>{handler=fn;}});assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');results.push({width,check:name,passed:true});}catch(e){results.push({width,check:name,passed:false,error:e.message,pageErrors:errors});process.exitCode=1;await page.screenshot({path:`${output}/failure-${results.length}.png`,fullPage:true});}finally{await context.close();}
 },async finish(){await browser.close();writeFileSync(output+'/components.json',JSON.stringify({provenance:'Actual panel, keyed by course as in Course Studio, global/owned CSS bundled directly by esbuild; synthetic APIs; all external traffic blocked. No auth/provider/storage or real media acceptance.',results},null,2)+'\n');console.log(JSON.stringify({passed:results.filter(r=>r.passed).length,failed:results.filter(r=>!r.passed)}));}};
}


async function assertApprovedFixtureFonts(page) {
  const loaded = await page.evaluate(async () => {
    const requests = [
      { family: 'Inter', font: '400 16px Inter' },
      { family: 'Barlow Condensed', font: '600 32px "Barlow Condensed"' },
    ];
    const groups = await Promise.all(requests.map(async ({ family, font }) => ({
      family,
      faces: [...await document.fonts.load(font)].map(face => ({
        family: face.family.replace(/^['"]|['"]$/g, ''),
        status: face.status,
      })),
    })));
    await document.fonts.ready;
    return groups.every(group => group.faces.length > 0
      && group.faces.every(face => face.family === group.family && face.status === 'loaded'));
  });
  assert.ok(loaded, 'Both approved font faces must load before fixture geometry or screenshots.');
}
