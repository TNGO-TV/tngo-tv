import test from 'node:test';
import assert from 'node:assert/strict';
import { invitationWebURL, parseBetaAccess } from '../src/beta.ts';
import { createTransport } from '../src/transport.ts';
const token = 'a'.repeat(43);
test('invitation links use only the fragment token and never accept roles or redirect targets', () => {
  const expected = `https://tngotv.com/beta/invite#invite=${token}`;
  assert.equal(invitationWebURL(`https://tngo.tv/beta/invite#invite=${token}`), expected);
  assert.equal(invitationWebURL(`tngo-preview://beta/invite#invite=${token}`), expected);
  for (const value of [
    `https://evil.invalid/beta/invite#invite=${token}`, `https://tngo.tv.evil.invalid/beta/invite#invite=${token}`,
    `https://tngo.tv/beta/invite?role=brand#invite=${token}`, `https://tngo.tv/beta/invite#invite=${token}&role=brand`,
    `tngo-preview://beta/invite?next=https://evil.invalid#invite=${token}`, `https://actor@tngo.tv/beta/invite#invite=${token}`,
    `https://tngo.tv/beta/invite#invite=short`, `http://tngo.tv/beta/invite#invite=${token}`,
  ]) assert.equal(invitationWebURL(value), null);
});
test('access is explicit, validated server state; missing or malformed state cannot allow browsing', () => {
  assert.deepEqual(parseBetaAccess({ gate: 'on', accepted: false, role: null, next: null }), { gate: true, accepted: false, role: null, next: null });
  assert.equal(parseBetaAccess({ gate: true, accepted: true, role: 'owner', next: '/studio' }).accepted, true);
  assert.equal(parseBetaAccess({ gate: 'off', accepted: false, role: null, next: null }).gate, false);
  for (const state of [{}, { gate: true, accepted: 'true', role: null, next: null },
    { gate: false, accepted: true, role: 'admin', next: null },
    { gate: false, accepted: true, role: 'brand', next: 'https://evil.invalid' },
  ]) assert.throws(() => parseBetaAccess(state), { code: 'INVALID_RESPONSE' });
});
test('beta access requests carry the session and cannot write to the read endpoint', async () => {
  const calls = [];
  const api = createTransport('https://tngotv.com', async () => 'local-session', async (url, options) => {
    calls.push({ url, options }); return Response.json({ gate: true, accepted: true, role: 'viewer', next: '/social/onboarding' });
  });
  assert.equal((await api.request('/api/beta/access', parseBetaAccess)).accepted, true);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer local-session');
  await assert.rejects(api.request('/api/beta/access', parseBetaAccess, { body: { role: 'brand' }, idempotencyKey: 'x' }), { code: 'FORBIDDEN' });
  assert.equal(calls.length, 1);
});

test('all server staff roles retain access and unknown role/port inputs fail closed', () => {
  for (const role of ['owner', 'platform_owner', 'staff']) {
    assert.deepEqual(parseBetaAccess({ gate: true, accepted: true, role, next: '/studio' }), { gate: true, accepted: true, role, next: '/studio' });
  }
  assert.equal(invitationWebURL(`tngo-preview://beta:444/invite#invite=${token}`), null);
  assert.equal(invitationWebURL(`https://tngo.tv:444/beta/invite#invite=${token}`), null);
});

test('production gate closes initial access, preserves hidden editors during revalidation, and discards revoked access', async () => {
  const { readFile } = await import('node:fs/promises');
  const { default: ts } = await import('typescript');
  const source = await readFile(new URL('../src/beta-gate.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('beta-gate.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getFullText(ast)).join('\n');
  let response = {}, cursor=0, dirty=false; const slots=[];
  const deps = { React: { Fragment: 'fragment' }, h: (type, props, ...children) => ({ type, props:props??{}, children }),
    colors:{deep:'#000'}, View: 'View', SafeAreaView:'SafeAreaView', NativeAccess:{Provider:'NativeAccessProvider'}, Action: 'Action', Copy: 'Copy', Mark: 'Mark', useCallback: fn => fn,
    useState(initial){const index=cursor++;if(!(index in slots))slots[index]=typeof initial==='function'?initial():initial;return [slots[index],value=>{slots[index]=typeof value==='function'?value(slots[index]):value;dirty=true;}];},
    usePublicResource: () => ({ ...response, retry() {} }) };
  const key = crypto.randomUUID(); globalThis[key] = deps;
  const code = ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: 'h' } }).outputText;
  let BetaGate;
  try { ({ BetaGate } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)); }
  finally { delete globalThis[key]; }
  const content = { protected: true };
  const render = (authScreen=false) => {let tree;for(let n=0;n<5;n++){cursor=0;dirty=false;tree=BetaGate({api:{},signedIn:true,signIn(){},children:content,authScreen});if(!dirty)return tree;}throw Error('render loop');};
  const nodes=value=>!value||typeof value!=='object'?[]:Array.isArray(value)?value.flatMap(nodes):[value,...nodes(value.children)];
  const find=(tree,id)=>nodes(tree).find(node=>node.props?.testID===id);
  for (const state of [{}, { error: Error('unavailable') }, { data: { gate: true, accepted: false } }]) {
    response = state; const tree=render(); assert.ok(find(tree,'beta-access-screen'));assert.ok(!find(tree,'beta-protected-content'));
  }
  response={data:{gate:true,accepted:true}};let tree=render();assert.equal(find(tree,'beta-protected-content').children[0],content);
  assert.equal(nodes(tree).find(node=>node.type==='NativeAccessProvider').props.value,true);
  for(const state of [{},{error:Error('unavailable')}]){
    response=state;tree=render();assert.ok(find(tree,'beta-access-screen'));
    const retained=find(tree,'beta-protected-content');assert.equal(retained.children[0],content);assert.equal(retained.props.style.display,'none');
    assert.equal(nodes(tree).find(node=>node.type==='NativeAccessProvider').props.value,false);
  }
  response={data:{gate:true,accepted:true}};assert.equal(find(render(),'beta-protected-content').props.style.display,'flex');
  response={data:{gate:true,accepted:false}};assert.ok(!find(render(),'beta-protected-content'));
  response={};assert.ok(!find(render(),'beta-protected-content'),'revoked editors cannot reappear after a failed read');
  response={data:{gate:false,accepted:false}};assert.ok(find(render(),'beta-protected-content'));
  response={data:{gate:true,accepted:false}};assert.ok(find(render(true),'beta-protected-content'),'authentication remains reachable');
});

test('late initial invite URLs cannot reopen the prompt after background or overwrite a fresh foreground link',async()=>{
 const {readFile}=await import('node:fs/promises'),{default:ts}=await import('typescript');
 const source=await readFile(new URL('../src/beta-gate.tsx',import.meta.url),'utf8');
 const ast=ts.createSourceFile('beta.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const body=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='InviteLinks').getFullText(ast);
 let state=null,mounted=false,cleanup,change,link,resolveInitial;
 const deps={React:{Fragment:'fragment'},h:(type,props,...children)=>({type,props:props??{},children}),Modal:'Modal',View:'View',Mark:'Mark',Copy:'Copy',Action:'Action',colors:{deep:'#000'},invitationWebURL,
  useState:()=>[state,value=>{state=value;}],useEffect:run=>{if(!mounted){mounted=true;cleanup=run();}},
  AppState:{currentState:'active',addEventListener:(_event,callback)=>{change=callback;return{remove(){}};}},
  Linking:{getInitialURL:()=>new Promise(resolve=>{resolveInitial=resolve;}),addEventListener:(_event,callback)=>{link=callback;return{remove(){}};},openURL:async()=>{}}
 };
 const key=crypto.randomUUID();globalThis[key]=deps;let InviteLinks;
 try{const code=ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];${body}`,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,jsxFactory:'h'}}).outputText;
 ({InviteLinks}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`));}finally{delete globalThis[key];}
 const all=value=>!value||typeof value!=='object'?[]:Array.isArray(value)?value.flatMap(all):[value,...all(value.children)];
 const visible=()=>all(InviteLinks({children:null})).find(node=>node.type==='Modal').props.visible;
 assert.equal(visible(),false);change('background');change('active');resolveInitial(`tngo-preview://beta/invite#invite=${token}`);await new Promise(setImmediate);assert.equal(visible(),false);
 link({url:`tngo-preview://beta/invite#invite=${token}`});assert.equal(visible(),true);
 change('background');assert.equal(visible(),false);link({url:`tngo-preview://beta/invite#invite=${token}`});assert.equal(visible(),false);
 cleanup();change('active');link({url:`tngo-preview://beta/invite#invite=${token}`});assert.equal(visible(),false);
});
