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
 const key='__film_player_'+crypto.randomUUID().replaceAll('-','');globalThis[key]={React,...deps};
 const js=ts.transpileModule(`const {${Object.keys(globalThis[key]).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`,{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.React}}).outputText;
 try{return await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);}finally{delete globalThis[key];}
}
const hooks={useCallback:React.useCallback,useEffect:React.useEffect,useRef:React.useRef,useState:React.useState};
const player=await load('app/watch/film-player.tsx',hooks);
const focus=await load('app/watch/tv-focus.tsx',{useEffect:React.useEffect});
const visible=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();

test('player resolves a signed manifest only from the playback endpoint, or a direct source',async()=>{
 const calls=[];const original=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{calls.push([url,init]);return new Response(JSON.stringify({kind:'stream_hls',manifestUrl:'https://stream.mux.com/AbCdEfGhIjKlMn.m3u8?token=t'}),{status:200});};
 try{
  const signal=new AbortController().signal;
  assert.equal(await player.resolveFilmSource('/api/v1/official-channel-media/f/playback',undefined,signal),'https://stream.mux.com/AbCdEfGhIjKlMn.m3u8?token=t');
  assert.equal(calls[0][0],'/api/v1/official-channel-media/f/playback');assert.equal(calls[0][1].cache,'no-store');
  assert.equal(await player.resolveFilmSource(undefined,'/hardy/carbon-hunter.mp4',signal),'/hardy/carbon-hunter.mp4');assert.equal(calls.length,1);
  globalThis.fetch=async()=>new Response('{"error":"OFFICIAL_MEDIA_NOT_PLAYABLE"}',{status:404});
  await assert.rejects(player.resolveFilmSource('/x',undefined,signal),/UNAVAILABLE/);
  globalThis.fetch=async()=>new Response('{}',{status:200});
  await assert.rejects(player.resolveFilmSource('/x',undefined,signal),/UNAVAILABLE/);
  await assert.rejects(player.resolveFilmSource(undefined,undefined,signal),/MISSING/);
 }finally{globalThis.fetch=original;}
});

test('HLS detection picks hls.js/native HLS for manifests and plain playback for MP4',()=>{
 assert.equal(player.isHlsSource('https://stream.mux.com/AbCdEfGhIjKlMn.m3u8?token=x'),true);
 assert.equal(player.isHlsSource('/hardy/carbon-hunter.mp4'),false);
 assert.equal(player.isHlsSource('https://example.test/a.m3u8.mp4'),false);
});

test('idle player renders only the poster and a Play button: no text, labels or source before Play',()=>{
 const html=renderToStaticMarkup(React.createElement(player.FilmPlayer,{title:'Approved film',endpoint:'/api/v1/official-channel-media/f/playback',poster:'/poster.webp'}));
 assert.equal(visible(html),'Play');assert.match(html,/data-phase="idle"/);assert.match(html,/poster="\/poster.webp"/);assert.match(html,/preload="none"/);
 assert.doesNotMatch(html,/ src=|m3u8|token|Loading|Retry|16:9/);
 const withCaptions=renderToStaticMarkup(React.createElement(player.FilmPlayer,{title:'Approved film',src:'/a.mp4',captionsEndpoint:'/a.vtt'}));
 assert.match(withCaptions,/<track kind="captions" src="\/a.vtt"/);
});

test('player and Watch styles fill 16:9 with cover (no letterbox) in page and fullscreen',async()=>{
 const css=await readFile(new URL('../app/watch/watch.css',import.meta.url),'utf8');
 assert.match(css,/\.filmPlayer \{[^}]*aspect-ratio: 16 \/ 9/);
 assert.match(css,/\.filmPlayerVideo \{[^}]*object-fit: cover/);
 assert.match(css,/\.filmPlayer:fullscreen[^{]*\{[^}]*height: 100vh/);
 assert.match(css,/\.wxMedia-film \{ aspect-ratio: 16 \/ 9; \}/);assert.match(css,/\.wxMedia-story \{ aspect-ratio: 9 \/ 16; \}/);
 assert.match(css,/\.wxMedia-flare \{ aspect-ratio: 4 \/ 5; \}/);assert.match(css,/\.wxMedia :is\(img, video\) \{[^}]*object-fit: cover/);
 assert.match(css,/\.wxPlayer-story \{ aspect-ratio: 9 \/ 16;/);assert.match(css,/\.wxBars-tile \{ height: 28px;/,'fixed two-line title area');
 assert.doesNotMatch(css,/text-overflow: ellipsis|line-clamp/);
 assert.match(css,/:focus-visible \{ outline: var\(--ring\) solid var\(--accent\)/);assert.match(css,/--ring: 4px/);
});

test('player source wires keyboard/remote controls, Retry-only errors and no visible status copy',async()=>{
 const source=await readFile(new URL('../app/watch/film-player.tsx',import.meta.url),'utf8');
 for(const key of ['"Enter"','" "','"ArrowRight"','"ArrowLeft"','"Escape"','"GoBack"'])assert.ok(source.includes(key),key);
 assert.match(source,/canPlayType\("application\/vnd\.apple\.mpegurl"\)/);assert.match(source,/import\("hls\.js"\)/);
 assert.match(source,/className="filmPlayerRetry"[^>]*>Retry<\/button>/);
 assert.doesNotMatch(source,/temporarily unavailable|Preparing|Loading…|Reload video/);
});

test('D-pad focus moves to the nearest element in the pressed direction',()=>{
 const box=(left,top,w=100,h=60)=>({left,top,right:left+w,bottom:top+h});
 const from=box(0,0);
 const items=[{box:box(120,0),item:'right'},{box:box(240,0),item:'far-right'},{box:box(0,100),item:'down'},{box:box(130,300),item:'down-right'}];
 assert.equal(focus.nextFocusTarget(from,items,'right'),'right');
 assert.equal(focus.nextFocusTarget(from,items,'down'),'down');
 assert.equal(focus.nextFocusTarget(from,items,'left'),null);
 assert.equal(focus.nextFocusTarget(from,items,'up'),null);
});

test('native HLS is used on Safari/Apple mobile; Chromium and others use hls.js even when they answer "maybe"',()=>{
 const yes={canPlayType:()=> 'maybe'},no={canPlayType:()=> ''};
 const chrome='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
 const safari='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
 const iphone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
 assert.equal(player.prefersNativeHls(yes,chrome),false);
 assert.equal(player.prefersNativeHls(yes,safari),true);assert.equal(player.prefersNativeHls(yes,iphone),true);
 assert.equal(player.prefersNativeHls(no,safari),false);
});
