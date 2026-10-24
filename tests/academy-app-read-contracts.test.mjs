import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './helpers/studios-fixture.mjs';

const libraryPath = 'app/api/academy/learner/courses/route.ts';
const detailPath = 'app/api/academy/courses/[courseId]/route.ts';
const apiError = (error, message, status) => Response.json({ error, message }, { status });
const config = { companyId: 1, websiteId: 1, origin: 'https://fixture.invalid', channelTags: {}, channelTagGroupName: 'Channel' };

// Fixtures never enter application source, public inventory or a provider.
async function fixture({ email = 'one@fixture.invalid', configured = true, ambiguous = false, fail = false } = {}) {
  const calls = [];
  const maps = await load('lib/server/odoo/mappers.ts', { getAcademyOdooConfig: () => config, env: {} });
  const auth = await load('lib/server/academy-learner.ts', {
    getCustomerContext: () => ({ user: email ? { email, accountUserId: `account-${email}` } : null }),
    apiError, BrandStudioInputError: class extends Error {}, readBoundedJson: () => { throw Error('GET must not read a body'); },
  });
  const channels = [1, 2].map(id => ({ id, name: `Course ${id}`, product_id: id === 2 ? [8, 'Product'] : false, enroll: id === 2 ? 'payment' : 'public', is_published: true, tag_ids: [], user_id: [10, 'Instructor'], total_slides: 1, description_html: '<details><summary>Question</summary>Answer</details>' }));
  const catalogue = await load('lib/server/odoo/catalogue.ts', {
    ...maps, getAcademyOdooConfig: () => config, odooTestCopyConfigured: () => configured,
    assertOdooTestCopyDb: async () => {}, cacheRemember: (_key, read) => read(),
    // load() strips imports — stub settlementCurrency like academy-code-phase (USD launch).
    settlementCurrency: () => 'USD',
    OdooModels: { slideChannel: 'slide.channel', slideChannelTag: 'slide.channel.tag', slideSlide: 'slide.slide', productProduct: 'product.product' },
    OdooFields: { 'slide.channel': [], 'slide.channel.tag': [], 'slide.slide': [] },
    odooTestCopy: async (model, method, args) => {
      calls.push({ model, method, args });
      if (fail) throw Error('provider-sensitive-details');
      assert.equal(method, 'search_read');
      if (model === 'slide.channel') {
        assert.ok(args.domain.some(term => JSON.stringify(term) === '["is_published","=",true]'));
        assert.ok(args.domain.some(term => JSON.stringify(term) === '["visibility","=","public"]'));
        assert.equal(args.limit, 60);
        const id = args.domain.find(term => term[0] === 'id')?.[2];
        return channels.filter(row => !id || row.id === id);
      }
      if (model === 'product.product') return [{ list_price: 32, currency_id: [1, 'ZAR'] }];
      if (model === 'slide.slide') return [{ id: 20, name: 'Lesson', sequence: 1, is_category: false, is_preview: true, completion_time: 0.01, slide_category: 'video', x_mux_playback_id: 'private-playback', x_mux_asset_id: 'private-asset', tag_ids: [] }];
      if (model === 'rating.rating') return [{ id: 3, rating: 4, feedback: 'Feedback', partner_id: [99, 'Reviewer'] }];
      return [];
    },
  });
  const learning = await load('lib/server/odoo/learning.ts', {
    ...maps, ...catalogue, getAcademyOdooConfig: () => config,
    odooTestCopyConfigured: () => configured, assertOdooTestCopyDb: async () => {},
    odooTestCopy: async (model, method, args) => {
      calls.push({ model, method, args });
      assert.equal(method, 'search_read');
      if (fail) throw Error('provider-sensitive-details');
      if (model === 'res.partner') {
        assert.equal(args.limit, 2);
        const requestedEmail = args.domain.find(term => term[0] === 'email')[2];
        if (ambiguous) return [{ id: 1 }, { id: 2 }];
        return requestedEmail === 'one@fixture.invalid' ? [{ id: 1 }] : requestedEmail === 'two@fixture.invalid' ? [{ id: 2 }] : [];
      }
      assert.equal(model, 'slide.channel.partner');
      const partner = args.domain.find(term => term[0] === 'partner_id')[2];
      assert.deepEqual(args.domain.find(term => term[0] === 'member_status')[2], ['joined', 'ongoing', 'completed']);
      assert.equal(args.limit, 200);
      return [{ id: partner + 10, channel_id: [partner, 'Course'], member_status: partner === 1 ? 'ongoing' : 'completed', completion: partner === 1 ? 25 : 100, create_date: '2026-10-20 12:00:00' }];
    },
  });
  const source = await load('lib/server/academy-source.ts', { ...catalogue, ...learning });
  const dependencies = { ...source, ...auth, ...maps, odooTestCopyConfigured: () => configured, apiError };
  return { calls, library: await load(libraryPath, dependencies), detail: await load(detailPath, dependencies) };
}
const request = path => new Request(`https://fixture.invalid/api/academy/${path}`);
const detail = (f, id) => f.detail.GET(request(`courses/${id}`), { params: Promise.resolve({ courseId: id }) });

test('collection rejects unauthenticated callers before reading provider configuration or records', async () => {
  const f = await fixture({ email: null });
  const response = await f.library.GET(request('learner/courses?email=one@fixture.invalid'));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, 'ACADEMY_LEARNER_AUTHENTICATION_REQUIRED');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(f.calls, []);
});

test('collection reuses native membership service and isolates accounts despite caller query parameters', async () => {
  for (const [email, id, status, progress] of [['one@fixture.invalid', 1, 'active', 25], ['two@fixture.invalid', 2, 'completed', 100]]) {
    const f = await fixture({ email });
    const response = await f.library.GET(request('learner/courses?email=other@fixture.invalid&accountUserId=other&partnerId=999'));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const body = await response.json();
    assert.deepEqual(Object.keys(body), ['courses']);
    assert.equal(body.courses.length, 1);
    assert.equal(body.courses[0].id, `odoo_${id}`);
    assert.equal(body.courses[0].enrollmentId, `odoo_enroll_${id + 10}`);
    assert.equal(body.courses[0].enrollmentStatus, status);
    assert.equal(body.courses[0].progressPercent, progress);
    assert.equal(body.courses[0].enrolledAt, '2026-10-20 12:00:00');
    assert.ok(!JSON.stringify(body).includes(email));
    assert.ok(!JSON.stringify(body).includes('download'));
  }
});

test('missing or ambiguous native partner returns empty library without membership read', async () => {
  for (const options of [{ email: 'absent@fixture.invalid' }, { ambiguous: true }]) {
    const f = await fixture(options);
    assert.deepEqual(await (await f.library.GET(request('learner/courses'))).json(), { courses: [] });
    assert.deepEqual(f.calls.map(call => call.model), ['res.partner']);
  }
});

test('unconfigured native service returns 503, never a successful empty fallback', async () => {
  const f = await fixture({ configured: false });
  for (const response of [await f.library.GET(request('learner/courses')), await detail(f, 'odoo_1')]) {
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, 'ACADEMY_ODOO_UNAVAILABLE');
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
  assert.deepEqual(f.calls, []);
});

test('public detail uses the published whitelist, never raw playback or learner data', async () => {
  const f = await fixture({ email: null });
  const response = await detail(f, 'odoo_1');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.deepEqual(Object.keys(body), ['course']);
  assert.deepEqual(Object.keys(body.course).sort(), ['id','slug','title','shortDescription','description','level','accessModel','priceMinor','currency','estimatedDurationMinutes','lessonCount','instructorName','academyChannelName','academyChannelSlug','coverUrl','testCheckoutAvailable','outcomes','audience','prerequisites','essentials','recommendedTools','hasTrailer','reviews','faq','modules'].sort());
  assert.deepEqual(body.course.faq, [{ question: 'Question', answer: 'Answer' }]);
  assert.deepEqual(body.course.reviews, [{ id: '3', rating: 4, feedback: 'Feedback', author: 'Reviewer' }]);
  assert.equal(body.course.priceMinor, 0);
  const lesson = body.course.modules[0].lessons[0];
  assert.equal(lesson.previewAvailable, true);
  assert.deepEqual(Object.keys(lesson).sort(), ['id','slug','title','description','lessonType','durationMs','previewAvailable','isIntro','requiresSignIn','position'].sort());
  for (const forbidden of ['muxPlaybackId','muxAssetId','private-playback','private-asset','articleBody','backendUrl','odooChannelId','partner_id','enrollmentId','correctAnswer','download']) assert.ok(!JSON.stringify(body).includes(forbidden), forbidden);
  assert.ok(!f.calls.some(call => call.model === 'res.partner'));
});

test('public paid detail keeps native product price, settlement currency and instructor projection', async () => {
  const f = await fixture();
  const { course } = await (await detail(f, 'odoo_2')).json();
  assert.equal(course.accessModel, 'paid');
  assert.equal(course.priceMinor, 3200);
  // Launch contract: visitor catalogue stamps USD, not company-book ZAR from product.currency_id.
  assert.equal(course.currency, 'USD');
  assert.equal(course.instructorName, 'Instructor');
  assert.equal(course.modules[0].lessons[0].previewAvailable, true);
  assert.equal(course.modules[0].lessons[0].isIntro, false);
  assert.equal(course.modules[0].lessons[0].requiresSignIn, false);
});

test('invalid IDs short circuit and missing/unpublished IDs use the same public 404', async () => {
  for (const id of ['slug', '1', 'odoo_0', 'odoo_-1', 'odoo_1x', 'odoo_9007199254740992', 'odoo_999']) {
    const f = await fixture();
    const response = await detail(f, id);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'ACADEMY_COURSE_NOT_FOUND', message: 'The course was not found.' });
    if (id !== 'odoo_999') assert.deepEqual(f.calls, []);
  }
});

test('provider failures are sanitized and not cacheable for either contract', async () => {
  const f = await fixture({ fail: true });
  for (const response of [await f.library.GET(request('learner/courses')), await detail(f, 'odoo_1')]) {
    assert.equal(response.status, 500);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.ok(!(await response.text()).includes('provider-sensitive-details'));
  }
});
