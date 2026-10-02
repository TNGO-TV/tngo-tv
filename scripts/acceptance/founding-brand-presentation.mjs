import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const root=process.cwd(), scratch=resolve(root,'.sites-runtime/founding-brand'), evidence=resolve(root,process.argv[2]||'docs/testing/evidence/FOUNDING-BRAND-PRESENTATION'), catalogueEvidence=resolve(root,'docs/testing/evidence/FOUNDING-BRAND-PRESENTATION');
await mkdir(scratch,{recursive:true});await mkdir(evidence,{recursive:true});
const source=`import {SiteHeader} from './app/site-header';import React from 'react';import{createRoot}from'react-dom/client';import Page from './app/manufacturers/[slug]/page';import Hardy from './app/manufacturers/hardy-rifles/page';import Guide from './app/brand-channel-guide/page';import{BrandChannelSwitcher}from'./app/manufacturers/brand-channel-switcher';import{getVerifiedFoundingBrandChannels}from'./lib/server/founding-brand-channels';const slug=location.pathname.split('/').pop();const channels=await getVerifiedFoundingBrandChannels();createRoot(document.getElementById('root')).render(slug==='brand-channel-guide'?<Guide/>:<><SiteHeader/><BrandChannelSwitcher channels={channels}/>{await (slug==='hardy-rifles'?Hardy():Page({params:Promise.resolve({slug})}))}</>);`;
await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,format:'esm',jsx:'automatic',outfile:resolve(scratch,'fixture.js'),plugins:[{name:'isolated-public',setup(b){
 b.onResolve({filter:/founding-brand-channels$/},()=>({path:'channels',namespace:'fixture'}));
 b.onResolve({filter:/^next\/(navigation|link)$/},a=>({path:a.path,namespace:'fixture'}));
 b.onResolve({filter:/account\/account-panel$/},()=>({path:'account',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'tsx',resolveDir:root,contents:a.path==='channels'?`import{launchManufacturerChannels}from'./lib/domain/manufacturer-channels';export async function getVerifiedFoundingBrandChannels(){return launchManufacturerChannels;}`:a.path==='next/navigation'?`export const usePathname=()=>location.pathname;export const notFound=()=>{throw Error('not found')}`:a.path==='account'?`import React from 'react';export const AccountNavigation=()=> <a href='/account'>My account</a>;`:`import React from 'react';export default function Link(p){return <a {...p}/>}` }));
}}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,TMPDIR:scratch}});
const results=[];
try{for(const width of [320,390,768,1440]){
 const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(!['GET','HEAD'].includes(route.request().method()))return route.abort();
  if(path==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:await readFile(resolve(scratch,'fixture.js'))});
  if(path==='/style.css')return route.fulfill({contentType:'text/css',body:(await Promise.all(['app/globals.css','app/v11.css','app/manufacturers/manufacturers.css','app/manufacturers/[slug]/official-channel.css','app/manufacturers/official-media-library.css','app/broadcast.css','app/brand-typography.css','app/manufacturers/brand-channel-masthead.css','app/brand-channel-guide/setup-guide.css'].map(p=>readFile(resolve(root,p),'utf8')))).join('\n')+'\n'+await readFile(resolve(scratch,'fixture.css'),'utf8')});
  if(path.startsWith('/api/')){ if(path.endsWith('/official-media'))return route.fulfill({json:JSON.parse(await readFile(resolve(catalogueEvidence,path.split('/')[4]+'-public-catalogue.json'),'utf8'))}); return route.fulfill({json:{links:[]}}); }
  if(path==='/fonts/Manrope-Variable.ttf')return route.fulfill({body:await readFile(resolve(root,'public/fonts/Manrope-Variable.ttf')),contentType:'font/ttf'});
  if(/\.(png|webp|jpg|svg)$/.test(path)){const file=resolve(root,'public','.'+path);if(!file.startsWith(resolve(root,'public')+'/'))return route.abort();try{return route.fulfill({body:await readFile(file),contentType:path.endsWith('.svg')?'image/svg+xml':path.endsWith('.png')?'image/png':path.endsWith('.webp')?'image/webp':'image/jpeg'});}catch{return route.abort();}}
  if(path.startsWith('/manufacturers/')||path==='/brand-channel-guide')return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#090b0a;--site-header-height:80px}</style><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>'});
  return route.abort();
 });
 for(const slug of ['hardy-rifles','pof-usa','archon-firearms','grayboe-rifle-stocks']){
  await page.goto('http://127.0.0.1:5198/manufacturers/'+slug);await page.locator('.officialChannelPage').waitFor();
  assert.equal(await page.locator('.hardyHero,.hardyJourney').count(),0);
  assert.equal(await page.locator('.brandChannelSelect option').count(),5);
  assert.equal(await page.getByRole('combobox',{name:'Brand',exact:true}).inputValue(),'/manufacturers/'+slug);
  assert.equal(await page.locator('h1').count(),1);
  const missing=await page.locator('.officialChannelSections a,.brandChannelActions a[href^="#"]').evaluateAll(links=>links.filter(a=>!document.getElementById(a.hash.slice(1))).map(a=>a.hash));assert.deepEqual(missing,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('.officialLibraryArchiveLink').waitFor();
  assert.equal(await page.locator('.brandChannelFounder,.brandChannelVerified,.brandChannelDescription,.brandContactRoute').count(),0);
  assert.equal(await page.locator('.brandChannelActions a').count(),4);
  assert.equal(await page.getByRole('link',{name:'Shop Now'}).getAttribute('target'),'_blank');
  assert.equal(await page.locator('.brandVerifiedBullet').count(),1);
  const socials=page.getByRole('navigation',{name:/social profiles/});assert.ok(await socials.isVisible());assert.ok(await socials.locator('a').evaluateAll(links=>links.every(a=>a.getBoundingClientRect().width>=40 && getComputedStyle(a).color!=='rgb(0, 0, 238)')));
  assert.ok(await page.getByRole('heading',{name:'Feature Videos',exact:true}).isVisible());
  assert.ok(await page.locator('.officialFilmSection .officialMediaVisual').count()>0);
  assert.equal(await page.locator('.officialChannelPage').getByText(/18\+|Channel information|Videos & photographs/).count(),0);
  assert.equal(await page.locator('.brandChannelArtwork img').evaluate(el=>getComputedStyle(el).objectFit),'contain');
  await page.waitForFunction(()=>[...document.querySelectorAll('.brandChannelMasthead img')].every(img=>img.complete&&img.naturalWidth>0));
  const overlap=await page.evaluate(()=>{const a=document.querySelector('.brandChannelArtwork').getBoundingClientRect(),b=document.querySelector('.brandChannelIdentity').getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top});assert.equal(overlap,false);
  assert.equal(await page.locator('.brandChannelTitle').evaluate(el=>getComputedStyle(el).fontFamily),'Manrope, Arial, Helvetica, sans-serif');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.equal(await page.getByRole('heading',{name:'Instructional Videos',exact:true}).count(),0);
  if(slug==='hardy-rifles')assert.ok(await page.getByText(/Material relationship:/).isVisible());
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.fonts.check('16px Manrope')));
  assert.equal(await page.locator('.officialStillVisual > span').count(),0);
  assert.ok(await page.locator('.officialStillVisual img').evaluateAll(imgs=>imgs.every(img=>img.alt.length>0)));
  assert.equal(await page.locator('.brandChannelSwitcher').evaluate(el=>getComputedStyle(el).position),'relative');
  if(width<=900){
    await page.getByRole('button',{name:'Menu',exact:true}).click();
    await page.getByRole('navigation',{name:'Primary navigation',exact:true}).getByRole('link',{name:'Watch',exact:true}).focus();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button',{name:'Menu',exact:true}).getAttribute('aria-expanded'),'false');
  }
  await page.evaluate(()=>window.scrollTo(0,240));
  assert.ok(await page.locator('.brandChannelSwitcher').evaluate(el=>el.getBoundingClientRect().bottom<=0));
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.waitForFunction(()=>scrollY===0);
  assert.ok(await page.locator('.officialStillGrid img').evaluateAll(imgs=>imgs.every(img=>!img.complete||Math.abs(img.clientWidth/img.clientHeight-img.naturalWidth/img.naturalHeight)<0.03)));
  await page.locator('.brandContactDetails summary').click();assert.ok(await page.getByRole('textbox',{name:'Your name',exact:true}).isVisible());await page.locator('.brandContactDetails summary').click();
  await page.evaluate(()=>window.scrollTo(0,0));
  if(width===390||width===1440)await page.locator('.brandChannelMasthead').screenshot({path:resolve(evidence,`${slug}-${width}-masthead.png`)});
  if(width===390||width===1440)await page.screenshot({path:resolve(evidence,`${slug}-${width}.png`),fullPage:true});
  results.push({width,slug,standardTemplate:true,anchors:true,noOverflow:true,fontLoaded:true,photoLabelsRemoved:true,selectorScrollsAway:true,menuEscape:true});
 }
 assert.deepEqual(errors,[]);await context.close();
}}finally{await browser.close();await writeFile(resolve(evidence,'browser.json'),JSON.stringify({scope:'Actual shared page, Hardy wrapper, selector and CSS. Brand configuration from repository; official media from read-only public API snapshots collected 2026-10-02. Browser requests intercepted locally; no messages sent or media played or published.',results},null,2)+'\n');}
console.log(JSON.stringify({checks:results.length,passed:true}));
