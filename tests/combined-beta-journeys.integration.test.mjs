import assert from 'node:assert/strict';
import test from 'node:test';
import { insert } from './helpers/studios-fixture.mjs';
import { payCreatorChannel } from './support/creator-paid-subscription-fixture.mjs';
import { createCombinedBetaJourney, responseBody as body } from './support/combined-beta-journey-fixture.mjs';

const studio = 'app/api/academy-studio/courses/';
const learner = 'app/api/academy/learner/courses/[courseId]/';
const noteRoute = `${learner}lessons/[lessonId]/notes/route.ts`;
const resumeRoute = `${learner}lessons/[lessonId]/resume/route.ts`;
const enrollmentRoute = 'app/api/academy/courses/[courseId]/enroll/route.ts';
const viewRoute = `${learner}route.ts`;

// Explicit recorded provider fixture: no upload, scan, signing or live publication.
// Native approval/scope triggers remain enabled for these synthetic media receipts.
function videoFixture(f, courseId, lessonId) {
  const asset = `journey_video_${crypto.randomUUID()}`, upload = `journey_upload_${crypto.randomUUID()}`;
  const provider = crypto.randomUUID().replaceAll('-', '');
  insert(f.raw, 'media_assets', { id: asset, organization_id: 'org_tngo', kind: 'video', status: 'ready', video_provider: 'cloudflare_stream',
    provider_asset_id: provider, stream_access_policy: 'signed_required', filename: 'synthetic.mp4', mime_type: 'video/mp4', duration_ms: 90_000, created_by: f.users.owner.email });
  f.raw.prepare("UPDATE academy_lessons SET video_asset_id=?,duration_seconds=120,status='ready',version=version+1,updated_by=? WHERE episode_id=?")
    .run(asset, f.users.owner.email, lessonId);
  insert(f.raw, 'academy_media_uploads', { id: upload, organization_id: 'org_tngo', course_id: courseId, lesson_id: lessonId, purpose: 'lesson',
    asset_id: asset, account_user_id: f.users.owner.accountUserId, created_by: f.users.owner.email, idempotency_key: upload,
    request_sha256: 'a'.repeat(64), filename: 'synthetic.mp4', byte_size: 1024, mime_type: 'video/mp4', rights_owner: 'Synthetic fixture owner',
    music_rights: 'none', provider_asset_id: provider, expires_at: '2099-01-01', status: 'uploading' });
  f.raw.prepare("UPDATE academy_media_uploads SET status='quarantined',version=2 WHERE id=?").run(upload);
  f.raw.prepare("UPDATE academy_media_screenings SET status='manual_required' WHERE upload_id=?").run(upload);
  f.raw.prepare("UPDATE academy_media_screenings SET decision='approve',decided_by=?,decision_notes='Synthetic provider receipt only',decided_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE upload_id=?")
    .run(f.users.owner.email, upload);
  f.raw.prepare("UPDATE academy_media_uploads SET status='approved',version=3,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_notes='Synthetic provider receipt only' WHERE id=?")
    .run(f.users.owner.email, upload);
  return asset;
}

async function authorCourse(f, accessModel) {
  const brief = { academyChannelId: 'journey_subject', instructorChannelId: 'journey_instructor', title: `Combined ${accessModel} journey`,
    shortDescription: 'Synthetic course for combined local acceptance.', level: 'all_levels', accessModel, priceMinor: accessModel === 'paid' ? 2500 : 0, currency: 'USD' };
  const created = await body(await f.call('instructor', `${studio}route.ts`, 'POST', brief), 201);
  const courseId = created.course.id, params = { courseId };
  assert.match(courseId, /^programme_academy_/);
  const version = () => f.raw.prepare('SELECT version FROM academy_courses WHERE programme_id=?').get(courseId).version;
  await body(await f.call('instructor', `${studio}[courseId]/route.ts`, 'PATCH', { ...brief, expectedVersion: version(),
    description: 'A complete private fixture course used to verify native authoring and learner boundaries.', outcomes: ['Understand this synthetic journey'],
    audience: 'Fixture learners', prerequisites: 'None', essentials: 'Fixture workbook', recommendedTools: 'Notebook', estimatedDurationMinutes: 4 }, params));
  const courseModule = (await body(await f.call('instructor', `${studio}[courseId]/modules/route.ts`, 'POST',
    { title: 'Journey module', expectedCourseVersion: version() }, params), 201)).module;
  const lessons = {};
  for (const type of ['article', 'video']) {
    const lesson = (await body(await f.call('instructor', `${studio}[courseId]/lessons/route.ts`, 'POST', {
      moduleId: courseModule.id, title: `Journey ${type}`, lessonType: type, ...(type === 'article' ? { articleBody: 'PRIVATE COMBINED ARTICLE CONTENT' } : {}),
      durationMinutes: 2, expectedCourseVersion: version(),
    }, params), 201)).lesson;
    lessons[type] = lesson.id;
    if (type === 'video') videoFixture(f, courseId, lesson.id);
    await body(await f.call('instructor', 'app/api/academy-studio/lessons/[lessonId]/route.ts', 'PATCH',
      { expectedVersion: f.raw.prepare('SELECT version FROM academy_lessons WHERE episode_id=?').get(lesson.id).version,
        expectedCourseVersion: version(), status: 'ready' }, { lessonId: lesson.id }));
  }
  const publicReader = f.load('lib/server/academy-public.ts');
  assert.equal(await publicReader.getPublishedAcademyCourse(created.course.slug), null);
  await body(await f.call('instructor', `${studio}[courseId]/submit/route.ts`, 'POST', { expectedVersion: version(), rightsConfirmed: true }, params));
  await body(await f.call('instructor', `${studio}[courseId]/review/route.ts`, 'POST', { action: 'approve', expectedVersion: version(), notes: 'Unauthorized fixture instructor review' }, params), 403);
  await body(await f.call('owner', `${studio}[courseId]/review/route.ts`, 'POST', { action: 'approve', expectedVersion: version(), notes: 'Explicit isolated fixture review' }, params));
  assert.equal(await publicReader.getPublishedAcademyCourse(created.course.slug), null, 'Approval alone does not publish');
  if (accessModel === 'paid') await body(await f.call('owner', `${studio}[courseId]/commerce/route.ts`, 'POST', { action: 'activate', expectedCourseVersion: version() }, params));
  await body(await f.call('owner', `${studio}[courseId]/review/route.ts`, 'POST', { action: 'publish', expectedVersion: version(), notes: 'Explicit synthetic SQLite-only publication' }, params));
  const published = await publicReader.getPublishedAcademyCourse(created.course.slug);
  assert.ok(published); assert.doesNotMatch(JSON.stringify(published), /PRIVATE COMBINED ARTICLE CONTENT/);
  assert.ok((await publicReader.listPublishedAcademyCourses()).some(course => course.id === courseId));
  return { id: courseId, slug: created.course.slug, moduleId: courseModule.id, lessons, params };
}

function privateSnapshot(f) {
  return Object.fromEntries(['academy_courses', 'programmes', 'episodes', 'academy_enrollments', 'academy_entitlements',
    'academy_lesson_notes', 'academy_lesson_resume', 'academy_lesson_progress', 'academy_checkout_orders', 'official_channel_media']
    .map(table => [table, f.raw.prepare(`SELECT * FROM ${table}`).all()]));
}

test('one migrated database and actual account context connect authoring, learning, private review and operations', async t => {
  const f = createCombinedBetaJourney(t);
  let free, paid, paidOrder, savedResume;

  await t.test('verified account → real authoring/review/publication → discovery/free learning and signed test payment', async () => {
    // Spoofed legacy headers cannot recover a missing/failed Clerk session.
    await body(await f.call('invalid', viewRoute, 'GET', undefined, { courseId: 'unknown' }, undefined,
      { 'oai-authenticated-user-email': f.users.owner.email, 'oai-authenticated-user-id': f.users.owner.accountUserId }), 401);
    free = await authorCourse(f, 'free');
    paid = await authorCourse(f, 'paid');
    await body(await f.call('learner', enrollmentRoute, 'POST', undefined, free.params), 201);
    const enrolled = f.raw.prepare('SELECT * FROM academy_enrollments WHERE course_id=?').get(free.id);
    assert.equal(enrolled.account_user_id, f.users.learner.accountUserId);
    const view = await body(await f.call('learner', viewRoute, 'GET', undefined, free.params));
    assert.match(JSON.stringify(view), /PRIVATE COMBINED ARTICLE CONTENT/);
    const articleParams = { ...free.params, lessonId: free.lessons.article };
    await body(await f.call('learner', noteRoute, 'PUT', { text: 'Private learner journal', expectedVersion: 0 }, articleParams));
    await body(await f.call('learner', `${learner}progress/route.ts`, 'POST', { lessonId: free.lessons.article,
      eventId: crypto.randomUUID(), progressPercent: 100, expectedVersion: 0 }, free.params));
    assert.equal(f.raw.prepare('SELECT progress_percent FROM academy_lesson_progress WHERE lesson_episode_id=?').get(free.lessons.article).progress_percent, 100);
    await body(await f.call('learner', viewRoute, 'GET', undefined, paid.params), 404);
    paidOrder = (await body(await f.call('learner', 'app/api/academy/courses/[courseId]/checkout/route.ts', 'POST', undefined, paid.params), 201)).order;
    await body(await f.call('learner', viewRoute, 'GET', undefined, paid.params), 404);
    Object.assign(f.session, { status: 'complete', payment_status: 'paid', payment_intent: 'pi_combinedjourney12345678' });
    await body(await f.notify('evt_combinedinvalid12345678', 'checkout.session.completed', f.session, false), 401);
    await body(await f.notify('evt_combinedpaid12345678', 'checkout.session.completed', f.session));
    await body(await f.call('learner', viewRoute, 'GET', undefined, paid.params));
    assert.equal(f.raw.prepare('SELECT status FROM academy_checkout_orders WHERE id=?').get(paidOrder.id).status, 'paid');
    assert.equal(f.raw.prepare('SELECT count(*) AS n FROM academy_entitlements WHERE source_reference=?').get(`academy_checkout:${paidOrder.id}`).n, 1);
  });

  await t.test('same-email accounts remain isolated; stale notes/resume and replaced publication cannot overwrite current state', async () => {
    assert.ok(free && paid, 'Authoring block must have completed');
    const article = { ...free.params, lessonId: free.lessons.article };
    const video = { ...free.params, lessonId: free.lessons.video };
    await body(await f.call('other', noteRoute, 'GET', undefined, article), 404);
    await body(await f.call('other', enrollmentRoute, 'POST', undefined, free.params), 201);
    const [own, other] = await Promise.all([
      f.call('learner', noteRoute, 'GET', undefined, article).then(response => body(response)),
      f.call('other', noteRoute, 'GET', undefined, article).then(response => body(response)),
    ]);
    assert.equal(own.note.text, 'Private learner journal'); assert.equal(other.note.text, '');
    await body(await f.call('learner', noteRoute, 'PUT', { text: 'Stale journal', expectedVersion: 0 }, article), 409);
    await body(await f.call('learner', `${learner}progress/route.ts`, 'POST', { lessonId: free.lessons.video,
      eventId: crypto.randomUUID(), progressPercent: 100, expectedVersion: 0 }, free.params));
    const first = (await body(await f.call('learner', resumeRoute, 'GET', undefined, video))).resume;
    const request = { resumeScope: first.resumeScope, mediaRevision: first.mediaRevision, expectedVersion: 0, positionMs: 150_000 };
    savedResume = (await body(await f.call('learner', resumeRoute, 'PUT', request, video))).resume;
    assert.equal(savedResume.positionMs, 90_000);
    await body(await f.call('other', resumeRoute, 'PUT', request, video), 409);
    const rewind = { ...request, expectedVersion: savedResume.version, positionMs: 3_000 };
    const rewound = (await body(await f.call('learner', resumeRoute, 'PUT', rewind, video))).resume;
    assert.equal(rewound.positionMs, 3_000);
    assert.deepEqual((await body(await f.call('learner', resumeRoute, 'PUT', rewind, video))).resume, rewound);
    assert.equal(f.raw.prepare('SELECT progress_percent FROM academy_lesson_progress WHERE lesson_episode_id=?').get(free.lessons.video).progress_percent, 100,
      'Backward seeks and resume retries cannot reduce completed lesson progress');
    await body(await f.call('learner', resumeRoute, 'PUT', { ...request, positionMs: 5_000 }, video), 409);
    const oldRevision = f.raw.prepare('SELECT published_revision_id FROM episodes WHERE id=?').get(free.lessons.video).published_revision_id;
    const revision = `journey_replacement_${crypto.randomUUID()}`;
    insert(f.raw, 'content_revisions', { id: revision, organization_id: 'org_tngo', subject_type: 'episode', subject_id: free.lessons.video,
      revision_number: 2, snapshot_json: '{}', snapshot_sha256: 'b'.repeat(64), status: 'approved', created_by: f.users.owner.email, submitted_at: new Date().toISOString() });
    f.raw.prepare('UPDATE episodes SET published_revision_id=?,version=version+1 WHERE id=?').run(revision, free.lessons.video);
    assert.notEqual(oldRevision, revision);
    const replaced = (await body(await f.call('learner', resumeRoute, 'GET', undefined, video))).resume;
    assert.notEqual(replaced.mediaRevision, first.mediaRevision); assert.equal(replaced.version, 0); assert.equal(replaced.positionMs, 0);
    await body(await f.call('learner', resumeRoute, 'PUT', { ...rewind, expectedVersion: rewound.version }, video), 409);
    assert.equal(f.raw.prepare('SELECT progress_percent FROM academy_lesson_progress WHERE lesson_episode_id=?').get(free.lessons.article).progress_percent, 100);
    f.raw.prepare("UPDATE programmes SET status='archived',version=version+1 WHERE id=?").run(free.id);
    await body(await f.call('learner', viewRoute, 'GET', undefined, free.params), 404);
    await body(await f.call('learner', noteRoute, 'PUT', { text: 'Must not survive withdrawal', expectedVersion: own.note.version }, article), 404);
    await body(await f.call('learner', resumeRoute, 'PUT', { resumeScope: replaced.resumeScope, mediaRevision: replaced.mediaRevision, expectedVersion: 0, positionMs: 1_000 }, video), 404);
    f.raw.prepare("UPDATE programmes SET status='published',version=version+1 WHERE id=?").run(free.id);
    assert.equal((await body(await f.call('learner', noteRoute, 'GET', undefined, article))).note.text, 'Private learner journal');
  });

  await t.test('genuine creator workspace keeps review revisions private and denies revoked membership', async () => {
    const mediaId = `journey_creator_media_${crypto.randomUUID()}`;
    const asset = `${mediaId}_asset`;
    assert.equal(f.raw.prepare("SELECT channel_type FROM channels WHERE id='journey_creator'").get().channel_type, 'creator');
    insert(f.raw, 'media_assets', { id: asset, organization_id: 'org_tngo', kind: 'video_master', status: 'ready', archive_provider: 'r2_owned',
      video_provider: 'cloudflare_stream', provider_asset_id: 'c'.repeat(32), stream_access_policy: 'signed_required', sha256: 'b'.repeat(64) });
    insert(f.raw, 'official_channel_media', { id: mediaId, organization_id: 'org_tngo', channel_id: 'journey_creator', title: 'Private creator source',
      description: 'Explicit synthetic source fixture', media_kind: 'video', mime_type: 'video/mp4', source_provider: 'google_drive', source_file_id: mediaId,
      archive_asset_id: asset, inclusion_status: 'included_private', release_status: 'draft_only', automatic_publish: 0, automatic_syndication: 0 });
    insert(f.raw, 'media_uploads', { id: `${mediaId}_upload`, organization_id: 'org_tngo', channel_id: 'journey_creator', asset_id: asset,
      target_media_id: mediaId, rights_confirmed: 1, public_release_confirmed: 1, rights_owner: 'Synthetic creator', music_rights_status: 'owned',
      status: 'archive_validated', archive_verification_status: 'verified', archive_verified_at: '2026-10-07T00:00:00Z',
      provider_upload_id: `provider_${mediaId}`, storage_key: `private/${mediaId}`, idempotency_key: mediaId });
    insert(f.raw, 'media_processing_jobs', { id: `${mediaId}_job`, organization_id: 'org_tngo', asset_id: asset, job_type: 'adaptive_package', provider: 'cloudflare_stream', status: 'ready' });
    insert(f.raw, 'official_channel_media_playback', { media_id: mediaId, playback_status: 'stream_ready', source_kind: 'cloudflare_stream' });
    const before = f.raw.prepare('SELECT * FROM official_channel_media WHERE id=?').get(mediaId);
    const collection = 'app/api/brand-studio/channels/[slug]/submissions/route.ts';
    const detail = 'app/api/brand-studio/channels/[slug]/submissions/[submissionId]/route.ts';
    let item = (await body(await f.call('creator', collection, 'POST', { mediaId }, { slug: 'journey-creator' }), 201)).item;
    const patch = async (role, action, fields = {}, status = 200) => body(await f.call(role, detail, 'PATCH',
      { action, version: item.version, ...fields }, { slug: 'journey-creator', submissionId: item.id }), status);
    item = (await patch('creator', 'save', { title: 'First exact creator cut', captionStatus: 'provided',
      captionText: 'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nSynthetic captions.' })).item;
    await patch('creator', 'submit', {}, 402);
    payCreatorChannel(f.raw, 'journey_creator');
    item = (await patch('creator', 'submit')).item;
    await patch('creator', 'approve', { reviewNote: 'A creator cannot self approve.' }, 403);
    item = (await patch('owner', 'approve', { reviewNote: 'Private exact revision review; separate release required.' })).item;
    assert.equal(item.status, 'approved');
    const approved = f.raw.prepare('SELECT * FROM creator_submission_revisions WHERE submission_id=? AND revision=?').get(item.id, item.submittedRevision);
    const approval = f.raw.prepare("SELECT * FROM creator_submission_events WHERE submission_id=? AND action='approved'").get(item.id);
    item = (await patch('creator', 'save', { title: 'A later private cut', revisionNotes: 'New draft after review' })).item;
    assert.equal(item.status, 'draft'); assert.equal(item.submittedSnapshot.title, 'First exact creator cut');
    assert.deepEqual(f.raw.prepare('SELECT * FROM creator_submission_revisions WHERE submission_id=? AND revision=?').get(item.id, approved.revision), approved);
    assert.deepEqual(f.raw.prepare("SELECT * FROM creator_submission_events WHERE submission_id=? AND action='approved'").get(item.id), approval);
    const newRevision = f.raw.prepare('SELECT content_sha256 FROM creator_submission_revisions WHERE submission_id=? AND revision=?').get(item.id, item.draftRevision);
    assert.notEqual(newRevision.content_sha256, approved.content_sha256);
    assert.deepEqual(f.raw.prepare('SELECT * FROM official_channel_media WHERE id=?').get(mediaId), before);
    assert.equal(f.raw.prepare('SELECT count(*) AS n FROM official_channel_media_editorial_versions WHERE media_id=?').get(mediaId).n, 0);
    const counts = () => ['creator_submissions', 'creator_submission_revisions', 'creator_submission_events', 'channel_audit_events']
      .map(table => f.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n);
    const beforeDenied = counts();
    f.raw.prepare("UPDATE channel_memberships SET status='revoked',revoked_by=?,revoked_at=?,revocation_reason='Synthetic access withdrawal',version=version+1 WHERE id='journey_member_creator'")
      .run(f.users.owner.email, new Date().toISOString());
    await patch('creator', 'save', { title: 'Revoked writer' }, 403);
    assert.deepEqual(counts(), beforeDenied);
    const ownerList = await body(await f.call('owner', collection, 'GET', undefined, { slug: 'journey-creator' }));
    assert.equal(ownerList.items[0].id, item.id);
  });

  await t.test('Odoo attachment/order preparation and inactive operations preserve native access; historical newsletter replay preserves opt-out', async () => {
    assert.ok(paidOrder && paid && free, 'Native authoring/payment block must have completed');
    const native = privateSnapshot(f);
    const at = new Date().toISOString();
    const catalog = { schemaVersion: 1, sequence: 1, state: { schemaVersion: 1, companyId: 1, websiteId: 1,
      catalog: { source: 'odoo_native', updatedAt: at, company: { id: 1, name: 'Synthetic TNGo' }, courses: [
        { odoo_course_id: 71, title: 'Synthetic business course', course_type: 'training', visibility: 'public', enrollment_policy: 'invite' },
      ] }, mappings: [], lastSync: { at, ok: true, code: 'SYNCED', courseCount: 1 } } };
    const catalogKey = 'integrations/odoo/catalog-state.json';
    await f.bucket.put(catalogKey, JSON.stringify(catalog));
    const catalogBefore = structuredClone(f.objects.get(catalogKey));
    const attachmentRoute = `${studio}[courseId]/odoo/route.ts`;
    await body(await f.call('learner', attachmentRoute, 'GET', undefined, paid.params), 403);
    const attached = await body(await f.call('owner', attachmentRoute, 'PUT', { odooCourseId: 71, expectedSequence: 1 }, paid.params));
    assert.equal(attached.attachment.origin, 'owner'); assert.equal(attached.externalRecordPath, null);
    assert.equal((await body(await f.call('owner', attachmentRoute, 'PUT', { odooCourseId: 71, expectedSequence: 1 }, paid.params))).replayed, true);
    assert.deepEqual(f.objects.get(catalogKey), catalogBefore, 'Owner attachment cannot mutate the machine catalogue');

    const source = f.load('lib/server/odoo-academy-order-source.ts').createCommittedAcademyOrderSource({ db: f.db });
    const committed = await source.get(paidOrder.id);
    assert.equal(committed.nativePaymentStatus, 'paid'); assert.equal(committed.accountUserId, f.users.learner.accountUserId);
    const mapping = { schemaVersion: 1, organizationId: 'org_tngo', companyId: 1, websiteId: 1, orderId: committed.orderId,
      courseId: committed.courseId, accountUserId: committed.accountUserId, sourceVersion: committed.sourceVersion,
      sourceSha256: committed.sourceSha256, amountMinor: committed.amountMinor, currency: 'USD', mode: 'test', productId: 51, partnerId: 61, revision: 1 };
    const projection = f.load('lib/server/odoo-order-projection.ts').createOdooOrderProjection({ bucket: f.bucket, source,
      mappings: { get: async id => { assert.equal(id, paidOrder.id); return structuredClone(mapping); } } });
    const prepared = await projection.prepare(paidOrder.id);
    assert.equal(prepared.record.state, 'prepared');
    assert.equal((await projection.prepare(paidOrder.id)).replayed, true);
    const begun = await projection.begin({ orderId: paidOrder.id, attemptId: prepared.record.attemptId, expectedVersion: prepared.record.version });
    assert.equal(begun.createPlan.state, 'draft'); assert.equal(begun.createPlan.mode, 'test');
    assert.equal(begun.record.state, 'outcome_unknown', 'An inert plan does not confirm a remote record');
    assert.deepEqual(privateSnapshot(f), native, 'Odoo projection never changes native commerce or publication');

    const newsletter = 'app/api/v1/newsletter-preferences/route.ts';
    const initial = await body(await f.call('learner', newsletter));
    const subscribe = { preferenceScope: initial.preferenceScope, expectedVersion: initial.version, subscribed: true, consentConfirmed: true };
    const subscribed = await body(await f.call('learner', newsletter, 'POST', subscribe, {}, 'combined-subscribe-A'), 201);
    const operations = 'app/api/studio/odoo-operations/route.ts';
    await body(await f.call('learner', operations), 403);
    const dashboard = await body(await f.call('owner', operations));
    const audience = dashboard.sources.find(source => source.kind === 'newsletter_audience');
    assert.ok(audience); assert.ok(audience.workflowIds.includes('brand-campaign'));
    assert.equal(dashboard.readiness.remoteConfirmation, 'not_requested');
    const prepare = { action: 'prepare', preparationScope: dashboard.preparationScope, workflowId: 'brand-campaign', workflowVersion: 1,
      sourceKind: audience.kind, sourceId: audience.id, sourceVersion: audience.version, sourceSha256: audience.sha256, target: audience.target };
    const operation = await body(await f.call('owner', operations, 'POST', prepare), 201);
    assert.equal(operation.receipt.state, 'inactive'); assert.equal(operation.receipt.remoteConfirmation, 'not_requested');
    assert.equal((await body(await f.call('owner', operations, 'POST', prepare))).replayed, true);
    const current = await body(await f.call('learner', newsletter));
    await body(await f.call('learner', newsletter, 'POST', { preferenceScope: current.preferenceScope, expectedVersion: current.version,
      subscribed: false, consentConfirmed: false }, {}, 'combined-unsubscribe-B'), 201);
    const receiptCounts = ['newsletter_preferences', 'newsletter_preference_receipts', 'audit_events', 'outbox_events']
      .map(table => f.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n);
    assert.deepEqual(await body(await f.call('learner', newsletter, 'POST', subscribe, {}, 'combined-subscribe-A')), { ...subscribed, replayed: true });
    assert.equal((await body(await f.call('learner', newsletter))).subscribed, false);
    assert.deepEqual(['newsletter_preferences', 'newsletter_preference_receipts', 'audit_events', 'outbox_events']
      .map(table => f.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n), receiptCounts);
    assert.deepEqual(privateSnapshot(f), native, 'Consent and inactive operation preparation preserve native learning and publication');

    // Signed synthetic refund must revoke native access independently of prepared Odoo data.
    const paidVideo = { ...paid.params, lessonId: paid.lessons.video };
    const paidResume = (await body(await f.call('learner', resumeRoute, 'GET', undefined, paidVideo))).resume;
    await body(await f.call('learner', resumeRoute, 'PUT', { resumeScope: paidResume.resumeScope, mediaRevision: paidResume.mediaRevision,
      expectedVersion: 0, positionMs: 12_000 }, paidVideo));
    const refund = { id: 're_combinedjourney12345678', object: 'refund', livemode: false, amount: 2500, currency: 'usd',
      status: 'succeeded', payment_intent: f.session.payment_intent };
    f.providerObjects.set(`/v1/refunds/${refund.id}`, refund);
    await body(await f.notify('evt_combinedrefund12345678', 'refund.created', refund));
    await body(await f.call('learner', viewRoute, 'GET', undefined, paid.params), 404);
    await body(await f.call('learner', resumeRoute, 'GET', undefined, paidVideo), 404);
    await body(await f.call('learner', noteRoute, 'PUT', { text: 'No refunded access', expectedVersion: 0 }, { ...paid.params, lessonId: paid.lessons.article }), 404);
    assert.equal((await source.get(paidOrder.id)).nativePaymentStatus, 'refunded');
    const afterRefund = privateSnapshot(f);
    const held = await projection.begin({ orderId: paidOrder.id, attemptId: prepared.record.attemptId, expectedVersion: begun.record.version });
    assert.equal(held.record.state, 'held'); assert.equal(held.createPlan, null);
    assert.deepEqual(privateSnapshot(f), afterRefund, 'Reconciliation cannot reverse a native refund');
    assert.deepEqual(f.raw.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(f.network.length, 0);
  });
});
