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
const {OfficialMediaLibrary}=await load('app/manufacturers/official-media-library.tsx',hooks);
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
