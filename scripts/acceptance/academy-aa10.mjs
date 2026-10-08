// Real library page/components with substituted account and library services.
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const repo=fileURLToPath(new URL('../../',import.meta.url));const output=process.env.TNGO_EVIDENCE_DIR||'/tmp/tngo-academy-aa10';mkdirSync(output,{recursive:true});
await build({external:['/studio/portal/Inter.ttf','/studio/portal/BarlowCondensed-SemiBold.ttf'],stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import Library from './app/academy/library/page';import './app/globals.css';import './app/academy/academy.css';const root=createRoot(document.getElementById('root'));window.renderLibrary=async fixture=>{window.fixture=fixture;window.calls=[];try{root.render(await Library());}catch(e){root.render(<p role="alert">{e.message}</p>);}};`,resolveDir:repo,loader:'tsx'},bundle:true,conditions:['style'],outfile:output+'/fixture.js',jsx:'automatic',plugins:[{name:'library-boundaries',setup(b){
 b.onResolve({filter:/next\/link$|customer-auth$|server\/academy-public$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path.endsWith('customer-auth')?`export async function requireCustomerUser(path){window.calls.push(['auth',path]);if(window.fixture.denied)throw Error('Fixture identity denied');return window.fixture.user;}`:a.path.endsWith('academy-public')?`export async function getLearnerAcademyLibrary(id,email){window.calls.push(['library',id,email]);if(window.fixture.fail)throw Error('Fixture library failure');return window.fixture.courses;}`:`import React from 'react';export default function Link(p){return React.createElement('a',p)}`,loader:'js',resolveDir:repo}));
}}]});
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const results=[],pageErrors=[];
const user={accountUserId:'fixture_a',email:'a@fixture.test',displayName:'Fixture Learner Alpha'};
const courses=[0,42,100,150,-5].map((progressPercent,i)=>({id:'course '+i,enrollmentId:'enrollment_'+i,title:'Synthetic course '+i,academyChannelName:'Fixture Academy',enrollmentStatus:i===2?'completed':'active',progressPercent,coverUrl:i===0?'/tngo-logo.png':null}));
try{for(const width of [390,1440,720]){
 const context=await browser.newContext({viewport:{width,height:width===720?450:900}});const page=await context.newPage();page.setDefaultTimeout(4000);page.on('pageerror',e=>pageErrors.push(e.message));
 await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1')return route.abort();if(url.pathname==='/aa10')return route.fulfill({contentType:'text/html',body:'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>'});if(url.pathname==='/fixture.js'||url.pathname==='/fixture.css')return route.fulfill({contentType:url.pathname.endsWith('.js')?'text/javascript':'text/css',body:readFileSync(output+url.pathname)});if(['/studio/portal/Inter.ttf','/studio/portal/BarlowCondensed-SemiBold.ttf'].includes(url.pathname))return route.fulfill({contentType:'font/ttf',body:readFileSync(repo+'public'+url.pathname)});if(url.pathname==='/tngo-logo.png')return route.fulfill({contentType:'image/png',body:readFileSync(repo+'public/tngo-logo.png')});return route.abort();});
 await page.goto('http://127.0.0.1:5193/aa10');await assertApprovedFixtureFonts(page);await page.waitForFunction(()=>!!window.renderLibrary);
 const show=async fixture=>{await page.evaluate(f=>window.renderLibrary(f),{user,courses:[],...fixture});};
 const check=async name=>{assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');results.push({width,check:name,passed:true});};
 await show({});await page.getByRole('heading',{name:'Your learning library is empty.',exact:true}).waitFor();assert.equal(await page.locator('.academySignedIn').textContent(),'Signed inFixture Learner Alpha0 courses');assert.equal(await page.getByRole('link',{name:'Explore Firearms 101',exact:false}).getAttribute('href'),'/academy/firearms-101');await check('empty library and discovery destination');
 await show({fail:true});await page.getByRole('heading',{name:'Your library is temporarily unavailable.',exact:true}).waitFor();assert.equal(await page.locator('.academyLibraryCard').count(),0);assert.equal(await page.getByText('Library status unavailable',{exact:true}).count(),1);await check('service failure is distinct from empty and hides cards');
 await show({courses});await page.getByRole('heading',{name:'Synthetic course 4',exact:true}).waitFor();assert.equal(await page.locator('.academyLibraryCard').count(),5);assert.equal(await page.locator('.academySignedIn span').textContent(),'5 courses');assert.deepEqual(await page.evaluate(()=>window.calls),[['auth','/academy/library'],['library',user.accountUserId,user.email]]);await check('populated page passes exact supplied account to library service');
 for(let i=0;i<courses.length;i++){const card=page.locator('.academyLibraryCard').nth(i);assert.equal(await card.locator('a').getAttribute('href'),'/academy/learn/course%20'+i);assert.equal(await card.locator('.academyProgressMeta b').textContent(),[0,42,100,100,0][i]+'%');assert.match(await card.locator('a').textContent(),i===0||i===4?/Start course/:/Continue course/);}await check('start/continue links encode IDs; progress is clamped to 0–100');
 const first=page.locator('.academyLibraryCard a').first();await first.focus();await page.keyboard.press('Tab');assert.equal(await page.locator('.academyLibraryCard a').nth(1).evaluate(el=>el===document.activeElement),true);await check('course links are keyboard reachable');
 await page.screenshot({path:`${output}/library-${width}.png`,fullPage:true});
 await show({user:{...user,accountUserId:'fixture_b',email:'b@fixture.test',displayName:'Fixture Learner Beta'},courses:[{...courses[0],title:'Beta only course'}]});await page.getByRole('heading',{name:'Beta only course',exact:true}).waitFor();assert.equal(await page.getByText('Synthetic course 0',{exact:true}).count(),0);assert.equal(await page.locator('.academySignedIn span').textContent(),'1 course');assert.deepEqual(await page.evaluate(()=>window.calls[1]),['library','fixture_b','b@fixture.test']);await check('fresh account render replaces previous name/cards and uses singular count');
 await show({denied:true});await page.getByRole('alert').waitFor();assert.deepEqual(await page.evaluate(()=>window.calls),[['auth','/academy/library']]);assert.equal(await page.locator('.academyLibraryCard').count(),0);await check('supplied identity denial prevents library service call');
 await context.close();
}assert.deepEqual(pageErrors,[]);}catch(e){results.push({passed:false,error:e.stack});process.exitCode=1;}finally{await browser.close();writeFileSync(output+'/components.json',JSON.stringify({provenance:'Actual async library page and components with injected account/library services, executed in browser bundle. No auth middleware or database/provider acceptance. 720x450 models reflow, not native zoom.',results,pageErrors},null,2)+'\n');console.log(JSON.stringify({passed:results.filter(r=>r.passed).length,failed:results.filter(r=>!r.passed)}));}


async function assertApprovedFixtureFonts(page) {
  const loaded = await page.evaluate(async () => {
    const requests = [
      { family: 'Inter', font: '400 16px Inter' },
      { family: 'Barlow Condensed', font: '600 32px "Barlow Condensed"' },
    ];
    const groups = await Promise.all(requests.map(async ({ family, font }) => ({
      family,
      faces: [...await document.fonts.load(font)].map(face => ({
        family: face.family.replace(/^['"]|['"]$/g, ''),
        status: face.status,
      })),
    })));
    await document.fonts.ready;
    return groups.every(group => group.faces.length > 0
      && group.faces.every(face => face.family === group.family && face.status === 'loaded'));
  });
  assert.ok(loaded, 'Both approved font faces must load before fixture geometry or screenshots.');
}
