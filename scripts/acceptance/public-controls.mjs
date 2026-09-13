// Real public players, authentic repository media; isolated catalogue response.
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE||'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');const harness=resolve(root,'.sites-runtime/public-controls');
await mkdir(harness,{recursive:true});
await writeFile(resolve(harness,'index.html'),'<div id="root"></div><script type="module" src="/main.tsx"></script>');
await writeFile(resolve(harness,'main.tsx'),`import React from 'react';import {createRoot} from 'react-dom/client';import '../../app/globals.css';import '../../app/v11.css';import '../../app/broadcast.css';import '../../app/manufacturers/official-media-library.css';import {HomeMediaPlayer} from '../../app/home-media-player';import {OfficialMediaLibrary} from '../../app/manufacturers/official-media-library';createRoot(document.getElementById('root')!).render(location.search==='?home'?<HomeMediaPlayer eyebrow="Hardy Rifles" title="Carbon Hunter" source="/hardy/carbon-hunter.mp4" captions="/hardy/carbon-hunter.vtt" poster="/hardy/carbon-hunter-poster.jpg"/>:<OfficialMediaLibrary slug="hardy-rifles" brandName="Hardy Rifles" disclosure="Isolated fixture"/>);`);
const server=await createServer({configFile:false,root:harness,publicDir:resolve(root,'public'),plugins:[react()],server:{host:'127.0.0.1',port:5199,strictPort:true,fs:{allow:[root]}}});
let browser;const results=[];const errors=[];const add=(check,passed,details={})=>results.push({check,passed,...details});
try{
 await server.listen();browser=await chromium.launch({headless:true,args:['--no-sandbox']});const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
 const item={id:'fixture-carbon',title:'Carbon Hunter',description:'Repository clip',mediaKind:'video',orientation:'landscape',collection:'Meet the line up',channelSection:'Meet the line up',localPreviewPath:null,cardArtworkPath:'/hardy/carbon-hunter-poster.jpg',artworkDisclosure:'Repository artwork',playbackStatus:'ready',playbackKind:'static_mp4',playbackEndpoint:null,previewPlaybackPath:'/hardy/carbon-hunter.mp4'};
 await page.route('**/api/v1/channels/hardy-rifles/official-media',route=>route.fulfill({json:{channel:{name:'Hardy Rifles',disclosure:'Fixture'},counts:{videos:1,playableVideos:1,pendingVideos:0,images:0},items:[item]}}));
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'&&['GET','HEAD'].includes(route.request().method())?route.fallback():route.abort());
 for(const kind of ['home','library']){
  await page.goto('http://127.0.0.1:5199/'+(kind==='home'?'?home':''));await page.getByRole('button',{name:kind==='home'?'Play Carbon Hunter':'Play Carbon Hunter in the TNGO player',exact:true}).click();
  await page.getByRole('button',{name:kind==='home'?'Pause video':'Pause film',exact:true}).click();const video=page.locator('video');
  const slider=page.getByRole('slider');await slider.focus();await page.keyboard.press('Home');for(let i=0;i<10;i++)await page.keyboard.press('ArrowRight');
  const position=await video.evaluate(v=>v.currentTime);add(`${kind}: keyboard seek changes media time`,Math.abs(position-1)<0.2,{position});
  const mute=page.getByRole('button',{name:kind==='home'?'Mute video':'Mute film',exact:true});await mute.click();add(`${kind}: mute updates real media and control name`,await video.evaluate(v=>v.muted)&&await page.getByRole('button',{name:kind==='home'?'Unmute video':'Unmute film',exact:true}).count()===1);await page.getByRole('button',{name:kind==='home'?'Unmute video':'Unmute film',exact:true}).click();add(`${kind}: unmute restores sound state`,!await video.evaluate(v=>v.muted));
  if(kind==='home'){
   await page.waitForFunction(()=>document.querySelector('track')?.readyState===2);
   const captions=await video.evaluate(v=>({tracks:v.textTracks.length,mode:v.textTracks[0]?.mode,cues:v.textTracks[0]?.cues?.length,active:v.textTracks[0]?.activeCues?.length}));add('home: supplied English WebVTT loads and shows active cue',captions.tracks===1&&captions.mode==='showing'&&captions.cues===5&&captions.active>0,{captions});
  }
  const full=page.getByRole('button',{name:'Enter fullscreen',exact:true});await full.click();await page.waitForFunction(()=>Boolean(document.fullscreenElement));add(`${kind}: browser enters actual fullscreen`,await page.evaluate(()=>document.fullscreenElement?.contains(document.querySelector('video'))===true));
  add(`${kind}: fullscreen action is labelled Exit fullscreen`,await page.getByRole('button',{name:'Exit fullscreen',exact:true}).count()===1);
  if(kind==='library'){
   await page.getByRole('button',{name:'Play film',exact:true}).focus();await page.keyboard.press('Shift+Tab');add('library: reverse Tab stays inside visible fullscreen controls',await page.evaluate(()=>Boolean(document.fullscreenElement?.contains(document.activeElement))));
  }
  const exit=page.getByRole('button',{name:/^(Enter|Exit) fullscreen$/});await exit.click();await page.waitForFunction(()=>!document.fullscreenElement);add(`${kind}: control exits fullscreen and restores Enter label`,await page.getByRole('button',{name:'Enter fullscreen',exact:true}).count()===1);
 }
}catch(e){add('Runner',false,{error:e.message});}finally{await browser?.close();await server.close();const report={observedAt:new Date().toISOString(),provenance:'Isolated Chromium; real public players, MP4 and WebVTT; actual Fullscreen API; fixture catalogue; no provider requests',results,errors};await writeFile(process.argv[2]||'/tmp/tngo-public-controls.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(results.some(r=>!r.passed)||errors.length)process.exitCode=1;}
