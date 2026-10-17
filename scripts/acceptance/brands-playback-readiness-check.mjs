// Isolated timing/error fixtures. This is NOT real Mux playback acceptance.
import assert from 'node:assert/strict';
import{readFile}from'node:fs/promises';
import{chromium}from'playwright';
const source=await readFile(new URL('./brands-placeholder-check.mjs',import.meta.url),'utf8');
const helper=source.split('// BEGIN PLAYBACK_READINESS_HELPER\n')[1]?.split('// END PLAYBACK_READINESS_HELPER')[0];
if(!helper)throw Error('Readiness helper not found');
const waitForPlaybackMetadata=new Function(helper+';return waitForPlaybackMetadata;')();
const browser=await chromium.launch();const results=[];
try{
 const p=await browser.newPage();
 await p.setContent('<video controls></video>');const empty=p.locator('video');
 const early=await empty.evaluate(async node=>{const start={readyState:node.readyState,networkState:node.networkState,hasCurrentSrc:Boolean(node.currentSrc),hasSrc:Boolean(node.getAttribute('src'))};return await Promise.race([node.play().then(()=>({...start,result:'resolved'}),error=>({...start,result:error.name,errorCode:node.error?.code??null})),new Promise(resolve=>setTimeout(()=>resolve({...start,result:'pending-without-source'}),500))]);});
 assert(['NotSupportedError','pending-without-source'].includes(early.result));assert.equal(early.readyState,0);assert.equal(early.hasSrc,false);results.push({case:'old immediate play on mounted source-less video',...early});
 await p.setContent('<div class="brandPlaybackSurface"><video controls></video><p role="alert" style="display:none">Hidden static-video error fixture</p><p role="alert" style="visibility:hidden">Invisible error fixture</p></div>');
 await p.evaluate(()=>{setTimeout(()=>{const canvas=document.createElement('canvas');canvas.width=64;canvas.height=36;const ctx=canvas.getContext('2d');setInterval(()=>{ctx.fillStyle='black';ctx.fillRect(0,0,64,36);},40);document.querySelector('video').srcObject=canvas.captureStream(25);},350);});
 const start=Date.now();const video=p.locator('video');await waitForPlaybackMetadata(video);assert(Date.now()-start>=250);await video.evaluate(node=>node.play());await p.waitForFunction(()=>document.querySelector('video').currentTime>.3);results.push({case:'hidden alert ignored; delayed source waits for metadata, then advances',elapsedMs:Date.now()-start,fixture:'canvas capture stream; no encoded/provider playback claim'});
 await p.setContent('<video controls src="data:video/mp4;base64,AAAA"></video>');await assert.rejects(()=>waitForPlaybackMetadata(p.locator('video')),/Media error before metadata: 4/);results.push({case:'unsupported source remains FAIL',errorCode:4});
 await p.setContent('<div class="brandPlaybackSurface"><video controls></video><div role="alert">Isolated fatal stream fixture</div></div>');await assert.rejects(()=>waitForPlaybackMetadata(p.locator('video')),/source\/stream error/);results.push({case:'fatal player alert remains FAIL'});
 await p.setContent('<div class="brandPlaybackSurface" data-playback-error="true"><video controls></video><p role="alert" style="display:none">Static failed fixture</p></div>');await assert.rejects(()=>waitForPlaybackMetadata(p.locator('video')),/Static player reported a playback error/);results.push({case:'data-playback-error remains FAIL'});
 await p.setContent('<video controls></video>');await p.evaluate(()=>{const original=window.setTimeout;window.setTimeout=(fn,ms,...args)=>original(fn,ms===45000?150:ms,...args);});await assert.rejects(()=>waitForPlaybackMetadata(p.locator('video')),/Timed out awaiting attached source and metadata/);results.push({case:'missing source remains bounded FAIL',testOnlyTimeoutMs:150,productionTimeoutMs:45000});
 console.log(JSON.stringify({browser:browser.version(),results,status:'PASS',scope:'Readiness/error fixtures only, not public video or codec acceptance'}));
}finally{await browser.close();}
