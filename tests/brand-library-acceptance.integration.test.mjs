import test from 'node:test';
import assert from 'node:assert/strict';
import {brandLibraryAcceptanceFixture} from './helpers/brand-library-acceptance-fixture.mjs';
const saveBody={expectedVersion:0,category:'general',videoFormat:'standard',showOnChannel:true};
async function publish(f){
 const r=await f.dispatch(f.request('/api/studio/brand-public-profiles/'+f.slug,'POST',{expectedVersion:1,action:'publish',officialChannelDisclosure:'Synthetic acceptance fixture only.'}));
 assert.equal(r.status,200);
}
test('actual owner capacity route persists Premium without publishing or allowing editor escalation',async()=>{
 const f=await brandLibraryAcceptanceFixture();try{
  const path='/api/studio/brand-capabilities/'+f.slug;
  assert.equal((await f.dispatch(f.request(path,'PATCH',{expectedVersion:0,plan:'premium',reason:'Synthetic owner Premium acceptance'}))).status,200);
  assert.equal((await f.deps.getBrandCapabilities(f.channelId)).featuredLimit,12);
  assert.equal((await f.deps.getBrandCapabilities(f.channelId)).productLimit,12);
  assert.equal((await f.dispatch(f.request('/api/v1/channels/'+f.slug+'/official-media'))).status,404);
  f.setIdentity('editor');
  assert.equal((await f.dispatch(f.request(path,'PATCH',{expectedVersion:1,plan:'premium',reason:'Editor cannot grant capacity'}))).status,403);
  assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM channel_audit_events WHERE action=?').get('brand_capabilities.configured').n,1);
 }finally{f.close();}
});
test('actual Brand guard binds account identity, channel, role and request origin before selection writes',async()=>{
 const f=await brandLibraryAcceptanceFixture();try{
  await publish(f);f.setIdentity('editor');
  assert.equal((await f.dispatch(f.request(f.categoryPath('featured_01'),'PATCH',saveBody))).status,200);
  const count=f.raw.prepare('SELECT COUNT(*) n FROM channel_audit_events').get().n;
  f.identity.accountUserId='another-account-same-email';
  assert.equal((await f.dispatch(f.request(f.categoryPath('featured_02'),'PATCH',saveBody))).status,403);
  f.setIdentity('editor');
  const foreignOrigin=new Request('http://fixture.test'+f.categoryPath('featured_02'),{method:'PATCH',headers:{origin:'http://foreign.test','content-type':'application/json'},body:JSON.stringify(saveBody)});
  assert.equal((await f.dispatch(foreignOrigin)).status,403);
  assert.equal((await f.dispatch(f.request(f.categoryPath('featured_02').replace(f.slug,'pof-usa'),'PATCH',saveBody))).status,403);
  f.setIdentity('viewer');assert.equal((await f.dispatch(f.request(f.categoryPath('featured_02'),'PATCH',saveBody))).status,403);
  f.setIdentity('signed-out');assert.equal((await f.dispatch(f.request(f.categoryPath('featured_02'),'PATCH',saveBody))).status,401);
  assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM channel_audit_events').get().n,count);
  assert.equal((await f.deps.getVideoDetails(f.channelId,'featured_02')).version,0);
 }finally{f.close();}
});
test('actual selection CAS and public projection preserve private media and fail after workspace suspension',async()=>{
 const f=await brandLibraryAcceptanceFixture();try{
  await publish(f);f.setIdentity('editor');
  assert.equal((await f.dispatch(f.request(f.categoryPath('featured_01'),'PATCH',saveBody))).status,200);
  assert.equal((await f.dispatch(f.request(f.categoryPath('featured_01'),'PATCH',saveBody))).status,409);
  assert.equal((await f.dispatch(f.request(f.categoryPath('private_01'),'PATCH',saveBody))).status,409);
  const projection=await (await f.dispatch(f.request('/api/v1/channels/'+f.slug+'/official-media'))).json();
  assert.equal(projection.items.find(i=>i.id==='featured_01').showOnChannel,true);
  assert.equal(projection.items.some(i=>i.id==='private_01'),false);
  assert.doesNotMatch(JSON.stringify(projection),/sales@brand.example|fixture-owner|storage_key/);
  f.raw.prepare("UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?").run(f.channelId);
  assert.equal((await f.dispatch(f.request(f.categoryPath('featured_02'),'PATCH',saveBody))).status,403);
  assert.equal((await f.dispatch(f.request('/api/v1/channels/'+f.slug+'/official-media'))).status,404);
  assert.equal((await f.deps.getVideoDetails(f.channelId,'featured_02')).version,0);
 }finally{f.close();}
});
