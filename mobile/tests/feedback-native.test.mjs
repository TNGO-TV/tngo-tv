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

test('effect replay can reactivate mutations without letting an old request release a newer write',()=>{
 const control=createNativeMutationControl(true);control.activate();assert.equal(control.acquire(),true);
 const old=control.controller.signal;control.cancel();assert.equal(old.aborted,true);control.activate();
 assert.equal(control.acquire(),true);const current=control.controller.signal;assert.notEqual(current,old);
 control.release(old);assert.equal(control.acquire(),false,'old cleanup cannot release the active request');
 control.release(current);assert.equal(control.acquire(),true);control.cancel();
 const denied=createNativeMutationControl(false);denied.activate();assert.equal(denied.acquire(),false);
});

test('the actual mutation hook survives effect replay and ignores an older aborted completion',async()=>{
 const source=await readFile(new URL('../src/social-screens.tsx',import.meta.url),'utf8');
 const tree=ts.createSourceFile('social.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const body=tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='useSocialMutation').getFullText(tree);
 let permitted=true,state,memo,memoDeps,setup,cleanup,pendingSetup;
 const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
 const deps={NativeAccess:{},createNativeMutationControl,useContext:()=>permitted,
  useMemo(fn,values){if(!same(memoDeps,values)){memo=fn();memoDeps=values;}return memo;},
  useState(){return [state,value=>{state=typeof value==='function'?value(state):value;}];},
  useLayoutEffect(fn,values){if(setup?.source!==values[0])pendingSetup={fn,source:values[0]};}
 };
 const key='__mutation_'+crypto.randomUUID().replaceAll('-','');globalThis[key]=deps;
 let useMutation;
 try {const code=ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];${body}`,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 ({useSocialMutation:useMutation}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`));}finally{delete globalThis[key];}
 const render=()=>{const result=useMutation();if(pendingSetup){cleanup?.();setup=pendingSetup;pendingSetup=undefined;cleanup=setup.fn();}return result;};
 let ui=render(),rejectOld,resolveCurrent,oldSignal,currentSignal;
 const old=ui.run(signal=>{oldSignal=signal;return new Promise((resolve,reject)=>{rejectOld=reject;});});
 cleanup();cleanup=setup.fn();assert.equal(oldSignal.aborted,true);
 ui=render();assert.equal(ui.blocked,false);
 const current=ui.run(signal=>{currentSignal=signal;return new Promise(resolve=>{resolveCurrent=resolve;});});
 rejectOld(new AppError('UNAVAILABLE'));await old;ui=render();assert.equal(ui.busy,true);assert.equal(ui.error,undefined);assert.equal(currentSignal.aborted,false);
 resolveCurrent();await current;assert.equal(render().busy,false);
 permitted=false;ui=render();assert.equal(ui.allowed,false);assert.equal(ui.blocked,true);cleanup();
});
