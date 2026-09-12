// Isolated component acceptance: real editor, mocked owner API and site header.
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const repo=fileURLToPath(new URL('../../',import.meta.url));
const root=process.env.TNGO_EVIDENCE_DIR||'/tmp/tngo-home-cms-evidence';
mkdirSync(root,{recursive:true});
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import Editor from './app/studio/homepage/page';createRoot(document.getElementById('root')).render(<Editor/>);`,resolveDir:repo,loader:'tsx'},bundle:true,outfile:root+'/editor.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'isolated-editor-header',setup(b){b.onResolve({filter:/^\.\/site-header$/},()=>({path:'header',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export function SiteHeader(){return null}',loader:'js'}));}}]});
const ts=await import('typescript');
const js=ts.default.transpileModule(readFileSync(repo+'/lib/domain/homepage.ts','utf8'),{compilerOptions:{module:ts.default.ModuleKind.ESNext,target:ts.default.ScriptTarget.ES2022}}).outputText;
const domain=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));writeFileSync(root+'/default.json',JSON.stringify(domain.defaultHomepage));

import assert from 'node:assert/strict';
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');
let workspace={draft:JSON.parse(readFileSync(root+'/default.json')),version:0,publishedVersion:0,publishedAt:null,hasUnpublishedChanges:true};let published=null;const actions=[];
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1440,height:1000}});
page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
try{
 await page.route('**/editor-harness',r=>r.fulfill({contentType:'text/html',body:'<html><head><link rel="stylesheet" href="/editor-harness.css"></head><body style="margin:0"><div id="root"></div><script src="/editor-harness.js"></script></body></html>'}));
 for(const ext of ['js','css'])await page.route('**/editor-harness.'+ext,r=>r.fulfill({contentType:ext==='js'?'text/javascript':'text/css',body:readFileSync(root+'/editor.'+ext)}));
 await page.route('**/api/studio/homepage',async r=>{if(r.request().method()==='POST'){const data=r.request().postDataJSON();assert.equal(data.expectedVersion,workspace.version);actions.push(data.action);if(data.action==='save'){workspace.draft=data.content;workspace.hasUnpublishedChanges=true}else{assert.equal(data.publishConfirmed,true);assert.equal(data.rightsConfirmed,true);published=structuredClone(workspace.draft);workspace.publishedAt=new Date().toISOString();workspace.hasUnpublishedChanges=false;}workspace.version++;}await r.fulfill({json:workspace});});
 await page.goto('http://127.0.0.1:5173/editor-harness');await page.getByRole('heading',{name:'Homepage Studio',exact:true}).waitFor();
 await page.getByRole('button',{name:'News',exact:true}).click();await page.getByLabel('Heading (one line per line break)').fill('THE LATEST.');
 await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByRole('status').filter({hasText:'Draft saved privately'}).waitFor();assert.equal(published,null);
 await page.getByRole('button',{name:'Live & upcoming events',exact:true}).click();await page.getByRole('button',{name:'Add event',exact:true}).click();
 const event=page.locator('.homeCMSItems details').last();await event.locator('summary').click();await event.getByLabel('Title',{exact:true}).fill('Studio test event');await event.getByLabel('Start date',{exact:true}).fill('2026-10-01');await event.getByLabel('Destination / original story URL',{exact:true}).fill('https://tngotv.com/events');await event.getByLabel('Original source / organiser',{exact:true}).fill('TNGO');
 await page.screenshot({path:root+'/editor-events-desktop.png',fullPage:true});
 await page.getByRole('button',{name:'Preview homepage',exact:true}).click();await page.getByRole('heading',{name:'THE LATEST.',exact:true}).waitFor();await page.getByRole('heading',{name:'Studio test event',exact:true}).waitFor();assert.equal(await page.getByRole('dialog').count(),0);
 await page.getByRole('button',{name:'Back to editor',exact:true}).click();await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByRole('status').filter({hasText:'Draft saved privately'}).waitFor();
 await page.getByLabel('I have checked sources, image rights and event viewing details.').check();await page.getByLabel('I have reviewed this saved edition and approve publication.').check();await page.getByRole('button',{name:'Publish homepage',exact:true}).click();await page.getByRole('status').filter({hasText:'Homepage published.'}).waitFor();assert.equal(published.sections.find(s=>s.id==='events').items.at(-1).title,'Studio test event');
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'News',exact:true}).click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:root+'/editor-mobile.png',fullPage:true});
 writeFileSync(root+'/editor-checks.json',JSON.stringify({mode:'Isolated real editor component with mocked owner API and header; no production authentication or writes',actions,privateSave:true,unsavedPreview:true,eventEditable:true,publishConfirmation:true,mobileOverflow:false},null,2));console.log('Editor checks passed: private save, edit event, unsaved preview, explicit publish, mobile layout. API mocked; no production writes.');
}catch(e){await page.screenshot({path:root+'/editor-error.png',fullPage:true});console.log((await page.locator('body').innerText()).slice(0,3000));throw e;}finally{await browser.close()}
