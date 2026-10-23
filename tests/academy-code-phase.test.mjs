import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { load } from './helpers/studios-fixture.mjs';
class InputError extends Error { constructor(code, message, status) { super(message); this.code = code; this.status = status; } }

test('catalogue filters combine real metadata and never classify missing durations', async () => {
  const { filterAcademyCourses } = await load('lib/domain/academy-catalogue.ts');
  const rows = [
    { level: 'Beginner', estimatedDurationMinutes: 59, accessModel: 'free' },
    { level: 'Beginner', estimatedDurationMinutes: 60, accessModel: 'paid' },
    { level: '', estimatedDurationMinutes: null, accessModel: 'free' },
    { level: 'Advanced', estimatedDurationMinutes: 181, accessModel: 'paid' },
  ];
  assert.deepEqual(filterAcademyCourses(rows, { level: 'Beginner', price: 'paid', length: 'medium' }), [rows[1]]);
  assert.deepEqual(filterAcademyCourses(rows, { length: 'short' }), [rows[0]]);
  assert.deepEqual(filterAcademyCourses(rows, { length: 'long' }), [rows[3]]);
  assert.equal(filterAcademyCourses(rows, {}).length, 4);
});

test('Odoo preview mapping preserves sequence-zero intro before the first section and hours', async () => {
  const { mapModules } = await load('lib/server/odoo/mappers.ts');
  const common = { is_published: true, channel_id: [1, ''], is_category: false, slide_category: 'video' };
  const rows = [
    { ...common, id: 5, name: 'Section', is_category: true, sequence: 10 },
    { ...common, id: 6, name: 'Lesson', sequence: 11, completion_time: 0.5, category_id: [5, 'Section'], is_preview: true },
    { ...common, id: 2, name: 'Intro', sequence: 0, completion_time: 2 / 60, is_preview: true, tagNames: ['intro'] },
  ];
  const modules = mapModules(rows);
  assert.equal(modules[0].lessons[0].id, 'odoo_slide_2');
  assert.equal(modules[0].lessons[0].isIntro, true);
  assert.equal(modules[0].lessons[0].durationMs, 120000);
  assert.equal(modules[1].lessons[0].durationMs, 1800000);
  assert.equal(modules[1].lessons[0].previewAvailable, true);
  rows[2].completion_time = 121 / 3600;
  assert.equal(mapModules(rows)[0].lessons[0].isIntro, false);
});

test('transcript parser preserves cue timing and strips markup without inventing cues', async () => {
  const { parseAcademyTranscript } = await load('lib/domain/academy-transcript.ts');
  const cues = parseAcademyTranscript('WEBVTT\n\n1\n00:01.000 --> 00:02.500 align:start\n<v Speaker>Hello</v>\n\n00:01:30.000 --> 00:01:31.000\nNext');
  assert.deepEqual(cues, [{ start: 1, end: 2.5, text: 'Hello' }, { start: 90, end: 91, text: 'Next' }]);
  assert.deepEqual(parseAcademyTranscript('WEBVTT\n\nNOTE private\nno cue'), []);
});

test('notes are isolated by learner and slide with optimistic concurrency', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(await readFile('drizzle/0077_academy_odoo_additions.sql', 'utf8'));
  const getD1 = () => ({ prepare(sql) { return { bind(...values) { return { all: async () => ({ results: db.prepare(sql).all(...values) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...values).changes) } }) }; } }; } });
  const service = await load('lib/server/odoo/lesson-tools.ts', { getD1, AcademyLearnerInputError: InputError });
  const note = { id: '11111111-1111-4111-8111-111111111111', kind: 'note', timestampMs: 4500, body: 'Private note', version: 0 };
  try {
    assert.equal((await service.saveLessonAnnotation('learner-a', 7, note))[0].version, 1);
    assert.deepEqual(await service.lessonAnnotations('learner-b', 7), []);
    await assert.rejects(service.saveLessonAnnotation('learner-b', 7, { ...note, body: 'overwrite', version: 1 }), error => error.status === 409);
    await assert.rejects(service.saveLessonAnnotation('learner-a', 8, { ...note, version: 1 }), error => error.status === 409);
    assert.equal((await service.saveLessonAnnotation('learner-a', 7, { ...note, body: 'Updated', version: 1 }))[0].version, 2);
    await assert.rejects(service.saveLessonAnnotation('learner-a', 7, { ...note, version: 1 }), error => error.status === 409);
  } finally { db.close(); }
});

test('lesson membership gate refuses unrelated slides and generic quiz completion', async () => {
  let writes = 0;
  const dependencies = {
    odooTestCopyConfigured: () => true, assertOdooTestCopyDb: async () => {}, getAcademyOdooConfig: () => ({ companyId: 1 }),
    parseOdooCourseId: id => id === 'odoo_1' ? 1 : null,
    getOdooPublishedCourseWithMux: async () => ({ modules: [{ lessons: [{ id: 'odoo_slide_2', lessonType: 'quiz' }] }] }),
    markSlideCompleted: async () => { writes++; },
    odooTestCopy: async (model) => model === 'res.partner' ? [{ id: 4 }] : model === 'slide.channel.partner' ? [{ id: 6, channel_id: [1, ''], member_status: 'ongoing' }] : [],
  };
  const service = await load('lib/server/odoo/learning.ts', dependencies);
  assert.equal(await service.completeOdooLearnerLesson('odoo_1', 'odoo_slide_9', 'learner@fixture.test'), false);
  assert.equal(await service.completeOdooLearnerLesson('odoo_1', 'odoo_slide_2', 'learner@fixture.test'), false);
  assert.equal(writes, 0);
  const noAccess = await load('lib/server/odoo/learning.ts', { ...dependencies, odooTestCopy: async () => [] });
  assert.equal(await noAccess.odooLearnerCourse('odoo_1', 'outsider@fixture.test'), null);
});

test('quiz validation never exposes answer keys and rejects answers from another question', async () => {
  let writes = 0;
  const service = await load('lib/server/odoo/lesson-content.ts', {
    authorizeOdooLesson: async () => ({ slideId: 2, lesson: { lessonType: 'quiz' } }), learnerPartner: async () => 4, AcademyLearnerInputError: InputError,
    odooTestCopy: async (model, method) => {
      if (method !== 'search_read') { writes++; return [8]; }
      if (model === 'slide.question') return [{ id: 1, question: 'Question', sequence: 1 }];
      if (model === 'slide.answer') return [{ id: 11, question_id: [1, ''], text_value: 'Answer A', is_correct: true }, { id: 12, question_id: [1, ''], text_value: 'Answer B', is_correct: false }];
      return [];
    },
  });
  await assert.rejects(service.submitQuiz('odoo_1', 'odoo_slide_2', 'learner@fixture.test', [99]), error => error.status === 400);
  assert.equal(writes, 0);
  assert.deepEqual(await service.submitQuiz('odoo_1', 'odoo_slide_2', 'learner@fixture.test', [12]), { passed: false, score: 0, passMark: 100, attempts: 1 });
  assert.deepEqual(await service.submitQuiz('odoo_1', 'odoo_slide_2', 'learner@fixture.test', [11]), { passed: true, score: 100, passMark: 100, attempts: 1 });
});

test('embedded payment validates Stripe test mode, account, partner, order and tax-inclusive total', async () => {
  const requests = [], writes = [];
  const intent = { id: 'pi_unit', object: 'payment_intent', livemode: false, status: 'succeeded', amount: 11500, amount_received: 11500, currency: 'zar', latest_charge: { id: 'ch_unit', paid: true, refunded: false, amount_refunded: 0, disputed: false }, client_secret: 'unit-only', metadata: { tngo_flow: 'academy_element', order_id: '9', course_id: 'odoo_1', account_user_id: 'account-a', partner_id: '4', order_ref: 'order-reference' } };
  const previous = globalThis.fetch;
  globalThis.fetch = async (url, options) => { requests.push({ url, body: options.body }); return Response.json(intent); };
  const deps = {
    env: { STRIPE_TEST_SECRET_KEY: 'sk_test_unit', STRIPE_TEST_PUBLISHABLE_KEY: 'pk_test_unit', STRIPE_TEST_CHECKOUT_ENABLED: 'true' },
    AcademyLearnerInputError: InputError, getAcademyOdooConfig: () => ({ target: 'test', companyId: 1 }), learnerPartner: async () => 4,
    getOdooPublishedCourseWithMux: async () => ({ id: 'odoo_1', odooChannelId: 1, title: '', slug: 'course' }),
    enrolPartnerInChannel: async (...args) => { writes.push(['enrol', args]); },
    odooTestCopy: async (model, method, args) => {
      if (method !== 'search_read') { writes.push([model, method, args]); return [12]; }
      if (model === 'sale.order') return [{ id: 9, name: 'SO9', state: 'draft', partner_id: [4, ''], amount_total: 115, amount_untaxed: 100, amount_tax: 15, currency_id: [5, 'ZAR'], client_order_ref: 'order-reference' }];
      if (model === 'res.currency') return [{ name: 'ZAR', decimal_places: 2 }];
      if (model === 'payment.provider' || model === 'payment.method') return [{ id: 1 }];
      return [];
    },
  };
  try {
    const service = await load('lib/server/odoo/embedded-checkout.ts', deps);
    await assert.rejects(service.confirmEmbeddedCheckout('pi_unit', 'other-account', 'learner@fixture.test'), error => error.status === 409);
    assert.equal(writes.length, 0);
    intent.amount_received = 10000;
    await assert.rejects(service.confirmEmbeddedCheckout('pi_unit', 'account-a', 'learner@fixture.test'), error => error.status === 409);
    assert.equal(writes.length, 0);
    intent.amount_received = 11500; intent.livemode = true;
    await assert.rejects(service.confirmEmbeddedCheckout('pi_unit', 'account-a', 'learner@fixture.test'), error => error.status === 409);
    intent.livemode = false; intent.latest_charge.refunded = true;
    await assert.rejects(service.confirmEmbeddedCheckout('pi_unit', 'account-a', 'learner@fixture.test'), error => error.status === 409);
    intent.latest_charge.refunded = false;
    const result = await service.confirmEmbeddedCheckout('pi_unit', 'account-a', 'learner@fixture.test');
    assert.equal(result.order.amount, 11500);
    assert.equal(result.order.tax, 1500);
    assert.equal(result.enrolled, true);
    assert.equal(writes.at(-1)[0], 'enrol');
    assert.ok(requests.every(request => request.url === 'https://api.stripe.com/v1/payment_intents/pi_unit?expand%5B%5D=latest_charge'));
  } finally { globalThis.fetch = previous; }
});

test('existing learner contacts preserve shared-company records and notes; ambiguous emails fail closed', async () => {
  const calls = [];
  let matches = [{ id: 4, company_id: false, comment: 'Existing private notes' }];
  const service = await load('lib/server/odoo/partners.ts', {
    assertOdooTestCopyDb: async () => {}, getAcademyOdooConfig: () => ({ companyId: 1 }), OdooTestCopyError: InputError,
    OdooModels: { resPartner: 'res.partner' },
    odooTestCopy: async (model, method, args) => { calls.push({ model, method, args }); return matches; },
  });
  assert.equal(await service.findOrCreatePartner({ email: 'Learner@fixture.test', name: 'Fixture learner', clerkUserId: 'account-a' }), 4);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args.domain, [['email', '=ilike', 'learner@fixture.test'], '|', ['company_id', '=', false], ['company_id', '=', 1]]);
  matches = [...matches, { id: 5, company_id: [1, ''] }];
  await assert.rejects(service.findOrCreatePartner({ email: 'learner@fixture.test', name: 'Fixture learner' }), error => error.status === 409);
  assert.ok(calls.every(call => call.method === 'search_read'));
});

test('lesson view never completes a lesson and replay leaves native completion unchanged', async () => {
  let exists = false;
  const writes = [];
  const route = await load('app/api/academy/odoo/lessons/[courseId]/[lessonId]/view/route.ts', {
    requireAcademyLearner: async (_request, options) => { assert.equal(options.sameOrigin, true); return { principal: { actor: 'learner@fixture.test' } }; },
    authorizeOdooLesson: async () => ({ slideId: 2 }), learnerPartner: async () => 4, AcademyLearnerInputError: InputError,
    academyLearnerError: error => Response.json({ message: error.message }, { status: error.status || 500 }),
    odooTestCopy: async (_model, method, args) => { if (method === 'search_read') return exists ? [{ id: 8 }] : []; writes.push(args); exists = true; return [8]; },
  });
  const context = { params: Promise.resolve({ courseId: 'odoo_1', lessonId: 'odoo_slide_2' }) };
  assert.equal((await route.POST(new Request('https://fixture.test/view', { method: 'POST' }), context)).status, 200);
  assert.equal((await route.POST(new Request('https://fixture.test/view', { method: 'POST' }), context)).status, 200);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].vals_list[0].completed, false);
  assert.equal(writes[0].vals_list[0].partner_id, 4);
});

test('free preview policy rejects paid lessons and enforces required sign-in before creating a lead', async () => {
  let previewAvailable = false, requiresSignIn = false, reads = 0;
  const service = await load('lib/server/odoo/preview.ts', {
    AcademyLearnerInputError: InputError,
    getOdooPublishedCourseWithMux: async () => ({ title: 'Fixture learner course', modules: [{ lessons: [{ id: 'odoo_slide_2', previewAvailable, requiresSignIn, isIntro: false }] }] }),
    requireAcademyLearner: async () => ({ response: new Response(null, { status: 401 }) }),
    odooTestCopy: async () => { reads++; return []; }, createAcademyEnquiryLead: async () => { throw Error('must not create'); },
  });
  await assert.rejects(service.authorizeOdooPreview(new Request('https://fixture.test'), 'odoo_1', 'odoo_slide_2'), e => e.status === 404);
  previewAvailable = true;
  assert.equal((await service.authorizeOdooPreview(new Request('https://fixture.test'), 'odoo_1', 'odoo_slide_2')).slideId, 2);
  requiresSignIn = true;
  assert.equal((await service.authorizeOdooPreview(new Request('https://fixture.test'), 'odoo_1', 'odoo_slide_2')).response.status, 401);
  assert.equal(reads, 0);
});

test('preview quiz grading is read-only and cannot grant course progress', async () => {
  const methods = [];
  const service = await load('lib/server/odoo/lesson-content.ts', {
    AcademyLearnerInputError: InputError,
    odooTestCopy: async (model, method) => { methods.push(method); return model === 'slide.question' ? [{ id: 1 }] : [{ id: 11, question_id: [1, ''], is_correct: true }]; },
  });
  assert.equal((await service.gradePreviewQuiz(2, [11])).passed, true);
  assert.deepEqual(methods, ['search_read', 'search_read']);
});
