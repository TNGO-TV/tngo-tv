import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { extractH5pSource } from './lib/h5p-source-archive.mjs';
import { h5pBuildEnvironment } from './lib/h5p-build-environment.mjs';
const args = process.argv.slice(2);
if (args.length !== 4 || args[0] !== '--lock' || args[2] !== '--workdir') throw new Error('Usage: node scripts/h5p-prepare-assets.mjs --lock FILE --workdir NEW_DIR');
const lock = JSON.parse(await readFile(args[1], 'utf8')), workdir = resolve(args[3]);
if (lock.schema !== 1 || !lock.sources || Object.keys(lock.sources).length > 258) throw new Error('Invalid H5P source lock');
await mkdir(workdir, { recursive: false });
for (const child of ['sources', 'archives', 'logs', 'npm-cache', 'tmp']) await mkdir(join(workdir, child));
await writeFile(join(workdir, 'npm-user.config'), 'registry=https://registry.npmjs.org/\n', { flag: 'wx', mode: 0o600 });
await writeFile(join(workdir, 'npm-global.config'), '', { flag: 'wx', mode: 0o600 });
const buildEnvironment = h5pBuildEnvironment(workdir);
const sha = bytes => createHash('sha256').update(bytes).digest('hex'), receipts = [];
async function command(args, cwd, log) {
  const { createWriteStream } = await import('node:fs'), output = createWriteStream(log, { flags: 'a' });
  try {
    await new Promise((resolve, reject) => {
      const child = spawn('npm', args, { cwd, env: buildEnvironment, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.pipe(output, { end: false });child.stderr.pipe(output, { end: false });
      child.on('error', reject);child.on('close', code => code === 0 ? resolve() : reject(new Error(`H5P source command failed (${code}); see ${log}`)));
    });
  } finally { await new Promise(resolve => output.end(resolve)); }
}
for (const [id, source] of Object.entries(lock.sources).sort(([a], [b]) => a.localeCompare(b))) {
  if (!/^[A-Za-z][A-Za-z0-9_.-]{0,150}$/.test(id) || !/^[A-Za-z][A-Za-z0-9_.-]{0,150}$/.test(source.directory)
    || !/^[A-Za-z][A-Za-z0-9_.-]{0,150}$/.test(source.archive) || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(source.repository)
    || !/^[a-f0-9]{40}$/.test(source.commit) || !/^[a-f0-9]{64}$/.test(source.archiveSha256)) throw new Error('Invalid pinned H5P source');
  console.log(`Prepare ${id} @ ${source.commit}`);
  const response = await fetch(`https://codeload.github.com/${source.repository}/zip/${source.commit}`, { signal: AbortSignal.timeout(60000) });
  if (!response.ok || !response.body) throw new Error(`H5P source download failed (${response.status})`);
  const chunks = [];let size = 0;
  for await (const chunk of response.body) { if ((size += chunk.length) > 16 * 1024 * 1024) throw new Error('H5P source archive too large');chunks.push(chunk); }
  const bytes = Buffer.concat(chunks);
  if (sha(bytes) !== source.archiveSha256) throw new Error('H5P source archive integrity mismatch');
  await writeFile(join(workdir, 'archives', source.archive), bytes, { flag: 'wx' });
  const directory = join(workdir, 'sources', source.directory);await extractH5pSource(bytes, directory);
  const missing = [];
  for (const asset of [...(source.metadata?.preloadedJs ?? []), ...(source.metadata?.preloadedCss ?? [])]) {
    if (typeof asset.path !== 'string' || asset.path.startsWith('/') || asset.path.split('/').some(part => !part || part === '.' || part === '..') || /[\\%\x00-\x1f]/.test(asset.path)) throw new Error('Invalid H5P build asset path');
    try { await access(join(directory, asset.path)); } catch { missing.push(asset.path); }
  }
  let buildLockSha256 = null;
  if (missing.length) {
    const packageLock = await readFile(join(directory, 'package-lock.json'));buildLockSha256 = sha(packageLock);
    const log = join(workdir, 'logs', id + '.log');
    await command(['ci', '--ignore-scripts', '--no-audit', '--no-fund'], directory, log);
    await command(['run', 'build'], directory, log);
    if (sha(await readFile(join(directory, 'package-lock.json'))) !== buildLockSha256) throw new Error('Upstream H5P build changed its lockfile');
    for (const file of missing) await access(join(directory, file));
  }
  receipts.push({ id, commit: source.commit, archiveSha256: source.archiveSha256, built: missing.length > 0, buildLockSha256 });
  await writeFile(join(workdir, 'prepare-receipts.json'), JSON.stringify(receipts, null, 2) + '\n');
}
console.log(`Prepared ${receipts.length} pinned H5P sources locally. No cloud resources changed.`);
