import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { load } from './helpers/studios-fixture.mjs';
async function fixture() {
 const raw=new DatabaseSync(':memory:');raw.exec(await readFile('drizzle/0040_community_member_profiles.sql','utf8'));
 const db={prepare(sql){return {bind(...args){return {async first(){return raw.prepare(sql).get(...args)??null;},async run(){return {meta:{changes:Number(raw.prepare(sql).run(...args).changes)}};}};}};}};
 const limits=await load('lib/domain/content-limits.ts');const domain=await load('lib/domain/community-profile.ts',limits);
 const cryptoHelpers=await load('lib/server/crypto.ts');
 const service=await load('lib/server/community-profile.ts',{getD1:()=>db,...domain,...cryptoHelpers});
 let user={accountUserId:'clerk:user_A',email:'private@example.test'};
 const requests=await load('lib/server/request.ts',{getCustomerContext:()=>({user})});
 const studio=await load('lib/server/brand-studio.ts');
 const route=await load('app/api/account/community-profile/route.ts',{...domain,...service,...requests,...studio,getCustomerContext:()=>({user})});
 const input={displayName:'Sporting Member',bio:'Learning and connecting.',interests:['sport-shooting'],version:0};
 const request=(data=input,origin='https://tngo.tv')=>new Request('https://tngo.tv/api/account/community-profile',{method:'PUT',headers:{origin,'content-type':'application/json','x-tngo-profile-scope':createHash('sha256').update(JSON.stringify(['tngo-private-community-profile-v1',user?.accountUserId??''])).digest('hex')},body:typeof data==='string'?data:JSON.stringify(data)});
 return {raw,service,route,input,request,setUser(value){user=value;}};
}
test('private profiles persist, remain isolated by account, and never default to email or legal name',async()=>{
 const f=await fixture();try {
 assert.deepEqual(await f.service.getCommunityProfile('clerk:user_A'),{displayName:'',bio:'',interests:[],version:0});
 assert.equal((await f.route.PUT(f.request())).status,200);
 const response=await f.route.GET();assert.equal(response.headers.get('cache-control'),'private, no-store');
 const data=await response.json();assert.equal(data.profile.displayName,f.input.displayName);assert.equal(data.profile.version,1);assert.equal(JSON.stringify(data).includes('private@example.test'),false);
 f.setUser({accountUserId:'clerk:user_B',email:'other@example.test'});assert.equal((await (await f.route.GET()).json()).profile.version,0);
 await f.route.PUT(f.request({...f.input,displayName:'Another Member'}));assert.equal((await f.service.getCommunityProfile('clerk:user_A')).displayName,f.input.displayName);
 }finally{f.raw.close();}
});
test('stale create and update fail without overwriting saved data',async()=>{
 const f=await fixture();try {
 await f.route.PUT(f.request());assert.equal((await f.route.PUT(f.request())).status,409);
 assert.equal((await f.route.PUT(f.request({...f.input,version:1,displayName:'Updated Member'}))).status,200);
 assert.equal((await f.route.PUT(f.request({...f.input,version:1,displayName:'Stale Window'}))).status,409);
 assert.equal((await f.service.getCommunityProfile('clerk:user_A')).displayName,'Updated Member');
 }finally{f.raw.close();}
});
test('authentication, same-origin and bounded request body enforced',async()=>{
 const f=await fixture();try {
 assert.equal((await f.route.PUT(f.request(f.input,'https://other.test'))).status,403);
 assert.equal((await f.route.PUT(f.request('x'.repeat(5000)))).status,413);
 assert.equal((await f.route.PUT(f.request('{'))).status,400);
 f.setUser(null);assert.equal((await f.route.GET()).status,401);assert.equal((await f.route.PUT(f.request())).status,401);
 assert.equal(f.raw.prepare('SELECT count(*) AS n FROM community_member_profiles').get().n,0);
 }finally{f.raw.close();}
});
test('rejects identity grants, foreign account IDs, invalid interests and malformed profiles',async()=>{
 const f=await fixture();try {
 for(const change of [{verified:true},{accountUserId:'clerk:user_B'},{membership:'paid'},{interests:['unknown']},{interests:['precision','precision']},{displayName:'x'},{displayName:'Invisible\u200bName'},{bio:'x'.repeat(301)},{displayName:'x'.repeat(31)},{version:-1}])assert.equal((await f.route.PUT(f.request({...f.input,...change}))).status,400);
 assert.equal(f.raw.prepare('SELECT count(*) AS n FROM community_member_profiles').get().n,0);
 }finally{f.raw.close();}
});
