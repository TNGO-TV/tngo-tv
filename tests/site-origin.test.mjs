import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
const source=await readFile(new URL('../worker/site-origin.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {serviceEntryRedirect}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('the old manufacturer redirect is retired with the /manufacturers routes (owner, 8 Nov)',()=>{
 assert.doesNotMatch(source,/legacyWebsiteRedirect|\/manufacturers/);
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
 for(const host of ['tngo.tv','tngo-tv-other.zenas-capetown.chatgpt.site','studio.tngo.tv.evil.test','ads.tngo.tv']){
  assert.equal(serviceEntryRedirect(new Request(`https://${host}/`)),null);
 }
});
