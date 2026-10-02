import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

async function load(file,deps={}) {
 const source=await readFile(new URL(`../${file}`,import.meta.url),'utf8');
 const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
 const body=ast.statements.filter(node=>!ts.isImportDeclaration(node)).map(node=>node.getFullText(ast)).join('\n');
 const key='__watch_page_'+crypto.randomUUID().replaceAll('-','');globalThis[key]={React,...deps};
 const js=ts.transpileModule(`const {${Object.keys(globalThis[key]).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`,{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.React}}).outputText;
 try{return await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);}finally{delete globalThis[key];}
}
const film={id:'official_film',title:'Approved film & story',description:'Approved synopsis <script>unsafe()</script>',channelSlug:'verified-brand',channelName:'Verified brand',disclosure:'Official channel disclosure',artworkPath:'/brands/hardy/media/hardy-hunter-forest.webp',durationMs:120000};
const props={params:Promise.resolve({itemId:film.id})};
async function page(record=film){return load('app/watch/films/[itemId]/page.tsx',{
 getPublicWatchFilm:async id=>{assert.equal(id,film.id);return record;},notFound:()=>{throw Error('NOT_FOUND');},
 Link:({children,...attributes})=>React.createElement('a',attributes,children),SiteHeader:()=>null,AgeGateBoundary:()=>null,
 CourseVideo:({endpoint,title,manifestUrl})=>{assert.equal(manifestUrl,undefined);return React.createElement('video',{'data-endpoint':endpoint,'aria-label':title});},
});}
test('permanent watch page renders one approved film and uses only the existing playback endpoint',async()=>{
 const {default:Page}=await page();const html=renderToStaticMarkup(await Page(props));
 assert.equal((html.match(/<video/g)||[]).length,1);assert.match(html,/<h1>Approved film &amp; story<\/h1>/);
 assert.match(html,/data-endpoint="\/api\/v1\/official-channel-media\/official_film\/playback"/);
 assert.match(html,/Official channel disclosure/);assert.match(html,/href="\/manufacturers\/verified-brand"/);
 assert.match(html,/&lt;script&gt;unsafe\(\)&lt;\/script&gt;/);assert.doesNotMatch(html,/application\/ld\+json|uploadDate|manifestUrl|provider_asset_id/);
});
test('watch metadata is unique, stable and contains no invented video dates or token URLs',async()=>{
 const {generateMetadata}=await page();const metadata=await generateMetadata(props);
 assert.equal(metadata.alternates.canonical,'https://tngo.tv/watch/films/official_film');assert.equal(metadata.openGraph.url,metadata.alternates.canonical);
 assert.equal(metadata.title,'Approved film & story | Verified brand | TNGO TV');assert.equal(metadata.description,film.description);
 assert.deepEqual(metadata.openGraph.images,['https://tngo.tv'+film.artworkPath]);assert.doesNotMatch(JSON.stringify(metadata),/uploadDate|duration|manifestUrl|playback|token|robots/);
 const withoutImage=await page({...film,artworkPath:null,description:''});const absent=await withoutImage.generateMetadata(props);
 assert.deepEqual(absent.openGraph.images,[]);assert.equal(absent.twitter.card,'summary');assert.equal(absent.description,film.disclosure);
});
test('private, unknown and ineligible films have no metadata or player',async()=>{
 const missing=await page(null);assert.deepEqual(await missing.generateMetadata(props),{});await assert.rejects(()=>missing.default(props),/NOT_FOUND/);
});

test('catalogue only emits permanent page links for signed-ready approved editorial with active disclosure',async()=>{
 let row;let queries=0;
 const route=await load('app/api/v1/channels/[slug]/official-media/route.ts',{
  getD1:()=>({prepare:()=>{queries++;return {bind:()=>({all:async()=>({results:[row]})})};}}),
  isExcludedMarketingVideo:()=>false,isAllowedFoundingBrandArtwork:()=>false,
  getVerifiedBrandChannel:async()=>({slug:'verified-brand',name:'Verified brand',officialChannelDisclosure:'Official channel'}),
  streamPlaybackConfigured:()=>true, shortFormEligibleSql:()=>'(1)',
 });
 const ready={id:'film',sourceFilename:'film.mp4',archiveFilename:'film.mp4',mediaKind:'video',mimeType:'video/mp4',publicTitle:'Approved title',approvedTitle:'Approved title',editorialVersion:1,officialDisclosure:'Official authorship',playbackStatus:'stream_ready',playbackSourceKind:'cloudflare_stream',streamAssetReady:1};
 for(const [changes,expected] of [[{},'/watch/films/film'],[{editorialVersion:null},null],[{officialDisclosure:null},null],[{officialDisclosure:'\n '},null],[{approvedTitle:''},null],[{streamAssetReady:0},null],[{playbackStatus:'public_preview_ready',playbackSourceKind:'public_site_asset',previewPlaybackPath:'/film.mp4'},null]]){
  row={...ready,...changes};const before=queries;
  const result=await route.GET(new Request('https://tngo.tv'),{params:Promise.resolve({slug:'verified-brand'})});
  assert.equal((await result.json()).items[0].watchPagePath,expected);assert.equal(queries-before,1,'no per-film lookup query');
 }
});

test('official library exposes an accessible permalink only when the server supplies eligibility',async()=>{
 const {groupBrandFilms}=await load('lib/domain/brand-film-groups.ts');
 const videoLibrary=await load('lib/domain/brand-video-library.ts');
 for(const eligible of [true,false]){
  let stateIndex=0;
  const item={id:'film',title:'Approved film',description:'Approved synopsis',mediaKind:'video',orientation:'landscape',collection:'Films',channelSection:'Films',playbackStatus:'ready',playbackKind:'stream_hls',playbackEndpoint:'/api/v1/official-channel-media/film/playback',previewPlaybackPath:null,cardArtworkPath:null,watchPagePath:eligible?'/watch/films/film':null};
  const library={channel:{name:'Verified brand',disclosure:'Official disclosure'},counts:{videos:1,playableVideos:1,pendingVideos:0,images:0},items:[item]};
  const {OfficialMediaLibrary}=await load('app/manufacturers/official-media-library.tsx',{
   ShortFormRail:()=>null,groupBrandFilms,...videoLibrary,useState:initial=>[stateIndex++===4?library:initial,()=>{}],useEffect:()=>{},useMemo:fn=>fn(),useCallback:fn=>fn,useRef:initial=>({current:initial}),
  });
  const html=renderToStaticMarkup(React.createElement(OfficialMediaLibrary,{view:'library',slug:'verified-brand',brandName:'Verified brand',disclosure:'Official disclosure'}));
  assert.equal(html.includes('href="/watch/films/film"'),eligible);
  if(eligible)assert.match(html,/aria-label="Open the film page for Approved film"/);
 }
});
