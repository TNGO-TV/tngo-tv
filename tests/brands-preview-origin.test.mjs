import assert from 'node:assert/strict';
import{readFile}from'node:fs/promises';
import test from'node:test';
import vm from'node:vm';
const source=await readFile(new URL('../scripts/acceptance/brands-placeholder-check.mjs',import.meta.url),'utf8');
const guard=source.slice(source.indexOf('const origin='),source.indexOf('function expectedGroups'));
assert(guard.includes('Exact uploaded UUID'));
const version='5a43d6f7-d265-4968-91b6-d4a5610cafb7';
const preview='https://5a43d6f7-tngo-tv.zenas-capetown.workers.dev';
const check=(origin,env={})=>vm.runInNewContext(guard+';reviewedPreview',{URL,process:{argv:['node','check.mjs',origin],env}});
const enabled={TNGO_BRANDS_REVIEWED_PREVIEW:'1',TNGO_BRANDS_PREVIEW_VERSION:version};
test('exact uploaded UUID admits only its fixed-tenant preview',()=>assert.equal(check(preview,enabled),true));
for(const [name,url,env]of[
 ['another version','https://deadbeef-tngo-tv.zenas-capetown.workers.dev',enabled],
 ['another tenant','https://5a43d6f7-tngo-tv.other.workers.dev',enabled],
 ['arbitrary origin','https://example.com',enabled],
 ['malformed UUID',preview,{...enabled,TNGO_BRANDS_PREVIEW_VERSION:'5a43d6f7'}],
 ['missing UUID',preview,{TNGO_BRANDS_REVIEWED_PREVIEW:'1'}],
 ['missing opt-in',preview,{TNGO_BRANDS_PREVIEW_VERSION:version}],
 ['production masquerading as preview','https://tngo.tv',enabled],
])test(name+' fails closed',()=>assert.throws(()=>check(url,env)));
test('normal production mode remains allowed without preview env',()=>assert.equal(check('https://tngo.tv'),false));
test('explicit isolated candidate mode is restricted to loopback',()=>{assert.equal(check('http://127.0.0.1:5182',{TNGO_BRANDS_CANDIDATE_LIVE_MEDIA:'1'}),false);assert.throws(()=>check('https://example.com',{TNGO_BRANDS_CANDIDATE_LIVE_MEDIA:'1'}));});
