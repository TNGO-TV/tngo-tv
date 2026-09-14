// Current checkout component; isolated response ordering and manually advanced poll timers.
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const repo=fileURLToPath(new URL('../../',import.meta.url));
const output=process.env.TNGO_EVIDENCE_DIR||'/tmp/tngo-academy-aa9';mkdirSync(output,{recursive:true});
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{AcademyCheckoutStatus}from'./app/academy/checkout/[orderId]/status';import './app/academy/academy.css';const root=createRoot(document.getElementById('root'));window.showOrder=id=>root.render(<main className="academyPage"><AcademyCheckoutStatus orderId={id} learnerName="Fixture learner"/></main>);window.unmount=()=>root.unmount();window.showOrder('order_a');`,resolveDir:repo,loader:'tsx'},bundle:true,outfile:output+'/fixture.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'fixture-link',setup(b){b.onResolve({filter:/^next\/link$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`import React from 'react';export default function Link(p){return React.createElement('a',p)}`,loader:'js',resolveDir:repo}));}}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const results=[];
const payload=(status='pending',hasAccess=false,id='order_a')=>({order:{id,status},course:{id:'course a',title:'Synthetic checkout course',slug:'fixture-course'},hasAccess});
try{
 for(const width of [390,1440]){
  const scenario=async(name,run)=>{
   const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();page.setDefaultTimeout(3000);const errors=[],requests=[];let response={status:200,json:payload()},hold=false;
   page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{
    const nativeSet=window.setTimeout.bind(window),nativeClear=window.clearTimeout.bind(window);const polls=new Map();let next=-1;
    window.setTimeout=(fn,ms,...args)=>{if(ms!==2000)return nativeSet(fn,ms,...args);const id=next--;polls.set(id,()=>fn(...args));return id;};
    window.clearTimeout=id=>{polls.delete(id);nativeClear(id);};
    window.pollCount=()=>polls.size;window.tickPoll=()=>{const entry=polls.entries().next().value;if(!entry)throw Error('No scheduled poll');polls.delete(entry[0]);entry[1]();};
   });
   await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());if(url.hostname!=='127.0.0.1')return route.abort();
    if(url.pathname==='/aa9')return route.fulfill({contentType:'text/html',body:'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--ink:#111411;--red:#b52027;--lime:#d9e94b;--display:Arial}*{box-sizing:border-box}body{margin:0;font:16px Arial,sans-serif}</style><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>'});
    if(url.pathname==='/fixture.js'||url.pathname==='/fixture.css')return route.fulfill({contentType:url.pathname.endsWith('.js')?'text/javascript':'text/css',body:readFileSync(output+url.pathname)});
    if(url.pathname.startsWith('/api/academy/checkout/')){assert.equal(req.method(),'GET');requests.push({route,path:url.pathname});if(hold)return;return route.fulfill(response);}
    return route.abort();
   });
   const until=async fn=>{for(let i=0;i<150;i++){if(fn())return;await new Promise(resolve=>setTimeout(resolve,20));}assert.ok(fn(),'request count reached');};
   const open=async()=>{await page.goto('http://127.0.0.1:5193/aa9');await until(()=>requests.length===1);};
   const tick=async()=>{await page.waitForFunction(()=>window.pollCount()>0);const n=requests.length;await page.evaluate(()=>window.tickPoll());await until(()=>requests.length===n+1);};
   try{
    await run({page,requests,open,tick,until,respond:value=>{response=value;},hold:()=>{hold=true;}});
    assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');results.push({width,check:name,passed:true});
   }catch(e){results.push({width,check:name,passed:false,error:e.message,pageErrors:errors});await page.screenshot({path:`${output}/failure-${results.length}-${width}.png`,fullPage:true});process.exitCode=1;}
   finally{await context.close();}
  };
  for(const [status,access,title] of [['pending',false,'Payment confirmation pending.'],['paid',true,'Test payment verified.'],['paid',false,'Payment verified. Class unavailable.'],['expired',false,'Test checkout did not complete.'],['failed',false,'Test checkout did not complete.'],['refunded',false,'Test payment refunded.'],['disputed',false,'Test access is on hold.']]){
   await scenario(`${status} access=${access}`,async({page,open,respond})=>{
    respond({json:payload(status,access)});await open();await page.getByRole('heading',{name:title,exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'Open course',exact:true}).count(),access?1:0);
    assert.equal(await page.getByRole('link',{name:'Open learner library'}).getAttribute('href'),'/academy/library');assert.equal(await page.getByRole('link',{name:'Return to course'}).getAttribute('href'),'/academy/courses/fixture-course');
    if(access)assert.equal(await page.getByRole('link',{name:'Open course',exact:true}).getAttribute('href'),'/academy/learn/course%20a');
    if(access||['expired','failed','refunded','disputed'].includes(status)){await page.waitForFunction(()=>window.pollCount()===0);}
    await page.getByText('NO REAL CHARGE',{exact:true}).waitFor();if(status==='paid')await page.screenshot({path:`${output}/paid-${access}-${width}.png`,fullPage:true});
   });
  }
  await scenario('loading then pending; keyboard retry recovers 503',async({page,open,respond,hold,requests,until})=>{
   hold();await open();await page.getByRole('heading',{name:'Verifying test checkout.',exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'Open course',exact:true}).count(),0);
   await requests[0].route.fulfill({status:503,json:{message:'Fixture unavailable'}});await page.getByRole('alert').waitFor();await page.getByRole('button',{name:'Check again'}).focus();await page.keyboard.press('Enter');await until(()=>requests.length===2);respond({json:payload()});await requests[1].route.fulfill({json:payload()});await page.getByRole('heading',{name:'Payment confirmation pending.',exact:true}).waitFor();assert.equal(await page.getByRole('alert').count(),0);
  });
  for(const bad of [null,{order:{},course:{}},{...payload(),hasAccess:'yes'}])await scenario('malformed response '+JSON.stringify(bad),async({page,open,respond})=>{respond({json:bad});await open();await page.getByRole('alert').waitFor();assert.equal(await page.getByRole('link',{name:'Open course',exact:true}).count(),0);});
  for(const code of [401,403])await scenario('denied status '+code,async({page,open,respond})=>{respond({status:code,json:{message:'Fixture access denied'}});await open();await page.getByRole('alert').waitFor();assert.equal(await page.getByRole('link',{name:'Open course',exact:true}).count(),0);});
  await scenario('invalid JSON remains retryable',async({page,open,respond})=>{respond({contentType:'application/json',body:'{invalid'});await open();await page.getByRole('alert').waitFor();await page.getByRole('button',{name:'Check again'}).waitFor();});
  await scenario('wrong order response is rejected',async({page,open,respond})=>{respond({json:payload('paid',true,'other_order')});await open();await page.getByRole('alert').waitFor();assert.equal(await page.getByRole('link',{name:'Open course',exact:true}).count(),0);});
  await scenario('manual terminal refresh cancels already scheduled poll',async({page,open,respond})=>{await open();await page.waitForFunction(()=>window.pollCount()===1);respond({json:payload('paid',true)});await page.getByRole('button',{name:'Check again'}).click();await page.getByRole('link',{name:'Open course',exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.pollCount()),0);});
  await scenario('unmount ignores outstanding response',async({page,open,hold,requests})=>{hold();await open();await page.evaluate(()=>window.unmount());await requests[0].route.fulfill({json:payload('paid',true)});await page.waitForTimeout(100);assert.equal(await page.locator('#root').textContent(),'');assert.equal(await page.evaluate(()=>window.pollCount()),0);});
  await scenario('order switch removes previously rendered access while loading',async({page,open,respond,hold,until,requests})=>{respond({json:payload('paid',true)});await open();await page.getByRole('link',{name:'Open course',exact:true}).waitFor();hold();await page.evaluate(()=>window.showOrder('order_b'));await until(()=>requests.length===2);await page.getByRole('heading',{name:'Verifying test checkout.',exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'Open course',exact:true}).count(),0);});
  await scenario('polling stops after 20 requests; manual retry remains usable',async({page,open,tick,requests,until})=>{
   await open();await page.getByRole('heading',{name:'Payment confirmation pending.',exact:true}).waitFor();for(let i=1;i<20;i++)await tick();await page.waitForFunction(()=>window.pollCount()===0);assert.equal(requests.length,20);await page.getByRole('button',{name:'Check again'}).click();await until(()=>requests.length===21);
  });
  await scenario('unmount clears scheduled poll',async({page,open})=>{await open();await page.waitForFunction(()=>window.pollCount()===1);await page.evaluate(()=>window.unmount());assert.equal(await page.evaluate(()=>window.pollCount()),0);});
  await scenario('older response cannot replace newer paid response',async({page,open,hold,requests,until})=>{
   hold();await open();await page.getByRole('button',{name:'Check again'}).click();await until(()=>requests.length===2);await requests[1].route.fulfill({json:payload('paid',true)});await page.getByRole('heading',{name:'Test payment verified.',exact:true}).waitFor();await requests[0].route.fulfill({json:payload()});await page.waitForTimeout(100);assert.equal(await page.getByRole('link',{name:'Open course',exact:true}).count(),1);assert.equal(await page.evaluate(()=>window.pollCount()),0);
  });
  await scenario('changing order clears previous entitlement and ignores old response',async({page,open,hold,requests,until})=>{
   hold();await open();await page.evaluate(()=>window.showOrder('order_b'));await until(()=>requests.length===2);await requests[1].route.fulfill({json:payload('pending',false,'order_b')});await page.getByRole('heading',{name:'Payment confirmation pending.',exact:true}).waitFor();await requests[0].route.fulfill({json:payload('paid',true)});await page.waitForTimeout(100);assert.equal(await page.getByRole('link',{name:'Open course',exact:true}).count(),0);
  });
 }
}finally{await browser.close();writeFileSync(output+'/components.json',JSON.stringify({provenance:'Current checkout component and owned CSS; all APIs synthetic. Only 2000ms poll timers are manually advanced. No backend/auth/Stripe/provider or physical-device acceptance.',results},null,2)+'\n');console.log(JSON.stringify({passed:results.filter(r=>r.passed).length,failed:results.filter(r=>!r.passed)}));}
