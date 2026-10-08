import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,readFile,readdir,writeFile,mkdir,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {insert} from './helpers/studios-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const partSize=8388608;
const compiled=await build({entryPoints:[resolve(root,'worker/owner-backup.ts')],bundle:true,format:'esm',platform:'node',write:false});
const {ownerBackup}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const token='7'.repeat(64);
const exec=async(command,args,options={})=>{
 const process=spawn(command,args,{cwd:root,stdio:['ignore','pipe','pipe'],...options});let stdout='',stderr='';
 process.stdout.on('data',b=>{stdout+=b;});process.stderr.on('data',b=>{stderr+=b;});
 const [code]=await once(process,'close');return {code,stdout,stderr};
};
function binding(raw){
 const db={prepare(sql){return {async all(){return {success:true,results:raw.prepare(sql).all()};}};},
  async batch(queries){raw.exec('BEGIN');try{const out=[];for(const q of queries)out.push(await q.all());raw.exec('COMMIT');return out;}catch(error){raw.exec('ROLLBACK');throw error;}},
  withSession(){return db;}};
 return db;
}
async function fixture(){
 const directory=await mkdtemp(join(tmpdir(),'tngo-original-custody-'));
 const raw=new DatabaseSync(':memory:');raw.exec('PRAGMA foreign_keys=ON');
 for(const file of (await readdir(new URL('../drizzle/',import.meta.url))).filter(f=>/^\d.*\.sql$/.test(f)).sort())raw.exec(await readFile(new URL('../drizzle/'+file,import.meta.url),'utf8'));
 insert(raw,'organizations',{id:'org_tngo',slug:'tngo',name:'TNGO',kind:'platform'});
 const runtime=new Miniflare({modules:true,script:'export default {fetch(){return new Response("fixture only")}}',compatibilityDate:'2026-05-22',r2Buckets:['BUCKET']});
 const bucket=await runtime.getR2Bucket('BUCKET');
 const originalId='original_'+crypto.randomUUID(),storageKey='originals/org_tngo/'+originalId+'/fixture.mp4';
 const bytes=Buffer.alloc(partSize+23,17);bytes.fill(29,partSize);
 const metadata={organization:'org_tngo',original:originalId,scopeKind:'channel',scopeId:'channel_fixture'};
 const stored=await bucket.put(storageKey,bytes,{customMetadata:metadata,httpMetadata:{contentType:'video/mp4',cacheControl:'private, no-store'}});
 const timestamp='2026-10-08T01:00:00.000Z';
 insert(raw,'media_original_uploads',{id:originalId,organization_id:'org_tngo',scope_kind:'channel',scope_id:'channel_fixture',actor:'custody@fixture.test',idempotency_key:'fixture_original_custody',request_sha256:'a'.repeat(64),filename:'fixture.mp4',mime_type:'video/mp4',byte_size:bytes.length,client_fingerprint_sha256:'b'.repeat(64),storage_key:storageKey,part_size:partSize,total_parts:2,status:'uploading',expires_at:'2099-01-01',created_at:timestamp,updated_at:timestamp});
 const parts=[];
 for(let n=1;n<=2;n++){
  const data=bytes.subarray((n-1)*partSize,n*partSize),checksum=sha(data);parts.push({partNumber:n,byteSize:data.length,sha256:checksum});
  insert(raw,'media_original_parts',{original_id:originalId,part_number:n,byte_size:data.length,etag:'part-identity-'+n,sha256:checksum,verified_at:timestamp});
 }
 const manifest=sha(JSON.stringify({algorithm:'sha256_part_manifest_v1',byteSize:bytes.length,partSize,parts}));
 raw.prepare("UPDATE media_original_uploads SET status='verified',object_etag=?,manifest_sha256=?,verified_at=? WHERE id=?").run(stored.etag,manifest,timestamp,originalId);
 raw.exec("INSERT INTO media_original_receipts(original_id,organization_id,scope_kind,scope_id,actor,storage_key,object_etag,byte_size,filename,mime_type,checksum_algorithm,checksum,provenance,verified_at) SELECT id,organization_id,scope_kind,scope_id,actor,storage_key,object_etag,byte_size,filename,mime_type,'sha256_part_manifest_v1',manifest_sha256,'authenticated_browser_original',verified_at FROM media_original_uploads");
 insert(raw,'channels',{id:'channel_fixture',organization_id:'org_tngo',slug:'custody-fixture',name:'Custody Fixture',channel_type:'platform'});
 insert(raw,'media_assets',{id:'retained_original_asset',organization_id:'org_tngo',kind:'stream_source',status:'ready',archive_provider:'cloudflare_stream',provider_asset_id:'c'.repeat(32),filename:'fixture.mp4',mime_type:'video/mp4',byte_size:bytes.length});
 insert(raw,'media_uploads',{id:'retained_original_upload',organization_id:'org_tngo',channel_id:'channel_fixture',asset_id:'retained_original_asset',initiated_by:'custody@fixture.test',filename:'fixture.mp4',mime_type:'video/mp4',byte_size:bytes.length,idempotency_key:'retained_custody_upload',storage_key:'',provider_upload_id:''});
 insert(raw,'media_original_deliveries',{id:'fixture_retained_delivery',original_id:originalId,organization_id:'org_tngo',asset_id:'retained_original_asset',provider:'cloudflare_stream',status:'accepted',provider_asset_id:'c'.repeat(32),created_at:timestamp,updated_at:timestamp});
 insert(raw,'media_assets',{id:'legacy_provider_only',organization_id:'org_tngo',kind:'stream_source',status:'ready',archive_provider:'cloudflare_stream',provider_asset_id:'d'.repeat(32),byte_size:120});
 insert(raw,'media_original_deliveries',{id:'fixture_wrong_legacy_link',original_id:originalId,organization_id:'org_tngo',asset_id:'legacy_provider_only',provider:'cloudflare_stream',status:'accepted',provider_asset_id:'d'.repeat(32),created_at:timestamp,updated_at:timestamp});
 if(!raw.prepare("SELECT 1 FROM channels WHERE id='channel_tngo_originals'").get())insert(raw,'channels',{id:'channel_tngo_originals',organization_id:'org_tngo',slug:'tngo-originals',name:'TNGO Originals',channel_type:'platform'});
 insert(raw,'broadcast_events',{id:'fixture_stopped_live',organization_id:'org_tngo',channel_id:'channel_tngo_originals',title:'Uncaptured fixture event',source_type:'live_encoder',content_policy:'general',cloudflare_input_id:'e'.repeat(32),status:'stopped',create_idempotency_key:'fixture_broadcast_custody',create_request_sha256:'f'.repeat(64),created_by:'custody@fixture.test',updated_by:'custody@fixture.test',created_at:timestamp,updated_at:timestamp});
 const env={DB:binding(raw),BUCKET:bucket,TNGO_BACKUP_ENABLED:'true',TNGO_BACKUP_SHA256:sha(token),TNGO_BACKUP_UNTIL:String(Date.now()+600000)};
 const request=body=>new Request('http://127.0.0.1/api/internal/owner-backup',{method:'POST',headers:{'x-owner-backup-token':token},body:JSON.stringify(body)});
 const captured=await ownerBackup(request({action:'database'}),env);assert.equal(captured.status,200);
 const snapshot=await captured.json(),objects=(await (await ownerBackup(request({action:'objects'}),env)).json()).objects;
 await mkdir(join(directory,'objects'));
 await writeFile(join(directory,'objects/00000000.bin'),bytes,{mode:0o600});
 const inventory=[{metadata:objects[0],file:'objects/00000000.bin',sha256:sha(bytes)}];
 await writeFile(join(directory,'database.json'),JSON.stringify(snapshot),{mode:0o600});
 await writeFile(join(directory,'objects.json'),JSON.stringify(inventory),{mode:0o600});
 return {directory,raw,runtime,bucket,bytes,metadata,storageKey,originalId,manifest,env,snapshot,inventory,
  async close(){raw.close();await runtime.dispose();const target=resolve(directory);assert.ok(target.startsWith(resolve(tmpdir())+'/tngo-original-custody-'));await rm(target,{recursive:true,force:true});}};
}
const pythonLoad=`import importlib.util,json,sys,copy,hashlib
from pathlib import Path
spec=importlib.util.spec_from_file_location('recovery','scripts/capture-owner-recovery.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
folder=Path(sys.argv[1])
snapshot=json.loads((folder/'database.json').read_text())
manifest=json.loads((folder/'objects.json').read_text())
`;

test('offline custody verifier rehashes exact captured source bytes and rejects missing, forged and corrupt evidence',async()=>{
 const f=await fixture();try{
 const result=await exec('python3',['-c',pythonLoad+`
good=m.verify_original_custody(snapshot,manifest,folder)
assert good['verified_originals']==1 and good['verified_bytes']==8388631
assert good['receipts'][0]['checksum_algorithm']=='sha256_part_manifest_v1'
assert good['receipts'][0]['checksum']!=good['receipts'][0]['restored_file_sha256']
assert len(good['historical_gaps'])==1 and not good['full_original_coverage']
assert good['historical_gaps'][0]['reason']=='retained_original_binding_unverified'
assert len(good['live_capture_gaps'])==1 and good['live_capture_gaps'][0]['reason']=='independent_live_capture_not_implemented'
assert good['second_cloud_replication_verified'] is False
def cell(s,table,column,value,index=0):
 t=next(t for t in s['tables'] if t['name']==table)
 names=([t['rowid']] if t['rowid'] else [])+[c['name'] for c in t['columns']]
 t['rows'][index][names.index(column)]=['null',None] if value is None else ['integer',str(value)] if isinstance(value,int) else ['text',value]
def check(code,s=None,o=None):
 try:m.verify_original_custody(s or snapshot,manifest if o is None else o,folder)
 except m.OriginalCustodyError as error:assert error.code==code,(error.code,code)
 else:raise AssertionError('accepted '+code)
# The real migrated fixture has a valid retained delivery and a misleading legacy link.
# Wrong provider identity or actor must remain a visible gap, never confer coverage.
for table,column,value in [('media_original_deliveries','provider_asset_id','wrong'),('media_original_deliveries','status','unconfirmed'),('media_uploads','initiated_by','foreign@fixture.test')]:
 bad=copy.deepcopy(snapshot);cell(bad,table,column,value)
 assert len(m.verify_original_custody(bad,manifest,folder)['historical_gaps'])==2
cases=0
check('ORIGINAL_CAPTURE_MISSING',o=[]);cases+=1
for field,value in [('etag','changed'),('version',''),('size',1)]:
 bad=copy.deepcopy(manifest);bad[0]['metadata'][field]=value
 check('ORIGINAL_CAPTURE_IDENTITY_MISMATCH',o=bad);cases+=1
for field,value in [('organization','org_other'),('scopeKind','course'),('scopeId','foreign'),('original','original_foreign')]:
 bad=copy.deepcopy(manifest);bad[0]['metadata']['customMetadata'][field]=value
 check('ORIGINAL_CAPTURE_IDENTITY_MISMATCH',o=bad);cases+=1
for column,value in [('actor','other@fixture.test'),('organization_id','org_other'),('scope_id','other'),('byte_size',1),('object_etag','other')]:
 bad=copy.deepcopy(snapshot);cell(bad,'media_original_receipts',column,value)
 check('ORIGINAL_RECEIPT_IDENTITY_MISMATCH',s=bad);cases+=1
bad=copy.deepcopy(snapshot);next(t for t in bad['tables'] if t['name']=='media_original_receipts')['rows']=[]
check('ORIGINAL_RECEIPT_MISSING',s=bad);cases+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_original_parts','verified_at',None)
check('ORIGINAL_PART_EVIDENCE_INVALID',s=bad);cases+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_original_parts','sha256','f'*64)
check('ORIGINAL_CAPTURE_CHECKSUM_MISMATCH',s=bad);cases+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_original_receipts','checksum','a'*64);cell(bad,'media_original_uploads','manifest_sha256','a'*64)
check('ORIGINAL_CAPTURE_MANIFEST_MISMATCH',s=bad);cases+=1
bad=copy.deepcopy(manifest);bad[0]['file']='../outside.bin'
check('ORIGINAL_CAPTURE_FILE_INVALID',o=bad);cases+=1
link=folder/'objects'/'linked.bin';link.symlink_to(folder/'objects'/'00000000.bin')
bad=copy.deepcopy(manifest);bad[0]['file']='objects/linked.bin'
check('ORIGINAL_CAPTURE_FILE_INVALID',o=bad);cases+=1
bad=copy.deepcopy(manifest);bad[0]['sha256']='f'*64
check('ORIGINAL_CAPTURE_FILE_DIGEST_MISMATCH',o=bad);cases+=1
file=folder/'objects'/'00000000.bin';original=file.read_bytes()
# Keep size and forge the local full-file hash: authoritative part hashes still catch corruption.
corrupt=bytes([99])+original[1:];file.write_bytes(corrupt)
bad=copy.deepcopy(manifest);bad[0]['sha256']=hashlib.sha256(corrupt).hexdigest()
check('ORIGINAL_CAPTURE_CHECKSUM_MISMATCH',o=bad);cases+=1
file.write_bytes(original+b'x');check('ORIGINAL_CAPTURE_SIZE_MISMATCH');cases+=1
file.write_bytes(original)
assert m.verify_original_custody(snapshot,manifest,folder)['verified_originals']==1
print(json.dumps({'adversarialChecks':cases,'verifiedOriginals':good['verified_originals'],'verifiedBytes':good['verified_bytes'],'historicalGaps':len(good['historical_gaps'])}))
`,f.directory]);
 assert.equal(result.code,0,result.stderr+result.stdout);
 assert.deepEqual(JSON.parse(result.stdout),{adversarialChecks:22,verifiedOriginals:1,verifiedBytes:f.bytes.length,historicalGaps:1});
 }finally{await f.close();}
});

async function serve(f,{changeObject=false}={}){
 let changed=false;
 const server=createServer(async(req,res)=>{
  try{
   const chunks=[];for await(const c of req)chunks.push(c);
   const body=Buffer.concat(chunks),input=JSON.parse(body);
   if(changeObject&&!changed&&input.action==='object'){
    changed=true;await f.bucket.put(f.storageKey,Buffer.alloc(f.bytes.length,99),{customMetadata:f.metadata});
   }
   const response=await ownerBackup(new Request('http://127.0.0.1/api/internal/owner-backup',{method:req.method,headers:req.headers,body}),f.env);
   res.writeHead(response.status,Object.fromEntries(response.headers));
   if(response.body)Readable.fromWeb(response.body).pipe(res);else res.end();
  }catch{res.writeHead(500);res.end('fixture failure');}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 return {url:'http://127.0.0.1:'+server.address().port+'/api/internal/owner-backup',close:()=>new Promise(resolve=>server.close(resolve))};
}

test('actual read-only exporter, Python capture and encrypted restore preserve independent original custody',async()=>{
 const f=await fixture(),server=await serve(f);try{
  const control=join(f.directory,'control.json'),key=join(f.directory,'fixture-key.txt'),output=join(f.directory,'capture');
  await writeFile(control,JSON.stringify({token,configuration_keys:[]}),{mode:0o600});
  await writeFile(key,'inert fixture encryption passphrase only\n',{mode:0o600});
  const run=await exec('python3',['scripts/capture-owner-recovery.py','--url',server.url,'--control',control,'--key',key,'--output',output]);
  assert.equal(run.code,0,run.stdout+run.stderr);
  const verification=JSON.parse(await readFile(join(output,'VERIFICATION.json'),'utf8'));
  assert.equal(verification.application_recovery_verified,true);assert.equal(verification.full_production_recovery_complete,false);
  assert.equal(verification.original_receipts_verified,1);assert.equal(verification.original_bytes_verified,f.bytes.length);
  assert.equal(verification.historical_original_gaps,1);assert.equal(verification.live_capture_gaps,1);assert.equal(verification.full_original_coverage,false);
  assert.equal(verification.second_cloud_replication_verified,false);
  assert.equal(verification.encrypted_archive.restored_original_receipts_verified,1);
  assert.equal(verification.encrypted_archive.restored_original_bytes_verified,f.bytes.length);
  const custody=JSON.parse(await readFile(join(output,'TNGO-Application-Recovery.tar-verified/ORIGINAL-CUSTODY-VERIFICATION.json'),'utf8'));
  assert.equal(custody.receipts[0].checksum,f.manifest);assert.equal(custody.receipts[0].restored_file_sha256,sha(f.bytes));
  assert.doesNotMatch(run.stdout+run.stderr,new RegExp(token+'|inert fixture encryption passphrase'));
 }finally{await server.close();await f.close();}
});

test('object replacement during capture fails conditional identity and never produces a success receipt',async()=>{
 const f=await fixture(),server=await serve(f,{changeObject:true});try{
  const control=join(f.directory,'control.json'),key=join(f.directory,'fixture-key.txt'),output=join(f.directory,'capture');
  await writeFile(control,JSON.stringify({token,configuration_keys:[]}),{mode:0o600});await writeFile(key,'inert fixture key\n',{mode:0o600});
  const run=await exec('python3',['scripts/capture-owner-recovery.py','--url',server.url,'--control',control,'--key',key,'--output',output]);
  assert.equal(run.code,1);assert.match(run.stdout,/HTTP 412/);
  await assert.rejects(readFile(join(output,'VERIFICATION.json')),{code:'ENOENT'});
  await assert.rejects(readFile(join(output,'TNGO-Application-Recovery.tar.gpg')),{code:'ENOENT'});
 }finally{await server.close();await f.close();}
});

test('actual recovery capture rejects missing and cross-tenant originals without a success receipt',async()=>{
 for(const scenario of ['missing','cross-tenant']){
  const f=await fixture();
  if(scenario==='missing')await f.bucket.delete(f.storageKey);
  else await f.bucket.put(f.storageKey,f.bytes,{customMetadata:{...f.metadata,organization:'org_foreign'}});
  const server=await serve(f);
  try{
   const control=join(f.directory,'control.json'),key=join(f.directory,'fixture-key.txt'),output=join(f.directory,'capture');
   await writeFile(control,JSON.stringify({token,configuration_keys:[]}),{mode:0o600});
   await writeFile(key,'inert fixture key\n',{mode:0o600});
   const run=await exec('python3',['scripts/capture-owner-recovery.py','--url',server.url,'--control',control,'--key',key,'--output',output]);
   assert.equal(run.code,1,scenario);
   assert.match(run.stdout,new RegExp(scenario==='missing'?'ORIGINAL_CAPTURE_MISSING':'ORIGINAL_CAPTURE_IDENTITY_MISMATCH'));
   await assert.rejects(readFile(join(output,'VERIFICATION.json')),{code:'ENOENT'});
   await assert.rejects(readFile(join(output,'TNGO-Application-Recovery.tar.gpg')),{code:'ENOENT'});
   assert.doesNotMatch(run.stdout+run.stderr,new RegExp(token+'|inert fixture key'));
  }finally{await server.close();await f.close();}
 }
});
