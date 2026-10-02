// Read-only hosted acceptance. Never persist signed playback URLs or browser credentials.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
const candidate = process.argv.includes('--candidate');
const recheck = process.argv.includes('--archon-recheck');
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || 'playwright');
const evidence = resolve('docs/testing/evidence/BRAND-JOURNEYS');
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const results = [];
let candidateScript;
if (candidate) {
  const bundle=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{OfficialMediaLibrary}from'./app/manufacturers/official-media-library';import{launchManufacturerChannels}from'./lib/domain/manufacturer-channels';window.mountCandidateLibrary=(slug)=>{const c=launchManufacturerChannels.find(c=>c.slug===slug);const node=document.createElement('div');document.querySelector('#official-films').replaceChildren(node);createRoot(node).render(<OfficialMediaLibrary slug={slug} brandName={c.name} disclosure={c.officialChannelDisclosure} view="channel" initialFeaturedIds={c.featuredVideoIds}/>);};`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',outfile:'.sites-runtime/brand-journeys-candidate.js',write:false});
  candidateScript=bundle.outputFiles[0].text;
}
try {
  for (const width of (recheck ? [1440] : [390,1440])) {
    const context = await browser.newContext({viewport:{width,height:900}});
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    // A test session preference only; no account or provider credentials.
    await page.addInitScript(() => sessionStorage.setItem('tngo-age-confirmed','yes'));
    for (const slug of (recheck ? ['archon-firearms'] : ['grayboe-rifle-stocks','hardy-rifles','pof-usa','archon-firearms'])) {
      const result = {width,slug}; results.push(result);
      try {
        const response = await page.goto('https://tngo.tv/manufacturers/'+slug,{waitUntil:'domcontentloaded'});
        result.status=response.status();
        if(response.status()!==200) continue;
        await page.locator('.officialLibraryArchiveLink').waitFor();
        if(candidate){await page.addScriptTag({content:candidateScript});await page.evaluate(slug=>window.mountCandidateLibrary(slug),slug);await page.locator('.officialLibraryArchiveLink').waitFor();}
        result.heading=await page.locator('.brandChannelTitle').innerText();
        result.noOverflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
        result.selectedCards=await page.locator('.officialVideoGrid article').count();
        result.optionalSections=await page.locator('.officialFilmSectionHead h2').allTextContents();
        await page.getByRole('link',{name:'Watch Videos',exact:true}).click();
        result.watchAnchor=new URL(page.url()).hash==='#official-films';
        const catalogResponse=await context.request.get('https://tngo.tv/api/v1/channels/'+slug+'/official-media');
        const catalog=await catalogResponse.json();
        result.publicVideos=catalog.items.filter(i=>i.mediaKind==='video').length;
        result.permanentLinks=catalog.items.filter(i=>i.watchPagePath).length;
        await page.locator('.officialMediaVisual').first().click();
        try {
          await page.waitForFunction(()=>{const v=document.querySelector('.officialPlayer video');return v&&v.currentTime>1&&!v.paused;},{},{timeout:30000});
          result.hostedPlayback=await page.locator('.officialPlayer video').evaluate(v=>({currentTime:v.currentTime,readyState:v.readyState,width:v.videoWidth,height:v.videoHeight}));
        } catch { result.hostedPlayback=false; result.playerStatus=await page.locator('.officialPlayer').innerText(); }
        await page.getByRole('button',{name:'Close TNGO player',exact:true}).click();
        await page.getByRole('link',{name:'All videos',exact:true}).click();
        await page.getByRole('searchbox',{name:'Search films',exact:true}).waitFor();
        result.libraryPath=new URL(page.url()).pathname;
        result.libraryCards=await page.locator('.officialVideoGrid article').count();
        const title=await page.locator('.officialMediaBody h3').first().innerText();
        await page.getByRole('searchbox').fill(title);
        result.titleSearchCards=await page.locator('.officialVideoGrid article').count();
        await page.getByRole('searchbox').fill('no-such-film-acceptance');
        await page.getByRole('button',{name:'Clear filters',exact:true}).click();
        result.clearRestored=(await page.locator('.officialVideoGrid article').count())===result.libraryCards;
        await page.screenshot({path:resolve(evidence,`${slug}-${width}-${candidate?'candidate':'hosted'}.png`),fullPage:true});
      } catch (error) { result.error=String(error.message).split('\n')[0].replace(/https:\/\/\S+/g,'[URL omitted]'); }
      console.log(JSON.stringify(result));
    }
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(resolve(evidence,recheck?'candidate-provider-archon-recheck.json':candidate?'candidate-provider.json':'hosted.json'),JSON.stringify({provenance:candidate?'Local candidate library mounted in the real public Site; real public API and provider, existing hosted CSS and library navigation. No intercepted responses or forced media support; not a deployed candidate.':'Real public Site and provider; no intercepted responses or forced media support; no publication, messages or data changes.',checkedAt:new Date().toISOString(),results},null,2)+'\n');
}
