import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac } from 'node:crypto';
import test from 'node:test';
import ts from 'typescript';
import { seedPublishedPaidCourseWithCommerce } from './support/academy-commerce-fixture.mjs';
import { odooD1Stubs } from "./helpers/odoo-d1-stubs.mjs";

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier)).map(n => n.getFullText(ast)).join('\n');
  const key = `__paywall_${crypto.randomUUID().replaceAll('-', '')}`;
  globalThis[key] = deps;
  const js = ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js + `\n//# sourceURL=${file}`).toString('base64')}`); } finally { delete globalThis[key]; }
}

async function fixture() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys=ON');
  for (const file of (await readdir(new URL('../drizzle/', import.meta.url))).filter(n => /^\d.*\.sql$/.test(n)).sort()) raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), 'utf8'));
  seedPublishedPaidCourseWithCommerce(raw);
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first() { return raw.prepare(this.sql).get(...this.args) ?? null; }
    async all() { return { success: true, results: raw.prepare(this.sql).all(...this.args) }; }
    async run() { return { success: true, meta: raw.prepare(this.sql).run(...this.args) }; }
  }
  const db = { prepare: sql => new Statement(sql), async batch(statements) {
    raw.exec('BEGIN');
    try { const results = []; for (const s of statements) results.push(await s.run()); raw.exec('COMMIT'); return results; }
    catch (error) { raw.exec('ROLLBACK'); throw error; }
  } };
  const principal = { accountUserId: 'paywall-learner', actor: 'learner@example.test', organizationId: 'org_tngo' };
  const apiError = (error, message, status = 400) => Response.json({ error, message }, { status });
  class InputError extends Error { constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; } }
  const accessPredicate = await load('lib/server/academy-access.ts');
  const shared = { getD1: () => db, ...accessPredicate, apiError, AcademyLearnerInputError: InputError,
    academyLearnerId: value => value.trim() || null,
    academyLearnerCourseNotFound: () => apiError('NOT_FOUND', 'Not found', 404),
    academyLearnerError: e => apiError(e.code || 'ERROR', e.message, e.status || 500),
    requireAcademyLearner: async (request, options = {}) => {
      if (options.sameOrigin && request.headers.get('origin') !== 'https://tngotv.com') return { response: apiError('ORIGIN', 'Origin denied', 403) };
      return request.headers.get('x-fixture-user') === 'learner' ? { principal, response: null } : { response: apiError('AUTH', 'Sign in', 401) };
    },
    sha256Hex: async value => createHash('sha256').update(value).digest('hex'),
  };
  const stripe = await load('lib/server/stripe-academy.ts', { env: { STRIPE_TEST_CHECKOUT_ENABLED: 'true', STRIPE_TEST_SECRET_KEY: 'sk_test_fixture', STRIPE_TEST_WEBHOOK_SECRET: 'whsec_fixture' }, applyStripeAdaptivePricing: (body) => { body.set('adaptive_pricing[enabled]', 'false'); return body; } });
  const access = await load('lib/server/academy-course-access.ts', shared);
  Object.assign(shared, access);
  const domain = await load('lib/domain/academy.ts');
  let session; let sessionCreates = 0;
  const providerObjects = new Map();
  const checkout = await load('app/api/academy/courses/[courseId]/checkout/route.ts', { ...shared, ...odooD1Stubs, ...stripe, validAcademyIdempotencyKey: domain.validAcademyIdempotencyKey,
    createStripeTestCheckoutSession: async input => {
      sessionCreates++;
      session = { id: `cs_test_flow${sessionCreates}12345678`, object: 'checkout.session', livemode: false, mode: 'payment', status: 'open', payment_status: 'unpaid', payment_intent: null,
        url: `https://checkout.stripe.com/c/pay/flow${sessionCreates}`, client_reference_id: input.orderId, amount_total: input.priceMinor, currency: 'usd',
        metadata: { academy_order_id: input.orderId, academy_course_id: input.courseId, academy_account_user_id: input.accountUserId } };
      providerObjects.set(`/v1/checkout/sessions/${session.id}`, session); return session;
    } });
  const webhook = await load('app/api/webhooks/stripe-academy/route.ts', { ...shared, ...stripe, processCreatorSubscriptionWebhook: async () => null, retrieveStripeTestObject: async path => {
    assert.ok(providerObjects.has(path), `Unexpected provider request ${path}`); return providerObjects.get(path);
  } });
  let ownerAllowed = true;
  const toggleRoute = await load('app/api/academy-studio/courses/[courseId]/paywall/route.ts', { ...shared, AcademyStudioInputError: InputError, academyStudioError: shared.academyLearnerError, readAcademyStudioJson: request => request.json(), requestId: () => 'paywall-owner-request', requireAcademyOwner: async (_request, options) => { assert.equal(options.sameOrigin, true); return ownerAllowed ? { actor: 'owner@tngo.test', response: null } : { response: apiError('FORBIDDEN', 'Owner required', 403) }; } });
  const enrollRoute = await load('app/api/academy/courses/[courseId]/enroll/route.ts', { ...shared, ...odooD1Stubs, requestId: () => 'paywall-enroll-request' });
  const learner = await load('app/api/academy/learner/courses/[courseId]/route.ts', shared);
  const progress = await load('app/api/academy/learner/courses/[courseId]/progress/route.ts', { ...shared, readAcademyLearnerJson: request => request.json(), requestId: () => 'paywall-progress-request' });
  const playback = await load('app/api/academy/learner/courses/[courseId]/lessons/[lessonId]/playback/route.ts', { ...shared, getLearnerCourse: learner.GET, academyPlaybackResponse: () => { throw new Error('Article lessons must not request a media token'); } });
  const status = await load('app/api/academy/checkout/[orderId]/route.ts', shared);
  const publicData = await load('lib/server/academy-public.ts', { ...shared, ...odooD1Stubs, ...stripe });
  const context = { params: Promise.resolve({ courseId: 'stripe_paid_course' }) };
  const request = (path, method = 'GET', extra = {}) => new Request(`https://tngotv.com${path}`, { method, headers: { origin: 'https://tngotv.com', 'x-fixture-user': 'learner', ...extra } });
  const start = key => checkout.POST(request('/checkout', 'POST', { 'idempotency-key': key }), context);
  const toggle = (enabled, version) => toggleRoute.PATCH(new Request('https://tngotv.com/paywall', { method: 'PATCH', body: JSON.stringify({ enabled, expectedVersion: version }), headers: { 'content-type': 'application/json' } }), context);
  const enroll = () => enrollRoute.POST(request('/enroll', 'POST'), context);
  const view = () => learner.GET(request('/learn'), context);
  const saveProgress = (input = {}) => progress.POST(new Request('https://tngotv.com/progress', { method: 'POST', headers: { origin: 'https://tngotv.com', 'x-fixture-user': 'learner', 'content-type': 'application/json' }, body: JSON.stringify({ lessonId: 'stripe_lesson', eventId: 'paywall-progress-event', progressPercent: 100, expectedVersion: 0, ...input }) }), context);
  const play = () => playback.GET(request('/playback'), { params: Promise.resolve({ courseId: 'stripe_paid_course', lessonId: 'stripe_lesson' }) });
  const check = orderId => status.GET(request('/status'), { params: Promise.resolve({ orderId }) });
  const hasAccess = () => access.getAcademyCourseAccess('stripe_paid_course', principal.accountUserId, principal.actor);
  const eventTimes = new Map();
  const notify = async (id, type, object, signatureValid = true) => {
    const timestamp = Math.floor(Date.now() / 1000);
    if (!eventTimes.has(id)) eventTimes.set(id, timestamp);
    const body = JSON.stringify({ id, object: 'event', type, livemode: false, created: eventTimes.get(id), data: { object } });
    const signature = createHmac('sha256', 'whsec_fixture').update(`${timestamp}.${body}`).digest('hex');
    return webhook.POST(new Request('https://tngotv.com/api/webhooks/stripe-academy', { method: 'POST', body, headers: { 'stripe-signature': `t=${timestamp},v1=${signatureValid ? signature : '0'.repeat(64)}` } }));
  };
  const pay = async () => {
    Object.assign(session, { status: 'complete', payment_status: 'paid', payment_intent: `pi_flow${sessionCreates}12345678` });
    return notify(`evt_paid${sessionCreates}12345678`, 'checkout.session.completed', session);
  };
  return { raw, start, toggle, enroll, setOwnerAllowed: value => { ownerAllowed = value; }, view, saveProgress, play, check, hasAccess, notify, pay, publicData, providerObjects, principal, get session() { return session; }, get sessionCreates() { return sessionCreates; } };
}

test('locked class → checkout → signed payment → lesson/library access → full refund → locked again', async () => {
  const f = await fixture();
  try {
    assert.equal(await f.hasAccess(), null);
    assert.equal((await f.view()).status, 404);
    assert.equal((await f.saveProgress()).status, 404);
    assert.equal((await f.play()).status, 404);
    const response = await f.start('paywall-flow-first');
    assert.equal(response.status, 201, await response.clone().text());
    const order = (await response.json()).order;
    assert.equal((await f.start('paywall-flow-first')).status, 200);
    assert.equal(f.sessionCreates, 1, 'retry does not create another provider session');
    assert.equal((await (await f.check(order.id)).json()).hasAccess, false, 'return-page visit cannot unlock');
    assert.equal((await f.notify('evt_forged12345678', 'checkout.session.completed', f.session, false)).status, 401);
    assert.equal(await f.hasAccess(), null);
    const paid = await f.pay(); assert.equal(paid.status, 200, await paid.clone().text());
    assert.ok(await f.hasAccess());
    assert.equal((await (await f.check(order.id)).json()).hasAccess, true);
    const lesson = await f.view(); assert.equal(lesson.status, 200, await lesson.clone().text());
    assert.equal((await lesson.json()).course.modules[0].lessons[0].articleBody, 'Reviewed paid lesson');
    const progress = await f.saveProgress(); assert.equal(progress.status, 200, await progress.clone().text());
    assert.equal((await (await f.view()).json()).enrollment.progressPercent, 100, 'saved progress survives reload');
    assert.equal((await f.play()).status, 404, 'article cannot mint a video token');
    assert.equal((await f.publicData.getLearnerAcademyLibrary(f.principal.accountUserId, f.principal.actor)).length, 1);
    assert.equal((await f.publicData.getLearnerAcademyLibrary('another-account', f.principal.actor)).length, 0);
    assert.equal((await f.start('paywall-flow-duplicate')).status, 409);
    assert.equal((await f.pay()).status, 200, 'duplicate payment delivery is safe');
    assert.equal(f.raw.prepare('SELECT count(*) AS n FROM academy_entitlements').get().n, 1);
    const refund = { id: 're_flow12345678', object: 'refund', livemode: false, amount: 2500, currency: 'usd', status: 'succeeded', payment_intent: f.session.payment_intent };
    f.providerObjects.set(`/v1/refunds/${refund.id}`, refund);
    const refunded = await f.notify('evt_refund12345678', 'refund.created', refund);
    assert.equal(refunded.status, 200, await refunded.clone().text());
    assert.equal(await f.hasAccess(), null);
    assert.equal((await f.view()).status, 404);
    assert.equal((await f.saveProgress()).status, 404);
    assert.equal((await f.play()).status, 404);
    assert.equal((await (await f.check(order.id)).json()).hasAccess, false);
    assert.equal((await f.publicData.getLearnerAcademyLibrary(f.principal.accountUserId, f.principal.actor)).length, 0);
    assert.equal((await f.start('paywall-repurchase')).status, 201);
    const repaid = await f.pay(); assert.equal(repaid.status, 200, await repaid.clone().text());
    assert.ok(await f.hasAccess());
    assert.equal((await (await f.view()).json()).enrollment.progressPercent, 100, 'repurchase preserves learning history');
  } finally { f.raw.close(); }
});

test('a disputed purchase and a withdrawn class cannot advertise unlocked access', async () => {
  const f = await fixture();
  try {
    const order = (await (await f.start('paywall-dispute-first')).json()).order;
    assert.equal((await f.pay()).status, 200);
    f.raw.exec("UPDATE programmes SET status='archived', version=version+1 WHERE id='stripe_paid_course'");
    assert.equal(await f.hasAccess(), null);
    assert.equal((await (await f.check(order.id)).json()).hasAccess, false);
    f.raw.exec("UPDATE programmes SET status='published', version=version+1 WHERE id='stripe_paid_course'");
    const dispute = { id: 'dp_flow12345678', object: 'dispute', livemode: false, amount: 2500, currency: 'usd', status: 'needs_response', payment_intent: f.session.payment_intent, charge: 'ch_flow12345678' };
    f.providerObjects.set(`/v1/disputes/${dispute.id}`, dispute);
    const response = await f.notify('evt_dispute12345678', 'charge.dispute.created', dispute);
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(await f.hasAccess(), null);
    assert.equal((await f.view()).status, 404);
  } finally { f.raw.close(); }
});


test('owner toggles a published paywall: free enrollment, relock, purchase upgrade, preserved progress', async () => {
  const f = await fixture();
  try {
    assert.throws(() => f.raw.exec("UPDATE academy_courses SET paywall_enabled=0,updated_by='learner@example.test',version=version+1 WHERE programme_id='stripe_paid_course'"), /active owner/);
    f.setOwnerAllowed(false);
    assert.equal((await f.toggle(false, 4)).status, 403);
    f.setOwnerAllowed(true);
    assert.equal((await f.toggle(false, 3)).status, 409);
    assert.equal((await f.toggle('false', 4)).status, 400);
    const off = await f.toggle(false, 4); assert.equal(off.status, 200, await off.clone().text());
    assert.deepEqual({ ...f.raw.prepare("SELECT paywall_enabled, price_minor, access_model, status FROM academy_courses WHERE programme_id='stripe_paid_course'").get() }, { paywall_enabled: 0, price_minor: 2500, access_model: 'paid', status: 'published' });
    assert.equal((await f.toggle(false, 4)).status, 409);
    const course = await f.publicData.getPublishedAcademyCourse('stripe-paid-course');
    assert.equal(course.accessModel, 'free'); assert.equal(course.priceMinor, 0); assert.equal(course.testCheckoutAvailable, false);
    assert.equal((await f.start('paywall-disabled-checkout')).status, 404);
    const joined = await f.enroll(); assert.equal(joined.status, 201, await joined.clone().text());
    assert.ok(await f.hasAccess());
    assert.equal((await f.view()).status, 200);
    const saved = await f.saveProgress(); assert.equal(saved.status, 200, await saved.clone().text());
    assert.equal((await f.toggle(true, 5)).status, 200);
    assert.equal(await f.hasAccess(), null);
    assert.equal((await f.view()).status, 404);
    assert.equal((await f.saveProgress()).status, 404);
    assert.equal((await f.enroll()).status, 409);
    assert.equal((await f.start('paywall-free-to-purchase')).status, 201);
    const paid = await f.pay(); assert.equal(paid.status, 200, await paid.clone().text());
    assert.ok(await f.hasAccess());
    assert.equal((await (await f.view()).json()).enrollment.progressPercent, 100);
    assert.equal((await f.toggle(false, 6)).status, 200);
    assert.ok(await f.hasAccess());
    assert.equal((await f.toggle(true, 7)).status, 200);
    assert.ok(await f.hasAccess(), 'purchasers keep access when the paywall comes back on');
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='academy.paywall.changed'").get().n, 4);
  } finally { f.raw.close(); }
});


test('CP3 delayed payment stays locked; failed and expired sessions permit a fresh checkout', async () => {
  for (const terminal of ['failed', 'expired', 'paid']) {
    const f = await fixture();
    try {
      const order = (await (await f.start(`cp3-delayed-${terminal}`)).json()).order;
      assert.equal((await (await f.check(order.id)).json()).hasAccess, false, 'cancel/return-page polling grants nothing');
      Object.assign(f.session, { status: 'complete', payment_status: 'unpaid', payment_intent: 'pi_delayed12345678' });
      assert.equal((await f.notify('evt_pending12345678', 'checkout.session.completed', f.session)).status, 200);
      assert.equal(f.raw.prepare('SELECT status FROM academy_checkout_orders WHERE id=?').get(order.id).status, 'processing');
      assert.equal(await f.hasAccess(), null);
      if (terminal === 'paid') {
        f.session.payment_status = 'paid';
        assert.equal((await f.notify('evt_delayedpaid12345678', 'checkout.session.async_payment_succeeded', f.session)).status, 200);
        assert.ok(await f.hasAccess());
      } else {
        if (terminal === 'expired') f.session.status = 'expired';
        const event = terminal === 'failed' ? 'checkout.session.async_payment_failed' : 'checkout.session.expired';
        assert.equal((await f.notify('evt_terminal12345678', event, f.session)).status, 200);
        assert.equal(f.raw.prepare('SELECT status FROM academy_checkout_orders WHERE id=?').get(order.id).status, terminal);
        assert.equal(await f.hasAccess(), null);
        assert.equal((await f.start(`cp3-retry-${terminal}`)).status, 201);
      }
    } finally { f.raw.close(); }
  }
});

test('CP3 signed payment with the wrong amount cannot unlock; progress retries never lose or decrease progress', async () => {
  const f = await fixture();
  try {
    await f.start('cp3-amount-check');
    f.session.amount_total = 1;
    assert.equal((await f.pay()).status, 200);
    assert.equal(await f.hasAccess(), null);
    assert.equal(f.raw.prepare('SELECT count(*) AS n FROM academy_entitlements').get().n, 0);
    f.session.amount_total = 2500;
    assert.equal((await f.notify('evt_correctamount12345678', 'checkout.session.completed', f.session)).status, 200);
    assert.ok(await f.hasAccess());
    const first = { eventId: 'cp3-progress-partial-1234', progressPercent: 40, expectedVersion: 0 };
    assert.equal((await f.saveProgress(first)).status, 200);
    assert.equal((await (await f.saveProgress(first)).json()).replayed, true);
    assert.equal((await (await f.view()).json()).enrollment.progressPercent, 40);
    assert.equal((await f.saveProgress({ ...first, progressPercent: 50 })).status, 409, 'event identity binds its payload');
    assert.equal((await f.saveProgress({ eventId: 'cp3-stale-progress-1234', progressPercent: 60, expectedVersion: 0 })).status, 409);
    assert.equal((await f.saveProgress({ eventId: 'cp3-backward-progress-1234', progressPercent: 30, expectedVersion: 1 })).status, 409);
    assert.equal((await f.saveProgress({ eventId: 'cp3-invalid-progress-1234', progressPercent: 101, expectedVersion: 1 })).status, 400);
    const done = { eventId: 'cp3-complete-progress-1234', progressPercent: 100, expectedVersion: 1 };
    assert.equal((await f.saveProgress(done)).status, 200);
    assert.equal((await (await f.saveProgress(done)).json()).replayed, true);
    const view = await (await f.view()).json();
    assert.equal(view.enrollment.progressPercent, 100);
    assert.equal(view.enrollment.status, 'completed');
  } finally { f.raw.close(); }
});
