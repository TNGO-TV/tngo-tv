import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
const source=await readFile(new URL('../worker/site-origin.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {legacyWebsiteRedirect}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('legacy website moves hosts once while preserving the full page URL',()=>{
 for(const path of ['/','/academy','/academy/courses/get-prs-ready','/manufacturers/hardy-rifles','/account?return_to=%2Facademy%2Flibrary']){
  for(const method of ['GET','HEAD']){
   const response=legacyWebsiteRedirect(new Request(`https://tngotv.com${path}`,{method}));
   assert.equal(response.status,308);
   assert.equal(response.headers.get('location'),`https://tngo.tv${path}`);
   assert.equal(legacyWebsiteRedirect(new Request(response.headers.get('location'))),null);
  }
 }
});
test('new-domain pages, untrusted hosts and callback/API requests never use the host redirect',()=>{
 for(const url of ['https://tngo.tv/academy','https://tngotv.com.evil.test/academy','https://tngotv.com/api/academy/courses','https://tngotv.com/api/brand-studio/oauth/youtube/callback?code=test','https://tngotv.com/callback'])assert.equal(legacyWebsiteRedirect(new Request(url)),null);
 assert.equal(legacyWebsiteRedirect(new Request('https://tngotv.com/account',{method:'POST'})),null);
});
