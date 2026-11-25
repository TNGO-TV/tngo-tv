import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
import { loadExportedReference } from '../scripts/figma-reference.mjs';
import { flattenNodes, compareGeometry } from '../scripts/figma-check-core.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
async function fixture(t) {
  const scratch = fileURLToPath(new URL('../.sites-runtime/', import.meta.url));
  await mkdir(scratch, { recursive: true });
  const directory = await mkdtemp(path.join(scratch, 'figma-reference-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const frame = { file: 'approved_file', node: '1:2', width: 390 };
  const document = { id: '1:2', absoluteBoundingBox: { x: 10, y: 20, width: 390, height: 1 }, children: [
    { id: 'I1:3;2:4', absoluteBoundingBox: { x: 10.25, y: 20, width: 2.5, height: 1 } },
  ] };
  const png = PNG.sync.write(new PNG({ width: 390, height: 1 }));
  const metadata = { file: frame.file, document, provenance: 'connected-figma-export', sessionId: 'connected-session', exportedAt: '2026-11-02T00:00:00Z', geometrySha256: hash(JSON.stringify(document)), pngSha256: hash(png) };
  const save = async () => {
    await writeFile(path.join(directory, 'approved_file-1-2.json'), JSON.stringify(metadata));
    await writeFile(path.join(directory, 'approved_file-1-2.png'), png);
  };
  await save();
  return { directory, frame, metadata, png, save };
}
test('connected exports preserve exact fractional geometry and raster without asserting an API version', async t => {
  const { directory, frame, png } = await fixture(t);
  const reference = await loadExportedReference(directory, frame);
  assert.deepEqual(reference.png, png);
  assert.equal(reference.version, null);
  assert.equal(reference.reference.mode, 'connected-tool-export');
  const nodes = flattenNodes(reference.document);
  assert.equal(nodes[1].expected.x, 0.25);
  assert.equal(compareGeometry(nodes, []).length, 2);
});
test('changed raster or geometry and a mismatched reference identity fail closed', async t => {
  const f = await fixture(t);
  f.metadata.document.children[0].absoluteBoundingBox.width++;
  await f.save();
  await assert.rejects(loadExportedReference(f.directory, f.frame), /geometry hash/);
  f.metadata.geometrySha256 = hash(JSON.stringify(f.metadata.document));
  f.metadata.pngSha256 = '0'.repeat(64);
  await f.save();
  await assert.rejects(loadExportedReference(f.directory, f.frame), /PNG hash/);
  f.metadata.file = 'different_file'; await f.save();
  await assert.rejects(loadExportedReference(f.directory, f.frame), /provenance/);
});
test('malformed captured geometry and missing provenance cannot enter comparison', async t => {
  const f = await fixture(t);
  f.metadata.document.children.push({ ...f.metadata.document.children[0] });
  f.metadata.geometrySha256 = hash(JSON.stringify(f.metadata.document)); await f.save();
  await assert.rejects(loadExportedReference(f.directory, f.frame), /node identity/);
  f.metadata.exportedAt = 'unknown'; await f.save();
  await assert.rejects(loadExportedReference(f.directory, f.frame), /provenance/);
});
