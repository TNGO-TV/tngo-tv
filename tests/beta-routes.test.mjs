import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from './helpers/studios-fixture.mjs';
const apiError=(error,message,status)=>Response.json({error,message},{status});
const forbidden=()=>apiError('FORBIDDEN','Denied',403);
const getD1=()=>{throw Error('Database must not be touched without authentication');};
for(const [file,methods] of [
 ['app/api/studio/beta/route.ts',['GET','POST']],
 ['app/api/studio/beta/import/route.ts',['POST']],
 ['app/api/studio/beta/dispatch/route.ts',['GET','POST']],
 ['app/api/studio/beta/feedback/route.ts',['GET','PATCH']],
 ['app/api/studio/beta/feedback/[id]/screenshot/route.ts',['GET']],
 ['app/api/studio/beta/funnel/route.ts',['GET','POST']],
 ['app/api/studio/beta/purge/route.ts',['POST']],
])test(file+' denies non-owner before D1/R2 access',async()=>{
 const route=await load(file,{requireStudioOwner:async(request,options)=>{if(request.method!=='GET')assert.equal(options?.sameOrigin,true);return {response:forbidden()};},getD1,env:{}});
 for(const method of methods){const response=await route[method](new Request('https://tngo.tv/api/studio/beta',{method}),{params:Promise.resolve({id:'any'})});assert.equal(response.status,403);}
});
for(const [file,methods] of [
 ['app/api/beta/feedback/route.ts',['POST']],
 ['app/api/beta/funnel/route.ts',['POST']],
 ['app/api/beta/accept/route.ts',['POST']],
 ['app/api/account/preferences/route.ts',['GET','PATCH']],
 ['app/api/account/export/route.ts',['GET']],
 ['app/api/account/delete/route.ts',['POST']],
])test(file+' denies signed-out and cross-origin writes before data access',async()=>{
 let sameOrigin=true;const route=await load(file,{getCustomerContext:()=>({user:null}),apiError,requireSameOrigin:()=>sameOrigin?null:forbidden(),getD1});
 for(const method of methods){assert.equal((await route[method](new Request('https://tngo.tv/api/endpoint',{method}))).status,401);if(method!=='GET'){sameOrigin=false;assert.equal((await route[method](new Request('https://tngo.tv/api/endpoint',{method}))).status,403);sameOrigin=true;}}
});
test('beta/account settings returns survive sign-in safely; off-site and token routes stay rejected',async()=>{
 const {safeAccountReturnTo}=await load('lib/auth/customer.ts');assert.equal(safeAccountReturnTo('/beta/accept'),'/beta/accept');assert.equal(safeAccountReturnTo('/account/settings'),'/account/settings');for(const path of ['//attacker.invalid','/beta/invite#invite=secret','/account/settings/unknown'])assert.equal(safeAccountReturnTo(path),'/account');
 const clerk=await load('lib/server/clerk-customer.ts');for(const path of ['/api/beta/feedback','/api/beta/accept','/api/beta/funnel'])assert.equal(clerk.isCustomerPath(path),true);
});
test('SES delivery event endpoint rejects missing credentials without reading body or D1',async()=>{
 const route=await load('app/api/internal/beta/delivery-events/route.ts',{env:{},getD1});assert.equal((await route.POST(new Request('https://tngo.tv/api/internal/beta/delivery-events',{method:'POST'}))).status,401);
});
test('deleted Clerk account is denied before downstream even with gate off',async()=>{
 const env={TNGO_CLERK_ENABLED:'true',BETA_GATE:'off',DB:{prepare:()=>({bind:()=>({first:async()=>({deleted:1})})})}};
 let downstream=false;const route=await load('lib/server/clerk-customer.ts',{clerkConfiguration:()=>({enabled:true,configured:true,publishableKey:'pk_live_fixture',secretKey:'sk_live_fixture',issuer:'https://clerk.fixture.invalid'}),createClerkClient:()=>({authenticateRequest:async()=>({status:'signed-in',isAuthenticated:true,headers:new Headers(),toAuth:()=>({userId:'user_one',sessionStatus:'active',sessionClaims:{iss:'https://clerk.fixture.invalid',azp:'https://tngo.tv'}})}),users:{getUser:async()=>({id:'user_one',banned:false,locked:false,primaryEmailAddressId:'email_one',emailAddresses:[{id:'email_one',emailAddress:'one@fixture.invalid',verification:{status:'verified'}}]})}}),withCustomerContext:async(_ctx,next)=>next()});
 const response=await route.handleCustomerAuthentication(new Request('https://tngo.tv/api/beta/feedback',{headers:{cookie:'__session=fixture'}}),env,async()=>{downstream=true;return new Response('unexpected');});assert.equal(response.status,403);assert.equal(downstream,false);
});
test('TV beta gate accepts only a verified device belonging to an admitted account',async()=>{
 let verified=false,admitted=false,queryCalls=0;const gate=await load('lib/server/beta-gate.ts',{betaGateEnabled:value=>value!=='off',getCustomerContext:()=>({user:null}),resolveViewer:async()=>verified?{authType:'device',userEmail:'one@fixture.invalid'}:null,betaCookieHash:()=>'',findBetaInvite:async()=>null});
 const db={prepare:()=>({bind:(...values)=>{assert.deepEqual(values,['one@fixture.invalid','one@fixture.invalid']);queryCalls++;return {first:async()=>admitted?{allowed:1}:null};}})},request=new Request('https://tngo.tv/api/v1/playback-sessions',{method:'POST',headers:{authorization:'Bearer fixture'}});
 assert.equal((await gate.enforceBetaGate(request,db)).status,403);assert.equal(queryCalls,0);verified=true;assert.equal((await gate.enforceBetaGate(request,db)).status,403);admitted=true;assert.equal(await gate.enforceBetaGate(request,db),null);
});
test('beta owner boundary rejects legacy spoofed identity headers even when Clerk is disabled',async()=>{
 let user=null,calls=0;const service=await load('lib/server/beta-auth.ts',{getCustomerContext:()=>({user}),apiError,requireStudioOwner:async()=>{calls++;return {response:forbidden()};}});
 const request=new Request('https://tngo.tv/api/studio/beta',{headers:{'oai-authenticated-user-email':'owner@fixture.invalid'}});
 assert.equal((await service.requireBetaOwner(request)).response.status,401);assert.equal(calls,0);user={accountUserId:'clerk:user_one',provider:'clerk'};assert.equal((await service.requireBetaOwner(request)).response.status,403);assert.equal(calls,1);
});
