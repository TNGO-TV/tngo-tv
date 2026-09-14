import {resolve} from 'node:path';
import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('CENTRAL-shared-navigation',async({contextFor,check})=>{
 for(const width of [1440,390])for(const disabled of [false,true]){
  const {context,page,visit}=await contextFor(width);
  if(disabled)await context.setExtraHTTPHeaders({'x-home-mode':'disabled'});
  await visit('/');
  check(`${width}/${disabled}: one permanent top target`,await page.locator('#top').count()===1);
  check(`${width}/${disabled}: hero follows saved edition`,await page.locator('.broadcastHero').count()===(disabled?0:1));
  check(`${width}/${disabled}: Events only links to present section`,await page.locator('#primary-navigation a').filter({hasText:'Events'}).count()===(disabled?0:1));
  if(width===390){await page.getByRole('button',{name:'Menu',exact:true}).click();await page.getByRole('link',{name:'Brands',exact:true}).click();await page.waitForURL('**/manufacturers');check(`${width}/${disabled}: menu closes on navigation`,await page.getByRole('button',{name:'Menu',exact:true}).getAttribute('aria-expanded')==='false');}
  await context.close();
 }
},{transform(source,id,root){if(id===resolve(root,'lib/server/homepage.ts'))return `import {headers} from 'next/headers';import {defaultHomepage} from '../domain/homepage';export async function publicHomepage(){const disabled=(await headers()).get('x-home-mode')==='disabled';return {...defaultHomepage,sections:defaultHomepage.sections.map(s=>({...s,enabled:disabled&&['hero','events'].includes(s.id)?false:s.enabled}))};}`;}});
