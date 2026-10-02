import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

// Actual page/component source; isolated service and shared-shell substitutions.
async function load(file,deps={}) {
 const source=await readFile(new URL(`../${file}`,import.meta.url),'utf8');
 const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
 const body=ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getFullText(ast)).join('\n');
 const key='__public_page_'+crypto.randomUUID().replaceAll('-','');globalThis[key]={React,...deps};
 const js=ts.transpileModule(`const {${Object.keys(globalThis[key]).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`,{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.React}}).outputText;
 try{return await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);}finally{delete globalThis[key];}
}
const hooks={useEffect:React.useEffect,useState:React.useState,useRef:React.useRef,useCallback:React.useCallback,useMemo:React.useMemo};
const {HomeMediaPlayer}=await load('app/home-media-player.tsx',hooks);
const {groupBrandFilms}=await load('lib/domain/brand-film-groups.ts');
const videoLibrary=await load('lib/domain/brand-video-library.ts');
const {ShortFormRail}=await load('app/manufacturers/short-form-rail.tsx');
const {OfficialMediaLibrary}=await load('app/manufacturers/official-media-library.tsx',{...hooks,ShortFormRail,groupBrandFilms,...videoLibrary});
const domain=await load('lib/domain/homepage.ts');
const {HomeNews}=await load('app/home-news.tsx',{displayDate:domain.displayDate,HomePhotoCredit:()=>null});
const {HomeLiveEvents}=await load('app/home-live-events.tsx',{...hooks,displayDate:domain.displayDate,eventState:domain.eventState,HomePhotoCredit:()=>null});
const {HomepageView}=await load('app/homepage-view.tsx',{...hooks,HomeMediaPlayer,HomeNews,HomeLiveEvents,HomepagePartnerSlot:()=>null,SiteHeader:()=>null,TngoAgeGate:()=>null,useTngoAgeGate:()=>({accepted:true,accept(){}}),HomePhotoCredit:()=>null});
const channel={slug:'hardy-rifles',name:'Hardy Rifles',channelPath:'/manufacturers/hardy-rifles',officialChannelDisclosure:'Official fixture channel',hero:{image:'/hardy/carbon-hunter-hero.webp',position:'center'}};
async function watch(channels,query,failed=false){const {default:Page}=await load('app/watch/page.tsx',{Link:({children,...props})=>React.createElement('a',props,children),SiteHeader:()=>null,AgeGateBoundary:()=>null,HomeMediaPlayer,OfficialMediaLibrary,getVerifiedFoundingBrandChannels:async()=>{if(failed)throw Error('Isolated service failure');return channels;}});return renderToStaticMarkup(await Page({searchParams:Promise.resolve(query?{channel:query}:{})}));}

test('Watch selected channel renders its real library loading state and official destination',async()=>{
 const html=await watch([channel],'hardy-rifles');assert.match(html,/Loading the official channel/);assert.match(html,/href="\/manufacturers\/hardy-rifles"/);assert.match(html,/href="\/watch\?channel=hardy-rifles" aria-current="page"/);
});
test('Watch distinguishes catalogue outage from a confirmed unavailable channel and preserves retry selection',async()=>{
 const html=await watch([],'hardy-rifles',true);assert.match(html,/Channels could not load/);assert.doesNotMatch(html,/This channel is unavailable/);assert.match(html,/href="\/watch\?channel=hardy-rifles">Retry channels/);
});
test('Watch unknown channel has recovery but no fabricated library; empty featured catalogue retains explicit clip',async()=>{
 const missing=await watch([channel],'not-a-channel');assert.match(missing,/This channel is unavailable/);assert.match(missing,/Choose another film/);assert.doesNotMatch(missing,/Loading the official channel/);
 const empty=await watch([]);assert.match(empty,/Carbon Hunter/);assert.doesNotMatch(empty,/watchChannelCard|This channel is unavailable/);
 const outage=await watch([],undefined,true);assert.match(outage,/Channels could not load/);assert.match(outage,/Carbon Hunter/);
});
test('Homepage renders the supplied public edition and preserves the explicit outage fallback',async()=>{
 const published=structuredClone(domain.defaultHomepage);published.sections.find(s=>s.id==='hero').title='Isolated published heading';
 for(const failed of [false,true]){const {default:Home}=await load('app/page.tsx',{defaultHomepage:domain.defaultHomepage,publicHomepage:async()=>{if(failed)throw Error('Unavailable');return published;},HomepageView});const html=renderToStaticMarkup(await Home());assert.equal(html.includes('Isolated published heading'),!failed);assert.match(html,/Carbon Hunter/);}
});
test('Homepage empty news/events and unavailable featured media have honest rendered states',()=>{
 const content=structuredClone(domain.defaultHomepage);content.sections.find(s=>s.id==='news').items=[];content.sections.find(s=>s.id==='events').items=[];content.sections.find(s=>s.id==='watch').video='';
 const html=renderToStaticMarkup(React.createElement(HomepageView,{content}));assert.match(html,/Stories will appear here when selected for publication/);assert.match(html,/Confirmed dates and viewing details will appear here when announced/);assert.match(html,/data-player-state="pending"/);assert.match(html,/disabled="" aria-label="Carbon Hunter: Trailers coming soon"/);
});
test('Homepage hero omits section links when their target is disabled and preserves enabled destinations',()=>{
 for(const disabled of ['watch','explore']){const content=structuredClone(domain.defaultHomepage);content.sections.find(s=>s.id===disabled).enabled=false;const html=renderToStaticMarkup(React.createElement(HomepageView,{content}));assert.ok(!html.includes(`id="${disabled}"`));assert.ok(!html.includes(`href="#${disabled}"`));assert.ok(html.includes(`href="#${disabled==='watch'?'explore':'watch'}"`));if(disabled==='watch')assert.match(html,/heroActions"><a class="ghost" href="#explore">Explore/);}
});

const Link = ({children,...props}) => React.createElement('a',props,children);
const {DiscoveryFilter} = await load('app/discovery-filter.tsx',hooks);
const {launchManufacturerChannels,launchManufacturerById} = await load('lib/domain/manufacturer-channels.ts');
async function directory(channels,failed=false) {
 const {default:Page}=await load('app/manufacturers/page.tsx',{Link,DiscoveryFilter,getVerifiedFoundingBrandChannels:async()=>{if(failed)throw Error('Isolated outage');return channels;}});
 return renderToStaticMarkup(await Page());
}
test('Brand directory outage offers retry without suggesting an unsuccessful search',async()=>{
 const html=await directory([],true);
 assert.match(html,/Brand channels could not load/);
 assert.match(html,/href="\/manufacturers">Retry directory/);
 assert.doesNotMatch(html,/No matches|Clear search|No published brand channels|type="search"/);
});
test('Brand directory empty catalogue offers Watch without unusable search controls',async()=>{
 const html=await directory([]);
 assert.match(html,/No published brand channels are available/);
 assert.match(html,/href="\/watch">Return to Watch/);
 assert.doesNotMatch(html,/No matches|Clear search|Retry directory|type="search"/);
});
test('Brand directory populated catalogue retains searchable official destinations and disclosures',async()=>{
 const html=await directory(launchManufacturerChannels);
 assert.match(html,/type="search"/);
 for(const brand of launchManufacturerChannels){assert.ok(html.includes(`href="${brand.channelPath}"`));assert.ok(html.includes(brand.officialChannelDisclosure));}
 assert.doesNotMatch(html,/No matches|Retry directory|No published brand channels/);
});
test('Brand channel page and metadata resolve eligible channels and preserve anchored navigation',async()=>{
 const brand=launchManufacturerChannels.find(c=>c.slug==='archon-firearms');
 const {default:Page,generateMetadata}=await load('app/manufacturers/[slug]/page.tsx',{launchManufacturerById,getVerifiedFoundingBrandChannels:async()=>[brand],notFound:()=>{throw Error('NOT_FOUND');},OfficialMediaLibrary,BrandSocialLinks:()=>null,BrandContactForm:()=>null});
 const args={params:Promise.resolve({slug:brand.slug})};
 const html=renderToStaticMarkup(await Page(args));
 assert.ok(html.includes(brand.officialChannelDisclosure));
 assert.match(html,/Loading the official channel/);
 for(const id of ['official-films','contact-the-brand']){assert.ok(html.includes(`href="#${id}"`));assert.ok(html.includes(`id="${id}"`));}
 assert.equal((await generateMetadata(args)).alternates.canonical,brand.channelPath);
 await assert.rejects(Page({params:Promise.resolve({slug:'unknown'})}),/NOT_FOUND/);
 assert.deepEqual(await generateMetadata({params:Promise.resolve({slug:'unknown'})}),{});
});
test('Brand lookup outage propagates to the error boundary instead of becoming a false not-found',async()=>{
 const failure=Error('Isolated catalogue outage');
 const {default:Page,generateMetadata}=await load('app/manufacturers/[slug]/page.tsx',{launchManufacturerById,getVerifiedFoundingBrandChannels:async()=>{throw failure;},notFound:()=>{throw Error('NOT_FOUND');}});
 const args={params:Promise.resolve({slug:'archon-firearms'})};
 await assert.rejects(Page(args),e=>e===failure);
 await assert.rejects(generateMetadata(args),e=>e===failure);
});
test('Brand switcher marks only the current destination and retains directory recovery with no channels',async()=>{
 for(const pathname of ['/manufacturers',...launchManufacturerChannels.map(c=>c.channelPath)]){
  const {BrandChannelSwitcher}=await load('app/manufacturers/brand-channel-switcher.tsx',{Link,usePathname:()=>pathname});
  const html=renderToStaticMarkup(React.createElement(BrandChannelSwitcher,{channels:launchManufacturerChannels}));
  if(pathname==='/manufacturers') assert.ok(html.includes('href="/manufacturers" aria-current="page"'));
  else assert.ok(html.includes(`value="${pathname}" selected=""`));
  assert.equal((html.match(/<select/g)||[]).length,1);
  const empty=renderToStaticMarkup(React.createElement(BrandChannelSwitcher,{channels:[]}));
  assert.match(empty,/href="\/manufacturers"/);
 }
});

async function creators(channels,failed=false) {
 const {default:Page}=await load('app/creators/page.tsx',{SiteHeader:()=>null,AgeGateBoundary:()=>null,getVerifiedFoundingBrandChannels:async()=>{if(failed)throw Error('Isolated catalogue outage');return channels;}});
 return renderToStaticMarkup(await Page());
}
async function checkLocalDestinations(html) {
 const {access}=await import('node:fs/promises');
 for(const [,href] of html.matchAll(/<a\b[^>]*href="([^"]+)"/g)) {
  if(href.startsWith('#')){assert.ok(html.includes(`id="${href.slice(1)}"`),`Missing anchor ${href}`);continue;}
  if(!href.startsWith('/')||href.startsWith('//'))continue;
  const pathname=href.split(/[?#]/)[0];
  try{await access(new URL(`../app${pathname==='/'?'':pathname}/page.tsx`,import.meta.url));}
  catch(error){if(launchManufacturerChannels.some(c=>c.channelPath===pathname)){await access(new URL('../app/manufacturers/[slug]/page.tsx',import.meta.url));}else if(pathname==='/academy/upcoming/get-prs-ready'){await access(new URL('../app/academy/upcoming/[slug]/page.tsx',import.meta.url));}else throw error;}
 }
}
test('Creators featured film reaches dedicated Watch even when the homepage Watch section is disabled',async()=>{
 const content=structuredClone(domain.defaultHomepage);content.sections.find(s=>s.id==='watch').enabled=false;
 const home=renderToStaticMarkup(React.createElement(HomepageView,{content}));assert.doesNotMatch(home,/id="watch"/);
 const html=await creators([]);assert.match(html,/class="creatorFilmArtwork" href="\/watch"/);
 const destination=await watch([]);assert.match(destination,/Carbon Hunter/);assert.match(destination,/carbon-hunter\.mp4/);
});
test('Creators preserves studio and anchored journeys while gating examples on catalogue eligibility',async()=>{
 for(const [channels,failed] of [[launchManufacturerChannels,false],[[],false],[[],true]]){
  const html=await creators(channels,failed);await checkLocalDestinations(html);
  for(const slug of ['pof-usa','archon-firearms'])assert.equal(html.includes(`href="/manufacturers/${slug}"`),channels.some(c=>c.slug===slug));
  assert.match(html,/href="\/channel-studio"/);assert.match(html,/href="\/course-studio"/);
  assert.match(html,/Drafts stay private until approved for release/);assert.match(html,/Live payments are not open yet/);
 }
});
test('Shooting Sports keeps valid local destinations and accurately labels planned programming',async()=>{
 const {default:Page}=await load('app/shooting-sports/page.tsx',{SiteHeader:()=>null,AgeGateBoundary:()=>null});
 const html=renderToStaticMarkup(Page());await checkLocalDestinations(html);
 assert.match(html,/CHANNEL IN DEVELOPMENT/);assert.match(html,/no broadcasts or event dates announced yet/);
 assert.match(html,/Channel trailer coming soon/);assert.match(html,/Historical image; no TNGO coverage or affiliation implied/);
 assert.doesNotMatch(html,/<video|<iframe/);
});

for(const [file,path,title] of [
 ['app/page.tsx','/','TNGO TV — Independent Firearms Media'],
 ['app/watch/page.tsx','/watch','Watch Films | TNGO TV'],
 ['app/creators/page.tsx','/creators','Creators & Studio | TNGO TV'],
 ['app/shooting-sports/page.tsx','/shooting-sports','Shooting Sports | TNGO TV'],
])test(`Public metadata serializes the canonical destination and review restrictions: ${path}`,async()=>{
 const {MetadataHead,mergeMetadata,resolveModuleMetadata}=await import('../node_modules/vinext/dist/shims/metadata.js');
 const root=await load('app/layout.tsx');const page=await load(file);
 // Query values must not turn filter/tracking variants into separate canonical pages.
 const metadata=mergeMetadata([root.metadata,await resolveModuleMetadata(page,{}, {channel:'hardy-rifles',utm_source:'fixture'})].filter(Boolean));
 const html=renderToStaticMarkup(React.createElement(MetadataHead,{metadata}));
 assert.ok(html.includes(`href="https://tngo.tv${path}"`),html);
 assert.equal((html.match(/rel="canonical"/g)||[]).length,1);
 assert.ok(html.includes(`<title>${title.replaceAll('&','&amp;')}</title>`),html);
 assert.match(html,/<meta name="description" content="[^"]+"/);
 assert.match(html,/<meta name="robots" content="noindex, nofollow, nocache"/);
 assert.match(html,/<meta name="googlebot" content="noindex, nofollow, noimageindex"/);
 assert.doesNotMatch(html,/utm_source|\?channel=/);
});

test('Brand routes register their own error and not-found recovery boundaries',async()=>{
 const {appRouter,invalidateAppRouteCache}=await import('../node_modules/vinext/dist/routing/app-router.js');
 const {fileURLToPath}=await import('node:url');
 invalidateAppRouteCache();
 const routes=await appRouter(fileURLToPath(new URL('../app',import.meta.url)));
 for(const pattern of ['/manufacturers','/manufacturers/hardy-rifles','/manufacturers/:slug']){
  const route=routes.find(r=>r.pattern===pattern);assert.ok(route,pattern);
  assert.ok(route.errorPaths.some(path=>path.endsWith('/manufacturers/error.tsx')),`${pattern}: missing error recovery`);
  assert.ok(route.notFoundPaths.some(path=>path?.endsWith('/manufacturers/not-found.tsx')),`${pattern}: missing not-found recovery`);
 }
 // Local boundaries must not change other owners' route recovery.
 const academy=routes.find(r=>r.pattern==='/academy');
 assert.ok(!academy.errorPaths.some(path=>path.includes('/manufacturers/')));
});

test('Brand recovery distinguishes a temporary failure from an unavailable channel with safe destinations',async()=>{
 for(const [file,title,retry] of [['error','Brand page could not load.',true],['not-found','Channel not found.',false]]){
  const {default:Page}=await load(`app/manufacturers/${file}.tsx`);
  const html=renderToStaticMarkup(React.createElement(Page,{error:Error('private fixture detail'),reset:()=>{}}));
  assert.ok(html.includes(title));assert.equal(html.includes('Retry page'),retry);
  assert.match(html,/href="\/manufacturers">Browse brands/);assert.match(html,/href="\/watch">Return to Watch/);
  assert.doesNotMatch(html,/private fixture detail|stack|digest/);
  await checkLocalDestinations(html);
 }
});

test('brand library page is scoped to an approved brand and renders the full-library mode',async()=>{
 const channel={name:'Approved Brand',slug:'approved-brand',channelPath:'/manufacturers/approved-brand',officialChannelDisclosure:'Official supplied content'};
 const props={params:Promise.resolve({slug:'approved-brand'})};
 const page=await load('app/manufacturers/[slug]/library/page.tsx',{React,Link:({children,...p})=>React.createElement('a',p,children),getVerifiedBrandChannel:async()=>channel,notFound:()=>{throw Error('not found')},OfficialMediaLibrary:p=>{assert.equal(p.view,'library');assert.equal(p.slug,channel.slug);assert.equal(p.disclosure,channel.officialChannelDisclosure);return React.createElement('section',null,'All approved films');}});
 const html=renderToStaticMarkup(await page.default(props));assert.match(html,/Approved Brand video library/);assert.match(html,/href="\/manufacturers\/approved-brand"/);assert.equal((await page.generateMetadata(props)).alternates.canonical,'/manufacturers/approved-brand/library');
 const missing=await load('app/manufacturers/[slug]/library/page.tsx',{React,getVerifiedBrandChannel:async()=>null,notFound:()=>{throw Error('not found')}});await assert.rejects(()=>missing.default(props),/not found/);assert.deepEqual(await missing.generateMetadata(props),{});
});

test('brand switcher retains the selected brand on its nested public library route',async()=>{
 const {BrandChannelSwitcher}=await load('app/manufacturers/brand-channel-switcher.tsx',{React,Link:({children,...props})=>React.createElement('a',props,children),usePathname:()=>'/manufacturers/example/library'});
 const html=renderToStaticMarkup(React.createElement(BrandChannelSwitcher,{channels:[{slug:'example',name:'Example',channelPath:'/manufacturers/example'}]}));
 assert.match(html,/<option value="\/manufacturers\/example" selected="">Example<\/option>/);
});
