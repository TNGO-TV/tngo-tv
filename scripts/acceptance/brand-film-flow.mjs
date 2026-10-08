import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const root = process.cwd();
const scratch = resolve(root, '.sites-runtime/brand-film-flow');
const evidence = resolve(root, 'docs/testing/evidence/BRAND-REVIEW');
await mkdir(scratch, {recursive:true});
await mkdir(evidence, {recursive:true});
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{OfficialMediaLibrary}from'./app/manufacturers/official-media-library';createRoot(document.getElementById('root')).render(<OfficialMediaLibrary slug="archon-firearms" brandName="Archon Firearms" disclosure="From Archon's official channel."/>);`,resolveDir:root,loader:'tsx'},bundle:true,jsx:'automatic',outfile:resolve(scratch,'fixture.js')});
const titles = ['ARCHON HD 24P 30SEC','ARCHON HD 24P 60SEC','ARCHON INSTA 24P 60SEC','Control portrait3','Control prechod 1','Control prechod 2','Control Resize','Hero 25s','VERSATILITY portrait','VERSATILITY RESIZE'];
const items = titles.map((title,i)=>({id:`film-${i}`,title,description:'',mediaKind:'video',orientation:i===2?'portrait':'landscape',collection:'Official films',channelSection:'Official films',cardArtworkPath:null,playbackStatus:'ready',playbackKind:'static_mp4',previewPlaybackPath:'/fixture.mp4'}));
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,TMPDIR:scratch}});
const results=[];
try {
 for(const width of [390,1440]) {
  const context=await browser.newContext({viewport:{width,height:900}});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{HTMLMediaElement.prototype.canPlayType=()=> 'probably';});
  await context.route('**/*',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;background:#111;color:white;font-family:Arial}</style><link rel="stylesheet" href="/style.css"><div id="root"></div><script src="/fixture.js"></script>'});
   if(path==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:await readFile(resolve(scratch,'fixture.js'))});
   if(path==='/style.css')return route.fulfill({contentType:'text/css',body:(await Promise.all(['app/v11.css','app/manufacturers/official-media-library.css','app/broadcast.css'].map(file=>readFile(resolve(root,file),'utf8')))).join('\n')});
   if(path.endsWith('/official-media'))return route.fulfill({json:{channel:{name:'Archon Firearms'},counts:{videos:10,playableVideos:10,pendingVideos:0,images:0},items}});
   if(path==='/fixture.mp4')return route.fulfill({contentType:'video/mp4',body:await readFile(resolve(root,'public/tngo-system-test.mp4'))});
   return route.abort();
  });
  await page.goto('http://127.0.0.1:5197/');
  await page.locator('.officialVideoGrid article').first().waitFor();
  assert.equal(await page.locator('.officialVideoGrid article').count(),4);
  assert.equal(await page.locator('.officialLibraryCount strong').first().innerText(),'4');
  const first=page.locator('.officialVideoGrid article').first();
  await first.locator('summary').click();
  assert.equal(await first.locator('details button').count(),3);
  await first.getByRole('button',{name:'ARCHON INSTA 24P 60SEC',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.officialPlayer video')?.readyState>=2);
  assert.match(await page.locator('.officialPlayerMeta h2').innerText(),/INSTA/);
  assert.equal(await page.locator('.officialPlayerNext strong').innerText(),'Control portrait3');
  await page.getByRole('button',{name:'Close TNGO player',exact:true}).click();
  assert.equal(await page.locator('.officialPlayer').count(),0);
  await page.waitForFunction(()=>document.activeElement?.textContent==='ARCHON INSTA 24P 60SEC');
  await page.getByRole('searchbox').fill('INSTA');
  assert.equal(await page.locator('.officialVideoGrid article').count(),1);
  await page.getByRole('searchbox').fill('');
  assert.equal(await page.locator('.officialVideoGrid article').count(),4);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  await page.screenshot({path:resolve(evidence,`flow-${width}.png`),fullPage:true});
  results.push({width,passed:true,cards:4,preservedVersions:10,alternatePlayback:true,search:true,focusRestored:true});
  await context.close();
 }
} finally {
 await browser.close();
 await writeFile(resolve(evidence,'browser.json'),JSON.stringify({scope:'Actual component, fixture catalogue and local MP4; no hosted provider or metadata writes',results},null,2)+'\n');
}
console.log(JSON.stringify(results));
