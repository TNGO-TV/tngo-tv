// Local-only real-component acceptance. Every API call is intercepted; no provider writes.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const out=process.env.TNGO_EVIDENCE_DIR || '/tmp/academy-odoo-ui';mkdirSync(out,{recursive:true});const bundle='/tmp/academy-odoo-ui-bundle';mkdirSync(bundle,{recursive:true});
const course={id:'odoo_1',slug:'fixture-course',title:'Fixture learner course',shortDescription:'Isolated course',description:'An isolated learner fixture.',level:'beginner',accessModel:'paid',priceMinor:10000,currency:'ZAR',estimatedDurationMinutes:90,lessonCount:5,instructorName:'Fixture instructor',academyChannelName:'Skills and Training',academyChannelSlug:'skills-and-training',coverUrl:null,testCheckoutAvailable:true,outcomes:[],prerequisites:'None',essentials:'',recommendedTools:'',audience:'Fixture learner',hasTrailer:false,reviews:[],faq:[]};
const lessonTypes=['video','slides','document','quiz','article'];
const lessons=lessonTypes.map((lessonType,index)=>({id:`odoo_slide_${index+1}`,slug:lessonType,title:`Fixture ${lessonType}`,description:'',lessonType,durationMs:lessonType==='video'?120000:null,position:index,previewAvailable:true,isIntro:index===0,progress:{status:'not_started',percent:0,version:0},playback:null}));
course.modules=[{id:'odoo_section_1',title:'Fixture module',position:0,lessons}];
const learner={course,enrollment:{id:'odoo_enroll_1',status:'active',progressPercent:20,enrolledAt:'2026-10-23',completedAt:null,version:0},commerce:{configured:false,mode:'test',paidAccessAvailable:false}};
const answers=[{id:11,question_id:[1,'Question'],text_value:'Answer A',is_correct:true},{id:12,question_id:[1,'Question'],text_value:'Answer B',is_correct:false}];
const assessment={version:1,revision:'a'.repeat(64),policy:{passMark:75,maxAttempts:2},questions:[{id:1,title:'Question',kind:'single',points:1,answers:answers.map(a=>({id:a.id,title:a.text_value})),correct:[11]}]};
const studio={channel:{id:1,name:course.title,is_published:false},assessmentAvailable:true,quizzes:[{lessonId:4,...assessment}],lessons:lessons.map((l,i)=>({id:i+1,name:l.title,slide_category:l.lessonType,is_category:false,is_preview:i<2,completion_time:l.durationMs?l.durationMs/3600000:0,sequence:i,tags:i===0?['intro']:[]})),product:{id:3,name:course.title,list_price:100,currency_id:[5,'ZAR']}};
const certificate={id:1,title:course.title,issuedAt:'2026-10-23',score:100,downloadUrl:'/certificate.pdf'};
const payload={course,learner,studio,certificate};
const stubs={
 'pdfjs-dist/build/pdf.worker.min.mjs?url':`export default '/pdf.worker.mjs';`,
 'lib/server/academy-source.ts':`export const getPublishedAcademyCourse=async()=>window.__fixture.course;export const listPublishedAcademyCourses=async()=>[window.__fixture.course];export const getLearnerAcademyLibrary=async()=>[{...window.__fixture.course,enrollmentId:'1',progressPercent:20}];`,
 'lib/server/academy-course-access.ts':`export const getAcademyCourseAccess=async()=>null;`,
 'app/customer-auth.ts':`export const getCustomerUser=async()=>({accountUserId:'fixture',email:'learner@fixture.test',displayName:'Fixture learner'});export const requireCustomerUser=getCustomerUser;`,
 'lib/server/odoo/certificates.ts':`export const learnerCertificates=async()=>[window.__fixture.certificate];`,
 'app/account/account-panel.tsx':`export function AccountNavigation(){return null;}`,
};
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{SiteHeader}from'./app/site-header';import{AcademyNav}from'./app/academy/_ui/academy-nav';import Course from './app/academy/courses/[slug]/page';import Library from './app/academy/library/page';import Purchase from './app/academy/purchase/[courseId]/page';import Certificate from './app/academy/certificates/[certificateId]/page';import Preview from './app/academy/courses/[slug]/preview/[lessonId]/page';import{AcademyCatalogue}from'./app/academy/_ui/catalogue';import{OdooLessonPlayer}from'./app/academy/learn/[courseId]/odoo-lesson-player';import Studio from './app/course-studio/odoo-course-studio';const mode=new URL(location.href).searchParams.get('screen');let view;if(mode.startsWith('preview-'))view=await Preview({params:Promise.resolve({slug:'fixture-course',lessonId:'odoo_slide_'+(['video','slides','document','quiz','article'].indexOf(mode.replace('preview-',''))+1)})});else if(mode==='course')view=await Course({params:Promise.resolve({slug:'fixture-course'})});else if(mode==='learning')view=await Library();else if(mode==='checkout')view=await Purchase({params:Promise.resolve({courseId:'odoo_1'})});else if(mode==='certificate')view=await Certificate({params:Promise.resolve({certificateId:'1'})});else if(mode==='studio')view=<Studio initialCourseId="odoo_1"/>;else if(mode==='catalogue')view=<main className="taPage acLight"><h1>Academy</h1><AcademyCatalogue courses={[window.__fixture.course]}/></main>;else view=<OdooLessonPlayer initial={window.__fixture.learner} initialLessonId={mode==='video'?'odoo_slide_1':mode==='slides'?'odoo_slide_2':mode==='document'?'odoo_slide_3':'odoo_slide_4'}/>;createRoot(document.getElementById('root')).render(<>{mode!=='studio'&&<><SiteHeader foundations/><AcademyNav/></>}{view}</>);`,resolveDir:root,loader:'tsx'},bundle:true,format:'esm',outfile:bundle+'/fixture.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'isolated-framework',setup(b){b.onResolve({filter:/.*/},a=>{if(a.path==='pdfjs-dist/build/pdf.worker.min.mjs?url')return{path:a.path,namespace:'isolated'};if(/^next\/(link|navigation)$/.test(a.path))return{path:a.path,namespace:'isolated'};const full=resolve(a.resolveDir,a.path);for(const file of Object.keys(stubs))if(full===resolve(root,file)||full===resolve(root,file.replace(/\.(tsx|ts)$/,'')))return{path:file,namespace:'isolated'};});b.onLoad({filter:/.*/,namespace:'isolated'},a=>({contents:stubs[a.path]??(a.path.endsWith('link')?`import React from'react';export default function Link({prefetch,...p}){return React.createElement('a',p)}`:`export const usePathname=()=>'/academy';export const useRouter=()=>({push:p=>window.__destination=p,refresh:()=>{}});export const notFound=()=>{throw Error('Not found')};`),loader:'jsx',resolveDir:root}));}}]});
const css=['app/globals.css','app/v11.css','app/broadcast.css','app/brand-typography.css','app/academy/academy.css','app/academy/_ui/academy-ui.css','app/academy/_ui/course-style.css'].map(p=>readFileSync(resolve(root,p),'utf8').replace('@import "tailwindcss";','')).join('\n')+readFileSync(bundle+'/fixture.css','utf8');
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE || 'playwright');const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',headless:true,args:['--no-sandbox']});const results=[];let page;
try{for(const width of [390,1440,1920]){
 const context=await browser.newContext({viewport:{width,height:900}});page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));let confirmed=false;const quizRequests=[];let loseQuizResponse=true;
 await context.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());if(url.hostname!=='127.0.0.1')return route.abort();
 if(url.pathname==='/ui')return route.fulfill({contentType:'text/html',body:`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script>window.__fixture=${JSON.stringify(payload)}</script><script type="module" src="/fixture.js"></script></body></html>`});
 if(url.pathname==='/quiz-image.png')return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')});
 if(url.pathname==='/pdf.worker.mjs')return route.fulfill({contentType:'text/javascript',body:readFileSync(resolve(root,'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'))});
 if(url.pathname.endsWith('/file'))return route.fulfill({contentType:'application/pdf',body:pdfFixture(url.pathname.includes('odoo_slide_3'))});
 if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:readFileSync(bundle+'/fixture.js')});
 if(url.pathname==='/fixture.css')return route.fulfill({contentType:'text/css',body:css});
 if(url.pathname.startsWith('/branding/')||url.pathname.startsWith('/fonts/'))return route.fulfill({body:readFileSync(resolve(root,'public'+url.pathname))});
 if(url.pathname==='/api/academy-studio/odoo'){
  if(!url.searchParams.has('course'))return route.fulfill({json:{courses:[{id:1,name:course.title}]}});
  if(url.searchParams.get('view')==='students')return route.fulfill({json:{students:[{id:1,partner_id:[1,'Fixture learner'],completion:20,member_status:'ongoing'}]}});
  if(url.searchParams.get('view')==='analytics')return route.fulfill({json:{currency:'ZAR',revenue:100,enrolments:1,activeStudents:1,refunds:0,averageRating:null,introViews:5,freeLessonViews:2,purchases:1,lessons:lessons.map((l,i)=>({id:i,title:l.title,viewed:1,completed:0,passRate:l.lessonType==='quiz'?0:null}))}});
  return route.fulfill({json:studio});
 }
 if(url.pathname==='/api/academy/payment'){confirmed=true;return route.fulfill({json:{order:{id:9,name:'SO9',amount:11500,subtotal:10000,tax:1500,currency:'ZAR'},course,enrolled:true}});}
 if(url.pathname.endsWith('/notes'))return route.fulfill({json:{notes:[]}});
 if(url.pathname.endsWith('/forum'))return route.fulfill({json:{available:true,posts:[]}});
 if(url.pathname.endsWith('/captions'))return route.fulfill({json:{cues:[{start:1,end:2.5,text:'Hello'}]}});
 if(url.pathname.endsWith('/content')){
  const mode=new URL(page.url()).searchParams.get('screen');const kind=mode?.startsWith('quiz-')?mode.slice(5):'single';const native=structuredClone(assessment);const q=native.questions[0];q.kind=kind;delete q.correct;
  if(kind==='true_false')q.answers=[{id:11,title:'True'},{id:12,title:'False'}];
  if(kind==='tap_image'){q.image=3;q.imageUrl='/quiz-image.png';q.answers=[];}
  if(kind==='checkpoint'){q.videoSlideId=1;q.timestampMs=5000;q.videoEndpoint='/api/fixture-video';}
  if(req.method()==='POST'){const input=req.postDataJSON();if(mode==='quiz'&&width===390){quizRequests.push(input);if(loseQuizResponse){loseQuizResponse=false;return route.abort('failed');}}const a=input.answers[0];const passed=kind==='multiple'?a.answerIds?.length===2:kind==='ordering'?a.answerIds?.join(',')==='12,11':kind==='tap_image'?a.point?.x>=.25&&a.point?.x<=.75:a.answerIds?.[0]===11;return route.fulfill({json:{passed,completed:passed,score:passed?100:0,passMark:75,attempts:1,points:passed?1:0,totalPoints:1,pointsAwarded:passed?10:0,canRetry:!passed}});}
  return route.fulfill({json:{assessment:native,resources:[{id:1,name:'Fixture resource',href:'/certificate.pdf'}],questions:native.questions,interactions:[],article:url.pathname.includes("odoo_slide_5")?"Private fixture article body.":null}});
 }
 if(url.pathname==='/api/academy/learner/courses/odoo_1')return route.fulfill({json:learner});
 return route.fulfill({status:503,json:{message:'Provider unavailable in isolated component check'}});
 });
 const capture=async(name)=>{await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:`${out}/${name}-${width}.png`,fullPage:true});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);results.push({name,width,overflow,errors:[...errors]});assert.equal(overflow,false,name+' overflow');assert.deepEqual(errors,[]);};
 for(const mode of ['catalogue','course','learning','checkout','certificate','video','slides','document','quiz','quiz-multiple','quiz-true_false','quiz-ordering','quiz-tap_image','quiz-checkpoint','studio','preview-video','preview-slides','preview-document','preview-quiz','preview-article']){
  confirmed=false;await page.goto('http://127.0.0.1/ui?screen='+mode);await page.locator('main,.acLesson').waitFor();await page.waitForTimeout(250);
  if(mode.endsWith('slides')||mode.endsWith('document')){await page.locator('.acPdfPage canvas').waitFor();await page.waitForFunction(()=>document.querySelector('.acPdfPage canvas')?.width>1000);await page.getByRole('button',{name:'Next',exact:true}).click();await page.getByLabel(mode.endsWith('slides')?'Slide':'Page',{exact:true}).selectOption('1');}
  if(mode==='studio'){
   await page.getByRole('heading',{name:'Free access',exact:true}).waitFor();await capture('studio-outline');
   await page.locator('.osOutline ol button').filter({hasText:'Fixture quiz'}).click();await page.getByRole('heading',{name:'Quiz builder'}).waitFor();await capture('studio-quiz');
   for(const kind of ['multiple','true_false','tap_image','ordering','checkpoint']){await page.getByLabel('Question type',{exact:true}).selectOption(kind);await capture('studio-quiz-'+kind);}
   for(const tab of ['Pricing','Students','Analytics']){await page.getByRole('button',{name:tab,exact:true}).click();await page.waitForTimeout(100);await capture('studio-'+tab.toLowerCase());}
  }else{
   if(mode==='quiz-multiple'){await page.getByRole('checkbox',{name:'Answer A',exact:true}).check();await page.getByRole('checkbox',{name:'Answer B',exact:true}).check();}
   if(mode==='quiz-true_false')await page.getByRole('radio',{name:'True',exact:true}).check();
   if(mode==='quiz-ordering'){await page.getByRole('button',{name:'Move step 2 up',exact:true}).click();await page.getByRole('button',{name:'Confirm order',exact:true}).click();}
   if(mode==='quiz-tap_image'){const point=page.getByRole('button',{name:'Select image point'});await point.focus();await point.press('Enter');await page.getByText('X 50% · Y 50%',{exact:true}).waitFor();await point.press('ArrowRight');await page.getByText('X 51% · Y 50%',{exact:true}).waitFor();await point.press('ArrowLeft');}
   if(mode==='quiz-checkpoint'){assert.equal(await page.getByRole('radio',{name:'Answer A',exact:true}).isDisabled(),true);await page.locator('video').evaluate(v=>{v.currentTime=5;v.dispatchEvent(new Event('timeupdate',{bubbles:true}));});await page.getByRole('radio',{name:'Answer A',exact:true}).check();}
   await capture(mode);
   if(mode.startsWith('quiz-')){await page.getByRole('button',{name:'Submit',exact:true}).click();await page.getByRole('heading',{name:'Passed',exact:true}).waitFor();}
   if(mode==='video'){for(const tab of ['My notes','Transcript','Resources','Q&A']){await page.getByRole('tab',{name:tab,exact:true}).click();await capture('player-'+tab.toLowerCase().replaceAll(' ','-').replace('&','and'));}}
   if(mode==='quiz'){
    await page.getByRole('radio',{name:'Answer B',exact:true}).check();await page.getByRole('button',{name:'Submit',exact:true}).click();if(width===390){await page.getByRole('alert').waitFor();assert.equal(await page.getByRole('radio',{name:'Answer B',exact:true}).isDisabled(),true);await page.getByRole('button',{name:'Retry submission',exact:true}).click();assert.deepEqual(quizRequests[0],quizRequests[1]);}await page.getByRole('heading',{name:'Not passed',exact:true}).waitFor();await capture('quiz-fail');
    await page.getByRole('button',{name:'Retry',exact:true}).click();await page.getByRole('radio',{name:'Answer A',exact:true}).check();await page.getByRole('button',{name:'Submit',exact:true}).click();await page.getByRole('heading',{name:'Passed',exact:true}).waitFor();await capture('quiz-pass');if(width===390)assert.notEqual(quizRequests[1].requestKey,quizRequests[2].requestKey);
   }
   if(mode==='checkout'){await page.goto('http://127.0.0.1/ui?screen=checkout&payment_intent=pi_unit');await page.getByRole('heading',{name:'Payment confirmed'}).waitFor();assert.equal(confirmed,true);await capture('confirmation');}
   if(mode==='course'&&width===390)assert.equal(await page.locator('.acMobileBuy').evaluate(e=>getComputedStyle(e).position),'fixed');
  }
 }
 await context.close();
}}catch(error){results.push({failure:error.stack});if(page)await page.screenshot({path:out+'/failure.png',fullPage:true});process.exitCode=1;}finally{await browser.close();writeFileSync(out+'/component-browser.json',JSON.stringify({provenance:'Current React pages/components, owned CSS and repository font. Framework identity and Odoo/Stripe APIs isolated in browser. Existing test vocabulary only. No real provider playback or Stripe Element; these screenshots are fixture/error-state evidence, NOT Figma/provider acceptance. Never served as public application content.',results},null,2)+'\n');}

function pdfFixture(document) {
 const width=document?720:960,height=document?900:540;
 const content='BT /F1 24 Tf 40 '+(height-60)+' Td (Fixture document) Tj ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>`,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
 let output='%PDF-1.4\n';const offsets=[0];for(const [index,object]of objects.entries()){offsets.push(Buffer.byteLength(output));output+=`${index+1} 0 obj\n${object}\nendobj\n`;}const offset=Buffer.byteLength(output);output+=`xref\n0 7\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n ').join('\n')}\ntrailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`;return Buffer.from(output);
}
