// Anonymous hosted navigation only; no synthetic response, sign-in or write request.
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs');
const scratch=`${process.cwd()}/.sites-runtime/public-restart`;await mkdir(scratch,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,TMPDIR:scratch}});
const report={observedAt:new Date().toISOString(),baseline:'Central saved v86 / 85d75253c08ad557d698b3206a480f24098c9e96; not a fresh deployment receipt',browser:browser.version(),mode:'Hosted anonymous Chromium, real responses; write requests blocked; no credentials or playback URLs retained',observations:[],blockedWrites:[],errors:[]};
const record=(name,data)=>report.observations.push({name,...data});
try{
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  await context.route('**/*',route=>{if(!['GET','HEAD','OPTIONS'].includes(route.request().method())){report.blockedWrites.push({method:route.request().method(),host:new URL(route.request().url()).hostname});return route.abort();}return route.continue();});
  const page=await context.newPage();page.setDefaultTimeout(15000);
  const visit=async path=>{const res=await page.goto('https://tngotv.com'+path,{waitUntil:'domcontentloaded',timeout:45000});await page.waitForTimeout(1800);record(`${width} ${path}`,{status:res.status(),path:new URL(page.url()).pathname,robots:res.headers()['x-robots-tag']??null});};
  await visit('/');const gate=page.getByRole('dialog');await page.getByRole('button',{name:/I am 18 or older/}).waitFor();
  const tabs=[];for(let i=0;i<6;i++){await page.keyboard.press('Tab');tabs.push(await page.evaluate(()=>{const e=document.activeElement;return {tag:e.tagName,text:(e.getAttribute('aria-label')||e.textContent||'').trim().slice(0,90),insideAge:!!e.closest('.age'),href:e.getAttribute('href')};}));}
  record(`${width} fresh age entry`,{dialogVisible:await gate.isVisible(),policyLinks:await gate.locator('a').count(),tabs});
  await gate.screenshot({path:`${scratch}/age-${width}.png`});
  await page.getByRole('button',{name:/I am 18 or older/}).click();await gate.waitFor({state:'hidden'});
  const nav=async label=>{const link=page.getByRole('navigation',{name:'Primary navigation',exact:true}).getByRole('link',{name:label,exact:true});if(!await link.isVisible())await page.getByRole('button',{name:'Menu',exact:true}).click();await link.click();await page.waitForTimeout(1800);};
  await nav('Brands');await page.locator('.brandDirectoryCard').first().waitFor();record(`${width} homepage to Brands`,{path:new URL(page.url()).pathname,cards:await page.locator('.brandDirectoryCard').count()});
  await page.locator('.brandDirectoryCard[href="/manufacturers/hardy-rifles"]').click();await page.locator('.hardyIdentity').waitFor();record(`${width} Hardy`,{disclosure:await page.locator('.hardyIdentity').innerText()});
  await nav('Watch');await page.locator('.homePlayer').waitFor();record(`${width} brand to Watch`,{path:new URL(page.url()).pathname});
  await nav('Creators');await page.locator('.creatorFilmArtwork').click();await page.locator('.homePlayer').waitFor();record(`${width} Creators film`,{path:new URL(page.url()).pathname});
  await nav('Shooting Sports');await page.locator('main footer').getByRole('link',{name:'TNGO TV · Home',exact:true}).click();await page.locator('.homeBroadcast').waitFor();record(`${width} sports return`,{path:new URL(page.url()).pathname});
  await visit('/install');record(`${width} install help`,{heading:await page.locator('h1').innerText(),home:await page.getByRole('link',{name:'TNGO TV home',exact:true}).getAttribute('href')});
  if(width===1280){
   await visit('/legal');record('policy candidate not live',{heading:await page.locator('h1').allTextContents(),policyNavigation:await page.getByRole('navigation',{name:'Website policies'}).count()});
   for(const slug of ['hardy-rifles','archon-firearms','pof-usa','grayboe-rifle-stocks']){
    const res=await context.request.get(`https://tngotv.com/api/v1/channels/${slug}/official-media`);const data=await res.json();record(`hosted originals ${slug}`,{status:res.status(),counts:data.counts,items:(data.items||[]).filter(x=>x.mediaKind==='video').map(x=>({id:x.id,title:x.title,playbackKind:x.playbackKind,playbackStatus:x.playbackStatus}))});
   }
   await visit('/watch?channel=hardy-rifles');const play=page.getByRole('button',{name:/in the TNGO player/}).first();await play.waitFor();const name=await play.getAttribute('aria-label');await play.click();
   try{await page.waitForFunction(()=>{const v=document.querySelector('.officialPlayer video');return v&&v.currentTime>1;},{},{timeout:25000});record('hosted original playback',{trigger:name,played:true,media:await page.locator('.officialPlayer video').evaluate(v=>({currentTime:v.currentTime,readyState:v.readyState,tracks:[...v.textTracks].map(t=>({kind:t.kind,language:t.language,label:t.label})),width:v.videoWidth,height:v.videoHeight}))});}catch{record('hosted original playback',{trigger:name,played:false,playerText:(await page.locator('.officialPlayer').innerText()).slice(0,500)});}
   await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});await page.waitForTimeout(1500);record('hosted library return',{focusReturned:await play.evaluate(e=>e===document.activeElement),videoRemoved:await page.locator('.officialPlayer video').count()===0});
  }
  await context.close();
 }
}catch(e){report.errors.push(e.message.replace(/https:\/\/\S+/g,'[URL omitted]'));}
finally{await browser.close();await writeFile('docs/testing/evidence/PUBLIC-RESTART-20260921-hosted.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({observations:report.observations.length,errors:report.errors,blockedWrites:report.blockedWrites.length}));}
