import {resolve} from 'node:path';
import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('CP6-U-PUBLIC',async({contextFor,check,origin})=>{
 const {context,page,visit}=await contextFor(1440);
 const destinations=[
  ['/','/','TNGO TV — Independent Firearms Media'],
  ['/watch','/watch','Watch Films | TNGO TV'],
  ['/watch?channel=hardy-rifles&utm_source=fixture','/watch','Watch Films | TNGO TV'],
  ['/creators','/creators','Creators & Studio | TNGO TV'],
  ['/shooting-sports','/shooting-sports','Shooting Sports | TNGO TV'],
  ['/manufacturers','/manufacturers','The Brands Channel | TNGO TV'],
  ['/manufacturers/archon-firearms','/manufacturers/archon-firearms','Archon Firearms Official Channel | TNGO TV'],
  ['/manufacturers/hardy-rifles','/manufacturers/hardy-rifles','Hardy Rifles Official Channel | TNGO TV'],
 ];
 for(const [path,canonical,title] of destinations){
  const response=await visit(path);
  const head=await page.evaluate(html=>{const doc=new DOMParser().parseFromString(html,'text/html');return {canonicals:[...doc.querySelectorAll('link[rel="canonical"]')].map(x=>x.getAttribute('href')),title:doc.querySelector('title')?.textContent,description:doc.querySelector('meta[name="description"]')?.getAttribute('content'),robots:doc.querySelector('meta[name="robots"]')?.getAttribute('content')};},await response.text());
  check(`${path}: server HTML emits one intended canonical`,response.status()===200&&head.canonicals.length===1&&head.canonicals[0]==='https://tngotv.com'+canonical,{status:response.status(),canonical:head.canonicals});
  check(`${path}: server title/description and review noindex survive routing`,head.title===title&&Boolean(head.description)&&head.robots?.includes('noindex')&&head.robots?.includes('nofollow'),{title:head.title,robots:head.robots,workerRobotsHeader:response.headers()['x-robots-tag']||null});
 }
 const sitemap=await context.request.get(origin+'/sitemap.xml');const xml=await sitemap.text();
 const urls=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(x=>x[1]);
 check('Sitemap HTTP returns XML with unique canonical destinations',sitemap.status()===200&&sitemap.headers()['content-type'].includes('xml')&&urls.length>0&&urls.length===new Set(urls).size&&urls.every(url=>new URL(url).origin==='https://tngotv.com'),{status:sitemap.status(),urlCount:urls.length});
 check('Sitemap includes supplied public fixture and excludes private workflows',urls.includes('https://tngotv.com/academy/courses/cp6-public-fixture')&&urls.includes('https://tngotv.com/manufacturers/archon-firearms')&&!urls.some(url=>/studio|account|checkout|\/learn\/|\/library|preview|upcoming|activate|\/tv$/.test(url)));
 const robots=await context.request.get(origin+'/robots.txt');const text=await robots.text();
 check('Robots HTTP response retains canonical sitemap and private workflow exclusions',robots.status()===200&&robots.headers()['content-type'].includes('text/plain')&&text.includes('Sitemap: https://tngotv.com/sitemap.xml')&&['/api/','/studio','/account','/academy/learn/','/academy/checkout/'].every(path=>text.includes(`Disallow: ${path}`)),{status:robots.status()});
 await context.setExtraHTTPHeaders({'x-tngo-catalog':'failure'});const outage=await context.request.get(origin+'/sitemap.xml');
 check('Sitemap eligibility outage is an HTTP failure, not fabricated discovery XML',outage.status()>=500&&!(await outage.text()).includes('<urlset'),{status:outage.status()});
 await context.close();
},{transform(source,id,root){
 if(id===resolve(root,'lib/server/academy-public.ts')){
  // Only substitute the sitemap's read-only course-list dependency; leave the rest intact.
  const pattern=/export async function listPublishedAcademyCourseSlugs\(\) \{[\s\S]*?\n\}/;
  if(!pattern.test(source))throw Error('Course-list fixture target changed');
  return source.replace(pattern,"export async function listPublishedAcademyCourseSlugs(){return [{slug:'cp6-public-fixture'}];}");
 }
}});
