import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { load } from './helpers/studios-fixture.mjs';
const json = async path => JSON.parse(await readFile(new URL('../'+path, import.meta.url), 'utf8'));
const reviewDocuments = await json('app/legal/revisions/review-20260914-v1.json');
const manifest = await json('app/legal/release-manifest.json');
const { resolvePolicyRevision, currentPublishedPolicyRelease } = await load('app/legal/policy-registry.ts', { reviewDocuments, manifest });
test('preserved review bytes match every declared hash and exact revision', () => {
  assert.equal(reviewDocuments.length, 5);
  for (const document of reviewDocuments) {
    const hash = createHash('sha256').update(document.markdown, 'utf8').digest('hex');
    assert.equal(hash, document.sha256);
    const resolved = resolvePolicyRevision(document.key, {version: manifest.reviewRevision, sha256: hash});
    assert.equal(resolved.markdown, document.markdown);
    assert.equal(resolved.version, manifest.reviewRevision);
    assert.equal(resolved.sha256, manifest.releases[0].documents.find(d => d.documentKey === document.key).sha256);
  }
});
test('partial, duplicate, unknown and mismatched selectors cannot serve a newer or different document', () => {
  const doc = reviewDocuments[0];
  const valid = {version: manifest.reviewRevision, sha256: doc.sha256};
  for (const selectors of [{version:valid.version},{sha256:valid.sha256},{...valid,version:'missing'},
    {...valid,sha256:'f'.repeat(64)},{...valid,version:[valid.version,valid.version]},
    {...valid,sha256:[valid.sha256]},{...valid,version:''},{...valid,sha256:''}]) {
    assert.equal(resolvePolicyRevision(doc.key, selectors), null);
  }
  assert.equal(resolvePolicyRevision('missing',valid),null);
  assert.equal(resolvePolicyRevision(reviewDocuments[1].key,valid),null);
});
test('reading a candidate does not activate account or creator acceptance', () => {
  assert.equal(currentPublishedPolicyRelease(), null);
  assert.equal(manifest.activePublishedRevision, null);
  for (const doc of reviewDocuments) {
    assert.equal(resolvePolicyRevision(doc.key).status, 'candidate');
    assert.equal(resolvePolicyRevision(doc.key).publishedAt, null);
  }
});
