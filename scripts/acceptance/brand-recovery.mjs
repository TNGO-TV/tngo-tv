// Actual recovery components/CSS; local Chromium, no provider or hosted requests.
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const harness=resolve(root,'.sites-runtime/brand-recovery');
await mkdir(harness,{recursive:true});
await writeFile(resolve(harness,'index.html'),'<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/main.tsx"></script>');
await writeFile(resolve(harness,'main.tsx'),`import React from 'react';import {createRoot} from 'react-dom/client';import '../../app/globals.css';import '../../app/v11.css';import '../../app/broadcast.css';import BrandPageError from '../../app/manufacturers/error';import BrandPageNotFound from '../../app/manufacturers/not-found';createRoot(document.getElementById('root')!).render(new URLSearchParams(location.search).has('missing')?<BrandPageNotFound/>:<BrandPageError/>);`);
const server=await createServer({configFile:false,root:harness,publicDir:resolve(root,'public'),plugins:[react()],server:{host:'127.0.0.1',port:5195,strictPort:true,fs:{allow:[root]}}});
const results=[],errors=[];let browser;
const add=(check,passed)=>results.push({check,passed});
try{
 await server.listen();browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 for(const width of [1440,390])for(const missing of [false,true]){
  const page=await browser.newPage({viewport:{width,height:900}});page.on('pageerror',e=>errors.push(e.message));
  let documentRequests=0;page.on('request',request=>{if(request.isNavigationRequest())documentRequests++;});
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'&&['GET','HEAD'].includes(route.request().method())?route.continue():route.abort());
  const url=`http://127.0.0.1:5195/?${missing?'missing':'channel=fixture'}#details`;
  const label=`${width}px ${missing?'not found':'failure'}`;
  await page.goto(url);await page.getByRole('heading',{level:1,name:missing?'Channel not found.':'Brand page could not load.'}).waitFor();
  add(`${label}: public recovery destinations`,await page.getByRole('link',{name:'Browse brands'}).getAttribute('href')==='/manufacturers'&&await page.getByRole('link',{name:'Return to Watch'}).getAttribute('href')==='/watch');
  add(`${label}: retry only for failure`,await page.getByRole('button',{name:'Retry page'}).count()===(missing?0:1));
  const first=missing?page.getByRole('link',{name:'Browse brands'}):page.getByRole('button',{name:'Retry page'});
  await page.keyboard.press('Tab');add(`${label}: first action keyboard reachable`,await first.evaluate(el=>el===document.activeElement));
  add(`${label}: visible keyboard focus`,await first.evaluate(el=>{const s=getComputedStyle(el);return s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2;}));
  if(!missing){
   const before=documentRequests;
   await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.keyboard.press('Enter')]);
   await page.getByRole('button',{name:'Retry page'}).waitFor();
   add(`${label}: retry reloads the same URL including selection`,documentRequests===before+1&&page.url()===url);
  }
  await page.addStyleTag({content:'html { font-size: 200% !important; }'});
  add(`${label}: 200% text has no horizontal overflow`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  add(`${label}: actions retain usable dimensions`,await page.locator('.brandRecoveryActions a,.brandRecoveryActions button').evaluateAll(elements=>elements.every(el=>{const r=el.getBoundingClientRect();return r.height>=44&&r.width>=44&&el.scrollWidth<=el.clientWidth+1;})));
  if(width===390)await page.screenshot({path:`/tmp/CP6-N-${missing?'not-found':'error'}-mobile.png`,fullPage:true});
  await page.close();
 }
}catch(error){results.push({check:'Runner',passed:false,error:error.message});}finally{
 await browser?.close();await server.close();
 const report={observedAt:new Date().toISOString(),provenance:'Actual brand recovery components and global/owned CSS in isolated Chromium at 1440/390px, 200% root text; local document reload, no full framework routing, provider or hosted acceptance',results,errors};
 await writeFile(process.argv[2]||'/tmp/CP6-N-browser.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));if(errors.length||results.some(r=>!r.passed))process.exitCode=1;
}
