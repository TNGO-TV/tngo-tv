import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pageTemplateAcceptanceFixture} from '../../tests/helpers/page-template-acceptance-fixture.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const out=resolve(root,'.sites-runtime/five-template-browser'),evidence=resolve(root,process.env.TNGO_EVIDENCE_DIR||'.sites-runtime/evidence/five-template-browser');
await mkdir(out,{recursive:true});await mkdir(evidence,{recursive:true});
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import Profile from './app/brand-studio/brand-public-profile';import CourseStudio from './app/course-studio/course-studio';import{CommunityProfileForm}from'./app/account/community/profile-form';import './app/globals.css';import './app/brand-studio/brand-studio.css';import './app/brand-studio/studio-portal.css';import './app/account/templates/templates.css';import './app/account/community/community.css';import './app/course-studio/course-studio.css';const config=JSON.parse(document.getElementById('fixture-config').textContent);createRoot(document.getElementById('root')).render(config.kind==='instructor'?<CourseStudio initialTemplateId={config.initialTemplateId} initialCourseId={config.initialCourseId} previewAvailable={false}/>:config.kind==='personal'?<main className="communityPage"><CommunityProfileForm/></main>:<main className="bsPage" style={{padding:16}}><Profile channelSlug={config.slug} profileKind={config.kind} canEdit={config.canEdit} isOwner={config.isOwner}/></main>);`,resolveDir:root,sourcefile:'five-template-fixture.tsx',loader:'tsx'},bundle:true,plugins:[{name:'native-fixture-link',setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'tsx',resolveDir:root,contents:"import React from 'react';export default function Link(p){return <a {...p}/>}"}));}}],conditions:['style'],external:['/studio/portal/*'],format:'esm',outdir:out,jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'}});
async function jsx(file,bindings){
 const source=await readFile(resolve(root,file),'utf8'),ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
 const body=ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getFullText(ast)).join('\n'),key='__five_'+crypto.randomUUID().replaceAll('-','');globalThis[key]={React,...bindings};
 const prefix='const {'+Object.keys(globalThis[key]).join(',')+'}=globalThis['+JSON.stringify(key)+'];\n';
 const js=ts.transpileModule(prefix+body,{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.React}}).outputText;
 try{return await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));}finally{delete globalThis[key];}
}
const f=await pageTemplateAcceptanceFixture();
const hub=await jsx('app/account/templates/page.tsx',{...f.deps,Link:({children,...props})=>React.createElement('a',props,children),SiteHeader:()=>null});
const errorPage=await jsx('app/error.tsx',{});
const coursePage=await jsx('app/course-studio/page.tsx',{...f.deps,env:{},clerkConfiguration:()=>({enabled:false}),CourseStudio:'fixture-course-studio'});
const html=body=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/stdin.css"></head><body>'+body+'</body></html>';
const telemetry=[],failures=new Map(),delays=new Map();
const server=createServer(async(req,res)=>{try{
 const base='http://127.0.0.1:'+server.address().port,url=new URL(req.url,base);let response;
 if(url.pathname.startsWith('/api/')){
  const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);
  if(delays.has(url.pathname))await delays.get(url.pathname);
  const failure=failures.get(url.pathname);
  response=failure?Response.json({error:'SYNTHETIC_TRANSPORT_FAILURE',message:'Temporary fixture transport failure.'},{status:503}):await f.dispatch(new Request(url,{method:req.method,headers:req.headers,...(body.length?{body}:{})}));
  telemetry.push({path:url.pathname,method:req.method,status:response.status});
 }else if(['/stdin.js','/stdin.css'].includes(url.pathname))response=new Response(await readFile(resolve(out,url.pathname.slice(1))),{headers:{'content-type':url.pathname.endsWith('.js')?'text/javascript':'text/css'}});
 else if(/^\/studio\/portal\/.*\.ttf$/.test(url.pathname)||url.pathname==='/branding/tngo-white.png')response=new Response(await readFile(resolve(root,'public'+url.pathname)),{headers:{'content-type':url.pathname.endsWith('.ttf')?'font/ttf':'image/png'}});
 else if(url.pathname==='/account/templates')response=new Response(html(renderToStaticMarkup(await hub.default())),{headers:{'content-type':'text/html'}});
 else if(url.pathname==='/sign-in')response=new Response(html('<h1>Synthetic sign-in boundary</h1>'),{headers:{'content-type':'text/html'}});
 else if(['/channel-studio','/course-studio','/account/community'].includes(url.pathname)){
  let config={kind:url.pathname==='/course-studio'?'instructor':'personal'};
  if(config.kind==='instructor')config={...config,...(await coursePage.default({searchParams:Promise.resolve(Object.fromEntries(url.searchParams))})).props};
  if(url.pathname==='/channel-studio'){
   const slug=url.searchParams.get('channel'),kind=Object.keys(f.slugs).find(k=>f.slugs[k]===slug);
   const auth=await f.deps.requireBrandChannel(f.request('/fixture-scope'),slug);
   config={kind:kind||'brand',slug,canEdit:!auth.response&&['owner','brand_admin','brand_editor'].includes(auth.channel.role),isOwner:!auth.response&&auth.channel.role==='owner'};
  }
  response=new Response(html('<div id="root"></div><script type="application/json" id="fixture-config">'+JSON.stringify(config)+'</script><script type="module" src="/stdin.js"></script>'),{headers:{'content-type':'text/html'}});
 }else response=new Response(null,{status:404});
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){
 if(error.status===302){res.writeHead(302,{location:error.location});res.end();}
 else {res.writeHead(500,{'content-type':'text/html'});res.end(html(renderToStaticMarkup(React.createElement(errorPage.default))));}
 }});
await new Promise(done=>server.listen(0,'127.0.0.1',done));const base='http://127.0.0.1:'+server.address().port;
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.TNGO_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
const results=[],errors=[];
const label={brand:/^Brand description/,creator:/^Creator introduction/,business:/^Business introduction/};
for(const width of (process.env.TNGO_BROWSER_WIDTHS||'390,1440').split(',').map(Number)){
 const page=await browser.newPage({viewport:{width,height:1000}});page.setDefaultTimeout(7000);page.on('pageerror',e=>(errors.push(e.message),console.error('BROWSER',e.message)));await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 const scenario=async(name,fn)=>{if(process.env.TNGO_SCENARIO_FILTER&&!name.includes(process.env.TNGO_SCENARIO_FILTER))return;console.log('RUN',width,name);try{await fn();results.push({width,name,passed:true});}catch(e){results.push({width,name,passed:false,error:e.message,body:(await page.locator('body').innerText()).slice(0,2000)});await page.screenshot({path:resolve(evidence,'failure-'+width+'-'+results.length+'.png'),fullPage:true});}};
 const gotoProfile=kind=>page.goto(base+'/channel-studio?channel='+f.slugs[kind]);
 await scenario('Actual hub renders all five structures with persisted role actions and keyboard navigation',async()=>{
  f.setIdentity('owner');await page.goto(base+'/account/templates');assert.ok(await page.getByText('Owner',{exact:true}).count());f.setIdentity('editor');await page.reload();assert.equal(await page.locator('.pageTemplateCard').count(),5);
  for(const kind of ['brand','creator','instructor','business'])assert.ok(await page.locator('#template-'+kind+' .pageTemplateChannels').count());
  const summary=page.locator('#template-creator summary');await summary.focus();await page.keyboard.press('Enter');assert.equal(await page.locator('#template-creator details').getAttribute('open'),'');
  await page.getByRole('link',{name:'Personal',exact:true}).focus();await page.keyboard.press('Enter');assert.match(page.url(),/#template-personal$/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:resolve(evidence,'hub-'+width+'.png'),fullPage:true});
  f.setIdentity('viewer');await page.goto(base+'/account/templates');assert.equal(await page.getByRole('link',{name:'Edit appearance'}).count(),0);
  f.setIdentity('member');await page.reload();assert.equal(await page.locator('.pageTemplateChannels').count(),0);
  f.setIdentity('signed-out');await page.reload();assert.match(page.url(),/\/sign-in\?return_to=%2Faccount%2Ftemplates/);
  f.setIdentity('editor');
  for(const kind of ['brand','creator','business']){
   await page.goto(base+'/account/templates');await page.locator('#template-'+kind).getByRole('link',{name:'Open Channel Studio',exact:false}).click();await page.getByRole('textbox',{name:label[kind]}).waitFor();assert.equal(new URL(page.url()).searchParams.get('channel'),f.slugs[kind]);
  }
  await page.goto(base+'/account/templates');await page.locator('#template-instructor').getByRole('link',{name:'Open Course Studio',exact:false}).click();await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
  await page.goto(base+'/account/templates');await page.getByRole('link',{name:'Edit my private profile',exact:false}).click();await page.getByRole('textbox',{name:'Display name',exact:true}).waitFor();

 });
 for(const kind of ['brand','creator','business']){
 await scenario(kind+' actual editor loading, transport retry, keyboard save, reload and conflict recovery',async()=>{
  f.setIdentity('editor');const path=f.profilePath(kind);let release;delays.set(path,new Promise(r=>{release=r;setTimeout(r,4000);}));
  await gotoProfile(kind);await page.getByText('Loading profile',{exact:true}).waitFor();delays.delete(path);release();
  await page.getByRole('textbox',{name:label[kind]}).waitFor();
  failures.set(path,true);await page.getByRole('button',{name:'Refresh saved version and artwork'}).click();await page.getByRole('alert').filter({hasText:'Temporary fixture transport failure'}).waitFor();failures.delete(path);
  await page.getByRole('button',{name:'Refresh saved version and artwork'}).click();
  const field=page.getByRole('textbox',{name:label[kind]});await field.fill('Synthetic '+kind+' private introduction '+width);
  const contact=page.getByRole('textbox',{name:/^Public contact page/});if(await contact.count())await contact.fill('https://example.test/contact');
  const button=page.getByRole('button',{name:'Save profile draft',exact:true});failures.set(path,true);await button.click();await page.getByRole('alert').filter({hasText:'Temporary fixture transport failure'}).waitFor();assert.equal(await field.inputValue(),'Synthetic '+kind+' private introduction '+width);failures.delete(path);await button.focus();await page.keyboard.press('Enter');await page.getByRole('status').filter({hasText:'Draft saved'}).waitFor();
  await page.reload();assert.equal(await field.inputValue(),'Synthetic '+kind+' private introduction '+width);
  const state=await(await f.dispatch(f.request(path))).json();assert.equal((await f.dispatch(f.request(path,'POST',f.profileDraft(kind,state.profile.version)))).status,200);
  await field.fill('Retain unsaved '+kind+' '+width);await button.click();await page.getByRole('alert').filter({hasText:'changed'}).waitFor();assert.equal(await field.inputValue(),'Retain unsaved '+kind+' '+width);assert.equal(await button.isDisabled(),true);
  await page.getByRole('button',{name:'Refresh saved version and artwork'}).click();await page.getByText('Compare with saved version',{exact:false}).waitFor();assert.equal(await field.inputValue(),'Retain unsaved '+kind+' '+width);await button.click();await page.getByRole('status').filter({hasText:'Draft saved'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:resolve(evidence,kind+'-'+width+'.png'),fullPage:true});
 });
 await scenario(kind+' revoked membership clears loaded private form on save',async()=>{
  const actor='revocable'+width;f.setIdentity(actor);await gotoProfile(kind);const field=page.getByRole('textbox',{name:label[kind]});await field.waitFor();await field.fill('Private fields must clear after actual membership revocation');f.revoke(actor,f.channels[kind]);await page.getByRole('button',{name:'Save profile draft',exact:true}).click();await field.waitFor({state:'hidden'});assert.equal(await field.count(),0);
  f.setIdentity('editor');await page.reload();await field.waitFor();f.setIdentity('signed-out');await page.getByRole('button',{name:'Refresh saved version and artwork'}).click();await field.waitFor({state:'hidden'});assert.equal(await field.count(),0);
 });
 await scenario(kind+' viewer read-only, member denied and signed-out direct API rejection',async()=>{
  f.setIdentity('viewer');await gotoProfile(kind);await page.getByRole('textbox',{name:label[kind]}).waitFor();assert.equal(await page.getByRole('textbox',{name:label[kind]}).isDisabled(),true);
  f.setIdentity('member');await page.reload();await page.getByRole('alert').waitFor();assert.equal(await page.getByRole('textbox',{name:label[kind]}).count(),0);
  f.setIdentity('signed-out');assert.equal((await page.request.get(base+f.profilePath(kind))).status(),401);
 });
 }
 await scenario('Personal saves and reloads privately with error, CAS, account-change and keyboard recovery',async()=>{
  f.setIdentity('member');const path='/api/account/community-profile';failures.set(path,true);await page.goto(base+'/account/community');await page.getByRole('button',{name:'Try again',exact:true}).waitFor();failures.delete(path);await page.getByRole('button',{name:'Try again',exact:true}).click();
  const field=page.getByRole('textbox',{name:'Display name',exact:true});await field.fill('Private member '+width);await page.getByRole('button',{name:'Save private profile',exact:true}).focus();await page.keyboard.press('Enter');await page.getByRole('status').filter({hasText:'has been saved'}).waitFor();
  await page.reload();assert.equal(await field.inputValue(),'Private member '+width);
  const saved=await(await f.dispatch(f.request(path))).json();assert.equal((await f.dispatch(f.request(path,'PUT',{...saved.profile,bio:'Concurrent private edit'},{'x-tngo-profile-scope':saved.profileScope}))).status,200);
  await field.fill('Unsaved private edit');await page.getByRole('button',{name:'Save private profile',exact:true}).click();await page.getByRole('button',{name:'Reload saved profile',exact:true}).click();await page.waitForFunction(expected=>document.querySelector('#community-name')?.value===expected,'Private member '+width);assert.equal(await field.inputValue(),'Private member '+width);
  f.setIdentity('viewer');await field.fill('Old account must not save');await page.getByRole('button',{name:'Save private profile',exact:true}).click();await page.getByRole('button',{name:'Reload saved profile',exact:true}).waitFor();assert.equal(await field.count(),0);
  await page.getByRole('button',{name:'Reload saved profile',exact:true}).click();await field.waitFor();assert.equal(await field.inputValue(),'');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:resolve(evidence,'personal-'+width+'.png'),fullPage:true});
 });
 await scenario('Instructor actual course save, stale write and session failure recovery',async()=>{
  f.setIdentity('editor');const created=await f.dispatch(f.request('/api/academy-studio/courses','POST',{...f.courseBrief,title:'Synthetic teaching '+width},{'idempotency-key':'five-browser-course-'+width}));assert.equal(created.status,201);
  await page.goto(base+'/course-studio');if(width===390)await page.getByRole('button',{name:'Studio menu',exact:true}).click();
  await page.getByRole('button',{name:/Courses.*Positioning/}).click();
  const field=page.getByRole('textbox',{name:'Title',exact:true});await field.waitFor();await page.getByRole('textbox',{name:'Full description',exact:true}).fill('Private synthetic teaching details '+width);
  await page.getByRole('button',{name:'Save course brief',exact:true}).focus();await page.keyboard.press('Enter');await page.getByRole('status').filter({hasText:'saved privately'}).waitFor();
  const session=await(await f.dispatch(f.request('/api/academy-studio/session'))).json();const title=await field.inputValue();const course=session.courses.find(c=>c.title===title);assert.ok(course);
  assert.equal((await f.dispatch(f.request('/api/academy-studio/courses/'+course.id,'PATCH',{...course,expectedVersion:course.version,description:'Concurrent teaching edit'}))).status,200);
  await field.fill('Retained teaching edit '+width);await page.getByRole('button',{name:'Save course brief',exact:true}).click();await page.getByRole('alert').filter({hasText:'changed'}).waitFor();assert.equal(await field.inputValue(),'Retained teaching edit '+width);
  await page.getByRole('button',{name:'Refresh workspace',exact:true}).click();await page.getByRole('status').filter({hasText:'Saved workspace refreshed'}).waitFor();assert.equal(await field.inputValue(),'Retained teaching edit '+width);
  await page.locator('.csEditor summary').focus();await page.keyboard.press('Enter');await page.locator('.csEditor details').getByText('Concurrent teaching edit',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Save course brief',exact:true}).click();await page.getByRole('status').filter({hasText:'saved privately'}).waitFor();
  failures.set('/api/academy-studio/session',true);await field.fill('Unsaved during outage '+width);await page.getByRole('button',{name:'Refresh workspace',exact:true}).click();await page.getByRole('alert').filter({hasText:'temporarily unavailable'}).waitFor();assert.equal(await field.inputValue(),'Unsaved during outage '+width);failures.delete('/api/academy-studio/session');
  await page.getByRole('button',{name:'Refresh workspace',exact:true}).click();await page.getByRole('status').filter({hasText:'Saved workspace refreshed'}).waitFor();assert.equal(await field.inputValue(),'Unsaved during outage '+width);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:resolve(evidence,'instructor-'+width+'.png'),fullPage:true});
 });
 await scenario('Instructor denied mutation clears loaded private course fields',async()=>{
  f.setIdentity('editor');await page.goto(base+'/course-studio');if(width===390)await page.getByRole('button',{name:'Studio menu',exact:true}).click();await page.getByRole('button',{name:/Courses.*Positioning/}).click();
  const field=page.getByRole('textbox',{name:'Title',exact:true});await field.waitFor();await page.getByRole('textbox',{name:'Full description',exact:true}).fill('Private text must clear after access loss');
  f.setIdentity('member');await page.getByRole('button',{name:'Save course brief',exact:true}).click();await field.waitFor({state:'hidden'});assert.equal(await field.count(),0);
 });
 await scenario('Instructor initial loading, outage retry, viewer and signed-out refresh',async()=>{
  f.setIdentity('editor');const path='/api/academy-studio/session';let release;delays.set(path,new Promise(r=>{release=r;setTimeout(r,4000);}));await page.goto(base+'/course-studio');await page.getByText('Opening Course Studio…',{exact:true}).waitFor();delays.delete(path);failures.set(path,true);release();
  await page.getByRole('alert').waitFor();failures.delete(path);await page.getByRole('button',{name:'Refresh workspace',exact:true}).click();await page.getByRole('status').filter({hasText:'Saved workspace refreshed'}).waitFor();
  f.setIdentity('viewer');await page.reload();if(width===390)await page.getByRole('button',{name:'Studio menu',exact:true}).click();await page.getByRole('button',{name:/Courses.*Positioning/}).click();const field=page.getByRole('textbox',{name:'Title',exact:true});await field.waitFor();assert.equal(await field.isDisabled(),true);assert.equal(await page.getByRole('button',{name:'Create private course studio',exact:true}).count(),0);
  f.setIdentity('signed-out');await page.getByRole('button',{name:'Refresh workspace',exact:true}).click();await field.waitFor({state:'hidden'});assert.equal(await field.count(),0);
 });
 await scenario('Instructor actual server page preserves explicit unknown deep-link boundary',async()=>{
  f.setIdentity('editor');await page.goto(base+'/course-studio?course=unknown-course');
  await page.getByRole('alert').filter({hasText:'The requested course is not available'}).waitFor();assert.equal(await page.getByRole('textbox',{name:'Title',exact:true}).count(),0);
  const session=await(await f.dispatch(f.request('/api/academy-studio/session'))).json();const course=session.courses[0];assert.ok(course);await page.goto(base+'/course-studio?course='+course.id);await page.getByRole('textbox',{name:'Title',exact:true}).waitFor();assert.equal(await page.getByRole('textbox',{name:'Title',exact:true}).inputValue(),course.title);
 });
 await page.close();
}
await browser.close();await new Promise(done=>server.close(done));f.close();
const report={provenance:'VPS Chromium. Actual server hub JSX, shared profile editor, CourseStudio and Personal form; actual API handlers/guards on one fully migrated SQLite. Verified identity/provider/artwork prerequisites are synthetic. Native HTTP fixture replaces Next hosting; SiteHeader omitted; Next Link uses native anchors. All external network blocked. No live data or provider changes.',results,browserErrors:errors,telemetry};
await writeFile(resolve(evidence,'results.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(results.some(r=>!r.passed)||errors.length)process.exitCode=1;
