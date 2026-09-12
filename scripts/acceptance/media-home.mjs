import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || 'playwright');
const out=process.env.TNGO_EVIDENCE_DIR || '/tmp/tngo-media-home-evidence';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const page=await browser.newPage();const results=[];
try {
 await page.goto('http://127.0.0.1:5173/');
 await page.getByRole('button',{name:'I am 18 or older'}).click();
 await page.getByRole('dialog').waitFor({state:'hidden'});
 for(const width of [1440,390]) {
  await page.setViewportSize({width,height:960});
  for(const route of ['/','/manufacturers']) {
   const response=await page.goto('http://127.0.0.1:5173'+route);
   if(response.status()!==200)throw Error('HTTP '+route);
   await page.getByRole('dialog').waitFor({state:'hidden'});await page.evaluate(()=>document.fonts.ready);
   for(const img of await page.locator('main img').all()){await img.scrollIntoViewIfNeeded();await img.evaluate(n=>n.decode())}
   await page.evaluate(()=>scrollTo(0,0));
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Overflow '+route+' '+width);
   await page.screenshot({path:`${out}/${route==='/'?'home':'brands'}-${width}.png`,fullPage:true});
   await page.screenshot({path:`${out}/${route==='/'?'home':'brands'}-opening-${width}.png`});
   if(route==='/') {
    if(await page.locator('a[href^="/manufacturers/"]').count())throw Error('Individual brand link on homepage');
    if(await page.locator('#brands').count()!==1)throw Error('Brands gateway count');
    await page.getByRole('link',{name:'Explore the Brands channel →',exact:true}).waitFor();
    const image=await page.locator('.broadcastHeroImage').getAttribute('src');if(image!=='/hardy/carbon-hunter-poster.jpg')throw Error('Product hero returned');
   }
   await page.evaluate(()=>document.documentElement.style.fontSize='200%');
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Text enlargement overflow '+route+' '+width);
   await page.evaluate(()=>document.documentElement.style.fontSize='');
   results.push({route,width,status:200,imagesLoaded:true,ageGateDismissed:true,overflow:false,enlargedTextOverflow:false});
  }
 }
 await page.goto('http://127.0.0.1:5173/');await page.getByRole('link',{name:'Explore the Brands channel →',exact:true}).click();await page.waitForURL('**/manufacturers');await page.getByRole('heading',{name:'BEHIND THE BRANDS.',exact:true}).waitFor();
 results.push({journey:'Homepage single Brands gateway → Brands channel homepage',passed:true});
 for(const [slug,title] of [['firearms-101','Firearms 101'],['get-prs-ready','Get PRS Ready'],['reloading-beginner','Reloading – Beginner']]) {
  await page.goto('http://127.0.0.1:5173/');await page.locator('.mediaCourseList a[href="/academy/upcoming/'+slug+'"]').click();await page.waitForURL('**/academy/upcoming/'+slug);await page.getByRole('heading',{name:title,exact:true}).waitFor();results.push({journey:'Academy course → '+title,passed:true});
 }
 await page.goto('http://127.0.0.1:5173/');
 for(const detail of await page.locator('.mediaPrinciples details').all()){await detail.locator('summary').click();await detail.locator('p').waitFor({state:'visible'});await detail.locator('summary').click();}
 results.push({journey:'All editorial disclosures open and close',passed:true});
 await page.goto('http://127.0.0.1:5173/');await page.locator('.heroActions .primary').click();await page.waitForFunction(()=>document.querySelector('#watch video')?.currentTime>0,{timeout:15000});
 results.push({journey:'Homepage Watch now starts Carbon Hunter',passed:true});
 writeFileSync(out+'/checks.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));
}finally{await browser.close()}
