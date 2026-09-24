// Built local Worker/React checks. No production requests, accounts or receipts.
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const root=process.cwd(), evidence=process.env.TNGO_EVIDENCE_DIR ?? 'docs/testing/evidence/central-policy-20260921';
await mkdir(`${root}/.sites-runtime/team-check`,{recursive:true});
await mkdir(evidence,{recursive:true});
const {chromium}=await import(pathToFileURL(process.env.TNGO_PLAYWRIGHT_MODULE ?? '/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs').href);
const policies=JSON.parse(await readFile('app/legal/revisions/review-20260914-v1.json','utf8'));
const manifest=JSON.parse(await readFile('app/legal/release-manifest.json','utf8'));
const built=await preview({preview:{host:'127.0.0.1',port:5197,strictPort:true}});
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage'],env:{...process.env,TMPDIR:`${root}/.sites-runtime/team-check`}});
const results=[];
try {
 for(const width of [390,1280]) {
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:5197'?route.continue():route.abort());
  const page=await context.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5197/creators');
  const dialog=page.getByRole('dialog');
  await page.waitForFunction(()=>document.querySelector('dialog')?.matches(':modal'));
  assert.equal(await page.locator(':focus').getAttribute('id'),'tngo-age-heading');
  assert.equal(await dialog.getByRole('link').count(),4);
  for(let i=0;i<12;i++){await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement?.closest('dialog')),true);}
  for(let i=0;i<12;i++){await page.keyboard.press('Shift+Tab');assert.equal(await page.evaluate(()=>!!document.activeElement?.closest('dialog')),true);}
  await page.keyboard.press('Escape');assert.equal(await dialog.count(),1);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('tngo-age-confirmed')),null);
  await page.evaluate(()=>document.querySelector('.siteBrand').focus());
  assert.equal(await page.evaluate(()=>!!document.activeElement?.closest('dialog')),true,'background is inert');
  results.push({scenario:'initial focus, forward/reverse containment, inert background, Escape no assent',width,passed:true});
  await dialog.getByRole('link',{name:'Terms of Use',exact:true}).click();
  await page.waitForURL('**/legal/terms');assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.locator('article').getAttribute('data-policy-status'),'candidate');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('tngo-age-confirmed')),null);
  await page.getByRole('link',{name:'TNGo home',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('dialog')?.matches(':modal'));
  results.push({scenario:'policy review before age confirmation and return to entry',width,passed:true});
  // Double every computed text size and line height, including rem headings.
  await page.evaluate(()=>{
    const nodes=[...document.querySelectorAll('.ageCard, .ageCard *')].map(el=>({el,size:parseFloat(getComputedStyle(el).fontSize),line:parseFloat(getComputedStyle(el).lineHeight)}));
    for(const {el,size,line} of nodes){el.style.fontSize=`${size*2}px`;if(Number.isFinite(line))el.style.lineHeight=`${line*2}px`;}
  });
  for(const control of await dialog.locator('button,a').all()) {
    await control.focus();await control.scrollIntoViewIfNeeded();
    const box=await control.boundingBox();assert.ok(box.x>=-1 && box.x+box.width<=width+1,JSON.stringify(box));
  }
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'no hidden horizontal modal overflow');
  if(width===390)await page.screenshot({path:`${evidence}/age-enlarged-390.png`});
  await dialog.getByRole('button',{name:'I am 18 or older'}).click();
  await page.waitForFunction(()=>document.activeElement?.matches('.siteBrand'));
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('tngo-age-confirmed')),'yes');
  await page.reload();await page.getByRole('dialog').waitFor({state:'hidden'});
  results.push({scenario:'doubled computed text fits; entry restores header focus and session choice',width,passed:true});
  assert.deepEqual(errors,[]);await context.close();
 }
 const context=await browser.newContext();
 await context.addInitScript(()=>{Object.defineProperty(Storage.prototype,'getItem',{value(){throw Error('unavailable')}});Object.defineProperty(Storage.prototype,'setItem',{value(){throw Error('unavailable')}});});
 await context.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:5197'?route.continue():route.abort());
 const page=await context.newPage();await page.goto('http://127.0.0.1:5197/creators');
 await page.getByRole('button',{name:'I am 18 or older'}).click();
 await page.waitForFunction(()=>!document.querySelector('dialog'));
 results.push({scenario:'storage unavailable still permits in-memory age choice',passed:true});await context.close();
 const revisionPage=await browser.newPage();
 for(const doc of policies){
  const response=await revisionPage.goto(`http://127.0.0.1:5197/legal/${doc.key}?version=${manifest.reviewRevision}&sha256=${doc.sha256}`);
  assert.equal(response.status(),200);assert.equal(await revisionPage.locator('article').getAttribute('data-policy-version'),manifest.reviewRevision);
  assert.equal(await revisionPage.locator('article').getAttribute('data-policy-sha256'),doc.sha256);
  results.push({scenario:'exact archived policy',key:doc.key,passed:true});
 }
 const hash=policies[0].sha256,version=manifest.reviewRevision;
 for(const query of [`version=${version}`,`sha256=${hash}`,`version=missing&sha256=${hash}`,`version=${version}&sha256=${'f'.repeat(64)}`,`version=${version}&version=${version}&sha256=${hash}`,`version=${version}&sha256=${hash}&sha256=${hash}`]){
  const response=await revisionPage.goto(`http://127.0.0.1:5197/legal/${policies[0].key}?${query}`);assert.equal(response.status(),404,query);
  results.push({scenario:'invalid exact revision rejected',query,passed:true});
 }
 await writeFile(`${evidence}/built-browser.json`,JSON.stringify({provenance:'local built Worker, simulated bindings, Chromium; no provider acceptance',results},null,2));
 console.log(JSON.stringify({passed:results.length}));
}finally{await browser.close();await built.close();}
