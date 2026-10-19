import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const {chromium}=await import(pathToFileURL(resolve(process.env.TNGO_PLAYWRIGHT_MODULE)).href);
const origin=process.env.TNGO_ACCEPTANCE_ORIGIN || 'http://127.0.0.1:5173';
const output=resolve(process.env.TNGO_ACCEPTANCE_OUTPUT || '/tmp/tngo-product-evidence');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const results=[];
try{
for(const width of [360,390,430,768,1440]){
 const p=await browser.newPage({viewport:{width,height:844}});await p.addInitScript(()=>sessionStorage.setItem('tngo-age-confirmed','yes'));await p.goto(origin+'/');await p.waitForTimeout(1500);
 if(width<901){await p.getByRole('button',{name:'Menu',exact:true}).click();await p.getByRole('link',{name:'Watch',exact:true}).click()}else await p.getByRole('link',{name:'Watch',exact:true}).click();await p.waitForURL('**/watch');await p.waitForTimeout(600);
 const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false,`overflow ${width}`);
 await p.screenshot({path:`${output}/after-watch-${width}.png`});results.push({width,watchNavigation:true,noHorizontalOverflow:!overflow});await p.close();
}
const p=await browser.newPage({viewport:{width:390,height:844}});await p.addInitScript(()=>sessionStorage.setItem('tngo-age-confirmed','yes'));await p.goto(origin+'/watch');await p.waitForTimeout(1000);
await p.evaluate(()=>{window.originalPlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=async function(){HTMLMediaElement.prototype.play=window.originalPlay;throw new DOMException('transient test rejection','NotAllowedError')}});
await p.getByRole('button',{name:'Play Carbon Hunter',exact:true}).click();await p.getByRole('button',{name:'Retry Carbon Hunter',exact:true}).waitFor();assert.equal(await p.locator('.homePlayerPosterCopy p').isVisible(),true);await p.getByRole('button',{name:'Retry Carbon Hunter',exact:true}).click();await p.getByRole('button',{name:'Pause video',exact:true}).waitFor({timeout:20000});await p.getByRole('button',{name:'Mute video',exact:true}).click();await p.getByRole('button',{name:'Unmute video',exact:true}).click();await p.getByRole('button',{name:'Pause video',exact:true}).click();await p.getByRole('button',{name:'Enter fullscreen',exact:true}).click();await p.waitForTimeout(300);const full=await p.evaluate(()=>!!document.fullscreenElement);if(full)await p.evaluate(()=>document.exitFullscreen());results.push({retryAfterInjectedPlayFailure:true,realMP4PlayPause:true,mute:true,fullscreen:full});
await p.goto(origin+'/manufacturers');await p.getByLabel('Search brands').fill('zz-no-match');await p.getByRole('button',{name:'Clear search'}).click();results.push({brandSearchRecovery:true});
await p.goto(origin+'/watch?channel=missing');await p.locator('.frameStatus').getByRole('link',{name:'All films',exact:true}).click();results.push({unavailableChannelRecovery:true});
await p.goto(origin+'/academy');await p.screenshot({path:`${output}/academy.png`}); assert.match(await p.locator('body').innerText(),/Firearms 101/);results.push({academyLoaded:true});await p.close();console.log(JSON.stringify(results,null,2));
}finally{console.log(JSON.stringify(results,null,2));await browser.close()}
