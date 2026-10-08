import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFile,readdir } from 'node:fs/promises';
import { load,insert } from './helpers/studios-fixture.mjs';
async function fixture() {
 const raw=new DatabaseSync(':memory:'); raw.exec('PRAGMA foreign_keys=ON');
 for (const file of (await readdir('drizzle')).filter(f=>/^\d.*\.sql$/.test(f)).sort()) {
  raw.exec(await readFile('drizzle/'+file,'utf8'));
  if(file.startsWith('0000_'))insert(raw,'organizations',{id:'org_tngo',slug:'tngo',name:'TNGo',kind:'platform'});
 }
 insert(raw,'organization_memberships',{id:'cap-owner',organization_id:'org_tngo',user_email:'owner@fixture.test',role:'owner',status:'active'});
 insert(raw,'channels',{id:'cap-brand',organization_id:'org_tngo',slug:'cap-brand',name:'Capability Brand',channel_type:'manufacturer',publishing_status:'draft'});
 insert(raw,'channel_studio_workspaces',{channel_id:'cap-brand',organization_id:'org_tngo',status:'active',template_key:'standard_channel_v1',template_version:1,terms_version:'manufacturer_media_terms_v1',created_by:'owner@fixture.test',updated_by:'owner@fixture.test',version:1});
 let beforeBatch;
 class Statement {
  constructor(sql,args=[]){this.sql=sql;this.args=args;}
  bind(...args){return new Statement(this.sql,args);}
  async first(){return raw.prepare(this.sql).get(...this.args)??null;}
  async all(){return {results:raw.prepare(this.sql).all(...this.args)};}
  async run(){return {success:true,meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}};}
 }
 const db={prepare:sql=>new Statement(sql),async batch(statements){
  if(beforeBatch){const fn=beforeBatch;beforeBatch=null;fn();}
  raw.exec('BEGIN IMMEDIATE');try{const out=[];for(const s of statements)out.push(await s.run());raw.exec('COMMIT');return out;}
  catch(e){raw.exec('ROLLBACK');throw e;}
 }};
 const deps={getD1:()=>db,apiError:(error,message,status=400)=>Response.json({error,message},{status}),
  requestId:()=>crypto.randomUUID(),...await load('lib/server/crypto.ts')};
 Object.assign(deps,await load('lib/server/brand-studio.ts',deps));
 const helper=await load('lib/server/brand-capabilities.ts',deps);
 const request=new Request('https://tngo.tv/api/studio/brand-capabilities/cap-brand',{method:'PATCH',headers:{origin:'https://tngo.tv','content-type':'application/json'}});
 const save=(expectedVersion,plan='premium',actor='owner@fixture.test')=>helper.setBrandCapabilities('cap-brand',actor,request,{expectedVersion,plan,reason:'Owner configured capacity for fixture'});
 return {raw,db,deps,helper,request,save,race:fn=>beforeBatch=fn,close:()=>raw.close()};
}
test('server-owned default and Premium capacity are versioned, audited and do not activate billing/publication',async()=>{
 const f=await fixture();try{
  assert.deepEqual(await f.helper.getBrandCapabilities('cap-brand'),{channelId:'cap-brand',plan:'standard',version:0,featuredLimit:3,productLimit:3,source:'default'});
  const premium=await f.save(0);assert.equal(premium.featuredLimit,12);assert.equal(premium.productLimit,12);assert.equal(premium.version,1);
  const audit=JSON.parse(f.raw.prepare("SELECT payload_json FROM channel_audit_events WHERE action='brand_capabilities.configured'").get().payload_json);
  assert.equal(audit.previousPlan,'standard');assert.equal(audit.plan,'premium');assert.equal(audit.billingChanged,false);assert.equal(audit.publicationChanged,false);
  assert.equal(f.raw.prepare("SELECT publishing_status FROM channels WHERE id='cap-brand'").get().publishing_status,'draft');
  const standard=await f.save(1,'standard');assert.equal(standard.featuredLimit,3);assert.equal(standard.version,2);
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM channel_audit_events WHERE action='brand_capabilities.configured'").get().n,2);
 }finally{f.close();}
});
test('cross-company channels, nonowners, untrusted input and stale writes cannot choose Premium',async()=>{
 const f=await fixture();try{
  await assert.rejects(f.save(0,'premium','editor@fixture.test'),e=>e.status===403);
  await assert.rejects(f.helper.setBrandCapabilities('cap-brand','owner@fixture.test',f.request,{expectedVersion:0,plan:'premium',reason:'Forged company input',organizationId:'org_else'}),e=>e.status===400);
  for(const expectedVersion of [-1,1.5,'0',null])await assert.rejects(f.helper.setBrandCapabilities('cap-brand','owner@fixture.test',f.request,{expectedVersion,plan:'premium',reason:'Invalid version test'}),e=>e.status===400);
  insert(f.raw,'organizations',{id:'org_else',slug:'else',name:'Other company',kind:'brand'});
  insert(f.raw,'channels',{id:'else-brand',organization_id:'org_else',slug:'else-brand',name:'Other Brand',channel_type:'manufacturer'});
  await assert.rejects(f.helper.getBrandCapabilities('else-brand'),e=>e.status===404);
  await f.save(0);
  await assert.rejects(f.save(0),e=>e.code==='BRAND_CAPABILITY_VERSION_CONFLICT');
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM brand_capabilities").get().n,1);
 }finally{f.close();}
});
test('revoking owner access during the write cannot create capability or audit evidence',async()=>{
 const f=await fixture();try{
  f.race(()=>f.raw.exec("UPDATE organization_memberships SET status='revoked' WHERE id='cap-owner'"));
  await assert.rejects(f.save(0),e=>e.code==='BRAND_CAPABILITY_VERSION_CONFLICT');
  assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM brand_capabilities').get().n,0);
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM channel_audit_events WHERE action='brand_capabilities.configured'").get().n,0);
 }finally{f.close();}
});
test('migration guards immutable tenant identity, version increments and owner-backed updates',async()=>{
 const f=await fixture();try{
  await f.save(0);
  assert.throws(()=>f.raw.exec("UPDATE brand_capabilities SET version=version+2"));
  assert.throws(()=>f.raw.exec("UPDATE brand_capabilities SET channel_id='other',version=version+1"));
  assert.throws(()=>f.raw.exec("UPDATE brand_capabilities SET updated_by='editor@fixture.test',version=version+1"));
  assert.throws(()=>f.raw.exec('DELETE FROM brand_capabilities'));
  assert.equal(f.raw.prepare('SELECT version FROM brand_capabilities').get().version,1);
 }finally{f.close();}
});
test('audit failure rolls back the capacity change atomically',async()=>{
 const f=await fixture();try{
  f.raw.exec("CREATE TRIGGER fail_cap_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action='brand_capabilities.configured' BEGIN SELECT RAISE(ABORT,'fixture audit failure');END");
  await assert.rejects(f.save(0),/fixture audit failure/);
  assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM brand_capabilities').get().n,0);
 }finally{f.close();}
});
test('owner API rejects nonowner and cross-origin changes before resolving the channel',async()=>{
 const f=await fixture();try{
  let actor='editor@fixture.test';
  const {requireSameOrigin}=await load('lib/server/request.ts',{getD1:()=>f.db,getCustomerContext:()=>null,...await load('lib/server/crypto.ts')});
  const owner=await load('lib/server/studio.ts',{getD1:()=>f.db,apiError:f.deps.apiError,requireSameOrigin,
   requireActor:()=>({actor,response:null}),ownerIdentityAllowed:()=>true});
  const route=await load('app/api/studio/brand-capabilities/[slug]/route.ts',{...f.deps,...f.helper,...owner});
  const context={params:Promise.resolve({slug:'cap-brand'})};
  const req=origin=>new Request(f.request.url,{method:'PATCH',headers:{origin,'content-type':'application/json'},body:JSON.stringify({expectedVersion:0,plan:'premium',reason:'Owner approved fixture capacity'})});
  assert.equal((await route.PATCH(req('https://tngo.tv'),context)).status,403);
  actor='owner@fixture.test';
  assert.equal((await route.PATCH(req('https://evil.example'),context)).status,403);
  assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM brand_capabilities').get().n,0);
  const saved=await route.PATCH(req('https://tngo.tv'),context);
  assert.equal(saved.status,200);assert.equal(saved.headers.get('cache-control'),'private, no-store');
  assert.equal((await saved.json()).capabilities.plan,'premium');
 }finally{f.close();}
});

test('capacity listing is owner-only, company-scoped and paginates without trusting client plans',async()=>{
 const f=await fixture();try{
  let actor='owner@fixture.test';
  const {requireSameOrigin}=await load('lib/server/request.ts',{getD1:()=>f.db,getCustomerContext:()=>null,...await load('lib/server/crypto.ts')});
  const owner=await load('lib/server/studio.ts',{getD1:()=>f.db,apiError:f.deps.apiError,requireSameOrigin,requireActor:()=>({actor,response:null}),ownerIdentityAllowed:()=>true});
  const route=await load('app/api/studio/brand-capabilities/route.ts',{...f.deps,...owner});
  actor='editor@fixture.test';
  assert.equal((await route.GET(new Request('https://tngo.tv/api/studio/brand-capabilities'))).status,403);
  actor='owner@fixture.test';
  assert.equal((await route.GET(new Request('https://tngo.tv/api/studio/brand-capabilities?after=%3Cscript%3E'))).status,400);
  for(let i=0;i<110;i++){
   const id='zz-cap-'+String(i).padStart(3,'0');
   insert(f.raw,'channels',{id,organization_id:'org_tngo',slug:id,name:'Fixture Brand '+i,channel_type:'manufacturer'});
   insert(f.raw,'channel_studio_workspaces',{channel_id:id,organization_id:'org_tngo',status:'active',template_key:'standard_channel_v1',template_version:1,terms_version:'manufacturer_media_terms_v1',created_by:actor,updated_by:actor,version:1});
  }
  const first=await route.GET(new Request('https://tngo.tv/api/studio/brand-capabilities?after=zz-cap'));
  assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'private, no-store');
  const page1=await first.json();assert.equal(page1.channels.length,100);assert.equal(page1.nextAfterId,'zz-cap-099');
  assert.ok(page1.channels.every(c=>c.plan==='standard'&&c.version===0&&!('updated_by' in c)));
  const page2=await(await route.GET(new Request('https://tngo.tv/api/studio/brand-capabilities?after='+page1.nextAfterId))).json();
  assert.equal(page2.channels.length,10);assert.equal(page2.nextAfterId,null);
  assert.equal(new Set([...page1.channels,...page2.channels].map(c=>c.id)).size,110);
 }finally{f.close();}
});
