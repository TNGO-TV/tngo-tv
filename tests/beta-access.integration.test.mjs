import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { load } from './helpers/studios-fixture.mjs';

async function fixture(){
 const raw=new DatabaseSync(':memory:');
 raw.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE channels(id TEXT PRIMARY KEY,organization_id TEXT,channel_type TEXT);
 CREATE TABLE channel_studio_workspaces(channel_id TEXT,organization_id TEXT,status TEXT);
 CREATE TABLE channel_invitations(id TEXT PRIMARY KEY,organization_id TEXT,channel_id TEXT,invited_email TEXT,role TEXT,token_sha256 TEXT,status TEXT,expires_at TEXT,invited_by TEXT,accepted_by TEXT,accepted_at TEXT,revoked_by TEXT,revoked_at TEXT,version INTEGER,created_at TEXT,updated_at TEXT);
 CREATE TABLE channel_memberships(id TEXT PRIMARY KEY,organization_id TEXT,channel_id TEXT,user_email TEXT,account_user_id TEXT,role TEXT,status TEXT,invitation_id TEXT,invited_by TEXT,invited_at TEXT,activated_by TEXT,activated_at TEXT,version INTEGER,created_at TEXT,updated_at TEXT);
 CREATE UNIQUE INDEX channel_user_unique ON channel_memberships(channel_id,account_user_id);
 CREATE TABLE organization_memberships(organization_id TEXT,user_email TEXT,role TEXT,status TEXT);
 INSERT INTO channels VALUES('brand-a','org_tngo','manufacturer');
 INSERT INTO channel_studio_workspaces VALUES('brand-a','org_tngo','active');`);
 raw.exec(await readFile(new URL('../drizzle/0100_beta_access.sql',import.meta.url),'utf8'));
 class Statement {
  constructor(sql,args=[]){this.sql=sql;this.args=args;}
  bind(...args){return new Statement(this.sql,args);}
  async first(){return raw.prepare(this.sql).get(...this.args)??null;}
  async all(){return {results:raw.prepare(this.sql).all(...this.args)};}
  async run(){return {meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}};}
 }
 const db={prepare:sql=>new Statement(sql),async batch(statements){raw.exec('BEGIN');try{const out=[];for(const s of statements)out.push(await s.run());raw.exec('COMMIT');return out;}catch(e){raw.exec('ROLLBACK');throw e;}}};
 const domain=await load('lib/domain/beta.ts'),crypto=await load('lib/server/crypto.ts');
 class BrandStudioInputError extends Error{constructor(code,message,status=400){super(message);Object.assign(this,{code,status});}}
 const service=await load('lib/server/beta-access.ts',{...domain,...crypto,BrandStudioInputError});
 let user=null,ownerAllowed=false;
 const gate=await load('lib/server/beta-gate.ts',{...domain,...service,getCustomerContext:()=>({user}),ownerIdentityAllowed:()=>ownerAllowed});
 const issue=(extra={})=>service.issueBetaInvite(db,{email:'invitee@fixture.invalid',role:'viewer',...extra},'owner@fixture.invalid');
 return {raw,db,domain,service,gate,issue,hash:crypto.sha256Hex,setUser:value=>{user=value;},allowOwner:()=>{ownerAllowed=true;}};
}
const user={email:'invitee@fixture.invalid',accountUserId:'clerk:user_invitee'};

test('invites last fourteen days and are single-use even under concurrent acceptance',async()=>{
 const f=await fixture(),invite=await f.issue(),hash=await f.hash(invite.token);
 assert.ok(Math.abs(Date.parse(invite.expiresAt)-Date.now()-14*86400000)<1000);
 assert.equal(f.raw.prepare('SELECT token_hash FROM beta_invites').get().token_hash,hash);
 assert.equal(invite.token.length,43);
 const results=await Promise.allSettled([f.service.acceptBetaInvite(f.db,hash,user),f.service.acceptBetaInvite(f.db,hash,user)]);
 assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM beta_invites WHERE status='accepted'").get().n,1);
 f.raw.close();
});

test('expired and revoked tokens fail and revoke cannot consume an accepted grant',async()=>{
 for(const status of ['expired','revoked']){
  const f=await fixture(),invite=await f.issue(),hash=await f.hash(invite.token);
  if(status==='expired')f.raw.prepare('UPDATE beta_invites SET expires_at=?').run('2000-01-01T00:00:00.000Z');
  else await f.service.revokeBetaInvite(f.db,invite.id);
  await assert.rejects(f.service.acceptBetaInvite(f.db,hash,user),{code:'INVITATION_UNAVAILABLE'});f.raw.close();
 }
});

test('wrong email cannot consume an invite; client role cannot alter the server grant',async()=>{
 const f=await fixture(),invite=await f.issue(),hash=await f.hash(invite.token);
 await assert.rejects(f.service.acceptBetaInvite(f.db,hash,{...user,email:'other@fixture.invalid'}),{code:'INVITATION_EMAIL_MISMATCH'});
 const result=await f.service.acceptBetaInvite(f.db,hash,{...user,role:'owner'});
 assert.deepEqual(result,{role:'viewer',next:'/social/onboarding'});
 await assert.rejects(f.service.revokeBetaInvite(f.db,invite.id));f.raw.close();
});

test('Brand acceptance uses existing channel membership and blocks legacy partial consumption',async()=>{
 const f=await fixture(),invite=await f.issue({role:'brand',brand:'brand-a'}),hash=await f.hash(invite.token);
 assert.throws(()=>f.raw.prepare("UPDATE channel_invitations SET status='accepted',accepted_by=?").run(user.email),/BETA_ACCEPTANCE_REQUIRED/);
 assert.deepEqual(await f.service.acceptBetaInvite(f.db,hash,user),{role:'brand',next:'/brand-studio'});
 const membership=f.raw.prepare('SELECT * FROM channel_memberships').get();
 assert.equal(membership.account_user_id,user.accountUserId);assert.equal(membership.role,'brand_admin');assert.equal(membership.channel_id,'brand-a');
 assert.equal(f.raw.prepare('SELECT status FROM channel_invitations').get().status,'accepted');f.raw.close();
});

test('Brand transaction rolls back grant if membership conflicts, legacy revocation closes beta grant',async()=>{
 const f=await fixture(),invite=await f.issue({role:'brand',brand:'brand-a'}),hash=await f.hash(invite.token);
 f.raw.prepare("INSERT INTO channel_memberships(id,channel_id,account_user_id) VALUES('already','brand-a',?)").run(user.accountUserId);
 await assert.rejects(f.service.acceptBetaInvite(f.db,hash,user),{code:'INVITATION_CONFLICT'});
 assert.equal(f.raw.prepare('SELECT status FROM beta_invites').get().status,'invited');
 assert.equal(f.raw.prepare('SELECT status FROM channel_invitations').get().status,'pending');
 f.raw.prepare("UPDATE channel_invitations SET status='revoked',updated_at=?").run(new Date().toISOString());
 assert.equal(f.raw.prepare('SELECT status FROM beta_invites').get().status,'revoked');f.raw.close();
});

test('gate defaults on, off bypasses, public legal and age routes stay public; fake identity headers do not grant access',async()=>{
 const f=await fixture();
 for(const path of ['/watch','/watch.rsc','/api/social/feed','/sign-up']){
  const response=await f.gate.enforceBetaGate(new Request('https://fixture.invalid'+path,{headers:{'oai-authenticated-user-email':user.email}}),f.db);
  assert.ok(response);assert.ok([303,403].includes(response.status));
 }
 for(const path of ['/legal/privacy','/age-gate','/request-access','/sign-in','/api/beta/waitlist'])assert.equal(await f.gate.enforceBetaGate(new Request('https://fixture.invalid'+path),f.db),null);
 assert.equal(await f.gate.enforceBetaGate(new Request('https://fixture.invalid/watch'),f.db,'off'),null);
 f.raw.close();
});

test('accepted grants bind account ID; pending cookie is checked each time; owner and staff bypass',async()=>{
 const f=await fixture(),invite=await f.issue(),hash=await f.hash(invite.token),req=new Request('https://fixture.invalid/watch',{headers:{cookie:`tngo_beta_invite=${hash}`}});
 assert.equal((await f.gate.enforceBetaGate(req,f.db)).status,303);assert.equal(await f.gate.enforceBetaGate(new Request('https://fixture.invalid/sign-up',{headers:{cookie:`tngo_beta_invite=${hash}`}}),f.db),null);
 await f.service.revokeBetaInvite(f.db,invite.id);assert.equal((await f.gate.enforceBetaGate(req,f.db)).status,303);
 const next=await f.issue();await f.service.acceptBetaInvite(f.db,await f.hash(next.token),user);f.setUser(user);
 assert.equal(await f.gate.enforceBetaGate(new Request(req.url),f.db),null);
 f.setUser({...user,accountUserId:'clerk:user_other'});assert.equal((await f.gate.enforceBetaGate(new Request(req.url),f.db)).status,303);
 f.raw.prepare("INSERT INTO organization_memberships VALUES('org_tngo',?,'staff','active')").run(user.email);
 assert.equal(await f.gate.enforceBetaGate(new Request(req.url),f.db),null);f.raw.close();
});

test('waitlist rate limits IP and email and preserves requests when mail is unavailable',async()=>{
 const f=await fixture(),mail={send:async()=>{throw Error('unavailable');}};
 await f.service.requestBetaAccess(f.db,{email:user.email,role:'creator'},'203.0.113.1',mail,'owner@fixture.invalid');
 await f.service.requestBetaAccess(f.db,{email:user.email,role:'creator'},'203.0.113.1',mail,'owner@fixture.invalid');
 await assert.rejects(f.service.requestBetaAccess(f.db,{email:user.email,role:'creator'},'203.0.113.2',mail,'owner@fixture.invalid'),{code:'RATE_LIMITED'});
 assert.equal(f.raw.prepare('SELECT count(*) n FROM beta_waitlist').get().n,1);assert.equal(f.raw.prepare('SELECT notified_at FROM beta_waitlist').get().notified_at,null);
 for(let i=0;i<3;i++)await f.service.requestBetaAccess(f.db,{email:`person${i}@fixture.invalid`,role:'viewer'},'203.0.113.1',mail,'owner@fixture.invalid');
 await assert.rejects(f.service.requestBetaAccess(f.db,{email:'last@fixture.invalid',role:'viewer'},'203.0.113.1',mail,'owner@fixture.invalid'),{code:'RATE_LIMITED'});f.raw.close();
});
test('each accepted role lands on its real onboarding route using the stored grant',async()=>{
 for(const [role,next] of [['viewer','/social/onboarding'],['brand','/brand-studio'],['creator','/creators/onboarding'],['instructor','/academy/teach/onboarding']]){
  const f=await fixture(),invite=await f.issue({role,brand:role==='brand'?'brand-a':undefined});
  assert.deepEqual(await f.service.acceptBetaInvite(f.db,await f.hash(invite.token),{...user,role:'owner'}),{role,next});f.raw.close();
 }
});
test('accept route ignores role overrides in the URL and JSON body',async()=>{
 const f=await fixture(),invite=await f.issue(),hash=await f.hash(invite.token);
 const route=await load('app/api/beta/accept/route.ts',{...f.service,getD1:()=>f.db,getCustomerContext:()=>({user}),betaCookieHash:()=>hash,env:{},sendTngoEmail:async()=>({messageId:'ack'}),recordBetaFunnel:async()=>{},requireSameOrigin:()=>null,apiError:(error,message,status)=>Response.json({error,message},{status}),brandStudioError:()=>new Response(null,{status:500})});
 const response=await route.POST(new Request('https://fixture.invalid/api/beta/accept?role=owner',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({role:'owner'})}));assert.equal(response.status,201);assert.deepEqual(await response.json(),{role:'viewer',next:'/social/onboarding'});f.raw.close();
});
