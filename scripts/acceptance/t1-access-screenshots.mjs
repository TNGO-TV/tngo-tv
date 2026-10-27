import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
// Local browser only. No Clerk bypass, production origin or database credentials.
const origin=process.env.TNGO_T1_PREVIEW_ORIGIN??'http://127.0.0.1:3411';
if(!/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin))throw Error('Local preview required');
const executable=process.env.TNGO_CHROMIUM_PATH;if(!executable)throw Error('Set TNGO_CHROMIUM_PATH');
const browser=spawn(executable,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-port=3412',`--user-data-dir=${resolve('.sites-runtime/t1-cdp-profile')}`,'about:blank'],{stdio:'ignore'});
let socket;try{
 let targets;for(let i=0;i<100;i++){try{targets=await(await fetch('http://127.0.0.1:3412/json/list')).json();if(targets.length)break;}catch{}await new Promise(r=>setTimeout(r,200));}if(!targets?.length)throw Error('Browser unavailable');
 socket=new WebSocket(targets[0].webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 let sequence=0;const pending=new Map();socket.addEventListener('message',event=>{const message=JSON.parse(event.data);const callback=pending.get(message.id);if(callback){pending.delete(message.id);if(message.error)callback.reject(Error(message.error.message));else callback.resolve(message.result);}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
 await call('Page.enable');await call('Runtime.enable');
 for(const width of [390,1440,1920]){
  const height=width===390?844:1080;
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width===390});
  await call('Page.navigate',{url:origin+'/request-access'});
  let ready=false;for(let i=0;i<180;i++){const result=await call('Runtime.evaluate',{expression:"document.querySelector('.betaPage h1')?.textContent==='Request access'"});if(result.result?.value){ready=true;break;}await new Promise(resolve=>setTimeout(resolve,500));}if(!ready)throw Error('Request access did not render');
  await call('Runtime.evaluate',{expression:"(async()=>{for(let i=0;i<100;i++){const button=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('I am 18 or older'));if(!button)break;if(!button.disabled){button.click();break;}await new Promise(r=>setTimeout(r,100));}await document.fonts.ready;await new Promise(r=>setTimeout(r,1000));})()",awaitPromise:true});
  const geometry=await call('Runtime.evaluate',{expression:"JSON.stringify({title:document.querySelector('.betaPage h1')?.textContent,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,ageGateVisible:!!document.querySelector('dialog.age')})",returnByValue:true});
  const output=resolve('docs/testing/evidence/T1-A/screenshots');await mkdir(output,{recursive:true});const png=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(resolve(output,`request-access-${width}.png`),Buffer.from(png.data,'base64'));console.log(geometry.result.value);
 }
}finally{socket?.close();browser.kill('SIGTERM');}
