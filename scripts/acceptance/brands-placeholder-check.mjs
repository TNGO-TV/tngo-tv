// Read-only actual production routes; no media playback or enquiry submissions.
import { chromium } from 'playwright';
const origin=new URL(process.argv[2]??'https://tngo.tv').origin;
if(origin!=='https://tngo.tv')throw Error('Production origin must remain tngo.tv');
const browser=await chromium.launch();const results=[];
try{for(const [view,width,height]of[['phone',390,844],['desktop',1440,1000],['tv',1920,1080]])for(const slug of ['pof-usa','hardy-rifles','archon-firearms','grayboe-rifle-stocks']){
 const context=await browser.newContext({viewport:{width,height}});const p=await context.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const response=await p.goto(origin+'/brands/'+slug,{waitUntil:'domcontentloaded'});if(response?.status()!==200)throw Error(slug+' route status');
 await p.getByRole('button',{name:/I am 18 or older/}).click();await p.locator('dialog.age').waitFor({state:'hidden'});await p.evaluate(()=>document.fonts.ready);
 if(view==='tv'){await p.waitForFunction(()=>document.activeElement?.classList.contains('brandsHome'));await p.keyboard.press('ArrowDown');if(!await p.evaluate(()=>document.activeElement?.getAttribute('aria-label')==='Browse brands'))throw Error('TV expected Browse brands transition failed');}
 const films=p.locator('.brandVideoSection--films .brandVideoPlaceholder');if(await films.count()!==3)throw Error('Three films required');
 for(const n of await films.all()){const r=await n.boundingBox();if(!r||Math.abs(r.width/r.height-16/9)>.01)throw Error('Film aspect ratio');}
 if(await p.locator('.brandVideoSection--stories .brandVideoSlot').count()!==3||await p.locator('.brandGallerySlot').count()!==4||await p.locator('video').count())throw Error('Section/placeholder count');
 for(const link of await p.locator('.brandAllLink').all()){if(!await link.isVisible())continue;await link.click();if(!await p.evaluate(()=>document.activeElement?.classList.contains('brandVideoRail')||document.activeElement?.id==='brand-flares-items'))throw Error('All navigation');}
 if(view==='phone'){await p.getByRole('button',{name:/^Contact /}).click();await p.locator('.brandContactForm').waitFor({state:'visible'});await p.locator('.brandContactDetails summary').click();}
 await p.locator('.brandGallerySlot').last().scrollIntoViewIfNeeded();
 await p.waitForFunction(()=>[...document.querySelectorAll('.brandGallerySlot')].length===4&&[...document.querySelectorAll('.brandGallerySlot')].every(slot=>{const image=slot.querySelector('img');return image?image.complete&&image.naturalWidth>0&&image.naturalHeight>0:slot.querySelector('[aria-label="No published image assigned"]')}));
 for(const img of await p.locator('.brandGallerySlot img').all()){const src=await img.getAttribute('src');if(!src?.startsWith('/brands/'))throw Error('Gallery image outside verified repository brand assets');}
 if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Page overflow');if(errors.length)throw Error(JSON.stringify(errors));
 await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:`brand-${slug}-${view}.png`,fullPage:true});results.push({slug,view,status:'PASS'});await context.close();
 }}finally{await browser.close();}console.log('BRANDS_PLACEHOLDER_CHECK '+JSON.stringify({origin,results,scope:'Actual signed-out routes, placeholders, focus and navigation; no Follow/auth/delivery/playback claim'}));
