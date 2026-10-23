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
test('public shell omits disabled account runtime and keeps configured children inside its provider',async()=>{
 const Enabled=React.createContext(false);let enabled=false,calls=0;
 const Probe=({label})=>React.createElement('span',null,`${label}:${React.useContext(Enabled)}`);
 const {default:Root}=await load('app/layout.tsx',{
  env:{},clerkConfiguration:()=>({enabled,publishableKey:'pk_test_fixture'}),
  CustomerSession:({publishableKey,children})=>{calls++;assert.equal(publishableKey,'pk_test_fixture');return React.createElement(Enabled.Provider,{value:true},children);},
  PolicyFooter:()=>React.createElement(Probe,{label:'footer'}),AppLifecycle:()=>null,SiteAnalytics:()=>null,
 });
 const render=()=>renderToStaticMarkup(React.createElement(Root,null,React.createElement(Probe,{label:'page'})));
 assert.match(render(),/page:false.*footer:false/);assert.equal(calls,0);
 enabled=true;assert.match(render(),/page:true.*footer:true/);assert.equal(calls,1);
});
const {HomeMediaPlayer}=await load('app/home-media-player.tsx',hooks);
const {groupBrandFilms}=await load('lib/domain/brand-film-groups.ts');
const videoLibrary=await load('lib/domain/brand-video-library.ts');
const {selectPublicGalleryImages}=await load('lib/domain/public-image-gallery.ts');
const {ShortFormRail}=await load('app/manufacturers/short-form-rail.tsx');
const brandPresentation=await load('lib/domain/brand-presentation.ts');
const {BrandCarousel}=await load('app/brands/brand-carousel.tsx',hooks);
const {ChannelPage}=await load('app/channels/channel-page.tsx',{ChannelRow:()=>null,ChannelFlares:()=>null,ChannelPlay:()=>null,BrandFollow:()=>React.createElement('button',null,'Follow')});
const {BrandPage}=await load('app/manufacturers/brand-page.tsx',{...brandPresentation,ChannelPage,getBrandPresentation:async()=>({films:[],stories:[],flares:[]})});
const {OfficialMediaLibrary}=await load('app/manufacturers/official-media-library.tsx',{...hooks,ShortFormRail,BrandFlares:()=>null,groupBrandFilms,selectPublicGalleryImages,...videoLibrary});
const domain=await load('lib/domain/homepage.ts');
const homeMedia=await load('lib/domain/home-media.ts');
const homeNews=await load('lib/domain/home-news.ts');
const featuredEvents=await load('lib/domain/featured-events.ts');
const NextLink=({children,...props})=>React.createElement('a',props,children);
const cardWheel=await load('app/home-sections/card-wheel.tsx',{...hooks,...homeMedia});
const {MediaRow}=await load('app/home-sections/media-rows.tsx',{...homeMedia});
const {SponsorLockup}=await load('app/home-sections/sponsor-lockup.tsx');
const {HomeFeatures}=await load('app/home-sections/home-features.tsx',{...hooks,HOME_BRANDS:homeMedia.HOME_BRANDS,PlayIcon:cardWheel.PlayIcon,usePrefersReducedMotion:cardWheel.usePrefersReducedMotion,SponsorLockup});
const {HomeNewsSection}=await load('app/home-sections/home-news-section.tsx',{...homeNews,Link:NextLink,SponsorLockup});
const {useHomeCatalog}=await load('app/home-sections/use-home-catalog.ts',{...hooks,...homeMedia});
const {FeaturedEvents}=await load('app/home-sections/featured-events.tsx',{...featuredEvents,SHOTBONUS_SPONSOR:homeNews.SHOTBONUS_SPONSOR,SponsorLockup});
const {HomepageView}=await load('app/homepage-view.tsx',{...hooks,Link:NextLink,...homeMedia,emptyHomeNewsFeed:homeNews.emptyHomeNewsFeed,CardWheel:cardWheel.CardWheel,MediaRow,HomeFeatures,HomeNewsSection,useHomeCatalog,FeaturedEvents,upcomingFeaturedEvents:featuredEvents.upcomingFeaturedEvents,HomepagePartnerSlot:()=>null,SiteHeader:()=>null,TngoAgeGate:()=>null,useTngoAgeGate:()=>({accepted:true,accept(){}})});
const homeServer={...homeNews,articleImage:()=>({src:'',alt:''}),articlePath:a=>`/news/${a.slug}`,listNewsArticles:async()=>[],getLatestHeadlineArticle:async()=>null,upcomingFeaturedEvents:featuredEvents.upcomingFeaturedEvents};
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
 const published=structuredClone(domain.defaultHomepage);Object.assign(published.sections.find(s=>s.id==='brands').image,{src:'/editorial/isolated-published.webp',alt:'Isolated published artwork'});
 for(const failed of [false,true]){const {default:Home}=await load('app/page.tsx',{...homeServer,defaultHomepage:domain.defaultHomepage,publicHomepage:async()=>{if(failed)throw Error('Unavailable');return published;},HomepageView});const html=renderToStaticMarkup(await Home());assert.equal(html.includes('/editorial/isolated-published.webp'),!failed);assert.match(html,/Featured Events/);assert.doesNotMatch(html,/Carbon Hunter/);}
});
test('Homepage News renders sized empty 16:9 tiles in the owner order without copy or the section explainer',()=>{
 const content=structuredClone(domain.defaultHomepage);const news=content.sections.find(s=>s.id==='news');news.text='Isolated section explainer';
 const html=renderToStaticMarkup(React.createElement(HomepageView,{content}));
 assert.ok(html.includes('id="news"'));assert.ok(!html.includes('Isolated section explainer'));
 assert.doesNotMatch(html,/Stories will appear here|will appear here when announced|coming soon|in preparation|in development/i);
 assert.ok((html.match(/homeNewsTile is-lead isEmpty/g)??[]).length===1);assert.equal((html.match(/homeNewsTile is-side isEmpty/g)??[]).length,homeNews.HOME_NEWS_SIDE_COUNT);assert.ok((html.match(/homeNewsTile is-row isEmpty/g)??[]).length>=4*homeNews.HOME_NEWS_ROW_SIZE);
 const order=['news-sport','news-monday-muse','news-industry-watch','news-brand-spotlight'].map(id=>html.indexOf(`id="${id}"`));
 assert.ok(order.every((at,i)=>at>html.indexOf('homeNewsLeadRow')&&(i===0||at>order[i-1])),'lead, then TNGO Sport News, Monday MUSE, Industry Watch, Brand Spotlight');
 assert.match(html,/TNGO Sport News/);assert.match(html,/href="\/news"/);assert.ok(!html.includes('ISSF'));
});
test('Homepage wheel, Features and sponsor lockups follow Home v3.1',()=>{
 const content=structuredClone(domain.defaultHomepage);
 const html=renderToStaticMarkup(React.createElement(HomepageView,{content}));
 assert.match(html,/role="tablist" aria-label="Featured"/);for(const tab of ['Films','Stories','Flares','Brands'])assert.match(html,new RegExp(`role="tab"[^>]*>${tab}<`));
 const features=['brands','academy','creators','events'].map(id=>html.indexOf(`id="feature-${id}"`));assert.ok(features.every((at,i)=>at>-1&&(i===0||at>features[i-1])));
 for(const brand of ['POF USA','Hardy Rifles','Archon Firearms','Grayboe'])assert.match(html,new RegExp(brand));
 const sponsors=html.match(/rel="sponsored noopener"[^>]*><img src="\/sponsors\/shotbonus\/shotbonus-lockup\.png" alt="ShotBonus\.com"/g)??[];assert.equal(sponsors.length,2,'TNGO Sport News row and Featured Events strip');
 const strip=html.indexOf('id="featured-events"');assert.ok(strip>features[3]&&strip<html.indexOf('id="news"'),'Featured Events sits between Features and News');
 assert.doesNotMatch(html.slice(features[0],strip),/shotbonus-lockup/,'no lockup inside the Features blocks');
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
 const {default:Page}=await load('app/brands/page.tsx',{...brandPresentation,BrandCarousel,getBrandMedia:async()=>({tiles:[],stills:[]}),getVerifiedFoundingBrandChannels:async()=>{if(failed)throw Error('Isolated outage');return channels;}});
 return renderToStaticMarkup(await Page());
}
test('Brand directory outage propagates to recovery instead of claiming no brands exist',async()=>{
 await assert.rejects(directory([],true),/Isolated outage/);
});
test('Brand directory empty catalogue hides empty sections and invented explanatory copy',async()=>{
 const html=await directory([]);
 assert.match(html,/>Brands<\/h1>/);
 assert.doesNotMatch(html,/<section|type="search"|No published|placeholder/);
});
test('Brand directory includes every signed brand destination and its real logo',async()=>{
 const html=await directory(launchManufacturerChannels);
 for(const brand of launchManufacturerChannels)assert.ok(html.includes('href="'+brand.channelPath+'"'));
 assert.equal((html.match(/class="brandsCarouselTile"/g)||[]).length,4);
 assert.doesNotMatch(html,/No matches|Retry directory|No published brand channels/);
});
test('Brand channel page and metadata resolve eligible channels through the shared template',async()=>{
 const brand=launchManufacturerChannels.find(c=>c.slug==='archon-firearms');
 const {default:Page,generateMetadata}=await load('app/manufacturers/[slug]/page.tsx',{BrandPage,getVerifiedFoundingBrandChannels:async()=>[brand],notFound:()=>{throw Error('NOT_FOUND');}});
 const args={params:Promise.resolve({slug:brand.slug})};
 const element=await Page(args);
 assert.equal(element.type,BrandPage);
 const html=renderToStaticMarkup(await BrandPage(element.props));
 assert.ok(!html.includes(brand.description),'the page carries no legacy description');
 assert.doesNotMatch(html,/Loading the official channel|Full media library|<form|channelRow/);
 assert.ok(html.includes(brand.name));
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
test('brands without approved playable media show real logos and hide the media rows',async()=>{
 for(const brand of launchManufacturerChannels){
  const html=renderToStaticMarkup(await BrandPage({channel:brand}));
  assert.match(html,/<img/);assert.match(html,/hasLogoOnly/);
  assert.doesNotMatch(html,/<video|<source|<iframe|channelRow|placeholder/);
  assert.match(html,/channelBannerImage desktopLogo phoneLogo/);
  assert.ok(!html.includes(brand.hero.image));
 }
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

async function creators(rows,failed=false) {
 const {default:Page}=await load('app/creators/page.tsx',{SiteHeader:()=>null,AgeGateBoundary:()=>null,FrameFooter:()=>null,CREATOR_SIGN_UP_PATH:'/creators/sign-up',...await load('app/creators/creator-rows.tsx'),getCreatorHomeRows:async()=>{if(failed)throw Error('Isolated catalogue outage');return rows;}});
 return renderToStaticMarkup(await Page());
}
const emptyCreatorRows={channels:[],films:[],stories:[],flares:[]};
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
test('Creators home uses a placeholder hero, not brand media, and Watch keeps its featured clip',async()=>{
 const html=await creators(emptyCreatorRows);assert.doesNotMatch(html,/data-placeholder|creatorHeroMedia/);
 assert.doesNotMatch(html,/hardy|carbon-hunter|creatorFilmArtwork/i);
 const destination=await watch([]);assert.match(destination,/aria-label="Carbon Hunter"/);
});
test('Creators home renders published rows and falls back to placeholder tiles per row, including an outage',async()=>{
 const published={channels:[{slug:'reviewed',name:'Reviewed Creator',href:'/creators/reviewed',image:'/api/v1/creator-artwork/reviewed/logo_on_light',alt:''}],
  films:[{id:'f1',title:'A reviewed film with a long title that wraps',href:'/watch/films/f1',image:'/api/v1/creator-artwork/reviewed/channel_hero',alt:''}],stories:[],flares:[]};
 const html=await creators(published);await checkLocalDestinations(html.replace(/href="\/(?:creators\/reviewed|watch\/films\/f1)"/g,''));
 assert.match(html,/A reviewed film with a long title that wraps/);assert.doesNotMatch(html,/Reviewed Creator|creator-channels/);
 assert.equal((html.match(/data-placeholder="true"/g)??[]).length,0);
 for(const failed of [false,true]){
  const empty=await creators(emptyCreatorRows,failed);await checkLocalDestinations(empty);
  assert.equal((empty.match(/data-placeholder="true"/g)??[]).length,0);
  assert.match(empty,/href="\/creators\/sign-up"/);
  assert.doesNotMatch(empty,/16:9|9:16|4:5|Drafts stay private|Live payments|enquire/);
 }
});
test('Shooting Sports keeps valid local destinations and no planned-programming or disclaimer copy',async()=>{
 const {default:Page}=await load('app/shooting-sports/page.tsx',{SiteHeader:()=>null,AgeGateBoundary:()=>null});
 const html=renderToStaticMarkup(Page());await checkLocalDestinations(html);
 assert.doesNotMatch(html,/IN DEVELOPMENT|coming soon|announced yet|Planned|Proposed|affiliation implied|does not buy/i);
 assert.match(html,/CC BY 4\.0/);
 assert.doesNotMatch(html,/<video|<iframe/);
});

for(const [file,path,title] of [
 ['app/page.tsx','/','TNGO TV — Independent Firearms Media'],
 ['app/watch/page.tsx','/watch','Watch Films | TNGO TV'],
 ['app/creators/page.tsx','/creators','Creators | TNGO TV'],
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

test('Featured Events list the three shotbonus.com events, link out with one label and drop past events by end date',()=>{
 const ev=featuredEvents;assert.equal(ev.FEATURED_EVENT_LINK_LABEL,'Details');
 assert.deepEqual(ev.FEATURED_EVENTS.map(e=>[ev.featuredEventDates(e),e.name,ev.featuredEventPlace(e),e.href]),[
  ['Oct 21–25, 2026','Thunder in the Osage Nationals','ELR · Osage County, OK','https://shotbonus.com/events/thunder-in-the-osage-nationals'],
  ['Nov 7–8, 2026','2026 PRS Pro Series Finale presented by Hornady','PRS · Little Rock, AR — Twisted Barrel Precision','https://shotbonus.com/events/2026-prs-pro-series-finale-presented-by-hornady'],
  ['Nov 13–15, 2026','2026 TTG National Championship','The Tactical Games · Burnet, TX — Reveille Peak Ranch','https://shotbonus.com/events/2026-ttg-national-championship']]);
 assert.equal(ev.featuredEventDates({startDate:'2026-10-30',endDate:'2026-11-02'}),'Oct 30 – Nov 2, 2026');
 assert.equal(ev.upcomingFeaturedEvents(Date.parse('2026-10-19T12:00:00Z')).length,3);
 assert.deepEqual(ev.upcomingFeaturedEvents(Date.parse('2026-10-26T12:00:00Z')).map(e=>e.id),['2026-prs-pro-series-finale-presented-by-hornady','2026-ttg-national-championship']);
 assert.equal(ev.upcomingFeaturedEvents(Date.parse('2026-11-17T00:00:00Z')).length,0);
 const html=renderToStaticMarkup(React.createElement(FeaturedEvents,{events:ev.FEATURED_EVENTS}));
 assert.match(html,/<h2 id="home-featured-events-title">Featured Events<\/h2>/);assert.match(html,/Sponsored by/);
 assert.equal((html.match(/class="homeEventLink" href="https:\/\/shotbonus\.com\/events\/[a-z0-9-]+" target="_blank" rel="noopener"/g)??[]).length,3);
 assert.equal((html.match(/Details/g)??[]).length,6);
 assert.equal(renderToStaticMarkup(React.createElement(FeaturedEvents,{events:[]})),'');
});

test('Homepage renders only the Home v3.1 brief, in order, with sized empty slots and the brief footer',()=>{
 const html=renderToStaticMarkup(React.createElement(HomepageView,{content:structuredClone(domain.defaultHomepage)}));
 const order=['class="homeWheel','id="films"','id="stories"','id="features"','id="featured-events"','id="news"','id="flares"','class="homeV3Footer"'].map(m=>html.indexOf(m));
 assert.ok(order.every((at,i)=>at>-1&&(i===0||at>order[i-1])),order.join());
 for(const old of [/Carbon Hunter/,/Built for Freedom/,/Second Amendment/,/Shooting Sports/,/TNGO ORIGIN/,/Install TNGO TV/,/partnerPlacement/,/homepagePartner/,/eyebrow/i,/charter/i,/coming up/i])assert.doesNotMatch(html,old);
 const count=(re)=>(html.match(re)??[]).length;
 assert.equal(count(/homeTile homeTile-film isEmpty/g),homeMedia.HOME_ROW_SLOTS.film);assert.equal(homeMedia.HOME_ROW_SLOTS.film,5);
 assert.equal(count(/homeTile homeTile-story isEmpty/g),6);assert.equal(count(/homeTile homeTile-flare isEmpty/g),6);
 for(const [id,href] of [['brands','/brands'],['academy','/academy'],['creators','/creators'],['events','/events']])assert.match(html,new RegExp(`id="feature-${id}"[\\s\\S]*?href="${href}"[^>]*>(?:<svg[\\s\\S]*?</svg>)?Watch</a>`));
 const footer=html.slice(html.indexOf('class="homeV3Footer"'));
 assert.match(footer,/href="\/legal\/terms">Terms</);assert.match(footer,/href="\/legal\/privacy">Privacy</);assert.match(footer,/© 2026 TNGO TV · 18\+/);
});
