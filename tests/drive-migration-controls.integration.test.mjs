import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

class Statement {
  constructor(raw, sql, args = []) { this.raw = raw; this.sql = sql; this.args = args; }
  bind(...args) { return new Statement(this.raw, this.sql, args); }
  async run() { return { meta: { changes: Number(this.raw.prepare(this.sql).run(...this.args).changes) } }; }
  async first() { return this.raw.prepare(this.sql).get(...this.args) ?? null; }
  async all() { return { results: this.raw.prepare(this.sql).all(...this.args) }; }
}
class D1 {
  constructor(raw) { this.raw = raw; }
  prepare(sql) { return new Statement(this.raw, sql); }
  async batch(statements) {
    this.raw.exec("BEGIN IMMEDIATE");
    try { const results = []; for (const s of statements) results.push(await s.run()); this.raw.exec("COMMIT"); return results; }
    catch (error) { this.raw.exec("ROLLBACK"); throw error; }
  }
}
async function load(relative, dependencies) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const sourceFile = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true);
  let body = "";
  for (const node of sourceFile.statements) if (!ts.isImportDeclaration(node)) body += node.getFullText(sourceFile);
  const key = `__recovery_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = ts.transpileModule(`const { ${Object.keys(dependencies).join(", ")} } = globalThis[${JSON.stringify(key)}];\n${body}`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`); }
  finally { delete globalThis[key]; }
}

const intake = await load('lib/domain/drive-intake.ts', {});
const domain = await load('lib/domain/founding-drive-transfer.ts', {
  ...intake, officialMediaManifest: JSON.parse(await readFile(new URL('../data/official-channel-media.json', import.meta.url),'utf8')),
});
const google = await load('lib/server/google-drive-transfer.ts', {});
const {migrationErrorDetails} = await load('lib/server/drive-migration.ts', google);
const {readBoundedJson} = await load('lib/server/brand-studio.ts', {});
function insert(raw, table, values) {
  const data={...values};
  for (const column of raw.prepare(`PRAGMA table_info(${table})`).all()) {
    if (column.notnull && column.dflt_value===null && !(column.name in data)) data[column.name]=column.type.toLowerCase()==='integer'?0:'';
  }
  raw.prepare(`INSERT INTO ${table} (${Object.keys(data).join(',')}) VALUES (${Object.keys(data).map(()=>'?').join(',')})`).run(...Object.values(data));
}
async function harness(t,{runStatus='running',connectionStatus='connected',itemStatus='waiting',preflightError}={}) {
  const raw=new DatabaseSync(':memory:');t.after(()=>raw.close());raw.exec('PRAGMA foreign_keys=ON');
  for (const file of (await readdir(new URL('../drizzle/',import.meta.url))).filter(f=>/^\d+.*\.sql$/.test(f)).sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`,import.meta.url),'utf8'));
    if (file.startsWith('0000_')) insert(raw,'organizations',{id:'org_tngo',slug:'tngo',name:'TNGO',kind:'platform'});
  }
  const db=new D1(raw);let tail=Promise.resolve();const batch=db.batch.bind(db);
  db.batch=statements=>{const work=tail.then(()=>batch(statements));tail=work.catch(()=>{});return work;};
  raw.prepare("UPDATE drive_transfer_connections SET status=?, account_label='fixture-private-account',current_secret_ref='fixture-secret-handle'").run(connectionStatus);
  const channelId=raw.prepare("SELECT id FROM channels WHERE organization_id='org_tngo' AND slug='hardy-rifles'").get().id;
  insert(raw,'official_channel_media',{id:'media_fixture',organization_id:'org_tngo',channel_id:channelId,source_provider:'google_drive',source_file_id:'fixture-private-source',source_path:'Fixture/Product/Film.mp4',title:'Fixture Film',media_kind:'video',mime_type:'video/mp4',byte_size:100,inclusion_status:'included_private',release_status:'draft_only'});
  if (runStatus) {
    insert(raw,'drive_transfer_runs',{id:domain.FOUNDING_DRIVE_RUN_ID,organization_id:'org_tngo',manifest_sha256:domain.FOUNDING_DRIVE_MANIFEST_SHA256,status:runStatus,total_items:1,total_bytes:100,started_by:'owner@example.test'});
    insert(raw,'drive_transfer_items',{id:'item_fixture',run_id:domain.FOUNDING_DRIVE_RUN_ID,organization_id:'org_tngo',media_id:'media_fixture',channel_id:channelId,source_file_id:'fixture-private-source',source_path:'Fixture/Product/Film.mp4',source_filename:'Film.mp4',mime_type:'video/mp4',byte_size:100,status:itemStatus,transferred_bytes:25,attempt_count:1});
  }
  let preflights=0;let providerCalls=0;
  const forbidden=()=>{providerCalls++;throw Error('SO5 must not invoke transfer/provider operations');};
  const deps={...domain,...google,getD1:()=>db,migrationErrorDetails,readBoundedJson,
    apiError:(error,message,status=400)=>Response.json({error,message},{status}),requestId:()=> 'fixture-request',
    requireStudioOwner:async(request,options)=>{
      assert.equal(options.sameOrigin,true);
      if (request.headers.get('x-test-role')!=='owner'||request.headers.get('origin')!=='https://tngotv.com')return {response:new Response(null,{status:403})};
      return {actor:'owner@example.test',organizationId:'org_tngo'};
    },
    googleDriveOauthConfigured:()=>true,driveTransferSecretConfigured:()=>true,
    foundingDrivePreflight:async()=>{preflights++;if(preflightError)throw preflightError;return {pending:[{id:'media_fixture',channelId:'channel_fixture',channelSlug:'fixture',brandName:'Fixture Brand',title:'Fixture Film',byteSize:100,sourceFileId:'fixture-private-source',sourcePath:'Fixture/Product/Film.mp4'}]};},
    getMediaBucket:forbidden,currentGoogleDriveAccessToken:forbidden,readGoogleDriveMetadata:forbidden,readGoogleDriveRange:forbidden,
    createMediaUpload:forbidden,acceptMediaPart:forbidden,completeMediaUpload:forbidden,verifyMediaArchive:forbidden,attachMediaArchive:forbidden,
  };
  const route=await load('app/api/studio/drive-migration/route.ts',deps);
  t.after(()=>assert.equal(providerCalls,0));
  const headers={'x-test-role':'owner',origin:'https://tngotv.com','content-type':'application/json'};
  return {db,preflights:()=>preflights,
    get:(extra={})=>route.GET(new Request('https://tngotv.com/api/studio/drive-migration',{headers:{...headers,...extra}})),
    post:(body,extra={})=>route.POST(new Request('https://tngotv.com/api/studio/drive-migration',{method:'POST',headers:{...headers,...extra},body:typeof body==='string'?body:JSON.stringify(body)})),
    run:()=>raw.prepare('SELECT * FROM drive_transfer_runs').get(),
    audits:()=>raw.prepare("SELECT * FROM audit_events WHERE action IN ('drive_transfer.paused','drive_transfer.running')").all(),
  };
}
test('migration status and controls require owner/same-origin invocation',async t=>{
  const h=await harness(t);
  for (const headers of [{'x-test-role':'viewer'},{origin:'https://attacker.example'}]) {
    assert.equal((await h.get(headers)).status,403);assert.equal((await h.post({action:'pause',expectedVersion:1},headers)).status,403);
  }
  assert.equal(h.run().version,1);assert.equal(h.audits().length,0);
});
test('migration status exposes progress and private policy without source or credential handles',async t=>{
  const h=await harness(t);const before=h.run();const response=await h.get();assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'private, no-store');const body=await response.json();
  assert.equal(body.run.transferredBytes,25);assert.equal(body.items[0].title,'Fixture Film');
  assert.equal(body.run.actions.pause,true);assert.equal(body.run.actions.resume,false);
  assert.deepEqual(body.policy,{sourceReadOnly:true,computerDownload:false,archive:'private_r2',streamStarted:false,automaticPublish:false,automaticSyndication:false,publicReleaseSeparate:true});
  assert.doesNotMatch(JSON.stringify(body),/fixture-private-source|Fixture\/Product|fixture-private-account|fixture-secret-handle|sourceFileId|sourcePath|currentSecretRef/);
  assert.deepEqual(h.run(),before);assert.equal(h.preflights(),0);
});
test('not-started status uses a read-only preview and sanitizes preflight failures',async t=>{
  const h=await harness(t,{runStatus:null});const response=await h.get();const body=await response.json();
  assert.equal(body.run.status,'not_started');assert.equal(body.items[0].status,'waiting');assert.equal(h.run(),undefined);assert.equal(h.preflights(),1);
  const broken=await harness(t,{runStatus:null,preflightError:Error('fixture confidential detail')});
  const failure=await broken.get();assert.equal(failure.status,503);assert.doesNotMatch(await failure.text(),/fixture confidential detail/);
});
test('pause and resume persist one audit per transition and enforce stale-version conflicts',async t=>{
  const h=await harness(t);
  const pause=await h.post({action:'pause',expectedVersion:1});assert.equal(pause.status,200);
  assert.equal((await pause.json()).run.actions.resume,true);assert.equal(h.run().status,'paused');assert.ok(h.run().paused_at);assert.equal(h.run().version,2);
  assert.equal((await h.post({action:'resume',expectedVersion:1})).status,409);assert.equal(h.audits().length,1);
  assert.equal((await h.post({action:'resume',expectedVersion:2})).status,200);
  assert.equal(h.run().status,'running');assert.equal(h.run().paused_at,null);assert.equal(h.run().version,3);
  assert.deepEqual(h.audits().map(a=>a.action),['drive_transfer.paused','drive_transfer.running']);
});
test('illegal or completed-state transitions are conflicts without audits',async t=>{
  for (const runStatus of ['running','completed','cancelled','ready']) {
    const h=await harness(t,{runStatus});
    assert.equal((await h.post({action:'resume',expectedVersion:1})).status,409);assert.equal(h.audits().length,0);assert.equal(h.run().version,1);
  }
});
test('concurrent pause requests with the same version change state and audit once',async t=>{
  const h=await harness(t);const responses=await Promise.all([h.post({action:'pause',expectedVersion:1}),h.post({action:'pause',expectedVersion:1})]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);assert.equal(h.run().version,2);assert.equal(h.audits().length,1);
});
test('pause audit failure must roll back the state change',async t=>{
  const h=await harness(t);const before=h.run();
  h.db.raw.exec("CREATE TRIGGER reject_control_audit BEFORE INSERT ON audit_events WHEN NEW.action='drive_transfer.paused' BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END");
  assert.equal((await h.post({action:'pause',expectedVersion:1})).status,503);assert.deepEqual(h.run(),before);assert.equal(h.audits().length,0);
});
test('resume must enforce the disconnected status action gate',async t=>{
  const h=await harness(t,{runStatus:'paused',connectionStatus:'reauthorization_required'});
  assert.equal((await (await h.get()).json()).run.actions.resume,false);
  assert.equal((await h.post({action:'resume',expectedVersion:1})).status,409);assert.equal(h.run().status,'paused');assert.equal(h.audits().length,0);
});
test('resume must enforce the failed-item status action gate',async t=>{
  const h=await harness(t,{runStatus:'paused',itemStatus:'failed'});
  assert.equal((await (await h.get()).json()).run.actions.resume,false);
  assert.equal((await h.post({action:'resume',expectedVersion:1})).status,409);assert.equal(h.run().status,'paused');assert.equal(h.audits().length,0);
});
test('invalid action bodies including JSON null return a handled input error',async t=>{
  const h=await harness(t);
  for (const body of ['{','null','[]','{}','{"action":"unknown"}']) assert.equal((await h.post(body)).status,400);
  assert.equal(h.run().version,1);assert.equal(h.audits().length,0);
});

test('run write failure rolls back the preceding audit insert',async t=>{
  const h=await harness(t);const before=h.run();
  h.db.raw.exec("CREATE TRIGGER reject_pause BEFORE UPDATE ON drive_transfer_runs WHEN NEW.status='paused' BEGIN SELECT RAISE(ABORT,'fixture run write failure'); END");
  assert.equal((await h.post({action:'pause',expectedVersion:1})).status,503);
  assert.deepEqual(h.run(),before);assert.equal(h.audits().length,0);
});
test('resume rechecks connection eligibility at transaction entry',async t=>{
  const h=await harness(t,{runStatus:'paused'});
  assert.equal((await (await h.get()).json()).run.actions.resume,true);
  const batch=h.db.batch.bind(h.db);
  h.db.batch=statements=>{
    h.db.raw.exec("UPDATE drive_transfer_connections SET status='reauthorization_required'");
    return batch(statements);
  };
  assert.equal((await h.post({action:'resume',expectedVersion:1})).status,409);
  assert.equal(h.run().status,'paused');assert.equal(h.run().version,1);assert.equal(h.audits().length,0);
});
