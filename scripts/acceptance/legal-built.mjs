import assert from 'node:assert/strict';
import { preview } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
const {chromium}=await import(pathToFileURL(process.env.TNGO_PLAYWRIGHT_MODULE ?? '/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs').href);
const policies=JSON.parse(await readFile('app/legal/policies.json','utf8'));
const built=await preview({preview:{host:'127.0.0.1',port:5197,strictPort:true}});
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage'],env:{...process.env,TMPDIR:`${process.cwd()}/.sites-runtime/team-check`}});
const results=[];
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 for(const width of [390,1280]) {
  await page.setViewportSize({width,height:844});
  for(const policy of policies) {
   assert.equal(createHash('sha256').update(policy.markdown).digest('hex'),policy.sha256);
   const response=await page.goto(`http://127.0.0.1:5197/legal/${policy.key}`);
   assert.equal(response.status(),200);
   assert.equal(await page.locator('h1').innerText(),policy.title);
   const normalize=t=>t.replace(/\s+/g,' ').trim();
   const expected=normalize(policy.markdown.replace(/^\|[\s:-]+\|[\s|:-]*$/gm,'').replace(/^#{1,2} /gm,'').replace(/^\d+\. /gm,'').replace(/^- /gm,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/\*\*/g,'').replace(/\|/g,' '));
   const actual=normalize((await page.locator('article').innerText()).replace(/\|/g,' '));
   assert.equal(actual,expected,`${policy.key} complete text`);
   assert.equal(await page.locator('article').getAttribute('data-policy-sha256'),policy.sha256);
   await page.evaluate(()=>document.querySelector('main').style.fontSize='200%');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${policy.key} enlarged text overflow at ${width}`);
   for(const a of await page.locator('article a').all()) assert.match(await a.getAttribute('href'),/^(\/legal\/(terms|privacy|community|copyright|creators)$|mailto:(privacy|content|copyright)@tngotv.com$)/);
   results.push({policy:policy.key,width,status:'pass',checks:['status','full text','source hash','enlarged text','links']});
  }
 }
 const index=await page.goto('http://127.0.0.1:5197/legal');assert.equal(index.status(),200);
 assert.equal(await page.locator('main li').count(),5);
 await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').getAttribute('href'),'/');
 const missing=await page.goto('http://127.0.0.1:5197/legal/not-a-policy');assert.equal(missing.status(),404);
 results.push({scenario:'index, keyboard navigation and unknown policy',status:'pass'});
 await writeFile(process.env.TNGO_LEGAL_EVIDENCE ?? '.sites-runtime/legal-built.json',JSON.stringify(results,null,2));
 console.log(JSON.stringify({passed:results.length}));
} finally {await browser.close();await built.close();}
