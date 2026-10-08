import assert from 'node:assert/strict';
import test from 'node:test';
import { createNativeOrderFixture, load } from './support/odoo-native-order-fixture.mjs';

function readOnlyDb(f, transform = row => row) {
  let reads = 0;
  return {
    get reads() { return reads; },
    prepare(sql) {
      assert.match(sql.trim(), /^SELECT\b/);
      assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|REPLACE|academy_courses|programmes|academy_course_commerce)\b/i);
      reads++;
      return { bind: (...args) => ({ first: async () => transform(f.raw.prepare(sql).get(...args) ?? null) }) };
    },
  };
}

async function stagePaid(f, suffix) {
  const row = await f.createOrder();
  const now = new Date().toISOString();
  const eventId = `evt_staged${suffix}`;
  f.raw.prepare(`INSERT INTO academy_payment_events
    (event_id, organization_id, checkout_order_id, event_type, object_id, payload_sha256, received_at)
    VALUES (?, 'org_tngo', ?, 'checkout.session.completed', ?, ?, ?)`)
    .run(eventId, row.id, row.stripe_checkout_session_id, 'a'.repeat(64), now);
  f.raw.prepare(`UPDATE academy_checkout_orders SET status = 'paid', paid_at = ?,
    stripe_payment_intent_id = ?, updated_at = ?, version = version + 1 WHERE id = ?`)
    .run(now, `pi_staged${suffix}`, now, row.id);
  return { row, now, eventId };
}

test('actual native paid webhook produces deterministic minimal SELECT-only source without changing learner access', async t => {
  const f = await createNativeOrderFixture(t);
  const row = await f.createOrder();
  await f.pay(row.id);
  const db = readOnlyDb(f);
  const source = f.sourceModule.createCommittedAcademyOrderSource({ db });
  const before = f.snapshotNative();
  const changes = f.raw.prepare('SELECT total_changes() AS n').get().n;
  const { academyEnrollmentAccessPredicate } = await load('lib/server/academy-access.ts');
  const access = () => f.raw.prepare(`SELECT enrollment.id FROM academy_enrollments enrollment
    JOIN academy_courses course ON course.programme_id = enrollment.course_id
    WHERE ${academyEnrollmentAccessPredicate}`).all();
  const accessBefore = access();
  assert.equal(accessBefore.length, 1);
  const native = f.order(row.id);
  const result = await source.get(row.id);
  assert.deepEqual(result, {
    schemaVersion: 1, organizationId: 'org_tngo', companyId: 1, websiteId: 1,
    orderId: row.id, courseId: row.course_id, accountUserId: row.account_user_id,
    sourceVersion: native.version, createRequestSha256: row.create_request_sha256,
    amountMinor: row.price_minor, currency: 'USD', provider: 'stripe', mode: 'test',
    nativePaymentStatus: 'paid', paidAt: native.paid_at, refundedAt: null, disputedAt: null,
    createdAt: new Date(row.created_at.replace(' ', 'T') + 'Z').toISOString(), updatedAt: native.updated_at,
    sourceSha256: await f.sourceModule.nativeAcademyOrderSourceSha256(result),
  });
  assert.deepEqual(await source.get(row.id), result);
  assert.equal(db.reads, 2);
  assert.doesNotMatch(JSON.stringify(result), /learner.*@|checkout\.stripe|cs_test_|pi_fixture|ch_fixture/);
  assert.deepEqual(f.snapshotNative(), before);
  assert.deepEqual(access(), accessBefore);
  assert.equal(f.raw.prepare('SELECT total_changes() AS n').get().n, changes);
  const reversed = Object.fromEntries(Object.entries(result).reverse());
  assert.equal(await f.sourceModule.nativeAcademyOrderSourceSha256({ ...reversed, sourceSha256: 'ignored', other: 'ignored' }), result.sourceSha256);
  assert.notEqual(await f.sourceModule.nativeAcademyOrderSourceSha256({ ...result, amountMinor: 2501 }), result.sourceSha256);
});

test('pending, expired and failed orders are deliberately unavailable', async t => {
  const f = await createNativeOrderFixture(t);
  assert.equal(await f.source.get('missing'), null);
  for (const status of ['creating', 'open', 'processing', 'expired', 'failed']) {
    const row = await f.createOrder({ status: status === 'creating' ? 'creating' : 'open' });
    if (!['creating', 'open'].includes(status)) f.raw.prepare('UPDATE academy_checkout_orders SET status = ?, version = version + 1 WHERE id = ?').run(status, row.id);
    assert.equal(await f.source.get(row.id), null, status);
  }
});

test('refund and dispute keep exact native financial status/timestamps and never restore access', async t => {
  const f = await createNativeOrderFixture(t);
  for (const lifecycle of ['refund', 'dispute']) {
    const row = await f.createOrder();
    await f.pay(row.id);
    const paid = await f.source.get(row.id);
    await f[lifecycle](row.id);
    const before = f.snapshotNative();
    const result = await f.source.get(row.id);
    const native = f.order(row.id);
    assert.equal(result.nativePaymentStatus, lifecycle === 'refund' ? 'refunded' : 'disputed');
    assert.equal(result.sourceVersion, paid.sourceVersion + 1);
    assert.equal(result.paidAt, paid.paidAt);
    assert.equal(result.refundedAt, native.refunded_at);
    assert.equal(result.disputedAt, native.disputed_at);
    assert.equal(result.amountMinor, paid.amountMinor);
    assert.equal(result.createRequestSha256, paid.createRequestSha256);
    assert.notEqual(result.sourceSha256, paid.sourceSha256);
    assert.equal(f.raw.prepare('SELECT status FROM academy_entitlements WHERE account_user_id = ?').get(row.account_user_id).status, 'revoked');
    assert.deepEqual(f.snapshotNative(), before);
  }
});

test('received, ignored, wrong outcome and wrong lifecycle timestamp are not committed paid proof', async t => {
  const f = await createNativeOrderFixture(t);
  let n = 0;
  for (const state of ['received', 'ignored', 'wrong_outcome', 'wrong_time', 'applied']) {
    const { row, now, eventId } = await stagePaid(f, ++n);
    assert.equal(await f.source.get(row.id), null);
    if (state !== 'received') {
      const processed = state === 'wrong_time' ? new Date(Date.parse(now) + 1000).toISOString() : now;
      f.raw.prepare(`UPDATE academy_payment_events SET status = ?, outcome_code = ?,
        processed_at = ?, version = version + 1 WHERE event_id = ?`)
        .run(state === 'ignored' ? 'ignored' : 'applied', state === 'wrong_outcome' ? 'order_already_paid' : 'paid_entitlement_granted', processed, eventId);
    }
    const snapshot = f.snapshotNative();
    const result = await f.source.get(row.id);
    assert.equal(result?.orderId ?? null, state === 'applied' ? row.id : null, state);
    assert.deepEqual(f.snapshotNative(), snapshot);
  }
});

test('another paid order or an unrelated applied event cannot satisfy missing proof', async t => {
  const f = await createNativeOrderFixture(t);
  const first = await f.createOrder();
  await f.pay(first.id);
  const { row, now } = await stagePaid(f, 'unrelated');
  f.raw.prepare(`INSERT INTO academy_payment_events
    (event_id, organization_id, checkout_order_id, event_type, object_id, payload_sha256, received_at)
    VALUES ('evt_unrelated', 'org_tngo', ?, 'checkout.session.completed', 'cs_test_other', ?, ?)`)
    .run(row.id, 'b'.repeat(64), now);
  f.raw.prepare(`UPDATE academy_payment_events SET status = 'applied', outcome_code = 'paid_entitlement_granted',
    processed_at = ?, version = version + 1 WHERE event_id = 'evt_unrelated'`).run(now);
  assert.equal(await f.source.get(row.id), null);
  assert.equal((await f.source.get(first.id)).nativePaymentStatus, 'paid');
});

test('refund and dispute status alone cannot replace their committed applied lifecycle proof', async t => {
  const f = await createNativeOrderFixture(t);
  for (const status of ['refunded', 'disputed']) {
    const row = await f.createOrder();
    await f.pay(row.id);
    const now = new Date().toISOString();
    const eventId = `evt_uncommitted${status}`;
    const field = status === 'refunded' ? 'refunded_at' : 'disputed_at';
    const type = status === 'refunded' ? 'refund.created' : 'charge.dispute.created';
    const objectId = status === 'refunded' ? 're_uncommitted' : 'dp_uncommitted';
    const outcome = status === 'refunded' ? 'full_refund_revoked' : 'dispute_created';
    f.raw.prepare(`INSERT INTO academy_payment_events
      (event_id, organization_id, checkout_order_id, event_type, object_id, payload_sha256, received_at)
      VALUES (?, 'org_tngo', ?, ?, ?, ?, ?)`)
      .run(eventId, row.id, type, objectId, 'c'.repeat(64), now);
    f.raw.prepare(`UPDATE academy_checkout_orders SET status = ?, ${field} = ?,
      updated_at = ?, version = version + 1 WHERE id = ?`).run(status, now, now, row.id);
    const snapshot = f.snapshotNative();
    assert.equal(await f.source.get(row.id), null, `${status} with only received proof`);
    assert.deepEqual(f.snapshotNative(), snapshot);
    f.raw.prepare(`UPDATE academy_payment_events SET status = 'applied', outcome_code = ?,
      processed_at = ?, version = version + 1 WHERE event_id = ?`).run(outcome, now, eventId);
    assert.equal((await f.source.get(row.id)).nativePaymentStatus, status);
  }
});

test('source preserves original financial receipt after current course title and commerce version changes', async t => {
  const f = await createNativeOrderFixture(t);
  const row = await f.createOrder();
  await f.pay(row.id);
  const source = f.sourceModule.createCommittedAcademyOrderSource({ db: readOnlyDb(f) });
  const original = await source.get(row.id);
  f.raw.prepare(`UPDATE programmes SET title = 'Renamed after purchase', version = version + 1 WHERE id = ?`).run(row.course_id);
  f.raw.prepare(`UPDATE academy_course_commerce SET status = 'suspended', suspended_by = 'owner@tngo.test',
    suspended_at = CURRENT_TIMESTAMP, version = version + 1 WHERE course_id = ?`).run(row.course_id);
  // Existing native policy also prevents repricing a course/commerce row after an order.
  assert.throws(() => f.raw.prepare('UPDATE academy_courses SET price_minor = 9000, version = version + 1 WHERE programme_id = ?').run(row.course_id));
  assert.throws(() => f.raw.prepare('UPDATE academy_course_commerce SET price_minor = 9000, version = version + 1 WHERE course_id = ?').run(row.course_id));
  assert.deepEqual(await source.get(row.id), original);
  assert.equal(original.createRequestSha256, row.create_request_sha256);
});

test('defensive validation rejects malformed, wrong tenant, live, non-USD and inconsistent lifecycle read rows', async t => {
  const f = await createNativeOrderFixture(t);
  const row = await f.createOrder();
  await f.pay(row.id);
  const cases = [
    { organizationId: 'org_other' }, { orderId: 'another' }, { mode: 'live' }, { currency: 'EUR' }, { provider: 'other' },
    { amountMinor: 2.5 }, { amountMinor: '2500' }, { amountMinor: 0 }, { amountMinor: Number.MAX_SAFE_INTEGER + 1 },
    { sourceVersion: 1 }, { sourceVersion: 3.5 }, { sourceVersion: '3' },
    { createRequestSha256: 'x'.repeat(64) }, { accountUserId: '' }, { courseId: 'bad\nidentity' },
    { sessionId: 'cs_live_anything' }, { paymentIntentId: null }, { paidProof: 0 },
    { createdAt: 'not a date' }, { createdAt: '2026-02-30 01:00:00' }, { updatedAt: '2020-01-01T00:00:00.000Z' },
    { paidAt: null }, { nativePaymentStatus: 'paid', refundedAt: new Date().toISOString() },
    { nativePaymentStatus: 'refunded', refundedAt: null }, { nativePaymentStatus: 'disputed', disputedAt: null },
    { refundedAt: undefined }, { disputedAt: false }, { nativePaymentStatus: 'other' },
  ];
  for (const mutation of cases) {
    const source = f.sourceModule.createCommittedAcademyOrderSource({ db: readOnlyDb(f, value => ({ ...value, ...mutation })) });
    assert.equal(await source.get(row.id), null, JSON.stringify(mutation));
  }
});

test('factory and getter reject invalid authority/configuration, and sanitize database failures', async t => {
  const f = await createNativeOrderFixture(t);
  assert.throws(() => f.sourceModule.createCommittedAcademyOrderSource({ db: f.db, companyId: 2 }), /CONFIGURATION_ERROR/);
  const db = readOnlyDb(f);
  const source = f.sourceModule.createCommittedAcademyOrderSource({ db });
  for (const id of [null, {}, [], '', ' padded ', 'a\n', 'a'.repeat(201)]) await assert.rejects(source.get(id), /INVALID_ARGUMENT/);
  assert.equal(db.reads, 0);
  const broken = f.sourceModule.createCommittedAcademyOrderSource({ db: { prepare() { throw Error('private@fixture.test provider token'); } } });
  await assert.rejects(broken.get('some-order'), error => error.message === 'SOURCE_FAILED');
  globalThis.window = {};
  try {
    assert.throws(() => f.sourceModule.createCommittedAcademyOrderSource({ db: f.db }), /SERVER_ONLY/);
    await assert.rejects(source.get('some-order'), /SERVER_ONLY/);
    assert.equal(db.reads, 0);
  }
  finally { delete globalThis.window; }
});
