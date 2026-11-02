import assert from 'node:assert/strict';
import test from 'node:test';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { Miniflare } from 'miniflare';
import H5PEditorModule from '@lumieducation/h5p-server/build/src/H5PEditor.js';
import H5PAjaxEndpointModule from '@lumieducation/h5p-server/build/src/H5PAjaxEndpoint.js';
import H5PConfigModule from '@lumieducation/h5p-server/build/src/implementation/H5PConfig.js';
import InstalledModule from '@lumieducation/h5p-server/build/src/InstalledLibrary.js';
import { ContentPermission, TemporaryFilePermission } from '@lumieducation/h5p-server/build/src/types.js';
import { d1Fixture, loadD1Module } from './support/academy-d1-fixture.mjs';

const H5PEditor = H5PEditorModule.default ?? H5PEditorModule;
const H5PAjaxEndpoint = H5PAjaxEndpointModule.default ?? H5PAjaxEndpointModule;
const H5PConfig = H5PConfigModule.default ?? H5PConfigModule;
const InstalledLibrary = InstalledModule.default ?? InstalledModule;
const content = await loadD1Module('lib/server/academy-h5p-content-storage.ts', { Readable });
const temporary = await loadD1Module('lib/server/academy-h5p-temporary-storage.ts', { Readable, Buffer, ...content });
const libraries = await loadD1Module('lib/server/academy-h5p-library-storage.ts', { Readable, Buffer, InstalledLibrary, ...content });
const permissions = await loadD1Module('lib/server/academy-h5p-permissions.ts', { ContentPermission, TemporaryFilePermission });
const principal = { actor: 'instructor@example.test', organizationId: 'org_tngo', accountUserId: 'instructor', isOwner: false, channels: [{ channelType: 'instructor', role: 'brand_editor' }] };
const sha = data => createHash('sha256').update(data).digest('hex');
const bodies = { 'semantics.json': JSON.stringify([{ name: 'text', type: 'text', label: 'Text' }]), 'script.js': '/* runtime wiring fixture only, not an H5P content release */' };
const release = { id: sha('editor wiring fixture'), libraries: { 'H5P.QuestionSet-1.20': { metadata: {
  machineName: 'H5P.QuestionSet', majorVersion: 1, minorVersion: 20, patchVersion: 31, coreApi: { majorVersion: 1, minorVersion: 26 }, title: 'Question Set', runnable: 1, preloadedJs: [{ path: 'script.js' }],
}, files: Object.fromEntries(Object.entries(bodies).map(([file, body]) => [file, { size: Buffer.byteLength(body), sha256: sha(body) }])) } } };
class AcademyStudioInputError extends Error {}
async function fixture(t) {
  const f = await d1Fixture(t);
  const studio = await loadD1Module('lib/server/academy-d1-studio.ts', { ...f.deps, AcademyStudioInputError });
  const drafts = await loadD1Module('lib/server/academy-h5p-drafts.ts', { ...f.deps, ...content, ...temporary, studioScope: studio.studioScope, AcademyStudioInputError });
  const api = await loadD1Module('lib/server/academy-h5p-editor.ts', { H5PEditor, H5PConfig, ...content, ...temporary, ...libraries, ...permissions, ...drafts });
  const ajax = await loadD1Module('lib/server/academy-h5p-ajax.ts', { H5PAjaxEndpoint, AcademyStudioInputError });
  f.raw.exec("UPDATE lessons SET kind='quiz' WHERE id='lesson'");
  const draft = await drafts.createH5pDraft(principal, 'course', 'lesson');
  const runtime = new Miniflare({ modules: true, script: 'export default {fetch(){return new Response("fixture");}}', r2Buckets: ['BUCKET'] });
  t.after(() => runtime.dispose());
  const bucket = await runtime.getR2Bucket('BUCKET');
  for (const [file, body] of Object.entries(bodies)) await bucket.put(`academy/h5p/libraries/${release.id}/H5P.QuestionSet-1.20/${file}`, body);
  return { ...f, ...api, ...ajax, draft, bucket };
}

test('native D1 authorizes an actual upstream editor with private R2 storage and an offline installed catalog', async t => {
  const f = await fixture(t);
  const { editor, user, lessonId, mainLibrary } = await f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, release);
  assert.equal(user.email, '');
  assert.equal(lessonId, 'lesson');
  assert.equal(mainLibrary.machineName, 'H5P.QuestionSet');
  assert.equal(editor.config.fetchingDisabled, 1);
  assert.equal(editor.config.contentHubEnabled, false);
  assert.equal(editor.config.sendUsageStatistics, false);
  assert.equal(editor.config.setFinishedEnabled, false);
  assert.equal(editor.config.contentUserStateSaveInterval, false);
  const catalog = await editor.getContentTypeCache(user, 'en');
  assert.deepEqual(catalog.libraries.map(x => [x.machineName, x.installed, x.canInstall]), [['H5P.QuestionSet', true, false]]);
  assert.deepEqual(await editor.contentHub.getMetadata('en'), { disciplines: [], languages: [], levels: [], licenses: [] });
  const data = await editor.getLibraryData('H5P.QuestionSet', '1', '20');
  assert.equal(data.semantics[0].name, 'text');
  assert.ok(data.javascript[0].includes(`${f.draft.id}/libraries/H5P.QuestionSet-1.20/script.js`));
  const model = await editor.render('lesson', 'en', user);
  assert.equal(model.integration.user, undefined);
  assert.equal(model.integration.hubIsEnabled, false);
  assert.ok(model.scripts.every(url => url.startsWith(`/api/academy-studio/h5p/${f.draft.id}/`)));
  await editor.saveOrUpdateContent(undefined, { text: 'Private draft' }, { title: 'Draft quiz' }, 'H5P.QuestionSet 1.20', user);
  assert.equal((await editor.getContent('lesson', user)).params.params.text, 'Private draft');
  assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM lesson_progress').get().n, 0);
  assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM enrolments').get().n, 0);
  assert.equal(f.raw.prepare("SELECT status FROM courses WHERE id='course'").get().status, 'published');
});

test('editor construction rechecks membership and rejects absent, ambiguous or newer-core releases', async t => {
  const f = await fixture(t);
  await assert.rejects(f.createAcademyH5pEditor(f.bucket, { ...principal, accountUserId: 'other' }, f.draft.id, release));
  await assert.rejects(f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, { id: release.id, libraries: {} }), /single pinned/);
  const newer = structuredClone(release);
  newer.libraries['H5P.QuestionSet-1.20'].metadata.coreApi.minorVersion = 28;
  await assert.rejects(f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, newer), /unsupported core/);
  const ambiguous = structuredClone(release);
  ambiguous.libraries['H5P.QuestionSet-1.21'] = structuredClone(ambiguous.libraries['H5P.QuestionSet-1.20']);
  ambiguous.libraries['H5P.QuestionSet-1.21'].metadata.minorVersion = 21;
  await assert.rejects(f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, ambiguous), /single pinned/);
  f.raw.exec("UPDATE courses SET instructor_user_id='replacement' WHERE id='course'");
  await assert.rejects(f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, release));
});

test('offline catalog values cannot be mutated or saved into runtime settings', async t => {
  const { h5pOfflineCatalog } = await fixture(t);
  const cache = h5pOfflineCatalog();
  (await cache.load('contentTypeCache')).push({ machineName: 'untrusted' });
  assert.deepEqual(await cache.load('contentTypeCache'), []);
  assert.equal(await cache.load('uuid'), undefined);
  await assert.rejects(cache.save('uuid', 'registration'), /disabled/);
});


test('offline editor read adapter supports the real legacy selector and pins the main lesson format', async t => {
  const f = await fixture(t), capability = await f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, release);
  const list = await f.readAcademyH5pAjax(capability, new URLSearchParams({ action: 'libraries' }));
  assert.deepEqual(list.map(library => library.uberName), ['H5P.QuestionSet 1.20']);
  const details = await f.readAcademyH5pAjax(capability, new URLSearchParams({ action: 'libraries', machineName: 'H5P.QuestionSet', majorVersion: '1', minorVersion: '20' }));
  assert.equal(details.semantics[0].name, 'text');
  const metadata = await f.readAcademyH5pAjax(capability, new URLSearchParams({ action: 'content-hub-metadata-cache' }));
  assert.equal(metadata.success, true);assert.deepEqual(metadata.data, { disciplines: [], languages: [], levels: [], licenses: [] });
  const batch = await f.readAcademyH5pLibraryBatch(capability, 'libraries', ['H5P.QuestionSet 1.20']);
  assert.deepEqual(batch.map(library => library.uberName), ['H5P.QuestionSet 1.20']);
});

test('editor read dispatch rejects installation, results, hub downloads and malformed library requests without writes', async t => {
  const f = await fixture(t), capability = await f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, release);
  const before = (await f.bucket.list()).objects.map(object => object.key);
  for (const action of ['library-install', 'library-upload', 'get-content', 'files', 'filter', 'setFinished', 'contentUserData']) {
    await assert.rejects(f.readAcademyH5pAjax(capability, new URLSearchParams({ action })));
    await assert.rejects(f.readAcademyH5pLibraryBatch(capability, action, ['H5P.QuestionSet 1.20']));
  }
  for (const parameters of [{ machineName: '../private', majorVersion: '1', minorVersion: '20' }, { machineName: 'H5P.QuestionSet', majorVersion: '01', minorVersion: '20' }, { machineName: 'H5P.Unknown', majorVersion: '1', minorVersion: '0' }]) await assert.rejects(f.readAcademyH5pAjax(capability, new URLSearchParams({ action: 'libraries', ...parameters })));
  await assert.rejects(f.readAcademyH5pLibraryBatch(capability, 'libraries', Array(101).fill('H5P.QuestionSet 1.20')));
  await assert.rejects(f.readAcademyH5pLibraryBatch(capability, 'libraries', ['../private 1.0']));
  await assert.rejects(f.readAcademyH5pLibraryBatch(capability, 'libraries', ['H5P.Unknown 1.0']));
  await assert.rejects(f.readAcademyH5pAjax(capability, new URLSearchParams({ action: 'libraries', language: '../../private' })));
  assert.deepEqual((await f.bucket.list()).objects.map(object => object.key), before);
});
