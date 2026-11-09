// Disposable full-application browser fixture. Never uses hosted variables or storage.
import {readFile,readdir,mkdir,mkdtemp,writeFile}from'node:fs/promises';
import {DatabaseSync}from'node:sqlite';
import {createHash}from'node:crypto';
import {spawn}from'node:child_process';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');process.chdir(root);
const config=JSON.parse(await readFile('dist/server/wrangler.json','utf8'));
if(JSON.stringify(config.vars)!=='{}'||config.d1_databases[0].database_id!=='00000000-0000-4000-8000-000000000000')throw Error('Only disposable local configuration is allowed');
const portProbe=createServer();await new Promise((resolve,reject)=>{portProbe.once('error',reject);portProbe.listen(4177,'127.0.0.1',resolve);});await new Promise(resolve=>portProbe.close(resolve));
await mkdir('.sites-runtime/h5p-browser',{recursive:true});const state=await mkdtemp(root+'/.sites-runtime/h5p-browser/state-');
process.env.XDG_CONFIG_HOME=state+'/config';process.env.WRANGLER_LOG_PATH=state+'/wrangler.log';process.env.WRANGLER_SEND_METRICS='false';
const {getPlatformProxy}=await import(root+'/node_modules/wrangler/wrangler-dist/cli.js');
console.log('Initializing disposable bindings');
const proxy=await getPlatformProxy({configPath:root+'/dist/server/wrangler.json',persist:{path:state+'/v3'},envFiles:[],remoteBindings:false});
try{
await proxy.env.DB.prepare('CREATE TABLE h5p_browser_local_identity(id INTEGER)').run();
const dir=state+'/v3/d1/miniflare-D1DatabaseObject',file=(await readdir(dir)).find(f=>f.endsWith('.sqlite')&&f!=='metadata.sqlite');
if(!file)throw Error('Disposable local D1 identity is missing');
const databasePath=dir+'/'+file;const db=new DatabaseSync(databasePath);db.exec('PRAGMA foreign_keys=ON;DROP TABLE h5p_browser_local_identity;');
for(const name of(await readdir('drizzle')).filter(n=>/^\d{4}_.+\.sql$/.test(n)).sort())db.exec(await readFile('drizzle/'+name,'utf8'));
db.exec(`INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform');
INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('instructor_channel','org_tngo','instructor-acceptance','Instructor','instructor','verified','active');
INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by) VALUES('instructor_channel','org_tngo','active','channel_media_terms_v1','owner@tngo.test','owner@tngo.test');
INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,accepted_by,accepted_at) VALUES('instructor_invite','org_tngo','instructor_channel','instructor@tngo.test','brand_editor','${'a'.repeat(64)}','accepted','2099-01-01','owner@tngo.test','instructor@tngo.test',CURRENT_TIMESTAMP);
INSERT INTO channel_memberships(id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at) VALUES('instructor_member','org_tngo','instructor_channel','instructor@tngo.test','instructor','brand_editor','active','instructor_invite','owner@tngo.test',CURRENT_TIMESTAMP,'owner@tngo.test',CURRENT_TIMESTAMP);
INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('h5p_owner','org_tngo','owner@tngo.test','owner','active');
INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status) VALUES('course','org_tngo','firearms-101','instructor','course','Course','draft');
INSERT INTO lessons(id,course_id,title,kind,sequence) VALUES('slides','course','Slides','slides',1),('quiz','course','Quiz','quiz',2),('video','course','Video','video',3);`);
if(db.prepare('PRAGMA foreign_key_check').all().length)throw Error('Invalid local acceptance data');db.close();
const yauzl=await import(root+'/node_modules/yauzl-promise/index.js');const archive=await yauzl.fromBuffer(await readFile('vendor/h5p/runtime.zip'),{validateFilenames:true,validateEntrySizes:true});const release=JSON.parse(await readFile('lib/server/h5p/release.json','utf8'));let assets=0;
try{for await(const entry of archive){const prefix='academy/h5p/libraries/'+release.id+'/';if(!entry.filename.startsWith(prefix))throw Error('Unselected library asset');const parts=entry.filename.slice(prefix.length).split('/');const meta=parts[0]==='framework'?release.framework[parts[1]]?.files[parts.slice(2).join('/')]:release.libraries[parts[0]]?.files[parts.slice(1).join('/')];if(!meta||meta.size!==entry.uncompressedSize)throw Error('Unverified library asset');const chunks=[];for await(const chunk of await entry.openReadStream())chunks.push(chunk);const bytes=Buffer.concat(chunks);if(createHash('sha256').update(bytes).digest('hex')!==meta.sha256)throw Error('Library integrity mismatch');await proxy.env.BUCKET.put(entry.filename,bytes);assets++;}}finally{await archive.close();}
await writeFile(root+'/.sites-runtime/h5p-browser/latest.json',JSON.stringify({state,databasePath,assets,port:4177,releaseId:release.id},null,2));console.log('Staged '+assets+' verified library assets');
}finally{await proxy.dispose();}
const child=spawn(process.execPath,['node_modules/wrangler/wrangler-dist/cli.js','dev','--local','--config','dist/server/wrangler.json','--persist-to',state,'--ip','127.0.0.1','--port','4177'],{stdio:'inherit',env:process.env,detached:true});
for(const signal of ['SIGTERM','SIGINT'])process.prependListener(signal,()=>{try{process.kill(-child.pid,signal);}catch{}});await new Promise(resolve=>child.once('exit',resolve));
