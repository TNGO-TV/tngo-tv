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
const homeEditorial=await load('lib/domain/home-editorial.ts');
const RowHeading=({title,href,children})=>React.createElement('header',null,React.createElement('h2',null,title),children,React.createElement('a',{href},'More'));
const placecard=await load('app/home-sections/placecard.tsx',{FilmPlayer:()=>null});
const {HomeNewsSection}=await load('app/home-sections/home-news-section.tsx',{...homeNews,...placecard,Link:NextLink,SponsorLockup,RowHeading});
const calendarDomain=await load('lib/domain/calendar.ts');
const {CalendarSection}=await load('app/calendar/calendar-ui.tsx',{...placecard,...calendarDomain,Link:NextLink,RowHeading,CalendarMonthFocus:()=>null});
const {useHomeCatalog}=await load('app/home-sections/use-home-catalog.ts',{...hooks,...homeMedia});
const {FeaturedEvents}=await load('app/home-sections/featured-events.tsx',{...featuredEvents,SHOTBONUS_SPONSOR:homeNews.SHOTBONUS_SPONSOR,SponsorLockup});
const academyLayout=await load('lib/domain/academy-layout.ts');
const {HomepageView}=await load('app/homepage-view.tsx',{...hooks,Link:NextLink,...homeMedia,...homeEditorial,...placecard,...academyLayout,RowHeading,EditorialTvNavigation:()=>null,HomeBottomNav:()=>null,EditorialHeader:()=>null,EditorialFooter:()=>React.createElement('footer',null,'© TNGO'),CalendarSection,FilmPlayer:()=>null,emptyHomeNewsFeed:homeNews.emptyHomeNewsFeed,CardWheel:cardWheel.CardWheel,MediaRow,HomeFeatures,HomeNewsSection,useHomeCatalog,FeaturedEvents,upcomingFeaturedEvents:featuredEvents.upcomingFeaturedEvents,HomepagePartnerSlot:()=>null,SiteHeader:()=>null,TngoAgeGate:()=>null,useTngoAgeGate:()=>({accepted:true,accept(){}})});
const homeServer={...homeNews,articleImage:()=>({src:'',alt:''}),articlePath:a=>`/news/${a.slug}`,listNewsArticles:async()=>[],getLatestHeadlineArticle:async()=>null,upcomingFeaturedEvents:featuredEvents.upcomingFeaturedEvents};
const channel={slug:'hardy-rifles',name:'Hardy Rifles',channelPath:'/manufacturers/hardy-rifles',officialChannelDisclosure:'Official fixture channel',hero:{image:'/hardy/carbon-hunter-hero.webp',position:'center'}};
const watchRows=await load('app/watch/watch-ui.tsx',{Link:({children,...props})=>React.createElement('a',props,children)});
const {DeferredFlares}=await load('app/watch/deferred-flares.tsx',{...hooks,...watchRows});
const {FilmPlayer}=await load('app/watch/film-player.tsx',hooks);
const {ContinueWatching}=await load('app/watch/continue-watching.tsx',{...hooks,...watchRows});
const watchCalls=[];
const listedFilm={id:'official_film_1',title:'Approved landscape film',channelSlug:'hardy-rifles',channelName:'Hardy Rifles',artworkPath:'/brands/hardy/media/hardy-hunter-forest.webp',thumbnailPath:'/api/v1/watch/official_film_1/thumbnail?v=1',shortForm:false,description:'',disclosure:'Official fixture channel'};
async function watch(channels,query,failed=false,{films=[],stories=[],filmsFailed=false,flares=[],deferFlares=false}={}) {
 const {default:Page}=await load('app/watch/page.tsx',{Link:NextLink,WatchShell:({children})=>React.createElement('div',null,children),AgeGateBoundary:()=>null,ContinueWatching,DeferredFlares,...watchRows,
 watchCatalogue:async slug=>{watchCalls.push({channelSlug:slug});return {films:films.filter(f=>!slug||f.channelSlug===slug),stories:stories.filter(f=>!slug||f.channelSlug===slug),flares,deferFlares,channelSlug:slug,failed:failed||filmsFailed};}});
 return renderToStaticMarkup(await Page({searchParams:Promise.resolve(query?{channel:query}:{})}));
}
const visible=html=>html.replace(/<[^>]+>/g,' ').replace(/&[a-z]+;/g,' ');
const pof={slug:'pof-usa',name:'POF USA'};
const pofFilm={...listedFilm,id:'pof_film',title:'POF approved film',channelSlug:'pof-usa',channelName:'POF USA'};
const stories=[{...listedFilm,id:'hardy_story',title:'Hardy story',shortForm:true},{...pofFilm,id:'pof_story',title:'POF story',shortForm:true}];
test('Watch empty catalogue keeps Figma Films|Stories|Flares placecards (not hide-empty stubs)',async()=>{
 const html=await watch([]);
 assert.match(html,/<h1>Watch<\/h1>/);assert.match(html,/aria-label="Watch formats"/);
 assert.equal((html.match(/class="wxSection"/g)||[]).length,4);
 assert.match(html,/aria-label="Films"/);assert.match(html,/aria-label="Stories"/);assert.match(html,/aria-label="Flares"/);
 assert.match(html,/data-placecards="true"/);assert.match(html,/data-placecard="true"/);
 assert.doesNotMatch(html,/16:9 · 1920×1080|9:16 · 1080×1920|4:5 · 1080×1350/);
 assert.equal((html.match(/class="wxMedia wxMedia-film"/g)||[]).length,6);
 assert.equal((html.match(/class="wxMedia wxMedia-story"/g)||[]).length,5);
 assert.equal((html.match(/class="wxMedia wxMedia-flare"/g)||[]).length,4);
 assert.doesNotMatch(html,/wxBadge-video|wxBadge-image|>IMAGE<|>Title<|>Label</);
 assert.equal((html.match(/wxEmptyMark/g)||[]).length,15);
 assert.match(html,/aria-label="Continue watching"/);
 assert.doesNotMatch(html,/wxBars|Carbon Hunter|<video/);
});
test('Watch combines reviewed brands and creators into separate format rows',async()=>{
 const html=await watch([channel,pof],undefined,false,{films:[pofFilm,listedFilm],stories});
 assert.match(html,/POF approved film/);assert.match(html,/Approved landscape film/);
 assert.equal((html.match(/class="wxSection"/g)||[]).length,4);
 assert.equal((html.match(/class="wxMedia wxMedia-film"/g)||[]).length,5);
 assert.equal((html.match(/class="wxMedia wxMedia-story"/g)||[]).length,2);
 assert.equal((html.match(/class="wxMedia wxMedia-flare"/g)||[]).length,4);
 assert.match(html,/data-placecards="true"/);
 assert.doesNotMatch(html,/wxBars|wxMark|Carbon Hunter/);
});
test('Watch failed catalogue keeps Figma placecards with channel More links and no lime Retry',async()=>{
 const html=await watch([],'hardy-rifles',true);
 assert.doesNotMatch(html,/>Retry</);
 assert.doesNotMatch(html,/Carbon Hunter/);
 assert.equal((html.match(/class="wxSection"/g)||[]).length,4);
 assert.match(html,/data-placecards="true"/);
 assert.match(html,/href="\/watch\?channel=hardy-rifles&amp;tab=films#watch-films"/);
});
test('Watch SSR constructs two rows and only an empty viewport anchor for the deferred third row',async()=>{
 const html=await watch([channel],undefined,false,{films:[listedFilm],stories,deferFlares:true});
 assert.equal((html.match(/class="wxSection"/g)||[]).length,3);
 assert.match(html,/<div id="watch-flares" class="wxDeferredRow"><\/div>/);
 assert.doesNotMatch(html,/wxMedia-flare|aria-label="Flares"|\/api\/v1\/watch\/flares|brand_flares/);
});
test('Watch filter and tiles use real approved titles and permanent links',async()=>{
 const html=await watch([channel,pof],'pof-usa',false,{films:[pofFilm,listedFilm],stories});
 assert.doesNotMatch(html,/href="\/watch\/films\/(?:hardy_story|official_film_1)"/);assert.match(html,/pof_story/);
 assert.match(html,/href="\/watch\/films\/pof_film"/);
 assert.match(html,/<strong class="wxTitle">POF approved film/);
 assert.match(html,/wxBadge-video/);assert.match(html,/▶ VIDEO/);
});
test('Watch Flare tiles use IMAGE badges; film and story tiles use VIDEO',async()=>{
 const flare={id:'flare1',title:'Approved flare',channelName:'POF USA',href:'/brands/pof-usa#flare-flare1',image:'/api/v1/channels/pof-usa/flares/flare1/image?v=1',kind:'flare',responsive:true};
 const html=await watch([pof],'pof-usa',false,{films:[pofFilm],stories:[stories[1]],flares:[flare]});
 assert.match(html,/wxBadge-video/);assert.match(html,/▶ VIDEO/);
 assert.match(html,/wxBadge-image/);assert.match(html,/>IMAGE</);
 assert.match(html,/wxMedia-flare/);
});
test('Homepage empty database keeps every section with Figma placecard counts and the dark hero',()=>{
 const html=renderToStaticMarkup(React.createElement(HomepageView,{content:domain.defaultHomepage}));
 assert.match(html,/edHomeHero/);
 for(const id of ['about','channels','how-it-works','flares-app','news','sporting-calendar','opportunities','academy']){
  assert.match(html,new RegExp(`id="${id}"`));
 }
 assert.equal((html.match(/data-placecard="true"/g)??[]).length>=20,true,'expected structure placecards');
 assert.equal((html.match(/id="channels"[\s\S]*?<article class="edCard"/g)??[]).length,1);
 assert.equal((html.match(/id="channels"[\s\S]*?id="how-it-works"/)[0].match(/<article class="edCard"/g)??[]).length,4);
 assert.equal((html.match(/edHomeFormat-/g)??[]).length,3);
 assert.equal((html.match(/edOpportunity/g)??[]).length,3);
 assert.equal((html.match(/id="academy"[\s\S]*?edJoin/)[0].match(/class="edCard"/g)??[]).length,5);
 assert.equal((html.match(/id="news"[\s\S]*?id="sporting-calendar"/)[0].match(/edNewsPlacecard/g)??[]).length,1+4+3+3+3);
 assert.equal((html.match(/id="sporting-calendar"[\s\S]*?id="opportunities"/)[0].match(/edEventRowPlacecard/g)??[]).length>=5,true);
 assert.match(html,/Join TNGO/);assert.doesNotMatch(html,/isEmpty|homeWheel|Headline|Placeholder|TNGO Test/i);
});
test('Homepage renders only explicitly published, correctly shaped D1 slot media inside always-on sections',()=>{
 const item={slot:'channel-brands',image:'/approved.webp',muxPlaybackId:null,width:1920,height:1080,title:'',alt:'Brand',href:'',published:1};
 const render=media=>renderToStaticMarkup(React.createElement(HomepageView,{content:domain.defaultHomepage,media}));
 assert.match(render([item]),/id="channels"/);assert.match(render([item]),/approved.webp/);
 assert.match(render([{...item,published:0}]),/id="channels"/);
 assert.doesNotMatch(render([{...item,published:0}]),/approved.webp/);
 assert.doesNotMatch(render([{...item,width:1000}]),/approved.webp/);
});
test('Homepage download slots retain their identity when optional icon or store links are absent',async()=>{
 const media=(slot,extra={})=>({slot,image:'/unit-only-media.png',muxPlaybackId:null,width:slot==='app-screen'?390:slot==='app-icon'?100:300,height:slot==='app-screen'?844:100,title:'',alt:'',href:'/download',published:1,...extra});
 const cases=[
  ['missing icon',[media('app-store'),media('google-play')],['app-store','google-play']],
  ['icon without href',[media('app-icon',{href:''}),media('app-store'),media('google-play')],['app-store','google-play']],
  ['unpublished icon',[media('app-icon',{published:0}),media('app-store')],['app-store']],
  ['only App Store',[media('app-store')],['app-store']],
  ['only Google Play',[media('google-play')],['google-play']],
  ['all slots',[media('app-icon'),media('app-store'),media('google-play')],['app-icon','app-store','google-play']],
  ['only icon',[media('app-icon')],['app-icon']],
 ];
 for(const [name,badges,expected] of cases){
  const html=renderToStaticMarkup(React.createElement(HomepageView,{content:domain.defaultHomepage,media:[media('app-screen'),...badges]}));
  assert.deepEqual([...html.matchAll(/<a\b[^>]*data-slot="([^"]+)"/g)].map(match=>match[1]),expected,name);
 }
 const css=await readFile(new URL('../app/home-sections/home-approved.css',import.meta.url),'utf8');
 assert.doesNotMatch(css,/\.edAppBadges[^{}]*:first-child/,'optional media must never inherit geometry from DOM position');
 assert.match(css,/\.edAppBadges\s*>\s*a\[data-slot="app-icon"\]\s*\{\s*width:\s*64px/);
 assert.match(css,/\.edAppBadges\s*>\s*a\[data-slot="app-icon"\]\s+\.edMedia\s*\{\s*aspect-ratio:\s*1\s*;/);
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
 assert.doesNotMatch(html,/Loading the official channel|Full media library|<form/);
 assert.match(html,/data-row-placeholders="true"/);
 assert.match(html,/channelRow--film/);
 assert.match(html,/channelRow--story/);
 assert.match(html,/channelRow--flare/);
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
test('brands without approved playable media show real logos and Figma placecard rows',async()=>{
 for(const brand of launchManufacturerChannels){
  const html=renderToStaticMarkup(await BrandPage({channel:brand}));
  assert.match(html,/<img/);assert.match(html,/hasLogoOnly/);
  assert.doesNotMatch(html,/<video|<source|<iframe/);
  assert.match(html,/data-row-placeholders="true"/);
  assert.equal((html.match(/channelTile--placeholder/g)||[]).length,4+6+5);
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
 const destination=await watch([]);assert.doesNotMatch(destination,/Carbon Hunter|<video/);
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
 ['app/watch/page.tsx','/watch','Watch | TNGO TV'],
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

test('Homepage uses the approved master section order without the superseded wheel',async()=>{
 const source=await readFile(new URL('../app/homepage-view.tsx',import.meta.url),'utf8');
 const order=['edHomeHero','id="about"','id="channels"','id="how-it-works"','id="flares-app"','<HomeNewsSection','<CalendarSection','id="opportunities"','id="academy"','edJoin','<EditorialFooter'].map(x=>source.lastIndexOf(x));
 assert.ok(order.every((at,i)=>at>=0&&(i===0||at>order[i-1])),order.join());assert.doesNotMatch(source,/<CardWheel|<HomeFeatures|<FeaturedEvents/);
});
