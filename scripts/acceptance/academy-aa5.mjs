// Real components, isolated browser API fixtures; no provider sessions or writes.
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const repo=fileURLToPath(new URL('../../',import.meta.url));
const output=process.env.TNGO_EVIDENCE_DIR||'/tmp/tngo-academy-aa5';mkdirSync(output,{recursive:true});
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import CourseStudio from './app/course-studio/course-studio';import{LearnerCourseExperience}from'./app/academy/learn/[courseId]/learner-course-experience';import './app/course-studio/course-studio.css';import './app/academy/academy.css';const q=new URLSearchParams(location.search);createRoot(document.getElementById('root')).render(q.has('studio')?<CourseStudio/>:<main className="academyPage academyLearnPage"><LearnerCourseExperience courseId="fixture" learnerName="Fixture learner"/></main>);`,resolveDir:repo,loader:'tsx'},bundle:true,outfile:output+'/fixture.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'framework-fixture',setup(b){b.onResolve({filter:/^next\/(link|navigation)$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path.endsWith('link')?`import React from 'react';export default function Link(p){return React.createElement('a',p)}`:`export function useRouter(){return{push:p=>window.fixtureDestination=p,refresh:()=>{}}}`,loader:'js',resolveDir:repo}));}}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const results=[];const pageErrors=[];
const studio={actor:'owner@fixture.test',isOwner:true,role:'owner',academyChannels:[{id:'academy',slug:'academy',name:'Academy'}],instructors:[],courses:[],modules:[],lessons:[],opportunities:[],commerce:{providerConfigured:false,webhookConfigured:false,testCheckoutEnabled:false,paidPublicationEnabled:false,mode:'test'}};
// Synthetic records only. API writes are captured in memory and never forwarded.
const course={id:'alpha',slug:'alpha',title:'Alpha fixture course',shortDescription:'Alpha course promise for isolated checks.',description:'Alpha full course description.',outcomes:['Alpha outcome'],audience:'Alpha learners',prerequisites:'None',essentials:'Notebook',recommendedTools:'None',level:'beginner',accessModel:'free',paywallEnabled:false,priceMinor:null,currency:'USD',estimatedDurationMinutes:10,status:'draft',rightsConfirmed:false,academyChannelId:'academy',academyChannelName:'Academy',academyChannelSlug:'academy',instructorChannelId:null,instructorName:null,instructorProfileStatus:null,role:'owner',moduleCount:1,lessonCount:1,readyLessonCount:0,version:3,submittedAt:null,approvedAt:null,publishedAt:null,commerce:null};
let activePage;
try {
 for(const width of [390,1440]) {
  const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();activePage=page;page.setDefaultTimeout(6000);page.on('pageerror',e=>pageErrors.push(e.message));
  let record,saveStatus=503;const writes=[];
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.hostname!=='127.0.0.1')return route.abort();
   if(url.pathname==='/aa5-ui')return route.fulfill({contentType:'text/html',body:'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--ink:#111411;--red:#b52027;--lime:#d9e94b;--display:Arial}*{box-sizing:border-box}body{margin:0;font:16px Arial,sans-serif}</style><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>'});
   if(url.pathname==='/fixture.js'||url.pathname==='/fixture.css')return route.fulfill({contentType:url.pathname.endsWith('.js')?'text/javascript':'text/css',body:readFileSync(output+url.pathname)});
   if(url.pathname==='/tngo-logo.png')return route.fulfill({contentType:'image/png',body:readFileSync(repo+'public/tngo-logo.png')});
   if(url.pathname==='/api/academy-studio/session')return route.fulfill({json:{...studio,role:record.role,isOwner:record.role==='owner',courses:[record]}});
   if(req.method()==='PATCH') {
    const body=req.postDataJSON();writes.push({path:url.pathname,body});
    if(saveStatus!==200)return route.fulfill({status:saveStatus,json:{message:saveStatus===409?'The course changed. Refresh before saving pricing.':'Fixture save unavailable. Retry.'}});
    if(url.pathname.endsWith('/pricing'))record={...record,...body,version:record.version+1};
    else if(url.pathname.endsWith('/paywall'))record={...record,paywallEnabled:body.enabled,version:record.version+1};
    else throw new Error('Unexpected mutation '+url.pathname);
    return route.fulfill({json:{course:{id:record.id,version:record.version}}});
   }
   return route.abort();
  });
  const open=async overrides=>{record={...course,...overrides};saveStatus=503;writes.length=0;await page.goto('http://127.0.0.1:5193/aa5-ui?studio');await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();const menu=page.getByRole('button',{name:'Studio menu',exact:true});if(await menu.isVisible())await menu.click();await page.getByRole('button',{name:'Pricing & sales Course prices and checkout status'}).click();await page.getByRole('heading',{name:record.title,exact:true}).waitFor();};
  const save=()=>page.getByRole('button',{name:'Save draft pricing',exact:true});
  const price=()=>page.getByLabel('Course price (USD)');
  const access=()=>page.getByLabel('Course access');
  const check=async name=>{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,name+' overflow');results.push({width,check:name,passed:true});};
  const paid={accessModel:'paid',priceMinor:2500,paywallEnabled:true};
  for(const role of ['owner','brand_admin','brand_editor','brand_viewer']) {
   await open({...paid,role});assert.equal(await save().isEnabled(),role!=='brand_viewer');assert.equal(await page.getByRole('button',{name:'Turn paywall off',exact:true}).isEnabled(),role==='owner');assert.equal(await page.getByRole('button',{name:'Turn paywall on',exact:true}).isEnabled(),false);assert.equal(await price().inputValue(),'25.00');await check('draft paid role controls: '+role);
  }
  for(const status of ['in_review','approved','published','archived']) {
   await open({...paid,status});assert.equal(await save().isEnabled(),false);assert.equal(await page.getByRole('button',{name:'Turn paywall off',exact:true}).isEnabled(),status!=='archived');await page.getByText('Pricing is locked with the reviewed course.',{exact:false}).waitFor();assert.equal(writes.length,0);await check('locked price and owner paywall state: '+status);
  }
  await open({});assert.equal(await price().count(),0);assert.equal(await page.getByRole('button',{name:'Turn paywall on',exact:true}).isEnabled(),false);await page.getByText('Free access — no checkout required.',{exact:true}).waitFor();await check('free draft with provider disabled');
  await access().selectOption('paid');await price().fill('49.95');await page.getByText('Price preview: $49.95',{exact:true}).waitFor();
  for(const status of [503,409]) {
   saveStatus=status;await save().focus();await page.keyboard.press('Enter');await page.getByText(status===409?'The course changed. Refresh before saving pricing.':'Fixture save unavailable. Retry.',{exact:true}).waitFor();assert.equal(await price().inputValue(),'49.95');assert.equal(await access().inputValue(),'paid');assert.equal(await save().isEnabled(),true);assert.deepEqual(writes.at(-1).body,{expectedVersion:3,accessModel:'paid',priceMinor:4995,currency:'USD'});await check('pricing '+status+' retains edits and exact cents');
  }
  await page.screenshot({path:`${output}/pricing-conflict-${width}.png`,fullPage:true});
  for(const invalid of ['0','1.999','-2','not a price']) {const count=writes.length;await price().fill(invalid);await save().click();assert.equal(writes.length,count);}
  await check('invalid amounts produce no mutation');
  saveStatus=200;await price().fill('49.95');await save().click();await page.waitForFunction(()=>document.querySelector('fieldset')?.disabled===false);await page.getByText('The saved course price does not have active matching test checkout.',{exact:true}).waitFor();assert.equal(record.version,4);assert.equal(await price().inputValue(),'49.95');await check('successful price save reloads session without checkout activation');
  await access().selectOption('free');await save().click();await page.getByText('Free access — no checkout required.',{exact:true}).waitFor();assert.equal(record.priceMinor,0);assert.equal(record.version,5);await check('paid to free saves zero cents');
  await open({...paid,commerce:{status:'active',priceMinor:2500,currency:'USD',mode:'test',version:1}});await page.getByText('Stripe test checkout matches the saved course price.',{exact:true}).waitFor();await check('matching saved test-checkout record displayed with provider disabled');
  await open({...paid,commerce:{status:'active',priceMinor:2600,currency:'USD',mode:'test',version:1}});await page.getByText('The saved course price does not have active matching test checkout.',{exact:true}).waitFor();await check('mismatched checkout record displayed');
  for(const status of [503,409]) {saveStatus=status;await page.getByRole('button',{name:'Turn paywall off',exact:true}).click();await page.getByText(status===409?'The course changed. Refresh before saving pricing.':'Fixture save unavailable. Retry.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Turn paywall on',exact:true}).getAttribute('aria-pressed'),'true');assert.equal(await page.getByRole('button',{name:'Turn paywall off',exact:true}).isEnabled(),true);await check('paywall '+status+' preserves saved state and permits retry');}
  saveStatus=200;await page.getByRole('button',{name:'Turn paywall off',exact:true}).click();await page.getByText('OFF · Free enrollment',{exact:true}).waitFor();assert.equal(record.priceMinor,2500);assert.equal(record.paywallEnabled,false);await page.getByRole('button',{name:'Turn paywall on',exact:true}).click();await page.getByText('ON · Payment required',{exact:true}).waitFor();assert.equal(record.paywallEnabled,true);assert.equal(record.priceMinor,2500);await check('successful paywall off/on retains price in fixture');await page.screenshot({path:`${output}/pricing-paid-${width}.png`,fullPage:true});
  assert.ok(writes.every(w=>/^\/api\/academy-studio\/courses\/alpha\/(pricing|paywall)$/.test(w.path)));await context.close();
 }
 assert.deepEqual(pageErrors,[]);
}catch(e){if(activePage){await activePage.screenshot({path:output+'/failure.png',fullPage:true});}results.push({error:e.stack});process.exitCode=1;}finally{await browser.close();writeFileSync(output+'/components.json',JSON.stringify({provenance:'Current CourseStudio/Pricing/Paywall React components and owned CSS; isolated synthetic session and PATCH responses. No provider, database, payment or hosted authorization acceptance.',results,pageErrors},null,2)+'\n');console.log(JSON.stringify(results));}
