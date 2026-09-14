import {resolve} from 'node:path';
import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('FINISH-PUBLIC-recovery',async({contextFor,check,origin})=>{
 const {context}=await contextFor(390);
 for(const fault of ['root','parent']){
  const response=await context.request.get(origin+'/manufacturers',{headers:{'x-public-fault':fault}});const html=await response.text();
  check(`${fault}: isolated layout exception recorded`,response.status()>=500,{status:response.status(),ownedRecovery:html.includes('Try loading brands again'),hasHomeLink:/href=["']\/["']/.test(html),exposesLocalMarker:html.includes('ISOLATED_PUBLIC_'+fault.toUpperCase()),scope:'Local dev fault only; diagnostic exposure does not establish production exposure.'});
 }
 await context.close();
},{transform(source,id,root){
 if(id===resolve(root,'app/layout.tsx'))return "import {headers as finishingHeaders} from 'next/headers';\n"+source.replace('export default function RootLayout','export default async function RootLayout').replace('const config =',"if ((await finishingHeaders()).get('x-public-fault') === 'root') throw Error('ISOLATED_PUBLIC_ROOT');\n  const config =");
 if(id===resolve(root,'app/manufacturers/layout.tsx'))return "import {headers as finishingHeaders} from 'next/headers';\n"+source.replace('const channels =',"if ((await finishingHeaders()).get('x-public-fault') === 'parent') throw Error('ISOLATED_PUBLIC_PARENT');\n  const channels =");
}});
