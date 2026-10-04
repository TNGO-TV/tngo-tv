import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
const source=await readFile(new URL('../worker/site-origin.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {legacyWebsiteRedirect}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('requested hosts stay in place, including the Clerk production host',()=>{
 for(const url of ['https://tngotv.com/account','https://tngotv.com/account?return_to=%2Facademy%2Flibrary','https://tngotv.com/','https://tngotv.com/academy','https://tngo.tv/account','https://tngo.tv/brands','https://tngotv.com/manufacturers/hardy-rifles']){
  for(const method of ['GET','HEAD']) assert.equal(legacyWebsiteRedirect(new Request(url,{method})),null);
 }
});
test('the manufacturers directory aliases to the brands page and nothing else does',()=>{
 for(const host of ['https://tngotv.com','https://tngo.tv']){
  for(const method of ['GET','HEAD']){
   const response=legacyWebsiteRedirect(new Request(`${host}/manufacturers?q=hardy`,{method}));
   assert.equal(response.status,308);
   assert.equal(response.headers.get('location'),`${host}/brands?q=hardy`);
   assert.equal(legacyWebsiteRedirect(new Request(response.headers.get('location'))),null);
  }
 }
 for(const url of ['https://tngotv.com/manufacturers/hardy-rifles','https://tngotv.com/api/academy/courses','https://tngotv.com/brands','https://tngotv.com.evil.test/manufacturers','https://tngo.tv/manufacturers/pof-usa']){
  assert.equal(legacyWebsiteRedirect(new Request(url)),null);
 }
 assert.equal(legacyWebsiteRedirect(new Request('https://tngotv.com/manufacturers',{method:'POST'})),null);
});
