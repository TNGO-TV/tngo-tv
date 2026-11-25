import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
const modulePath=process.env.TNGO_PLAYWRIGHT_MODULE;
if(!modulePath)throw new Error('Set TNGO_PLAYWRIGHT_MODULE to an isolated Playwright installation.');
const {chromium}=await import(pathToFileURL(resolve(modulePath)).href);
import {createClerkClient} from '@clerk/backend';
import {readFile,writeFile} from 'node:fs/promises';
const [envFile,stateDirectory,origin='http://127.0.0.1:5174']=process.argv.slice(2);
if(!envFile || !stateDirectory || !['127.0.0.1','localhost'].includes(new URL(origin).hostname))throw new Error('Provide fresh development env file, private state directory, and a loopback origin.');
process.loadEnvFile(envFile);
if(!process.env.CLERK_SECRET_KEY?.startsWith('sk_test_'))throw new Error('Development credentials required.');
const clerk=createClerkClient({secretKey:process.env.CLERK_SECRET_KEY});
const accounts=JSON.parse(await readFile(join(stateDirectory,'accounts.json'),'utf8'));
const results=[];const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try {
 for(const account of accounts){
  const profile=await clerk.users.getUser(account.id);
  assert.ok(profile.privateMetadata.tngoAcceptanceRun,'Refusing to use an unlabelled account.');
  const context=await browser.newContext();const page=await context.newPage();
  await page.goto(`${origin}/sign-in`);await page.waitForFunction(()=>window.Clerk?.loaded,{timeout:30000});
  const ticket=await clerk.signInTokens.createSignInToken({userId:account.id,expiresInSeconds:120});
  const login=await page.evaluate(async(token)=>{try{const result=await window.Clerk.client.signIn.create({strategy:'ticket',ticket:token});await window.Clerk.setActive({session:result.createdSessionId});return {status:result.status};}catch(e){return {error:e.errors?.[0]?.code||'login_failed'};}},ticket.token);
  if(login.status!=='complete')throw new Error('Login '+account.role+' '+JSON.stringify(login));
  await page.goto(`${origin}/account`);await page.waitForFunction(()=>window.Clerk?.user);
  const check=await page.evaluate(async()=>{const routes=['/api/account/access','/api/studio/account-inventory','/api/academy-studio/session','/api/brand-studio/channels/brand_b/artwork'];const out={};for(const path of routes){const response=await fetch(path);out[path]={status:response.status,...(path==='/api/account/access'&&response.ok?{access:await response.json()}:{})};}return out;});
  const expected={owner:['Platform owner',200,200,200],viewer:['Viewer',403,403,403],brand:['Brand/channel team member',403,403,403],instructor:['Instructor team member',403,200,403]}[account.role];
  assert.ok(expected,'Unknown test role');assert.equal(check['/api/account/access'].status,200);assert.equal(check['/api/account/access'].access.accountType,expected[0]);
  for(const [i,path] of ['/api/studio/account-inventory','/api/academy-studio/session','/api/brand-studio/channels/brand_b/artwork'].entries())assert.equal(check[path].status,expected[i+1],`${account.role} ${path}`);
  if(account.role==='brand'){
    const scoped=await page.evaluate(async()=>({own:(await fetch('/api/brand-studio/channels/brand_a/artwork')).status,write:(await fetch('/api/brand-studio/channels/brand_a/artwork',{method:'POST'})).status}));
    assert.deepEqual(scoped,{own:200,write:403});check.readOnly=scoped;
  }
  results.push({role:account.role,login:login.status,routes:check});
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForURL('**/sign-in');
  const signedOut=await page.evaluate(async()=>({status:(await fetch('/api/account/access')).status,signedIn:!!window.Clerk?.user}));
  assert.deepEqual(signedOut,{status:401,signedIn:false});results.at(-1).signOut=signedOut;
  await context.close();console.log(JSON.stringify(results.at(-1)));
 }
}catch(e){console.log(JSON.stringify({failure:'BROWSER_ACCEPTANCE_FAILED',message:String(e.message).split('\n')[0].slice(0,250)}));process.exitCode=1;}
finally{await browser.close();await writeFile(join(stateDirectory,'results.json'),JSON.stringify(results,null,2),{mode:0o600});}
