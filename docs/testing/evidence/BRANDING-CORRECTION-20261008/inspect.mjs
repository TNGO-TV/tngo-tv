import {readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {chromium} from '/srv/ammosync/workspaces/tngo-next15-integration-20261008/.sites-runtime/browser-tools/node_modules/playwright/index.mjs';
const root=new URL('./',import.meta.url);
const mapping={'/':'preview.html','/icon.png':'TNGO ICON.png','/white.png':'TNGO WHITE.png','/charcoal.png':'TNGO Charcoal.png','/favicon.svg':'favicon.svg'};
const server=createServer(async(req,res)=>{const name=mapping[req.url];if(!name){res.writeHead(404).end();return;}res.setHeader('Content-Type',name.endsWith('.svg')?'image/svg+xml':name.endsWith('.png')?'image/png':'text/html');res.end(await readFile(new URL(name,root)));});
server.listen(0,'127.0.0.1');await once(server,'listening');
const browser=await chromium.launch({headless:true,executablePath:'/home/ammosync/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
try {
 const page=await browser.newPage({viewport:{width:1000,height:1450},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'networkidle'});
 const pixels=await page.evaluate(async()=>{
  const checks=[];
  for(const path of ['/icon.png','/white.png','/charcoal.png']){
   const image=new Image();image.src=path;await image.decode();
   const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
   const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
   const rgba=ctx.getImageData(0,0,image.width,image.height).data,counts={},alpha={transparent:0,partial:0,opaque:0};
   for(let i=0;i<rgba.length;i+=4){
    const a=rgba[i+3];alpha[a===0?'transparent':a===255?'opaque':'partial']++;
    if(a===255){const hex='#'+[rgba[i],rgba[i+1],rgba[i+2]].map(v=>v.toString(16).padStart(2,'0')).join('');counts[hex]=(counts[hex]??0)+1;}
   }
   checks.push({path,width:image.width,height:image.height,alpha,dominantOpaqueColours:Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,6)});
  }
  return checks;
 });
 await page.screenshot({path:new URL('artwork-proof.png',root).pathname,fullPage:true});
 await writeFile(new URL('pixel-proof.json',root),JSON.stringify({executor:'VPS headless Chromium',pixels,pageErrors:errors,transforms:'None; raw PNGs rendered preserving aspect ratio; favicon embeds exact source PNG with transparent square padding'},null,2)+'\n');
 console.log(JSON.stringify({pixels,pageErrors:errors}));
} finally {await browser.close();server.close();}
