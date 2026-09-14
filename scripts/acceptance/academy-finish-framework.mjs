// Actual Vinext HTTP/RSC routes, authorization helpers and migrated SQLite.
// Only trusted identity input and Stream transport are synthetic. No hosted bindings.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import vinext from 'vinext';
import ts from 'typescript';
import { seedPublishedPaidCourseWithCommerce } from '../../tests/support/academy-commerce-fixture.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const raw=new DatabaseSync(':memory:');raw.exec('PRAGMA foreign_keys=ON');
for(const name of (await readdir(resolve(root,'drizzle'))).filter(n=>/^\d.*\.sql$/.test(n)).sort())raw.exec(await readFile(resolve(root,'drizzle',name),'utf8'));
seedPublishedPaidCourseWithCommerce(raw);
raw.exec("INSERT INTO channels (id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES ('finish_subject','org_tngo','range-days','Fixture subject','platform','verified','active'); INSERT INTO channel_hierarchy (id,organization_id,parent_channel_id,child_channel_id) VALUES ('finish_hierarchy','org_tngo','stripe_academy_channel','finish_subject')");
class Statement {
 constructor(sql,args=[]){this.sql=sql;this.args=args;}
 bind(...args){return new Statement(this.sql,args);}
 async first(column){const row=raw.prepare(this.sql).get(...this.args);return column?row?.[column]??null:row??null;}
 async all(){return {success:true,results:raw.prepare(this.sql).all(...this.args)};}
 async run(){return {success:true,meta:raw.prepare(this.sql).run(...this.args)};}
}
const db={prepare:sql=>new Statement(sql),async batch(statements){raw.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());raw.exec('COMMIT');return result;}catch(e){raw.exec('ROLLBACK');throw e;}}};
const videos=new Map();let reservations=0;
globalThis.__academyFinish={env:{DB:db},provider:{
 assertStreamProviderConfigured(){},
 async createDirectStreamUpload(input){reservations++;const uid='a'.repeat(31)+reservations;videos.set(uid,{uid,meta:{tngoAssetId:input.assetId},requireSignedURLs:true,readyToStream:true,status:{state:'ready'}});return {uid,uploadUrl:'https://fixture.invalid/no-transfer',expiresAt:input.expiresAt};},
 async getStreamVideo(uid){assert.ok(videos.has(uid));return videos.get(uid);},
 async findExistingStreamVideo(){return null;},
 async createStreamPlaybackToken(){return 'isolated-not-a-token';},
 streamSignedHlsUrl(){return 'https://fixture.invalid/no-playback';},
}};
const runtime=resolve(root,'.sites-runtime/academy-finish');await mkdir(runtime,{recursive:true});
const server=await createServer({configFile:false,root,envDir:runtime,cacheDir:resolve(root,'node_modules/.vite-academy-finish'),plugins:[{
 name:'isolated-academy-boundaries',enforce:'pre',
 resolveId(id){if(id==='cloudflare:workers')return '\0academy-finish-env';},
 load(id){if(id==='\0academy-finish-env')return 'export const env=globalThis.__academyFinish.env;';},
 transform(source,id){if(id!==resolve(root,'lib/server/cloudflare-stream.ts'))return;const ast=ts.createSourceFile(id,source,ts.ScriptTarget.Latest,true);return ast.statements.map(n=>ts.isFunctionDeclaration(n)&&n.name&&Object.hasOwn(globalThis.__academyFinish.provider,n.name.text)?`export const ${n.name.text}=globalThis.__academyFinish.provider.${n.name.text};`:n.getFullText(ast)).join('\n');},
},vinext()],server:{host:'127.0.0.1',port:5194,strictPort:true}});
const origin='http://127.0.0.1:5194',results=[],errors=[];
const identities={owner:{'oai-authenticated-user-email':'owner@tngo.test','oai-authenticated-user-id':'finish-owner'},learner:{'oai-authenticated-user-email':'learner@tngo.test','oai-authenticated-user-id':'finish-learner'},other:{'oai-authenticated-user-email':'other@tngo.test','oai-authenticated-user-id':'finish-other'},anonymous:{}};
async function api(path,body,{method=body===undefined?'GET':'POST',identity='owner',status=200,key='finish-request-123456'}={}){
 const response=await fetch(origin+path,{method,headers:{...identities[identity],origin,'content-type':'application/json','idempotency-key':key},...(body===undefined?{}:{body:JSON.stringify(body)})});const text=await response.text();let data;try{data=JSON.parse(text);}catch{throw Error(`${path}: ${response.status}: ${text.slice(0,600)}`);}assert.equal(response.status,status,`${path}: ${JSON.stringify(data)}`);return data;
}
async function check(name,fn){await fn();results.push({check:name,passed:true});console.log('PASS '+name);}
let browser;
try{
 await server.listen();
 await check('Activation validates malformed input and enforces session/owner policy',async()=>{
  for(const body of [null,[],{}, {userCode:123},{userCode:'short'}])await api('/api/v1/device-authorizations/approve',body,{status:400});
  await api('/api/v1/device-authorizations/approve',{userCode:'ABCD1234'},{identity:'anonymous',status:401});
  await api('/api/v1/device-authorizations/approve',{userCode:'ABCD1234'},{identity:'learner',status:403});
  await api('/api/v1/device-authorizations/approve',{userCode:'ABCD1234'},{status:404});
 });
 for(const [code,status,expiry] of [['EXPR1234','pending','2000-01-01T00:00:00Z'],['USED1234','approved','2099-01-01T00:00:00Z'],['GOOD1234','pending','2099-01-01T00:00:00Z']])raw.prepare('INSERT INTO device_authorizations (id,device_code_hash,user_code_hash,device_token_hash,device_identifier,platform,device_name,status,expires_at) VALUES (?,?,?,?,?,?,?,?,?)').run(code,code,createHash('sha256').update(code).digest('hex'),'fixture-'+code,code,'web','Isolated TV',status,expiry);
 await check('Expired, conflicting and duplicate local approval; one device and audit',async()=>{
  await api('/api/v1/device-authorizations/approve',{userCode:'EXPR1234'},{status:410});
  await api('/api/v1/device-authorizations/approve',{userCode:'USED1234'},{status:409});
  await api('/api/v1/device-authorizations/approve',{userCode:'GOOD1234'});
  await api('/api/v1/device-authorizations/approve',{userCode:'GOOD1234'},{status:409});
  assert.equal(raw.prepare('SELECT count(*) n FROM devices').get().n,1);
  assert.equal(raw.prepare("SELECT count(*) n FROM audit_events WHERE action='device.approved'").get().n,1);
 });
 const brief={academyChannelId:'finish_subject',instructorChannelId:'stripe_instructor_channel',title:'Finishing isolated course',shortDescription:'Isolated framework acceptance course.',level:'all_levels',accessModel:'free',priceMinor:0,currency:'USD'};
 const base='/api/academy-studio/courses';
 const created=await api(base,brief,{status:201});const id=created.course.id;
 const state=()=>raw.prepare('SELECT status,version FROM academy_courses WHERE programme_id=?').get(id);
 const call=(suffix,body,options)=>api(`${base}/${id}${suffix}`,body,options);
 await check('Real create replay, wrong-role denial and private course boundaries',async()=>{
  assert.equal((await api(base,brief)).replayed,true);
  await api(base,{...brief,title:'Conflicting retry'},{status:409});
  await api(base,brief,{identity:'learner',status:403});
  await api(`/api/academy/learner/courses/${id}`,undefined,{identity:'learner',status:404});
  await api(`/api/academy/courses/${id}/enroll`,{},{identity:'learner',status:404});
 });
 await call('',{...brief,expectedVersion:state().version,description:'A complete isolated course for framework persistence acceptance.',outcomes:['Understand the local lifecycle'],audience:'Fixture learners',prerequisites:'None',essentials:'Fixture workbook',recommendedTools:'Notebook',estimatedDurationMinutes:5},{method:'PATCH'});
 const courseModule=(await call('/modules',{title:'Fixture module',expectedCourseVersion:state().version},{status:201,key:'finish-module-123456'})).module;
 const lesson=(await call('/lessons',{moduleId:courseModule.id,title:'Fixture article',lessonType:'article',articleBody:'Private finishing lesson body.',durationMinutes:5,expectedCourseVersion:state().version},{status:201,key:'finish-lesson-123456'})).lesson;
 await api(`/api/academy-studio/lessons/${lesson.id}`,{expectedVersion:1,expectedCourseVersion:state().version,status:'ready'},{method:'PATCH'});
 await check('Optimistic stale save rejected without overwriting curriculum',async()=>{
  await call('',{...brief,expectedVersion:1,title:'Stale overwrite'},{method:'PATCH',status:409});
  assert.equal(raw.prepare('SELECT title FROM programmes WHERE id=?').get(id).title,brief.title);
 });
 await check('Media reservation retry → quarantine → technical screening → explicit private review → attachment',async()=>{
  const input={purpose:'trailer',filename:'fixture.mp4',mimeType:'video/mp4',byteSize:1024,idempotencyKey:'finish-media-123456',rightsOwner:'Fixture owner',rightsConfirmed:true,musicRights:'none',expectedCourseVersion:state().version};
  const upload=(await call('/media',input,{status:201})).upload;
  await call('/media',{...input,expectedCourseVersion:state().version},{status:201});assert.equal(reservations,1);
  await call('/media',{...input,filename:'different.mp4',expectedCourseVersion:state().version},{status:409});
  await call('/media',undefined,{identity:'other',status:403});
  await call(`/media/${upload.id}`,{action:'refresh'});
  const media=raw.prepare('SELECT * FROM academy_media_uploads WHERE id=?').get(upload.id);assert.equal(media.status,'quarantined');
  // The inventory GET performs recovery/screening on some versions; explicitly invoke screen if still pending.
  await call('/media');
  let screening=raw.prepare('SELECT * FROM academy_media_screenings WHERE upload_id=?').get(upload.id);
  if(screening?.status==='pending')await call(`/media/${upload.id}`,{action:'screen'});
  screening=raw.prepare('SELECT * FROM academy_media_screenings WHERE upload_id=?').get(upload.id);
  assert.equal(screening.status,'manual_required');
  await call(`/media/${upload.id}`,{action:'approve',expectedVersion:media.version,expectedScreeningRevision:screening.revision,reviewConfirmed:true,manualContentReviewConfirmed:true,notes:'Isolated technical fixture with synthetic manual review.'});
  await call(`/media/${upload.id}`,{action:'attach',expectedCourseVersion:state().version});
  assert.equal(raw.prepare('SELECT status FROM academy_media_uploads WHERE id=?').get(upload.id).status,'approved');
 });
 await check('Private submission and approval stay unavailable until explicit local publication',async()=>{
  await call('/submit',{expectedVersion:state().version,rightsConfirmed:true});
  await call('/review',{action:'approve',expectedVersion:state().version,notes:'Isolated editorial fixture review.'},{identity:'learner',status:403});
  await call('/review',{action:'approve',expectedVersion:state().version,notes:'Isolated editorial fixture review.'});
  await api(`/api/academy/courses/${id}/enroll`,{},{identity:'learner',status:404});
  await call('/review',{action:'publish',expectedVersion:state().version,notes:'Isolated SQLite publication only.'});
 });
 await check('Enrollment retry, cross-account/course denial and progress event replay persist',async()=>{
  await api(`/api/academy/courses/${id}/enroll`,{},{identity:'learner',status:201});
  assert.equal((await api(`/api/academy/courses/${id}/enroll`,{},{identity:'learner'})).replayed,true);
  await api(`/api/academy/learner/courses/${id}`,undefined,{identity:'other',status:404});
  const progress={lessonId:lesson.id,eventId:'finish-progress-123456',progressPercent:100,expectedVersion:0};
  await api(`/api/academy/learner/courses/${id}/progress`,progress,{identity:'other',status:404});
  await api(`/api/academy/learner/courses/stripe_paid_course/progress`,progress,{identity:'learner',status:404});
  await api(`/api/academy/learner/courses/${id}/progress`,progress,{identity:'learner'});
  await api(`/api/academy/learner/courses/${id}/progress`,progress,{identity:'learner'});
  const data=await api(`/api/academy/learner/courses/${id}`,undefined,{identity:'learner'});assert.ok(JSON.stringify(data).includes('Private finishing lesson body.'));
 });
 process.env.TMPDIR=runtime;
 const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');browser=await chromium.launch({headless:true,env:{...process.env,TMPDIR:runtime},args:['--no-sandbox','--disable-dev-shm-usage']});
 const context=await browser.newContext({extraHTTPHeaders:identities.learner});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 const visit=async path=>{await page.goto(origin+path);await page.waitForLoadState('networkidle');const gate=page.getByRole('button',{name:/^I am 18 or older/});if(await gate.isVisible())await gate.click();};
 await check('Actual learner and library pages reload persisted private progress',async()=>{
  await visit(`/academy/learn/${id}`);await page.getByText('Private finishing lesson body.',{exact:false}).waitFor();
  await page.reload();await page.getByText('Private finishing lesson body.',{exact:false}).waitFor();
  await visit('/academy/library');await page.getByText(brief.title,{exact:false}).first().waitFor();assert.match(await page.locator('body').innerText(),/100%|Completed/i);
  await context.setExtraHTTPHeaders(identities.other);await page.reload();await page.waitForLoadState('networkidle');assert.ok(!(await page.locator('body').innerText()).includes(brief.title));
 });
 await check('Public course detail excludes protected article; Studio opens through actual session route',async()=>{
  await context.setExtraHTTPHeaders({});await visit(`/academy/courses/${created.course.slug}`);
  assert.ok(!(await page.locator('body').innerText()).includes('Private finishing lesson body.'));
  await context.setExtraHTTPHeaders(identities.owner);await visit('/course-studio');
  await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 });
 await check('Activation UI retains failed code and sign-in return destination',async()=>{
  await context.setExtraHTTPHeaders({});await visit('/activate?code=ABCD1234');
  assert.equal(await page.getByLabel('Television code').inputValue(),'ABCD-1234');await page.getByRole('button',{name:'Approve television'}).click();
  const link=page.getByRole('link',{name:'Sign in as a platform owner to continue'});await link.waitFor();assert.equal(await link.getAttribute('href'),'/sign-in?return_to=%2Factivate%3Fcode%3DABCD1234');assert.equal(await page.getByLabel('Television code').inputValue(),'ABCD-1234');
  await page.getByLabel('Television code').fill('12');assert.equal(await page.getByRole('button',{name:'Approve television'}).isDisabled(),true);
 });
 await check('Activation UI shows missing, expired and conflict errors without losing code',async()=>{
  await context.setExtraHTTPHeaders(identities.owner);
  for(const [code,message] of [['NONE1234','not found'],['USED1234','already been used'],['EXPD1234','expired']]){
   if(code==='EXPD1234')raw.prepare('INSERT INTO device_authorizations (id,device_code_hash,user_code_hash,device_token_hash,device_identifier,platform,status,expires_at) VALUES (?,?,?,?,?,?,?,?)').run(code,code,createHash('sha256').update(code).digest('hex'),code,code,'web','pending','2000-01-01T00:00:00Z');
   await visit('/activate?code='+code);await page.getByRole('button',{name:'Approve television'}).click();
   await page.getByRole('alert').filter({hasText:message}).waitFor();assert.equal(await page.getByLabel('Television code').inputValue(),code.slice(0,4)+'-'+code.slice(4));
  }
  await page.screenshot({path:'/tmp/academy-finish-activation.png',fullPage:true});
 });
}catch(error){results.push({check:'Runner',passed:false,error:error.stack});console.error(error);}finally{
 await browser?.close();await server.close();raw.close();delete globalThis.__academyFinish;
 const report={observedAt:new Date().toISOString(),sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),provenance:'Actual local Vinext HTTP/RSC routes, authorization helpers, all SQLite migrations and SQL. Synthetic trusted legacy identity headers; Stream transport substituted. No Clerk, Worker middleware, Stripe or actual media transfer acceptance. No hosted writes.',results,errors};
 await writeFile(process.argv[2]||'/tmp/academy-finish-framework.json',JSON.stringify(report,null,2)+'\n');if(errors.length||results.some(r=>!r.passed))process.exitCode=1;
}
