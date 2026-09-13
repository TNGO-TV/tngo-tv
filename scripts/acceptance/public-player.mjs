// Isolated real-component check. Fixture catalogue; genuine repository MP4; no providers.
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE || 'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const harness=resolve(root,'.sites-runtime/public-player');
await mkdir(harness,{recursive:true});
await writeFile(resolve(harness,'index.html'),'<div id="root"></div><script type="module" src="/main.tsx"></script>');
await writeFile(resolve(harness,'main.tsx'),`import React from 'react';import {createRoot} from 'react-dom/client';import {OfficialMediaLibrary} from '../../app/manufacturers/official-media-library';import '../../app/manufacturers/official-media-library.css';createRoot(document.getElementById('root')!).render(<OfficialMediaLibrary slug="hardy-rifles" brandName="Hardy Rifles" disclosure="Isolated fixture; not published"/>);`);
const server=await createServer({configFile:false,root:harness,publicDir:resolve(root,'public'),plugins:[react()],server:{host:'127.0.0.1',port:5197,strictPort:true,fs:{allow:[root]}}});
let browser;const results=[];const errors=[];
try{
 await server.listen();
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
 const item={id:'fixture-carbon',title:'Carbon_Hunter.mp4',description:'Genuine repository clip in an isolated catalogue fixture',mediaKind:'video',orientation:'landscape',collection:'Meet the line up',channelSection:'Meet the line up',localPreviewPath:null,cardArtworkPath:'/hardy/carbon-hunter-poster.jpg',artworkDisclosure:'Repository artwork',playbackStatus:'ready',playbackKind:'static_mp4',playbackEndpoint:null,previewPlaybackPath:'/hardy/carbon-hunter.mp4'};
 let requests=0;
 await page.route('**/api/v1/channels/hardy-rifles/official-media',route=>{requests++;return route.fulfill(requests===1?{status:503,body:'Unavailable'}:{json:{channel:{name:'Hardy Rifles',disclosure:'Fixture'},counts:{videos:2,playableVideos:1,pendingVideos:1,images:0},items:[item,{...item,id:'fixture-pending',title:'Pending fixture',channelSection:'Class Hardy',playbackStatus:'preparing',playbackKind:null,previewPlaybackPath:null}]}});});
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.fallback():route.abort());
 await page.goto('http://127.0.0.1:5197');
 await page.getByRole('button',{name:'Retry library'}).click();
 const play=page.getByRole('button',{name:'Play Carbon Hunter in the TNGO player'});
 await play.waitFor();results.push({check:'Library failure and retry',passed:requests===2});
 await page.getByRole('searchbox').fill('  carbon hunter  ');
 results.push({check:'Search matches displayed title with surrounding whitespace',passed:await play.count()===1});
 await page.getByRole('searchbox').fill('no-matching-film');await page.getByRole('button',{name:'Clear filters'}).click();await play.waitFor();results.push({check:'No-match recovery clears filters',passed:true});
 await page.getByRole('combobox').selectOption('Class Hardy');results.push({check:'Section filter retains pending label and no play action',passed:await play.count()===0 && await page.getByText('Coming soon',{exact:true}).count()>0});
 await page.getByRole('combobox').selectOption('');await play.click();
 const close=page.getByRole('button',{name:'Close TNGO player'});const back=page.getByRole('button',{name:'Back to films'});
 await close.focus();await page.keyboard.press('Shift+Tab');results.push({check:'Reverse Tab wraps inside modal',passed:await back.evaluate(e=>e===document.activeElement)});
 await page.keyboard.press('Tab');results.push({check:'Tab wraps to close',passed:await close.evaluate(e=>e===document.activeElement)});
 const pause=page.getByRole('button',{name:'Pause film'});await pause.waitFor({timeout:20000});
 await pause.click();await page.getByRole('button',{name:'Play film',exact:true}).click();await pause.waitFor();results.push({check:'Real local MP4 play pause resume',passed:true});
 await pause.focus();await page.locator('video').evaluate(v=>v.dispatchEvent(new Event('error')));await page.getByRole('button',{name:'Retry film'}).waitFor();await page.keyboard.press('Tab');
 results.push({check:'Playback failure retains keyboard inside modal',passed:await page.getByRole('dialog').evaluate(e=>e.contains(document.activeElement))});
 await page.getByRole('button',{name:'Retry film'}).click();await pause.waitFor({timeout:20000});results.push({check:'Playback retry recovers genuine MP4',passed:true});
 await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});results.push({check:'Escape closes and returns to original film',passed:await play.evaluate(e=>e===document.activeElement)});
 await page.goto('http://127.0.0.1:5197/#%');await page.reload();await page.waitForTimeout(1000);results.push({check:'Malformed deep-link fragment does not crash library',passed:await play.count()===1 && errors.length===0});
}catch(e){results.push({check:'Runner',passed:false,error:e.message});}finally{
 await browser?.close();await server.close();
 const report={observedAt:new Date().toISOString(),provenance:'Isolated Chromium; actual React component and repository MP4; fixture catalogue; synthetic media error; no provider/database calls',results,errors};
 await writeFile(process.argv[2]||'/tmp/tngo-public-player.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(results.some(r=>!r.passed)||errors.length)process.exitCode=1;
}
