// Local visitor acceptance; no provider mutations or signed-in sessions.
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || 'playwright');
import { mkdirSync, writeFileSync } from 'node:fs';
const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
const evidence=process.env.TNGO_EVIDENCE_DIR || '/tmp/tngo-destination-evidence';mkdirSync(evidence,{recursive:true});
const page=await browser.newPage();await page.addInitScript(()=>sessionStorage.setItem('tngo-age-confirmed','yes'));
const results=[];
try {
 for (const width of [1440,390]) {
  await page.setViewportSize({width,height:900});
  for (const route of ['/','/creators','/shooting-sports']) {
   const response=await page.goto('http://127.0.0.1:5173'+route);if(response.status()!==200)throw Error(route+' HTTP '+response.status());
   await page.getByRole('dialog').waitFor({state:'hidden'});await page.evaluate(()=>document.fonts.ready);
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error(route+' overflow '+width);
   if(width===390){await page.getByRole('button',{name:'Menu',exact:true}).click();}
   const nav=page.getByRole('navigation',{name:'Primary navigation',exact:true});
   for(const [name,href] of [['Creators','/creators'],['Shooting Sports','/shooting-sports']])if(await nav.getByRole('link',{name,exact:true}).getAttribute('href')!==href)throw Error('bad navigation');
   if(route!=='/' && await nav.locator('[aria-current="page"]').count()!==1)throw Error('active page');
   if(width===390){await page.getByRole('button',{name:'Close menu',exact:true}).click();}
   if(route==='/creators') {for(const name of ['Open Channel Studio →','Open Course Studio →'])await page.getByRole('link',{name,exact:true}).waitFor();}
   if(route==='/shooting-sports') {if(await page.locator('video').count())throw Error('fictional sports video');await page.getByText('Channel trailer coming soon',{exact:true}).first().waitFor();}
   // Scroll each image into view so lazy assets are checked, then restore the page.
   const images=page.locator('main img');
   for(const img of await images.all()) { await img.scrollIntoViewIfNeeded(); await img.evaluate(node=>node.decode()); }
   await page.evaluate(()=>scrollTo(0,0));
   if(route!=='/' && await images.count()<2)throw Error('missing destination photography');
   if(route==='/shooting-sports')await page.getByRole('link',{name:'CC BY 4.0',exact:true}).waitFor();
   await page.screenshot({path:`${evidence}/${route.slice(1)||'home'}-${width}.png`,fullPage:true});
   results.push({route,width,status:response.status(),overflow:false});
  }
 }
 await page.goto('http://127.0.0.1:5173/creators');await page.getByRole('link',{name:'Open Channel Studio →',exact:true}).click();await page.waitForURL(url=>url.pathname==='/channel-studio'||url.pathname==='/sign-in',{waitUntil:'domcontentloaded'});console.log('Channel destination',page.url());results.push({journey:'Creators → Channel Studio',passed:true});
 await page.goto('http://127.0.0.1:5173/creators');await page.getByRole('link',{name:'Open Course Studio →',exact:true}).click();await page.waitForURL(url=>url.pathname==='/course-studio'||url.pathname==='/sign-in',{waitUntil:'domcontentloaded'});console.log('Course destination',page.url());results.push({journey:'Creators → Course Studio',passed:true});
 await page.goto('http://127.0.0.1:5173/shooting-sports');await page.getByRole('link',{name:'Explore Get PRS Ready →',exact:true}).click();await page.waitForURL('**/academy/upcoming/get-prs-ready');await page.getByRole('heading',{name:'Get PRS Ready',exact:true}).waitFor();results.push({journey:'Shooting Sports → Get PRS Ready',passed:true});
 console.log(JSON.stringify(results));writeFileSync(`${evidence}/checks.json`,JSON.stringify(results,null,2));
}finally{await browser.close();}
