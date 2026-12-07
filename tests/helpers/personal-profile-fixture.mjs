import {DatabaseSync} from 'node:sqlite';
import {AsyncLocalStorage} from 'node:async_hooks';
import {readFile,readdir} from 'node:fs/promises';
import {load,insert} from './studios-fixture.mjs';

export const personalOrigin='http://127.0.0.1:5197';
export async function personalProfileFixture() {
 const raw=new DatabaseSync(':memory:');raw.exec('PRAGMA foreign_keys=ON');
 for(const file of (await readdir(new URL('../../drizzle/',import.meta.url))).filter(f=>/^\d.*\.sql$/.test(f)).sort()){
  raw.exec(await readFile(new URL('../../drizzle/'+file,import.meta.url),'utf8'));
  if(file.startsWith('0000_'))insert(raw,'organizations',{id:'org_tngo',slug:'tngo',name:'TNGO',kind:'platform'});
 }
 // Membership is by invitation only: both fixture members hold an accepted invitation.
 for(const name of ['A','B'])raw.prepare("INSERT INTO invitations(id,email,role,token_hash,status,expires_at,invited_by,accepted_user_id,accepted_at,claim_id,created_at,updated_at) VALUES(?,?,'viewer',?,'accepted','2099-01-01T00:00:00.000Z','owner',?,'2026-12-07T00:00:00.000Z',?,'2026-12-07T00:00:00.000Z','2026-12-07T00:00:00.000Z')").run('invite_'+name,'personal-'+name.toLowerCase()+'@fixture.test',name.repeat(64).toLowerCase(),'clerk:user_personal'+name,'claim_'+name);
 let readFailure=false;
 class Statement{
  constructor(sql,args=[]){this.sql=sql;this.args=args;}
  bind(...args){return new Statement(this.sql,args);}
  async first(){if(readFailure&&/FROM community_member_profiles/i.test(this.sql))throw Error('private fixture database details');return raw.prepare(this.sql).get(...this.args)??null;}
  async all(){return {results:raw.prepare(this.sql).all(...this.args)};}
  async run(){return {success:true,meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}};}
 }
 let tail=Promise.resolve();
 const db={withSession:()=>db,prepare:sql=>new Statement(sql),batch(statements){const task=tail.then(async()=>{raw.exec('BEGIN IMMEDIATE');try{const results=[];for(const s of statements)results.push(await s.run());raw.exec('COMMIT');return results;}catch(e){raw.exec('ROLLBACK');throw e;}});tail=task.catch(()=>{});return task;}};
 const context=await load('lib/server/customer-context.ts',{AsyncLocalStorage});
 const deps={getD1:()=>db,...context};
 for (const path of [
   "lib/server/crypto.ts",
   "lib/server/request.ts",
   "lib/server/brand-studio.ts",
   "lib/domain/content-limits.ts",
   "lib/domain/community-profile.ts",
   "lib/server/community-profile.ts",
   "lib/domain/community-verification.ts",
   "lib/server/community-verification-state.ts",
   "lib/server/community-verification.ts",
   "lib/domain/newsletter-preferences.ts",
   "lib/server/newsletter-preferences.ts",
   "lib/server/json-body.ts",
   "lib/domain/invitations.ts",
   "lib/domain/membership-plans.ts",
   "lib/server/invitations.ts",
 ])
   Object.assign(deps, await load(path, deps));
 const profiles=await load('app/api/account/community-profile/route.ts',deps);
 const verifications=await load('app/api/account/community-verification/route.ts',deps);
 const newsletter=await load('app/api/v1/newsletter-preferences/route.ts',deps);
 const profilesBySubject=Object.fromEntries(['A','B'].map(name=>['user_personal'+name,{
  id:'user_personal'+name,banned:false,locked:false,primaryEmailAddressId:'email_'+name,
  emailAddresses:[{id:'email_'+name,emailAddress:'personal-'+name.toLowerCase()+'@fixture.test',verification:{status:'verified'}}],
  firstName:'Private',lastName:'Legal '+name
 }]));
 const revoked=new Set();
 const env={TNGO_CLERK_ENABLED:'true',CLERK_PUBLISHABLE_KEY:'pk_test_'+Buffer.from('fixture.clerk.accounts.dev$').toString('base64'),CLERK_SECRET_KEY:'sk_test_inertpersonalfixture'};
 const configuration=await load('lib/server/clerk-configuration.ts');
 const auth=await load('lib/server/clerk-customer.ts',{...context,...configuration,createClerkClient:()=>({
  async authenticateRequest(request){
   const session=/(?:^|;\s*)__session=([^;]*)/.exec(request.headers.get('cookie')??'')?.[1];
   const id=session==='fixture_A'?'user_personalA':session==='fixture_B'?'user_personalB':null;
   const valid=id&&!revoked.has(session);
   return {status:valid?'signed-in':'signed-out',isAuthenticated:Boolean(valid),headers:new Headers(),
    toAuth:()=>valid?{userId:id,sessionStatus:'active',sessionClaims:{iss:'https://fixture.clerk.accounts.dev',azp:personalOrigin}}:{userId:null}};
  },users:{getUser:async id=>structuredClone(profilesBySubject[id])}
 })});
 const viewer=await load('app/viewers/[slug]/page.tsx',{notFound(){throw Object.assign(new Error('Not found'),{status:404});}});
 async function dispatch(request){
  const path=new URL(request.url).pathname;
  return auth.handleCustomerAuthentication(request,env,async()=>{
   const route=path==='/api/account/community-profile'?profiles:path==='/api/account/community-verification'?verifications:path==='/api/v1/newsletter-preferences'?newsletter:null;
   if(route){const handler=route[request.method];return handler?handler(request):new Response(null,{status:405});}
   if(/^\/viewers\/[^/]+\/?$/.test(path)){
    try{await viewer.default({params:Promise.resolve({slug:decodeURIComponent(path.split('/')[2])})});throw Error('Personal public route must not render a profile');}
    catch(error){if(error.status!==404)throw error;return new Response('Not found',{status:404,headers:{'cache-control':'no-store','content-type':'text/plain'}});}
   }
   return new Response('Not found',{status:404});
  });
 }
 const request=(path='/api/account/community-profile',{account='A',method='GET',body,headers={}}={})=>new Request(personalOrigin+path,{
  method,headers:{...(account?{cookie:'__session=fixture_'+account}:{}),...(method==='GET'?{}:{origin:personalOrigin,'content-type':'application/json'}),...headers},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})
 });
 const read=async(account='A')=>{const response=await dispatch(request(undefined,{account}));if(!response.ok)throw Error('Profile fixture read '+response.status);return response.json();};
 const save=async(profile,profileScope,account='A')=>dispatch(request(undefined,{account,method:'PUT',body:profile,headers:{'x-tngo-profile-scope':profileScope}}));
 const snapshot=()=>Object.fromEntries(raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'community_member_profiles' ORDER BY name").all().map(({name})=>[name,raw.prepare('SELECT count(*) AS n FROM "'+name.replaceAll('"','""')+'"').get().n]));
 return {raw,db,deps,dispatch,request,read,save,snapshot,revoked,profilesBySubject,
  failReads(value){readFailure=value;},
  failWrites(value){raw.exec('DROP TRIGGER IF EXISTS personal_fixture_write_failure');if(value)raw.exec("CREATE TRIGGER personal_fixture_write_failure BEFORE UPDATE ON community_member_profiles BEGIN SELECT RAISE(ABORT,'private fixture write failure'); END");},
  close(){raw.close();}
 };
}
