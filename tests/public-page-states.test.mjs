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
const {selectPublicGalleryImages}=await load('lib/domain/public-image-gallery.ts');
const {ShortFormRail}=await load('app/manufacturers/short-form-rail.tsx');
const {OfficialMediaLibrary}=await load('app/manufacturers/official-media-library.tsx',{...hooks,ShortFormRail,BrandFlares:()=>null,groupBrandFilms,selectPublicGalleryImages,...videoLibrary});
const domain=await load('lib/domain/homepage.ts');
const {HomeNews}=await load('app/home-news.tsx',{displayDate:domain.displayDate,HomePhotoCredit:()=>null});
const {HomeLiveEvents}=await load('app/home-live-events.tsx',{...hooks,displayDate:domain.displayDate,eventState:domain.eventState,HomePhotoCredit:()=>null});
const {HomepageView}=await load('app/homepage-view.tsx',{...hooks,HomeMediaPlayer,HomeNews,HomeLiveEvents,HomepagePartnerSlot:()=>null,SiteHeader:()=>null,TngoAgeGate:()=>null,useTngoAgeGate:()=>({accepted:true,accept(){}}),HomePhotoCredit:()=>null});
const channel={slug:'hardy-rifles',name:'Hardy Rifles',channelPath:'/manufacturers/hardy-rifles',officialChannelDisclosure:'Official fixture channel',hero:{image:'/hardy/carbon-hunter-hero.webp',position:'center'}};
const watchRows=await load('app/watch/watch-ui.tsx',{Link:({children,...props})=>React.createElement('a',props,children)});
const {FilmPlayer}=await load('app/watch/film-player.tsx',hooks);
const watchCalls=[];
const listedFilm={id:'official_film_1',title:'Approved landscape film',channelSlug:'hardy-rifles',channelName:'Hardy Rifles',artworkPath:'/brands/hardy/media/hardy-hunter-forest.webp',shortForm:false,description:'',disclosure:'Official fixture channel'};
async function watch(channels,query,failed=false,{films=[],stories=[],filmsFailed=false}={}){const {default:Page}=await load('app/watch/page.tsx',{Link:({children,...props})=>React.createElement('a',props,children),WatchShell:({children})=>React.createElement('div',null,children),AgeGateBoundary:()=>null,FilmPlayer,...watchRows,
 getVerifiedFoundingBrandChannels:async()=>{if(failed)throw Error('Isolated service failure');return channels;},
 listPublicWatchFilms:async options=>{watchCalls.push(options);if(filmsFailed)throw Error('Isolated list failure');return films.filter(f=>!options.channelSlug||f.channelSlug===options.channelSlug);},
 getPublicShortFormPage:async slug=>({items:stories.filter(f=>!slug||f.channelSlug===slug),next:null})});return renderToStaticMarkup(await Page({searchParams:Promise.resolve(query?{channel:query}:{})}));}
const placeholderCopy=/Published film|16:9|9:16|Official channel|Official film|coming soon|preview|disclaimer|Loading|This channel|Choose another/i;
// Visible text only: tags removed, and screen-reader-only headings (class srOnly) dropped.
const visible=html=>html.replace(/<h1[^>]*class="srOnly"[^>]*>[^<]*<\/h1>/g,' ').replace(/<[^>]+>/g,' ').replace(/&[a-z]+;/g,' ');
const words=html=>visible(html).split(/\s+/).filter(Boolean);
const WATCH_ALLOWED=new Set(['Films','Stories','All','Play','Retry']);
const pof={slug:'pof-usa',name:'POF USA',channelPath:'/brands/pof-usa',officialChannelDisclosure:'x',hero:{image:'/brands/pof/hero.webp',position:'center'}};
const pofFilm={...listedFilm,id:'pof_film',title:'POF approved film',channelSlug:'pof-usa',channelName:'POF USA'};
const stories=[{...listedFilm,id:'hardy_story',title:'Hardy story',shortForm:true},{...pofFilm,id:'pof_story',title:'POF story',shortForm:true}];

test('Watch renders no copy: only Films, Stories, All, Play and Retry are visible',async()=>{
 for(const [channels,query,failed,data] of [[[channel,pof],undefined,false,{films:[pofFilm,listedFilm],stories}],[[channel,pof],'pof-usa',false,{films:[pofFilm],stories}],[[],undefined,true,{}],[[channel],undefined,false,{filmsFailed:true}],[[],undefined,false,{}]]){
  const html=await watch(channels,query,failed,data);
  const extra=words(html).filter(word=>!WATCH_ALLOWED.has(word));
  assert.deepEqual(extra,[],`unexpected visible text on /watch: ${extra.join(' ')}`);
  assert.doesNotMatch(html,/<img|poster=/,'placeholders only: no photos');
 }
});
test('Watch selected channel filters rows to that brand and marks its chip',async()=>{
 watchCalls.length=0;
 const html=await watch([channel],'hardy-rifles',false,{films:[listedFilm]});
 assert.match(html,/href="\/watch\?channel=hardy-rifles" aria-label="Hardy Rifles" aria-current="page"/);assert.equal(watchCalls.at(-1).channelSlug,'hardy-rifles');
 assert.match(html,/href="\/watch\/films\/official_film_1" aria-label="Approved landscape film, Hardy Rifles"/);assert.match(html,/<h1 class="srOnly">Approved landscape film<\/h1>/);
});
test('Watch catalogue outage keeps the featured film and offers one Retry preserving selection',async()=>{
 const html=await watch([],'hardy-rifles',true);assert.match(html,/href="\/watch"[^>]*>Retry<\/a>/);assert.match(html,/aria-label="Carbon Hunter"/);
 const listFailure=await watch([channel],'hardy-rifles',false,{filmsFailed:true});assert.match(listFailure,/href="\/watch\?channel=hardy-rifles"[^>]*>Retry<\/a>/);
});
test('Watch unknown channel falls back to all films; empty catalogue keeps the explicit Carbon Hunter clip',async()=>{
 const missing=await watch([channel],'not-a-channel');assert.match(missing,/href="\/watch" aria-current="page"/);assert.doesNotMatch(visible(missing),placeholderCopy);
 const empty=await watch([]);assert.match(empty,/aria-label="Carbon Hunter"/);assert.doesNotMatch(empty,/wxRail/);
});
test('Watch rows: 16:9 film tiles and 9:16 story tiles from real data, titles as two-line bars',async()=>{
 const html=await watch([channel],undefined,false,{films:[listedFilm,{...listedFilm,id:'official_film_2',title:'Second approved film'}],stories:[stories[0]]});
 assert.equal((html.match(/id="watch-films"/g)||[]).length,1);const filmsRow=html.split('id="watch-films"')[1].split('</ul>')[0];assert.equal((filmsRow.match(/class="wxMedia wxMedia-film"/g)||[]).length,2);
 const storiesRow=html.split('id="watch-stories"')[1].split('</ul>')[0];assert.equal((storiesRow.match(/class="wxMedia wxMedia-story"/g)||[]).length,1);
 assert.equal((html.match(/class="wxBars wxBars-tile"/g)||[]).length,(html.match(/class="wxTile /g)||[]).length,'every tile has a title-bar area');assert.equal((html.match(/class="wxBar wxBarSecond"/g)||[]).length,(html.match(/class="wxTile /g)||[]).length,'two lines');
 assert.match(html,/aria-label="Second approved film, Hardy Rifles"/);assert.match(html,/href="\/watch\/short-form\?channel=hardy-rifles"/);
 const none=await watch([channel]);assert.doesNotMatch(none,/wxMedia-story/);
});
test('Watch never mixes brands: each brand block holds only its own films and Stories',async()=>{
 const html=await watch([channel,pof],undefined,false,{films:[pofFilm,listedFilm],stories});
 const sections=html.split('<section class="wx').slice(1).map(part=>part.split('</section>')[0]);
 // lead brand: preview block + Films + Stories; then one block per other brand.
 assert.equal(sections.length,4);
 for(const part of sections.slice(0,3))assert.doesNotMatch(part,/hardy_story|official_film_1/,'lead POF sections hold no Hardy items');
 assert.match(sections[0],/^Brand" aria-label="POF USA"/,'featured brand first');assert.match(sections[0],/pof_film/);assert.match(sections[0],/pof_story/);
 assert.match(sections[3],/^Brand" aria-label="Hardy Rifles"/);assert.match(sections[3],/hardy_story/);assert.match(sections[3],/official_film_1/);assert.doesNotMatch(sections[3],/pof_/);
 const one=await watch([channel,pof],'pof-usa',false,{films:[pofFilm,listedFilm],stories});
 assert.doesNotMatch(one,/hardy_story|official_film_1/);assert.match(one,/pof_story/);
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
function findElement(tree,predicate){
 if(!React.isValidElement(tree))return undefined;
 if(predicate(tree))return tree;
 for(const child of React.Children.toArray(tree.props.children)){
  const found=findElement(child,predicate);if(found)return found;
 }
}
// Mount the actual player with refs attached before effects, like hydration.
// Native media state may already exist without a new loadedmetadata event.
async function playerFixture(initial={}){
 const state=[],effects=[],pending=[],listeners=new Map();let cursor=0,tree;
 let props={eyebrow:'Film',title:'Carbon Hunter',source:'/hardy/carbon-hunter.mp4',captions:'/captions.vtt'};
 const video={readyState:4,duration:24.541995,currentTime:12.870521,src:'https://fixture.test/hardy/carbon-hunter.mp4',currentSrc:'https://fixture.test/hardy/carbon-hunter.mp4',...initial,
  addEventListener(name,callback){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(callback);},
  removeEventListener(name,callback){listeners.get(name)?.delete(callback);},
 };
 const {HomeMediaPlayer:Player}=await load('app/home-media-player.tsx',{
  useState(initialValue){const index=cursor++;if(!(index in state))state[index]=initialValue;return [state[index],value=>{state[index]=typeof value==='function'?value(state[index]):value;}];},
  useRef(initialValue){const index=cursor++;if(!(index in state))state[index]={current:initialValue};return state[index];},
  useEffect(effect,deps){const index=cursor++,previous=effects[index];if(!previous||deps.some((dep,i)=>!Object.is(dep,previous.deps[i])))pending.push(()=>{previous?.cleanup?.();effects[index]={deps,cleanup:effect()};});},
  document:{addEventListener(){},removeEventListener(){},fullscreenElement:null},
 });
 function render(next={}){
  props={...props,...next};cursor=0;tree=Player(props);
  const node=findElement(tree,node=>node.type==='video');if(node)node.props.ref.current=video;
  pending.splice(0).forEach(run=>run());return tree;
 }
 const range=()=>findElement(tree,node=>node.type==='input'&&node.props.type==='range');
 return {
  video,listeners,render,range,
  time:()=>renderToStaticMarkup(findElement(tree,node=>node.type==='time')),
  event(name){findElement(tree,node=>node.type==='video').props[name]?.({currentTarget:video});for(const callback of listeners.get(name.slice(2).toLowerCase())??[])callback();render();},
  close(){effects.forEach(effect=>effect.cleanup?.());},
 };
}
test('player initializes already-loaded metadata without replaying its metadata event and can seek',async()=>{
 const fixture=await playerFixture();
 try{
  fixture.render();fixture.event('onPlay');
  assert.equal(fixture.time(),'<time>0:12 / 0:24</time>');
  assert.equal(fixture.range().props.max,24.541995);assert.equal(fixture.range().props.value,12.870521);
  assert.equal(fixture.range().props.disabled,false);
  fixture.range().props.onChange({target:{value:'4.5'}});fixture.render();
  assert.equal(fixture.video.currentTime,4.5);assert.equal(fixture.range().props.value,4.5);
  fixture.event('onPause');assert.equal(fixture.time(),'<time>0:04 / 0:24</time>');
 }finally{fixture.close();}
});
test('player recovers later metadata and duration changes while disabling an unknown timeline',async()=>{
 const fixture=await playerFixture({readyState:0,duration:NaN,currentTime:0,currentSrc:''});
 try{
  fixture.render();fixture.event('onPlay');
  assert.equal(fixture.range().props.max,0);assert.equal(fixture.range().props.disabled,true);
  Object.assign(fixture.video,{readyState:1,duration:24.541995,currentSrc:fixture.video.src});fixture.event('onLoadedMetadata');
  assert.equal(fixture.time(),'<time>0:00 / 0:24</time>');assert.equal(fixture.range().props.disabled,false);
  fixture.video.duration=60.5;fixture.event('onDurationChange');
  assert.equal(fixture.time(),'<time>0:00 / 1:00</time>');assert.equal(fixture.range().props.max,60.5);
  for(const duration of [NaN,Infinity,-1]){
   fixture.video.duration=duration;fixture.event('onDurationChange');
   assert.equal(fixture.range().props.max,0);assert.equal(fixture.range().props.disabled,true);
  }
  fixture.video.duration=30;fixture.event('onDurationChange');assert.equal(fixture.range().props.max,30);
  Object.assign(fixture.video,{readyState:0,duration:NaN,currentTime:0,currentSrc:''});fixture.event('onEmptied');
  assert.equal(fixture.time(),'<time>0:00 / 0:00</time>');assert.equal(fixture.range().props.disabled,true);
 }finally{fixture.close();}
});
test('player discards previous-source metadata and cleans up its media listeners',async()=>{
 const fixture=await playerFixture();
 try{
  fixture.render();fixture.event('onPlay');assert.equal(fixture.range().props.max,24.541995);
  fixture.video.src='https://fixture.test/next.mp4';
  fixture.render({source:'/next.mp4'});fixture.render();
  assert.equal(fixture.range().props.max,0);assert.equal(fixture.range().props.value,0);
  for(const name of ['loadedmetadata','durationchange','emptied'])assert.equal(fixture.listeners.get(name)?.size,1);
  Object.assign(fixture.video,{currentSrc:fixture.video.src,duration:45,currentTime:0});fixture.event('onLoadedMetadata');
  assert.equal(fixture.range().props.max,45);assert.equal(fixture.range().props.disabled,false);
 }finally{fixture.close();}
 for(const callbacks of fixture.listeners.values())assert.equal(callbacks.size,0);
});
function bubbleKey(tree,predicate,key){
 function pathTo(node){
  if(!React.isValidElement(node))return undefined;
  if(predicate(node))return [node];
  for(const child of React.Children.toArray(node.props.children)){
   const path=pathTo(child);if(path)return [node,...path];
  }
 }
 const path=pathTo(tree);assert.ok(path,'Keyboard target must exist in the rendered header');
 let stopped=false;
 const event={key,stopPropagation(){stopped=true;}};
 for(const node of path.reverse()){
  node.props.onKeyDown?.(event);if(stopped)break;
 }
}
async function headerFixture(AccountNavigation=()=>null){
 let open=false,refIndex=0,focused='';
 const refs=[{current:{focus(){focused='menu';}}},{current:{open:false,querySelector(){return {focus(){focused='explore';}};}}}];
 const {SiteHeader}=await load('app/site-header.tsx',{
  Link,AccountNavigation,usePathname:()=>'/brands',
  useState:()=>[open,value=>{open=value;}],useRef:()=>refs[refIndex++],
 });
 return {
  render(){refIndex=0;return SiteHeader({});},
  get open(){return open;},get focused(){return focused;},discover:refs[1].current,
 };
}
test('same-page header search closes the mobile menu and expanded Explore before following its search destination',async()=>{
 const fixture=await headerFixture();
 findElement(fixture.render(),node=>node.props.className==='mobileNavToggle').props.onClick();
 assert.equal(fixture.open,true);fixture.discover.open=true;
 const search=findElement(fixture.render(),node=>node.props.className==='siteSearch');
 assert.equal(search.props.href,'/brands#brand-search');search.props.onClick();
 assert.equal(fixture.open,false);assert.equal(fixture.discover.open,false);
 assert.equal(findElement(fixture.render(),node=>node.props.className==='mobileNavToggle').props['aria-expanded'],false);
});
test('mobile menu delegates signed-out and signed-in account actions to the same session component as the header',async()=>{
 for(const signedIn of [false,true]){
  const AccountNavigation=()=>signedIn
   ? React.createElement('a',{href:'/account'},'Fixture member')
   : React.createElement(React.Fragment,null,React.createElement('a',{href:'/sign-in'},'Sign in'),React.createElement('a',{href:'/sign-up',className:'join'},'Join TNGO'));
  const fixture=await headerFixture(AccountNavigation);
  findElement(fixture.render(),node=>node.props.className==='mobileNavToggle').props.onClick();
  const tree=fixture.render();
  const mobile=findElement(tree,node=>node.props.className==='mobileAccountActions');
  const desktop=findElement(tree,node=>node.props.className==='headActions');
  assert.equal(mobile.props.children.type,AccountNavigation);assert.equal(desktop.props.children.type,AccountNavigation);
  const html=renderToStaticMarkup(mobile);
  assert.equal(html.includes('href="/sign-up"'),!signedIn);assert.equal(html.includes('Fixture member'),signedIn);
  fixture.discover.open=true;
  findElement(tree,node=>node.type==='nav').props.onClick({target:{closest:()=>({tagName:'A'})}});
  assert.equal(fixture.open,false);assert.equal(fixture.discover.open,false);
 }
});
test('Escape from the focused mobile toggle closes the menu and restores toggle focus',async()=>{
 const fixture=await headerFixture();
 const isToggle=node=>node.props.className==='mobileNavToggle';
 findElement(fixture.render(),isToggle).props.onClick();
 assert.equal(fixture.open,true);assert.equal(fixture.discover.open,false);
 const toggle=findElement(fixture.render(),isToggle);toggle.props.ref.current.focus();
 assert.equal(toggle.props['aria-label'],'Close menu');
 bubbleKey(fixture.render(),isToggle,'Enter');assert.equal(fixture.open,true);
 bubbleKey(fixture.render(),isToggle,'Escape');
 assert.equal(fixture.open,false);assert.equal(fixture.focused,'menu');
 assert.equal(findElement(fixture.render(),isToggle).props['aria-expanded'],false);
 assert.equal(findElement(fixture.render(),isToggle).props['aria-label'],'Menu');
});
test('Escape closes Explore first and then the mobile menu, restoring the corresponding control focus',async()=>{
 const fixture=await headerFixture();
 findElement(fixture.render(),node=>node.props.className==='mobileNavToggle').props.onClick();
 fixture.discover.open=true;
 bubbleKey(fixture.render(),node=>node.type==='summary','Escape');
 assert.equal(fixture.discover.open,false);assert.equal(fixture.open,true);assert.equal(fixture.focused,'explore');
 bubbleKey(fixture.render(),node=>node.type==='summary','Escape');
 assert.equal(fixture.open,false);assert.equal(fixture.focused,'menu');
});
const {DiscoveryFilter} = await load('app/discovery-filter.tsx',hooks);
const {launchManufacturerChannels,launchManufacturerById} = await load('lib/domain/manufacturer-channels.ts');
async function directory(channels,failed=false) {
 const {default:Page}=await load('app/brands/page.tsx',{Link,DiscoveryFilter,getVerifiedFoundingBrandChannels:async()=>{if(failed)throw Error('Isolated outage');return channels;}});
 return renderToStaticMarkup(await Page());
}
test('Brand directory outage offers retry without suggesting an unsuccessful search',async()=>{
 const html=await directory([],true);
 assert.match(html,/Brand channels could not load/);
 assert.match(html,/href="\/brands">Retry directory/);
 assert.doesNotMatch(html,/No matches|Clear search|No published brand channels|type="search"/);
});
test('Brand directory empty catalogue offers Watch without unusable search controls',async()=>{
 const html=await directory([]);
 assert.match(html,/No published brand channels are available/);
 assert.match(html,/href="\/watch">Return to Watch/);
 assert.doesNotMatch(html,/No matches|Clear search|Retry directory|type="search"/);
});
test('Brand directory populated catalogue retains searchable brand names and destinations',async()=>{
 const html=await directory(launchManufacturerChannels);
 assert.match(html,/type="search"/);
 for(const brand of launchManufacturerChannels){assert.ok(html.includes(`href="${brand.channelPath}"`));assert.ok(html.includes(brand.name));}
 assert.doesNotMatch(html,/No matches|Retry directory|No published brand channels/);
});
test('Brand channel page and metadata resolve eligible channels and preserve anchored navigation',async()=>{
 const brand=launchManufacturerChannels.find(c=>c.slug==='archon-firearms');
 const {default:Page,generateMetadata}=await load('app/manufacturers/[slug]/page.tsx',{launchManufacturerById,getVerifiedFoundingBrandChannels:async()=>[brand],notFound:()=>{throw Error('NOT_FOUND');},OfficialMediaLibrary,BrandSocialLinks:()=>null,BrandContactForm:()=>null});
 const args={params:Promise.resolve({slug:brand.slug})};
 const html=renderToStaticMarkup(await Page(args));
 assert.ok(html.includes(brand.description));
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
test('shared brand page excludes its desktop and mobile banners from channel gallery previews',async()=>{
 const channels=launchManufacturerChannels.map((brand,index)=>({...brand,hero:{...brand.hero,...(index===0?{mobileImage:'/fixture/mobile-banner.webp'}:{})}}));
 const observed=[];
 const {default:Page}=await load('app/manufacturers/[slug]/page.tsx',{
  getVerifiedFoundingBrandChannels:async()=>channels,notFound:()=>{throw Error('NOT_FOUND');},
  OfficialMediaLibrary:props=>{observed.push(props);return null;},BrandSocialLinks:()=>null,BrandContactForm:()=>null,
 });
 for(const brand of channels){
  renderToStaticMarkup(await Page({params:Promise.resolve({slug:brand.slug})}));
  const props=observed.at(-1);
  assert.equal(props.slug,brand.slug);assert.equal(props.view,'channel');
  assert.deepEqual(props.excludeImagePaths,[brand.hero.image,brand.hero.mobileImage]);
  assert.deepEqual(props.initialFeaturedIds,brand.featuredVideoIds);
 }
 assert.equal(observed.length,4);
});
test('Brand switcher marks only the current destination and retains directory recovery with no channels',async()=>{
 for(const pathname of ['/brands','/manufacturers',...launchManufacturerChannels.map(c=>c.channelPath)]){
  const {BrandChannelSwitcher}=await load('app/manufacturers/brand-channel-switcher.tsx',{Link,usePathname:()=>pathname});
  const html=renderToStaticMarkup(React.createElement(BrandChannelSwitcher,{channels:launchManufacturerChannels}));
  if(pathname==='/brands'||pathname==='/manufacturers') assert.ok(html.includes('href="/brands" aria-current="page"'));
  else assert.ok(html.includes(`value="${pathname}" selected=""`));
  assert.equal((html.match(/<select/g)||[]).length,1);
  const empty=renderToStaticMarkup(React.createElement(BrandChannelSwitcher,{channels:[]}));
  assert.match(empty,/href="\/brands"/);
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
 const destination=await watch([]);assert.match(destination,/aria-label="Carbon Hunter"/);
});
test('Creators preserves studio and anchored journeys while gating examples on catalogue eligibility',async()=>{
 for(const [channels,failed] of [[launchManufacturerChannels,false],[[],false],[[],true]]){
  const html=await creators(channels,failed);await checkLocalDestinations(html);
  for(const slug of ['pof-usa','archon-firearms'])assert.equal(html.includes(`href="/brands/${slug}"`),channels.some(c=>c.slug===slug));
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
  assert.match(html,/href="\/brands">Browse brands/);assert.match(html,/href="\/watch">Return to Watch/);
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
