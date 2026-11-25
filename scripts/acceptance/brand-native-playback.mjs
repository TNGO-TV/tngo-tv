// Local regression: real media decode across origins with no matching CORS grant.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const evidence=resolve(process.env.TNGO_EVIDENCE_DIR||'docs/testing/evidence/BRAND-JOURNEYS');
await mkdir(evidence,{recursive:true});
const bundle=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{OfficialMediaLibrary}from'./app/manufacturers/official-media-library';createRoot(document.getElementById('root')).render(<OfficialMediaLibrary slug="fixture" brandName="Fixture" disclosure="Fixture film"/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',outfile:'.sites-runtime/native-playback.js',write:false});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.TNGO_CHROMIUM_PATH||undefined,chromiumSandbox:true,args:['--disable-dev-shm-usage']});
const results=[];
try{for(const width of [390,1440]){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='media.example.test')return route.fulfill({contentType:'video/mp4',headers:{'access-control-allow-origin':'https://other.example.test'},body:await readFile('public/tngo-system-test.mp4')});
  if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
  if(url.pathname.endsWith('/official-media'))return route.fulfill({json:{channel:{name:'Fixture'},counts:{videos:1,playableVideos:1,images:0,pendingVideos:0},items:[{id:'fixture',title:'Cross-origin film',mediaKind:'video',orientation:'landscape',collection:'Films',playbackStatus:'ready',playbackKind:'static_mp4',previewPlaybackPath:'https://media.example.test/film.mp4'}]}});
  return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script src="/fixture.js"></script>'});
 });
 await page.goto('https://site.example.test');
 await page.getByRole('button',{name:/Play Cross.origin film in the TNGO player/}).click();
 await page.waitForFunction(()=>document.querySelector('video')?.currentTime>0.2);
 assert.equal(await page.locator('.officialPlayerError').count(),0);
 await page.getByRole('button',{name:'Pause film',exact:true}).click();
 assert.equal(await page.locator('video').evaluate(v=>v.paused),true);
 await page.getByRole('button',{name:'Play film',exact:true}).click();
 await page.getByRole('button',{name:'Close TNGO player',exact:true}).click();
 assert.equal(await page.locator('video').count(),0);
 results.push({width,crossOriginNativePlayback:true,pauseResume:true,close:true});await context.close();
}}finally{await browser.close();await writeFile(resolve(evidence,'native-regression.json'),JSON.stringify({provenance:'Actual local library component, intercepted two-origin fixture and real local MP4 decode; no provider or production access.',browserVersion:browser.version(),chromiumSandbox:true,results},null,2)+'\n');}
console.log(JSON.stringify(results));
