import {createClerkClient} from '@clerk/backend';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
const [action,envFile,stateDirectory]=process.argv.slice(2);
if(!['create','cleanup'].includes(action)||!envFile||!stateDirectory)throw new Error('Usage: development-accounts.mjs create|cleanup FRESH_ENV_FILE PRIVATE_STATE_DIRECTORY');
process.loadEnvFile(envFile);
const pk=process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY||process.env.CLERK_PUBLISHABLE_KEY;
if(!pk?.startsWith('pk_test_')||!process.env.CLERK_SECRET_KEY?.startsWith('sk_test_')||Buffer.from(pk.slice(8),'base64').toString()!=='unique-gopher-2486.clerk.accounts.dev$')throw new Error('Wrong test instance');
const clerk=createClerkClient({secretKey:process.env.CLERK_SECRET_KEY,publishableKey:pk});
const run=Date.now();const users=[];
await mkdir(stateDirectory,{recursive:true,mode:0o700});
if(action==='cleanup'){
 const records=JSON.parse(await readFile(join(stateDirectory,'accounts.json'),'utf8'));let removed=0;
 for(const record of records){const user=await clerk.users.getUser(record.id);if(!user.privateMetadata.tngoAcceptanceRun || !user.emailAddresses.some(e=>e.emailAddress===record.email && e.emailAddress.includes('+clerk_test@')))throw new Error('Refusing to remove unlabelled account');await clerk.users.deleteUser(record.id);removed++;}
 await writeFile(join(stateDirectory,'cleanup.json'),JSON.stringify({removed,provider:'Clerk development'}),{mode:0o600});console.log(JSON.stringify({removed}));process.exit(0);
}
try{await readFile(join(stateDirectory,'accounts.json'));throw new Error('Use an empty state directory to avoid losing cleanup references');}catch(e){if(e.code!=='ENOENT')throw e;}
try{
 for(const role of ['owner','viewer','brand','instructor']){
  const email=`tngo-${run}-${role}+clerk_test@example.com`;const password=`Tngo!${crypto.randomUUID()}aA9`;
  const user=await clerk.users.createUser({emailAddress:[email],password,firstName:'TNGO Acceptance',lastName:role,skipPasswordChecks:true,privateMetadata:{tngoAcceptanceRun:String(run)}});
  users.push({role,id:user.id,email,password});await writeFile(join(stateDirectory,'accounts.json'),JSON.stringify(users),{mode:0o600});
 }
 await writeFile(join(stateDirectory,'runtime.env'),`CLERK_PUBLISHABLE_KEY=${pk}\nCLERK_SECRET_KEY=${process.env.CLERK_SECRET_KEY}\nTNGO_CLERK_ENABLED=true\nTNGO_CLERK_OWNER_USER_ID=${users[0].id}\n`,{mode:0o600});
 console.log(JSON.stringify({created:users.length,instance:'TNGO development',realProvider:true}));
}catch(e){console.log(JSON.stringify({error:'CLERK_TEST_SETUP_FAILED',code:e.errors?.[0]?.code||e.code||'unknown'}));process.exitCode=1;}
