import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';
const output=await build({entryPoints:['worker/owner-backup.ts'],bundle:true,format:'esm',platform:'node',write:false});
const {ownerBackup}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].text).toString('base64'));
const token='7'.repeat(64);
const settings=()=>({TNGO_BACKUP_ENABLED:'true',TNGO_BACKUP_SHA256:createHash('sha256').update(token).digest('hex'),TNGO_BACKUP_UNTIL:String(Date.now()+600000)});
const request=(action,headers={})=>new Request('https://fixture.invalid/api/internal/owner-backup',{method:'POST',headers:{'x-owner-backup-token':token,...headers},body:JSON.stringify({action})});
function binding(sqlite){const result={prepare(sql){assert.ok(Buffer.byteLength(sql)<=100000);return {async all(){return {success:true,results:sqlite.prepare(sql).all()}}}},async batch(queries){sqlite.exec('BEGIN');try{const values=await Promise.all(queries.map(q=>q.all()));sqlite.exec('COMMIT');return values}catch(error){sqlite.exec('ROLLBACK');throw error}},withSession(){return result}};return result;}
test('TNGO backup is disabled, expiring and rejects browser or wrong credentials',async()=>{
 for(const env of [{},{...settings(),TNGO_BACKUP_ENABLED:'false'},{...settings(),TNGO_BACKUP_UNTIL:'0'},{...settings(),TNGO_BACKUP_UNTIL:String(Date.now()+7200000)}])assert.equal((await ownerBackup(request('database'),env)).status,404);
 for(const headers of [{origin:'https://fixture.invalid'},{'x-owner-backup-token':'8'.repeat(64)}])assert.equal((await ownerBackup(request('runtime',headers),settings())).status,404);
 assert.equal(await ownerBackup(new Request('https://fixture.invalid/normal'),{}),null);
 assert.equal((await ownerBackup(request('x'.repeat(9000)),settings())).status,413);
});
test('TNGO snapshot preserves wide-schema typed values and row identifiers',async()=>{
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE edge(n INTEGER,r REAL,b BLOB,t TEXT,g TEXT GENERATED ALWAYS AS(t||'!') STORED);INSERT INTO edge(rowid,n,r,b,t) VALUES(771,9223372036854775807,1.2345678901234567,X'00FF','雪')");
 for(let i=0;i<30;i++)db.exec('CREATE TABLE wide'+i+'('+Array.from({length:45},(_,j)=>'c'+j+' TEXT').join(',')+')');
 const response=await ownerBackup(request('database'),{...settings(),DB:binding(db)});assert.equal(response.status,200);
 const snapshot=await response.json();assert.equal(snapshot.tables.length,31);const edge=snapshot.tables.find(t=>t.name==='edge');
 assert.equal(edge.rowid,'rowid');assert.deepEqual(edge.rows[0][0],['integer','771']);assert.deepEqual(edge.rows[0][1],['integer','9223372036854775807']);assert.deepEqual(edge.rows[0][3],['blob','00FF']);assert.equal(edge.rows[0][5][1],'雪!');
 db.close();
});
test('TNGO runtime allowlist excludes platform values and object version changes fail',async()=>{
 const env={...settings(),CLERK_SECRET_KEY:'fixture',UNRELATED_INTERNAL_SECRET:'excluded',BUCKET:{get:async()=>({version:'changed',body:new ReadableStream()})}};
 const response=await ownerBackup(request('runtime'),env);assert.match(response.headers.get('cache-control'),/no-store/);assert.deepEqual((await response.json()).values,{CLERK_SECRET_KEY:'fixture'});
 const req=new Request('https://fixture.invalid/api/internal/owner-backup',{method:'POST',headers:{'x-owner-backup-token':token},body:JSON.stringify({action:'object',key:'fixture',etag:'old',version:'old'})});
 assert.equal((await ownerBackup(req,env)).status,412);
});
