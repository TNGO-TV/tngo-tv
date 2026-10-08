import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
const {chromium}=await import("/srv/ammosync/workspaces/tngo-next15-integration-20261008/.sites-runtime/browser-tools/node_modules/playwright/index.mjs");
const out=resolve("docs/testing/evidence/BRANDING-CORRECTION-20261008/live-browser");await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:"/home/ammosync/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell",args:["--no-sandbox","--disable-dev-shm-usage"]});
const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[],results=[];page.on("pageerror",e=>errors.push(e.message));
await page.route("**/*",route=>["GET","HEAD"].includes(route.request().method())?route.continue():route.abort());
try{
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const path of ["/","/academy"]){
   const resp=await page.goto("https://tngo.tv"+path,{waitUntil:"networkidle",timeout:30000});
   const gate=page.getByRole("button",{name:/I am 18 or older/});
   if(await gate.count()&&await gate.isVisible()){
    await page.screenshot({path:resolve(out,"age-gate-"+width+".png"),fullPage:false});
    await gate.click();await gate.waitFor({state:"hidden"});
   }
   await page.evaluate(()=>document.fonts.ready);
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('img[src*="tngo-white"],img[src*="tngo-logo"]')).filter(x=>x.getBoundingClientRect().width>0).every(x=>x.complete&&x.naturalWidth===1264&&x.naturalHeight===494));
   const logos=await page.locator('img[src*="tngo-white"],img[src*="tngo-logo"]').evaluateAll(items=>items.filter(x=>x.getBoundingClientRect().width>0).map(x=>({src:x.getAttribute("src"),naturalWidth:x.naturalWidth,naturalHeight:x.naturalHeight,width:x.getBoundingClientRect().width,height:x.getBoundingClientRect().height,objectFit:getComputedStyle(x).objectFit})));
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
   const favicon=await page.locator('link[rel="icon"]').getAttribute("href");
   const passed=resp.status()===200&&!overflow&&logos.length>0&&logos.every(x=>x.naturalWidth===1264&&x.naturalHeight===494&&(x.objectFit==="contain"||Math.abs(x.width/x.height-1264/494)<.03))&&favicon.includes("20261008");
   results.push({path,width,status:resp.status(),overflow,favicon,logos,passed});
   await page.screenshot({path:resolve(out,(path==="/"?"homepage":"academy")+"-"+width+".png"),fullPage:false});
  }
 }
}finally{
 await browser.close();const report={scope:"Live anonymous read-only browser verification; owner previously confirmed18+; no form submission/sign-in/permission/provider change",results,pageErrors:errors};
 await writeFile(resolve(out,"results.json"),JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report,null,2));
 if(results.length!==4||results.some(x=>!x.passed)||errors.length)process.exitCode=1;
}
