/** Read-only loopback Lighthouse gate; no hosted actions. */
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const {default:lighthouse}=await import(pathToFileURL(process.env.TNGO_LIGHTHOUSE_MODULE||"/tmp/tngo-brands-audit/node_modules/lighthouse/core/index.js").href);
const {default:puppeteer}=await import(pathToFileURL(process.env.TNGO_PUPPETEER_MODULE||"/tmp/tngo-brands-audit/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js").href);
const origin=process.env.TNGO_BRANDS_PREVIEW||"http://127.0.0.1:5197";
assert.equal(new URL(origin).hostname,"127.0.0.1");
const evidence=resolve(process.env.TNGO_BRANDS_EVIDENCE||"docs/testing/evidence/BRANDS-20261023");await mkdir(evidence,{recursive:true});
let browser;
const reports=[];
try{
 for(const [name,path] of [["brands","/brands"],["pof-usa","/brands/pof-usa"],["hardy-rifles","/brands/hardy-rifles"],["archon-firearms","/brands/archon-firearms"],["grayboe","/brands/grayboe-rifle-stocks"]]){
  browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
  const page=await browser.newPage();
  const result=await lighthouse(origin+path,{onlyCategories:["performance"]},undefined,page);
  const r=result.lhr,a=r.audits;
  assert.equal(r.runtimeError,undefined,"Lighthouse must audit a working page");
  assert.equal(new URL(r.finalDisplayedUrl||r.finalUrl).pathname,path,"Audit must stay on the requested brand page");
  assert.equal(a["network-requests"].details.items.find(item=>item.resourceType==="Document"&&new URL(item.url).pathname===path)?.statusCode,200,"An error page cannot satisfy the performance gate");
  const scripts=a["network-requests"].details.items.filter(item=>item.resourceType==="Script");
  const report={screen:name,path,lighthouseVersion:r.lighthouseVersion,fetchTime:r.fetchTime,scope:"Cold first visit, including existing age gate; local built Worker; mobile simulated 4G; repository logos; no published media",score:Math.round(r.categories.performance.score*100),lcpMs:a["largest-contentful-paint"].numericValue,cls:a["cumulative-layout-shift"].numericValue,scriptTransferBytes:scripts.reduce((n,item)=>n+item.transferSize,0),scriptResourceBytes:scripts.reduce((n,item)=>n+item.resourceSize,0),warnings:r.runWarnings};
  reports.push(report);
  await writeFile(resolve(evidence,name+"-lighthouse.json"),JSON.stringify(r,null,2)+"\n");
  await browser.close();browser=undefined;console.log(JSON.stringify(report));
 }
 await writeFile(resolve(evidence,"lighthouse-summary.json"),JSON.stringify(reports,null,2)+"\n");
 assert.ok(reports.every(r=>r.score>=90),"Every public page must score at least 90");
}finally{await browser?.close();}
