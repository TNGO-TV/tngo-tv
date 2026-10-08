import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
const source=await readFile(new URL('../worker/site-origin.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {legacyWebsiteRedirect,serviceEntryRedirect}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('requested hosts stay in place, including the Clerk production host',()=>{
 for(const url of ['https://tngotv.com/account','https://tngotv.com/account?return_to=%2Facademy%2Flibrary','https://tngotv.com/','https://tngotv.com/academy','https://tngo.tv/account','https://tngo.tv/brands','https://tngo.tv/brands/hardy-rifles','https://tngo.tv/brands/hardy-rifles/library']){
  for(const method of ['GET','HEAD']) assert.equal(legacyWebsiteRedirect(new Request(url,{method})),null);
 }
});
test('old manufacturer URLs redirect to the brands paths and nothing else does',()=>{
 for(const host of ['https://tngotv.com','https://tngo.tv','https://tngo-tv.zenas-capetown.chatgpt.site']){
  for(const method of ['GET','HEAD']){
   const directory=legacyWebsiteRedirect(new Request(`${host}/manufacturers?q=hardy`,{method}));
   assert.equal(directory.status,308);
   assert.equal(directory.headers.get('location'),`${host}/brands?q=hardy`);
   assert.equal(legacyWebsiteRedirect(new Request(directory.headers.get('location'))),null);
   const detail=legacyWebsiteRedirect(new Request(`${host}/manufacturers/hardy-rifles/`,{method}));
   assert.equal(detail.status,308);
   assert.equal(detail.headers.get('location'),`${host}/brands/hardy-rifles`);
   const library=legacyWebsiteRedirect(new Request(`${host}/manufacturers/pof-usa/library?view=all`,{method}));
   assert.equal(library.status,308);
   assert.equal(library.headers.get('location'),`${host}/brands/pof-usa/library?view=all`);
  }
 }
 for(const url of ['https://tngotv.com/api/academy/courses','https://tngotv.com/brands','https://tngotv.com/brands/hardy-rifles','https://tngotv.com.evil.test/manufacturers','https://tngo.tv/watch']){
  assert.equal(legacyWebsiteRedirect(new Request(url)),null);
 }
 assert.equal(legacyWebsiteRedirect(new Request('https://tngotv.com/manufacturers',{method:'POST'})),null);
 assert.equal(legacyWebsiteRedirect(new Request('https://tngotv.com/manufacturers/hardy-rifles',{method:'POST'})),null);
});

test('service entries reach their canonical role-gated destinations without loops',()=>{
 const destinations={'studio.tngo.tv':'/studio','creators.tngo.tv':'/channel-studio','brands.tngo.tv':'/brand-studio'};
 for(const [host,path] of Object.entries(destinations)){
  for(const method of ['GET','HEAD']){
   const response=serviceEntryRedirect(new Request(`https://${host}/?source=entry`,{method}));
   assert.equal(response.status,302);
   assert.equal(response.headers.get('location'),`https://tngo.tv${path}?source=entry`);
   assert.equal(serviceEntryRedirect(new Request(response.headers.get('location'))),null);
  }
  const nested=serviceEntryRedirect(new Request(`https://${host}/sign-in?redirect_url=%2Fstudio`));
  assert.equal(nested.headers.get('location'),'https://tngo.tv/sign-in?redirect_url=%2Fstudio');
  assert.equal(serviceEntryRedirect(new Request(`https://${host}/api/write`,{method:'POST',body:'private'})).status,405);
 }
 for(const host of ['tngo.tv','tngotv.com','tngo-tv-testing.zenas-capetown.chatgpt.site','studio.tngo.tv.evil.test','ads.tngo.tv']){
  assert.equal(serviceEntryRedirect(new Request(`https://${host}/`)),null);
 }
});
