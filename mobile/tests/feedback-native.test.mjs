import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { AppError } from '../src/contracts.ts';
import { createNativeMutationControl } from '../src/native-mutation.ts';

test('feedback accepts bounded PNG/JPEG/WebP screenshots and rejects disguised or oversized bytes',async()=>{
 const source=await readFile(new URL('../src/native-feedback.tsx',import.meta.url),'utf8');
 const tree=ts.createSourceFile('feedback.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const declaration=tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='feedbackImage').getFullText(tree);
 const key='__feedback_'+crypto.randomUUID().replaceAll('-','');globalThis[key]=AppError;
 try {
  const code=ts.transpileModule(`const AppError=globalThis[${JSON.stringify(key)}];${declaration}`,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const {feedbackImage}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const png=new Uint8Array(24);png.set([137,80,78,71,13,10,26,10]);feedbackImage(png,'image/png');
  feedbackImage(new Uint8Array([255,216,255,0]),'image/jpeg');
  const webp=new Uint8Array(24);webp.set(new TextEncoder().encode('RIFF'));webp.set(new TextEncoder().encode('WEBP'),8);feedbackImage(webp,'image/webp');
  assert.throws(()=>feedbackImage(png,'image/jpeg'),{code:'INVALID_RESPONSE'});
  assert.throws(()=>feedbackImage(new Uint8Array(24),'image/png'),{code:'INVALID_RESPONSE'});
  assert.throws(()=>feedbackImage(new Uint8Array(5*1024*1024+1),'image/png'),{code:'INVALID_RESPONSE'});
 }finally{delete globalThis[key];}
});
test('native mutations serialize writes and cancellation permanently closes the old request generation',()=>{
 const blocked=createNativeMutationControl(false);assert.equal(blocked.acquire(),false);
 const active=createNativeMutationControl(true);assert.equal(active.acquire(),true);assert.equal(active.acquire(),false);
 active.release();assert.equal(active.acquire(),true);active.cancel();assert.equal(active.controller.signal.aborted,true);
 active.release();assert.equal(active.acquire(),false);assert.equal(createNativeMutationControl(true).acquire(),true);
});
