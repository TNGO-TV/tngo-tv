import {writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs');
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,TMPDIR:`${process.cwd()}/.sites-runtime/public-restart`}});
const report={observedAt:new Date().toISOString(),mode:'Hosted anonymous Chromium supplemental entry/geometry review, GET-only responses, simulated doubled computed text; no assent receipt or physical zoom',observations:[],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
 await page.route('**/*',r=>['GET','HEAD','OPTIONS'].includes(r.request().method())?r.continue():r.abort());
 await page.goto('https://tngotv.com/',{waitUntil:'domcontentloaded'});const accept=page.getByRole('button',{name:/I am 18 or older/});await accept.waitFor();
 await page.locator('.ageCard').evaluate(e=>{const sizes=[e,...e.querySelectorAll('*')].map(n=>[n,getComputedStyle(n).fontSize,getComputedStyle(n).lineHeight]);for(const [n,font,line]of sizes){n.style.fontSize=`${parseFloat(font)*2}px`;if(line.endsWith('px'))n.style.lineHeight=`${parseFloat(line)*2}px`;}});
 await accept.focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');
 report.observations.push({name:'390 doubled-text age button',geometry:await accept.evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {rect:r.toJSON(),focused:e===document.activeElement,outline:s.outlineStyle,outlineWidth:s.outlineWidth,inViewport:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,hit:hit===e||e.contains(hit),documentWidth:document.documentElement.scrollWidth};})});
 await accept.scrollIntoViewIfNeeded();report.observations.push({name:'enlarged age button after scroll',geometry:await accept.evaluate(e=>{const r=e.getBoundingClientRect();return {rect:r.toJSON(),inViewport:r.top>=0&&r.bottom<=innerHeight,ageScrollHeight:e.closest('.age').scrollHeight};})});
 await accept.click();await page.getByRole('dialog').waitFor({state:'hidden'});
 report.observations.push({name:'homepage support links',links:await page.locator('a[href^="mailto:"]').evaluateAll(es=>es.map(e=>({text:e.textContent,href:e.getAttribute('href')})))});
 await page.goto('https://tngotv.com/install',{waitUntil:'domcontentloaded'});await page.locator('h1').waitFor();
 await page.locator('main').evaluate(e=>{const sizes=[e,...e.querySelectorAll('*')].map(n=>[n,getComputedStyle(n).fontSize,getComputedStyle(n).lineHeight]);for(const [n,font,line]of sizes){n.style.fontSize=`${parseFloat(font)*2}px`;if(line.endsWith('px'))n.style.lineHeight=`${parseFloat(line)*2}px`;}});
 const home=page.getByRole('link',{name:'TNGO TV home',exact:true});await home.focus();
 report.observations.push({name:'390 doubled-text install help',geometry:await home.evaluate(e=>({focus:e===document.activeElement,outline:getComputedStyle(e).outlineStyle,outlineWidth:getComputedStyle(e).outlineWidth,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth})),headings:await page.locator('h1,h2').allTextContents()});
 await home.click();await page.locator('.homeBroadcast').waitFor();report.observations.push({name:'help home return',path:new URL(page.url()).pathname,ageDialogReopened:await page.getByRole('dialog').count()>0});
}catch(e){report.errors.push(e.message.replace(/https:\/\/\S+/g,'[URL omitted]'));}finally{await browser.close();await writeFile('docs/testing/evidence/PUBLIC-RESTART-20260921-entry.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
