import {resolve} from 'node:path';
import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('CENTRAL-shared-navigation',async({contextFor,check})=>{
 for(const width of [320,390,768,1440])for(const disabled of [false,true]){
  const {context,page,visit}=await contextFor(width);
  if(disabled)await context.setExtraHTTPHeaders({'x-home-mode':'disabled'});
  await visit('/');
  check(`${width}/${disabled}: one permanent top target`,await page.locator('#top').count()===1);
  check(`${width}/${disabled}: hero follows saved edition`,await page.locator('.broadcastHero').count()===(disabled?0:1));
  check(`${width}/${disabled}: Events only links to present section`,await page.locator('#primary-navigation a').filter({hasText:'Events'}).count()===(disabled?0:1));
  check(`${width}/${disabled}: saved CMS text is retained`,await page.locator('#watch h2').textContent()==='Saved featured film heading');
  check(`${width}/${disabled}: saved CMS order is retained`,await page.locator('#watch').evaluate(el=>Boolean(el.compareDocumentPosition(document.getElementById('news'))&Node.DOCUMENT_POSITION_FOLLOWING)));
  check(`${width}/${disabled}: normal layout fits`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const nav=page.getByRole('navigation',{name:'Primary navigation',exact:true});
  if(width<=900){
   const menu=page.getByRole('button',{name:'Menu',exact:true});
   await menu.click();
   check(`${width}/${disabled}: signup remains reachable in the mobile menu`,await nav.getByRole('link',{name:'Join TNGO',exact:true}).isVisible());
   await nav.locator('summary').click();
   await page.keyboard.press('Escape');
   check(`${width}/${disabled}: Escape closes Explore before the mobile menu`,await nav.locator('details').evaluate(el=>!el.open)&&await page.getByRole('button',{name:'Close menu',exact:true}).getAttribute('aria-expanded')==='true');
   await page.keyboard.press('Escape');
   check(`${width}/${disabled}: Escape returns focus to Menu`,await menu.evaluate(el=>el===document.activeElement)&&await menu.getAttribute('aria-expanded')==='false');
   await menu.click();await nav.locator('summary').click();
   await nav.getByRole('link',{name:'Brands',exact:true}).click();await page.waitForURL('**/brands');
   check(`${width}/${disabled}: menu closes on navigation`,await menu.getAttribute('aria-expanded')==='false');
   await menu.click();await page.getByRole('link',{name:'Search brands',exact:true}).click();
   await page.waitForURL('**/brands#brand-search');
   check(`${width}/${disabled}: same-page search closes the mobile menu`,await menu.getAttribute('aria-expanded')==='false');
  }else{
   await nav.locator('summary').click();
   check(`${width}/${disabled}: desktop Explore preserves Brands destination`,await nav.getByRole('link',{name:'Brands',exact:true}).getAttribute('href')==='/brands');
   await page.keyboard.press('Escape');
   check(`${width}/${disabled}: Explore Escape restores summary focus`,await nav.locator('summary').evaluate(el=>el===document.activeElement));
  }
  await visit('/');
  if(!disabled){
   await page.locator('.heroActions a[href="#watch"]').click();
   check(`${width}: hero action still opens the existing player`,await page.locator('#watch video').getAttribute('src')==='/hardy/carbon-hunter.mp4');
   check(`${width}: original caption asset retained`,await page.locator('#watch track').getAttribute('src')==='/hardy/carbon-hunter.vtt');
  }
  await page.evaluate(()=>{const elements=[...document.querySelectorAll('.siteHeader *')];const sizes=elements.map(el=>[el,getComputedStyle(el).fontSize,getComputedStyle(el).lineHeight]);for(const [el,font,line]of sizes){el.style.fontSize=`${parseFloat(font)*2}px`;if(line.endsWith('px'))el.style.lineHeight=`${parseFloat(line)*2}px`;}});
  check(`${width}/${disabled}: header fits with doubled text`,await page.locator('.siteHeader').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await context.close();
 }
},{transform(source,id,root){if(id===resolve(root,'lib/server/homepage.ts'))return `import {headers} from 'next/headers';import {defaultHomepage} from '../domain/homepage';export async function publicHomepage(){const disabled=(await headers()).get('x-home-mode')==='disabled';const content=structuredClone(defaultHomepage);const watch=content.sections.find(s=>s.id==='watch');watch.title='Saved featured film heading';const newsIndex=content.sections.findIndex(s=>s.id==='news');content.sections.splice(content.sections.indexOf(watch),1);content.sections.splice(newsIndex,0,watch);return {...content,sections:content.sections.map(s=>({...s,enabled:disabled&&['hero','events'].includes(s.id)?false:s.enabled}))};}`;}});
