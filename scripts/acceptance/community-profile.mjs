import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=process.cwd(),scratch=resolve(root,'.sites-runtime/community-profile'),evidence=resolve(root,process.argv[2]||'docs/testing/evidence/COMMUNITY-FOUNDATION');
await mkdir(scratch,{recursive:true});await mkdir(evidence,{recursive:true});
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import Page from './app/account/community/page';import{PolicyFooter}from'./app/legal/policy-footer';import{AppLifecycle}from'./app/install/app-lifecycle';createRoot(document.getElementById('root')).render(<><Page/><PolicyFooter/><AppLifecycle/></>);`,resolveDir:root,loader:'tsx'},bundle:true,format:'esm',jsx:'automatic',outfile:resolve(scratch,'fixture.js'),plugins:[{name:'fixture',setup(b){b.onResolve({filter:/site-header$/},()=>({path:'header',namespace:'fixture'}));b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'tsx',resolveDir:root,contents:a.path==='header'?`export const SiteHeader=()=>null;`:`import React from 'react';export default function Link(p){return <a {...p}/>}`}));}}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,TMPDIR:scratch}}),results=[];
try{for(const width of [390,1440]){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let stored={displayName:'',bio:'',interests:[],version:0},fail=false,conflict=false,signedOut=false;
 await context.route('**/*',async route=>{const path=new URL(route.request().url()).pathname;
 if(path==='/api/account/community-verification')return route.fulfill({json:{verification:{status:'not_requested',version:0,method:null,requestedAt:null,reviewedAt:null,expiresAt:null},participationOpen:false}});
 if(path==='/api/account/community-profile'){
  if(signedOut)return route.fulfill({status:401,json:{message:'Sign in again.'}});
  if(fail)return route.fulfill({status:503,json:{message:'Please try again.'}});
  if(route.request().method()==='PUT'){if(conflict)return route.fulfill({status:409,json:{message:'Your profile changed in another window.'}});stored={...route.request().postDataJSON(),version:stored.version+1};}
  return route.fulfill({json:{profile:stored}});
 }
 if(path==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:await readFile(resolve(scratch,'fixture.js'))});
 if(path==='/style.css')return route.fulfill({contentType:'text/css',body:(await Promise.all(['app/globals.css','app/v11.css','app/broadcast.css','app/legal/legal.css','app/account/community/community.css'].map(p=>readFile(resolve(root,p),'utf8')))).join('\n')});
 if(path==='/account/community')return route.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>'});return route.abort();});
 await page.goto('http://127.0.0.1:5197/account/community');await page.getByLabel('Display name').fill('Range Member');await page.getByLabel('A little about you').fill('Interested in sporting history.');
 await page.getByLabel('Shooting sports',{exact:true}).check();await page.getByRole('button',{name:'Save private profile'}).click();await page.getByRole('status').filter({hasText:'saved'}).waitFor();assert.equal(stored.version,1);
 await page.reload();await page.getByLabel('Display name').waitFor();assert.equal(await page.getByLabel('Display name').inputValue(),'Range Member');assert.equal(await page.getByLabel('Shooting sports',{exact:true}).isChecked(),true);
 for(const label of ['Precision shooting','Clay target sports','Hunting & conservation','History & collecting'])await page.getByLabel(label,{exact:true}).check();assert.equal(await page.getByLabel('Design & craftsmanship',{exact:true}).isDisabled(),true);
 conflict=true;await page.getByRole('button',{name:'Save private profile'}).click();await page.getByRole('button',{name:'Reload saved profile'}).waitFor();assert.equal(await page.getByRole('button',{name:'Save private profile'}).isDisabled(),true);
 conflict=false;await page.getByRole('button',{name:'Reload saved profile'}).click();await page.waitForFunction(()=>document.querySelectorAll('input:checked').length===1);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:resolve(evidence,`profile-${width}.png`),fullPage:true});
 fail=true;await page.reload();await page.getByRole('button',{name:'Try again'}).waitFor();fail=false;await page.getByRole('button',{name:'Try again'}).click();await page.getByLabel('Display name').waitFor();
 signedOut=true;await page.reload();await page.getByRole('link',{name:'Sign in',exact:true}).waitFor();assert.equal(await page.locator('form').count(),0);
 assert.deepEqual(errors,[]);results.push({width,saveReload:true,interestLimit:true,conflictRecovery:true,unavailableRecovery:true,signedOut:true,noOverflow:true});await context.close();
}}finally{await browser.close();await writeFile(resolve(evidence,'browser.json'),JSON.stringify({scope:'Actual community page, global styles and footer; isolated header/link and API responses; no production requests',results},null,2)+'\n');}
console.log(JSON.stringify({passed:true,results}));
