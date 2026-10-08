import test from 'node:test';
import assert from 'node:assert/strict';
import {pageTemplateAcceptanceFixture} from './helpers/page-template-acceptance-fixture.mjs';

test('five-template hub resolves actual persisted roles and stable identities without granting authority',async()=>{
 const f=await pageTemplateAcceptanceFixture();try{
  for(const identity of ['owner','editor','viewer','member','signed-out']){
   f.setIdentity(identity);const workspaces=await f.workspace();assert.deepEqual(workspaces.map(w=>w.template.kind),['brand','creator','instructor','business','personal']);
   for(const kind of ['brand','creator','instructor','business']){
    const w=workspaces.find(w=>w.template.kind===kind);
    assert.equal(w.channels.some(c=>c.id===f.channels[kind]),['owner','editor','viewer'].includes(identity));
    if(identity==='viewer')assert.ok(w.channels.every(c=>c.actions.every(a=>a.mode==='read')));
    if(identity==='editor')assert.ok(w.channels.every(c=>c.actions.some(a=>a.mode==='edit')));
   }
   assert.equal(workspaces.at(-1).template.visibility,'private');
  }
  f.setIdentity('editor');f.identity.accountUserId='unrelated-account';
  assert.ok((await f.workspace()).slice(0,4).every(w=>w.channels.length===0));
  f.setIdentity('editor');f.revoke();
  assert.ok((await f.workspace()).slice(0,4).every(w=>w.channels.length===0));
  f.setIdentity('signed-out');await assert.rejects(f.deps.requireCustomerUser('/account/templates'),error=>error.status===302&&error.location==='/sign-in?return_to=%2Faccount%2Ftemplates');
 }finally{f.close();}
});
for(const kind of ['brand','creator','business'])test(kind+' actual scoped profile routes save/reload/CAS and reject viewer/member/forged/revoked writes',async()=>{
 const f=await pageTemplateAcceptanceFixture();try{
  const path=f.profilePath(kind),initial=kind==='brand'?1:0;
  f.setIdentity('editor');
  let response=await f.dispatch(f.request(path,'POST',f.profileDraft(kind,initial)));assert.equal(response.status,200,await response.clone().text());
  const saved=(await response.json()).profile;assert.equal(saved.version,initial+1);
  assert.equal((await(await f.dispatch(f.request(path))).json()).profile.draft.description,f.profileDraft(kind).description);
  assert.equal((await f.dispatch(f.request(path,'POST',f.profileDraft(kind,initial)))).status,409);
  assert.equal((await f.dispatch(f.request(path,'POST',f.profileDraft(kind,initial+1),{origin:'https://foreign.test'}))).status,403);
  for(const actor of ['viewer','member','signed-out']){
   f.setIdentity(actor);
   assert.equal((await f.dispatch(f.request(path))).status,actor==='viewer'?200:actor==='signed-out'?401:403);
   assert.equal((await f.dispatch(f.request(path,'POST',f.profileDraft(kind,initial+1)))).status,actor==='signed-out'?401:403);
  }
  f.setIdentity('editor');f.identity.accountUserId='foreign-account';
  assert.equal((await f.dispatch(f.request(path))).status,403);
  f.setIdentity('editor');f.revoke();
  assert.equal((await f.dispatch(f.request(path,'POST',f.profileDraft(kind,initial+1)))).status,403);
  assert.equal(f.raw.prepare('SELECT version FROM channel_public_profiles WHERE channel_id=?').get(f.channels[kind]).version,initial+1);
 }finally{f.close();}
});
test('Instructor actual course handlers preserve scoped private draft and reject replay conflicts, stale and revoked changes',async()=>{
 const f=await pageTemplateAcceptanceFixture();try{
  f.setIdentity('editor');const key={'idempotency-key':'five-template-course-0001'};
  let response=await f.dispatch(f.request('/api/academy-studio/courses','POST',f.courseBrief,key));assert.equal(response.status,201,await response.clone().text());
  const {course}=await response.json(),path='/api/academy-studio/courses/'+course.id;
  assert.equal((await f.dispatch(f.request('/api/academy-studio/courses','POST',f.courseBrief,key))).status,200);
  assert.equal((await f.dispatch(f.request('/api/academy-studio/courses','POST',{...f.courseBrief,title:'Different private course'},key))).status,409);
  const update={...f.courseBrief,expectedVersion:1,description:'Private teaching details',outcomes:[],audience:'',prerequisites:''};
  response=await f.dispatch(f.request(path,'PATCH',update));assert.equal(response.status,200,await response.clone().text());
  assert.equal((await f.dispatch(f.request(path,'PATCH',update))).status,409);
  const state=await(await f.dispatch(f.request('/api/academy-studio/session'))).json();assert.equal(state.courses[0].description,update.description);assert.equal(state.courses[0].status,'draft');
  for(const actor of ['viewer','member','signed-out']){
   f.setIdentity(actor);assert.equal((await f.dispatch(f.request(path,'PATCH',{...update,expectedVersion:2}))).status,actor==='signed-out'?401:403);
  }
  f.setIdentity('editor');assert.equal((await f.dispatch(f.request('/api/academy-studio/courses/unknown','PATCH',update))).status,404);
  f.revoke();assert.equal((await f.dispatch(f.request(path,'PATCH',{...update,expectedVersion:2}))).status,403);
  assert.equal(f.raw.prepare('SELECT status,version FROM academy_courses WHERE programme_id=?').get(course.id).version,2);
 }finally{f.close();}
});
test('Personal actual account scope stays private across workspace roles, stale edits and account changes',async()=>{
 const f=await pageTemplateAcceptanceFixture();try{
  f.setIdentity('member');const path='/api/account/community-profile',initial=await(await f.dispatch(f.request(path))).json();
  const draft={displayName:'Private member',bio:'Only this account can read this.',interests:[],version:0},headers={'x-tngo-profile-scope':initial.profileScope};
  assert.equal((await f.dispatch(f.request(path,'PUT',draft,headers))).status,200);
  assert.equal((await f.dispatch(f.request(path,'PUT',draft,headers))).status,409);
  for(const actor of ['editor','viewer','owner']){f.setIdentity(actor);const other=await(await f.dispatch(f.request(path))).json();assert.equal(other.profile.displayName,'');assert.notEqual(other.profileScope,initial.profileScope);assert.equal((await f.dispatch(f.request(path,'PUT',draft,headers))).status,409);}
  f.setIdentity('signed-out');assert.equal((await f.dispatch(f.request(path))).status,401);assert.equal((await f.dispatch(f.request(path,'PUT',draft,headers))).status,401);
  f.setIdentity('member');assert.equal((await(await f.dispatch(f.request(path))).json()).profile.bio,draft.bio);
  assert.equal(f.raw.prepare('SELECT count(*) n FROM community_member_profiles').get().n,1);
 }finally{f.close();}
});
