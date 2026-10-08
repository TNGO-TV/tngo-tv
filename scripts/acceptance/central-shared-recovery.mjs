import {resolve} from 'node:path';
import {build} from 'esbuild';
import {runPublicFramework} from './support/public-framework.mjs';
const output=await build({entryPoints:['worker/page-recovery.ts'],bundle:true,format:'esm',platform:'node',write:false});
const {withPageRecovery}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].text).toString('base64'));
await runPublicFramework('CENTRAL-shared-recovery',async({contextFor,check})=>{
 for(const fault of ['root','parent']){
  const {context,page}=await contextFor(390);await context.setExtraHTTPHeaders({'x-public-fault':fault});
  await page.route('**/manufacturers',async route=>{
   const original=await route.fetch();
   const r=await withPageRecovery(new Request(route.request().url(),{headers:{accept:'text/html'}}),async()=>new Response(await original.body(),{status:original.status(),headers:original.headers()}));
   await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()});
  });
  await page.goto('http://127.0.0.1:5193/manufacturers');
  check(`${fault}: safe recovery and no private marker`,await page.getByRole('heading',{name:'This page could not load.'}).isVisible()&&!(await page.content()).includes('ISOLATED_PUBLIC_'));
  await page.getByRole('link',{name:'Try again',exact:true}).focus();
  check(`${fault}: keyboard recovery reachable`,await page.getByRole('link',{name:'Try again',exact:true}).evaluate(e=>e===document.activeElement));
  await context.setExtraHTTPHeaders({});await page.unroute('**/manufacturers');await page.keyboard.press('Enter');await page.waitForLoadState('networkidle');
  check(`${fault}: retry recovers after fault removal`,await page.locator('.siteHeader').count()===1&&await page.getByRole('heading',{name:'This page could not load.'}).count()===0);
  await context.close();
 }
},{transform(source,id,root){
 if(id===resolve(root,'app/layout.tsx'))return "import {headers as finishingHeaders} from 'next/headers';\n"+source.replace('export default function RootLayout','export default async function RootLayout').replace('const config =',"if ((await finishingHeaders()).get('x-public-fault') === 'root') throw Error('ISOLATED_PUBLIC_ROOT');\n  const config =");
 if(id===resolve(root,'app/manufacturers/layout.tsx'))return "import {headers as finishingHeaders} from 'next/headers';\n"+source.replace('const channels =',"if ((await finishingHeaders()).get('x-public-fault') === 'parent') throw Error('ISOLATED_PUBLIC_PARENT');\n  const channels =");
}});
