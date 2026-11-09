// Compiled application with disposable local D1/R2. Never reads hosted secrets.
import { readFile, readdir, mkdir, mkdtemp, writeFile, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
process.chdir(root);
const config = JSON.parse(await readFile('dist/server/wrangler.json', 'utf8'));
if (JSON.stringify(config.vars) !== '{}' || config.d1_databases[0].database_id !== '00000000-0000-4000-8000-000000000000') throw Error('Disposable local configuration required');
const probe = createServer();
await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(4185, '127.0.0.1', resolve); });
await new Promise(resolve => probe.close(resolve));
await mkdir('.sites-runtime/social-browser', { recursive: true });
const state = await mkdtemp(root + '/.sites-runtime/social-browser/state-');
const principalFixture = process.argv.includes('--principal-fixture');
let configurationPath = root + '/dist/server/wrangler.json', originalBuildSha256;
if (principalFixture) {
  // Explicit test-only principal boundary, in an ignored copy of the build.
  // No application source, permissions predicate or route is replaced.
  await cp(root + '/dist', state + '/build', { recursive: true });
  configurationPath = state + '/build/server/wrangler.json';
  const entry = state + '/build/server/index.js', source = await readFile(entry, 'utf8');
  originalBuildSha256 = createHash('sha256').update(source).digest('hex');
  const ast = ts.createSourceFile(entry, source, ts.ScriptTarget.Latest, true);
  const nodes = ast.statements.filter(node => ts.isFunctionDeclaration(node) && node.name?.text === 'socialUser');
  if (nodes.length !== 1) throw Error('Principal fixture boundary changed');
  const node = nodes[0], fixture = `function socialUser(request) {
    const url=new URL(request.url),accountUserId=request.headers.get('oai-authenticated-user-id');
    if(url.origin!=='http://127.0.0.1:4185'||!['social-a','social-b','social-c'].includes(accountUserId))throw new SocialError('SIGN_IN_REQUIRED',401);
    if(!['GET','HEAD'].includes(request.method)&&requireSameOrigin(request))throw new SocialError('ORIGIN_FORBIDDEN',403);
    return {accountUserId,email:accountUserId+'@tngo.test',displayName:accountUserId,fullName:null,provider:'clerk'};
  }`;
  await writeFile(entry, source.slice(0, node.getStart(ast)) + fixture + source.slice(node.end));
}
process.env.XDG_CONFIG_HOME = state + '/config';
process.env.WRANGLER_LOG_PATH = state + '/wrangler.log';
process.env.WRANGLER_SEND_METRICS = 'false';
const { getPlatformProxy } = await import(root + '/node_modules/wrangler/wrangler-dist/cli.js');
const proxy = await getPlatformProxy({ configPath: configurationPath, persist: { path: state + '/v3' }, envFiles: [], remoteBindings: false });
try {
  await proxy.env.DB.prepare('CREATE TABLE social_browser_local_identity(id INTEGER)').run();
  const dir = state + '/v3/d1/miniflare-D1DatabaseObject';
  const file = (await readdir(dir)).find(f => f.endsWith('.sqlite') && f !== 'metadata.sqlite');
  if (!file) throw Error('Missing disposable local D1');
  const databasePath = dir + '/' + file, db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys=ON; DROP TABLE social_browser_local_identity;');
  for (const name of (await readdir('drizzle')).filter(n => /^\d{4}_.+\.sql$/.test(n)).sort()) db.exec(await readFile('drizzle/' + name, 'utf8'));
  for (const name of ['a', 'b', 'c']) db.prepare('INSERT INTO social_profiles(id,account_user_id,name,onboarded,created_at,updated_at) VALUES(?,?,?,1,?,?)').run(name, 'social-' + name, 'Account ' + name.toUpperCase(), '2026-11-09T00:00:00Z', '2026-11-09T00:00:00Z');
  db.exec("INSERT INTO social_follows VALUES('a','b','2026-11-09'),('b','a','2026-11-09');");
  if (db.prepare('PRAGMA foreign_key_check').all().length) throw Error('Invalid fixture');
  db.close();
  await writeFile('.sites-runtime/social-browser/latest.json', JSON.stringify({ state, databasePath, port: 4185, principalFixture, originalBuildSha256 }, null, 2) + '\n');
} finally { await proxy.dispose(); }
const child = spawn(process.execPath, ['node_modules/wrangler/wrangler-dist/cli.js', 'dev', '--local', '--config', configurationPath, '--persist-to', state, '--ip', '127.0.0.1', '--port', '4185'], { stdio: 'inherit', env: process.env, detached: true });
for (const signal of ['SIGTERM', 'SIGINT']) process.prependListener(signal, () => { try { process.kill(-child.pid, signal); } catch {} });
await new Promise(resolve => child.once('exit', resolve));
