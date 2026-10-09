import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import test from 'node:test';
import { createTngoEnquiryFixture, loadTngoTestModule as load, testCrypto, testRequest } from './helpers/tngo-enquiry-fixture.mjs';

const secret = 'c'.repeat(64);
async function fixture(t) {
  const f = await createTngoEnquiryFixture(t);
  // D1 serializes batches atomically. Queue the SQLite test batches likewise,
  // while leaving request reads concurrent to exercise receipt/CAS races.
  const batch = f.db.batch.bind(f.db);
  let tail = Promise.resolve();
  f.db.batch = statements => { const result = tail.then(() => batch(statements)); tail = result.catch(() => {}); return result; };
  let user = { accountUserId: 'clerk:user_newsletter1', email: 'person@example.test', provider: 'clerk', displayName: 'Test', fullName: null };
  const domain = await load('lib/domain/newsletter-preferences.ts');
  const service = await load('lib/server/newsletter-preferences.ts', { getD1: () => f.db, ...domain, ...testCrypto });
  const body = await load('lib/server/odoo-bridge-body.ts');
  const publicRoute = await load('app/api/v1/newsletter-preferences/route.ts', { ...service, ...body, ...testRequest, getCustomerContext: () => ({ user }) });
  const delivery = await load('lib/server/odoo-newsletter-delivery.ts', testCrypto);
  const auth = await load('lib/server/odoo-bridge-auth.ts', { timingSafeEqual });
  const env = { TNGO_ODOO_CRM_TOKEN: secret };
  let dbReads = 0;
  const internalRoute = await load('app/api/internal/odoo/newsletter-preferences/route.ts', {
    env, ...auth, ...body, ...delivery, apiError: testRequest.apiError,
    getD1: () => { dbReads++; return f.db; },
  });
  const requestVersions = new Map();
  const preference = async (value, key = 'newsletter-request-0001', options = {}) => {
    const current = await publicRoute.GET();
    const currentValue = current.ok ? await current.json() : {};
    const preferenceScope = currentValue.preferenceScope;
    // Simulate the client's immutable request version across transport retries.
    const requestIdentity = `${user?.accountUserId}|${key}`;
    if (!requestVersions.has(requestIdentity)) requestVersions.set(requestIdentity, currentValue.version);
    const expectedVersion = requestVersions.get(requestIdentity);
    return publicRoute.POST(new Request('https://tngotv.com/api/v1/newsletter-preferences', {
    method: 'POST', headers: { origin: 'https://tngotv.com', 'content-type': 'application/json', 'idempotency-key': key, ...options.headers }, body: options.body ?? JSON.stringify({ preferenceScope, expectedVersion, ...value }),
  }));
  };
  const bridge = value => internalRoute.POST(new Request('https://tngotv.com/api/internal/odoo/newsletter-preferences', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` }, body: JSON.stringify(value),
  }));
  return { ...f, env, service, delivery, preference, publicRoute, bridge, dbReads: () => dbReads, setUser: value => { user = value; } };
}

test('verified account consent is company scoped, stable, private and retry safe', async t => {
  const f = await fixture(t);
  const input = { subscribed: true, consentConfirmed: true };
  const first = await f.preference(input); assert.equal(first.status, 201);
  const created = await first.json();
  assert.match(created.externalId, /^tngo_newsletter_[a-f0-9]{32}$/);
  assert.equal(created.status, 'subscribed'); assert.equal(created.version, 1);
  const replay = await f.preference(input); assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), { ...created, replayed: true });
  const row = f.raw.prepare('SELECT * FROM newsletter_preferences').get();
  assert.equal(row.organization_id, 'org_tngo'); assert.equal(row.email, 'person@example.test');
  assert.equal(row.consent_text_version, 'tngo-newsletter-2026-10-07');
  assert.equal(f.raw.prepare('SELECT count(*) n FROM outbox_events WHERE topic=?').get('tngo.newsletter.preference.export').n, 1);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='newsletter.preference.recorded'").get().n, 1);
});

test('subscription requires explicit consent and malformed requests persist nothing', async t => {
  const f = await fixture(t);
  for (const value of [
    { subscribed: true, consentConfirmed: false },
    { email: 'not-an-email', subscribed: true, consentConfirmed: true },
    { subscribed: 'yes', consentConfirmed: true },
    { subscribed: true, consentConfirmed: true, companyId: 3 },
  ]) assert.equal((await f.preference(value)).status, 400);
  assert.equal(f.raw.prepare('SELECT count(*) n FROM newsletter_preferences').get().n, 0);
});

test('latest preference is exported to Odoo and reconciled idempotently', async t => {
  const f = await fixture(t);
  await f.preference({ subscribed: true, consentConfirmed: true });
  const next = await f.bridge({ operation: 'next' }); assert.equal(next.status, 200);
  const event = (await next.json()).events[0]; assert.equal(event.version, 1);
  const read = await f.bridge({ operation: 'read', eventId: event.id, expectedVersion: 1 }); assert.equal(read.status, 200);
  const envelope = await read.json();
  assert.deepEqual(envelope.preference, {
    id: event.preferenceId, externalId: envelope.preference.externalId, email: 'person@example.test', status: 'subscribed', version: 1,
    source: 'tngo-web', consentTextVersion: 'tngo-newsletter-2026-10-07', updatedAt: envelope.preference.updatedAt,
  });
  const ack = { operation: 'ack', eventId: event.id, expectedVersion: 1, sourceSha256: envelope.sourceSha256, contactId: 41, mailingContactId: 73 };
  assert.deepEqual(await (await f.bridge(ack)).json(), { acknowledged: true, replayed: false });
  assert.deepEqual(await (await f.bridge(ack)).json(), { acknowledged: true, replayed: true });
  assert.deepEqual(await (await f.bridge({ operation: 'next' })).json(), { events: [] });
  const receipt = f.raw.prepare("SELECT payload_json FROM audit_events WHERE action='odoo.newsletter.reconciled'").get();
  assert.deepEqual(JSON.parse(receipt.payload_json), { eventId: event.id, preferenceVersion: 1, sourceSha256: envelope.sourceSha256, contactId: 41, mailingContactId: 73 });
  assert.doesNotMatch(receipt.payload_json, /person@example/i);
});

test('unsubscribe supersedes an unprocessed signup without exporting stale consent', async t => {
  const f = await fixture(t);
  const subscribed = await (await f.preference({ subscribed: true, consentConfirmed: true })).json();
  const unsubscribed = await (await f.preference({ subscribed: false, consentConfirmed: false }, 'newsletter-request-0002')).json();
  assert.equal(unsubscribed.externalId, subscribed.externalId); assert.equal(unsubscribed.version, 2); assert.equal(unsubscribed.status, 'unsubscribed');
  const events = (await (await f.bridge({ operation: 'next' })).json()).events;
  assert.equal(events.length, 1); assert.equal(events[0].version, 2);
  const stale = f.raw.prepare("SELECT id FROM outbox_events WHERE json_extract(payload_json,'$.version')=1").get();
  assert.equal((await f.bridge({ operation: 'read', eventId: stale.id, expectedVersion: 1 })).status, 409);
});

test('bridge authorization and configuration prevent database access', async t => {
  const f = await fixture(t);
  const unauthorized = new Request('https://tngotv.com/api/internal/odoo/newsletter-preferences', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer wrong' }, body: JSON.stringify({ operation: 'next' }) });
  const auth = await load('lib/server/odoo-bridge-auth.ts', { timingSafeEqual });
  const body = await load('lib/server/odoo-bridge-body.ts');
  const route = await load('app/api/internal/odoo/newsletter-preferences/route.ts', { env: f.env, ...auth, ...body, ...f.delivery, apiError: testRequest.apiError, getD1: () => { throw new Error('must not read'); } });
  assert.equal((await route.POST(unauthorized)).status, 401);
  delete f.env.TNGO_ODOO_CRM_TOKEN;
  assert.equal((await f.bridge({ operation: 'next' })).status, 503);
  assert.equal(f.dbReads(), 0);
});

const scopeOf = async f => (await (await f.publicRoute.GET()).json()).preferenceScope;
const subscribe = { subscribed: true, consentConfirmed: true };
const unsubscribe = { subscribed: false, consentConfirmed: false };
const verifiedUser = (id = 'newsletter1', email = 'person@example.test') => ({ accountUserId: `clerk:user_${id}`, email, provider: 'clerk', displayName: 'Test', fullName: null });
const totals = f => Object.fromEntries(['newsletter_preferences', 'newsletter_preference_receipts', 'audit_events', 'outbox_events']
  .map(table => [table, f.raw.prepare(`SELECT count(*) n FROM ${table}`).get().n]));

test('subscribe A, unsubscribe B, and replay A returns the original receipt without changing current consent', async t => {
  const f = await fixture(t);
  const first = await (await f.preference(subscribe, 'newsletter-key-A-0001')).json();
  await f.preference(unsubscribe, 'newsletter-key-B-0001');
  const before = { counts: totals(f), preference: f.raw.prepare('SELECT * FROM newsletter_preferences').get() };
  const response = await f.preference(subscribe, 'newsletter-key-A-0001');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ...first, replayed: true });
  assert.deepEqual(totals(f), before.counts);
  assert.deepEqual(f.raw.prepare('SELECT * FROM newsletter_preferences').get(), before.preference);
  const current = await f.publicRoute.GET();
  assert.equal(current.status, 200);
  assert.deepEqual(await current.json(), { preferenceScope: await scopeOf(f), email: 'person@example.test', subscribed: false, version: 2, updatedAt: before.preference.updated_at });
  assert.match(current.headers.get('cache-control'), /private.*no-store/);
  const events = (await (await f.bridge({ operation: 'next' })).json()).events;
  assert.deepEqual(events.map(event => event.version), [2]);
});

test('an idempotency key cannot change payload and is scoped to a verified account principal', async t => {
  const f = await fixture(t);
  await f.preference(subscribe);
  const before = totals(f);
  assert.equal((await f.preference(unsubscribe)).status, 409);
  assert.deepEqual(totals(f), before);
  f.setUser(verifiedUser('newsletter2', 'other@example.test'));
  const differentAccount = await f.preference(unsubscribe);
  assert.equal(differentAccount.status, 201);
  const result = await differentAccount.json();
  assert.equal(result.version, 1);
  assert.equal(result.replayed, false);
  assert.equal(totals(f).newsletter_preference_receipts, 2);
  assert.deepEqual(await (await f.publicRoute.GET()).json(), { preferenceScope: await scopeOf(f), email: 'other@example.test', subscribed: false, version: 1,
    updatedAt: f.raw.prepare("SELECT updated_at FROM newsletter_preferences WHERE email='other@example.test'").get().updated_at });
  f.setUser(verifiedUser('newsletter1', 'new-primary@example.test'));
  assert.equal((await f.preference(subscribe)).status, 409, 'a changed primary email cannot reuse an old payload receipt');
});

test('simultaneous identical requests replay one durable result with one state/audit/outbox transition', async t => {
  const f = await fixture(t);
  const responses = await Promise.all(Array.from({ length: 8 }, () => f.preference(subscribe)));
  assert.equal(responses.filter(response => response.status === 201).length, 1);
  assert.equal(responses.filter(response => response.status === 200).length, 7);
  const bodies = await Promise.all(responses.map(response => response.json()));
  const originalResult = ({ preferenceId, externalId, status, version }) => ({ preferenceId, externalId, status, version });
  for (const value of bodies) assert.deepEqual(originalResult(value), originalResult(bodies[0]));
  assert.deepEqual(totals(f), { newsletter_preferences: 1, newsletter_preference_receipts: 1, audit_events: 1, outbox_events: 1 });
});

test('concurrent changed payloads conflict and distinct stale commands do not rebase onto a newer preference', async t => {
  const f = await fixture(t);
  const conflicts = await Promise.all([f.preference(subscribe), f.preference(unsubscribe)]);
  assert.deepEqual(conflicts.map(response => response.status).sort(), [201, 409]);
  const results = await Promise.all(Array.from({ length: 4 }, (_, index) => f.preference(index % 2 ? unsubscribe : subscribe, `newsletter-distinct-${index}`)));
  assert.deepEqual(results.map(response => response.status).sort(), [201, 409, 409, 409]);
  assert.equal(f.raw.prepare('SELECT version FROM newsletter_preferences').get().version, 2);
  assert.deepEqual(totals(f), { newsletter_preferences: 1, newsletter_preference_receipts: 2, audit_events: 2, outbox_events: 2 });
});

test('receipt, state, audit and outbox failures roll back atomically and never consume an idempotency key', async t => {
  const f = await fixture(t);
  for (let failAt = 0; failAt < 5; failAt++) {
    f.control.failAt = failAt;
    assert.equal((await f.preference(subscribe)).status, 503);
    assert.deepEqual(totals(f), { newsletter_preferences: 0, newsletter_preference_receipts: 0, audit_events: 0, outbox_events: 0 });
  }
  f.control.failAt = -1;
  for (let skipAt = 0; skipAt < 4; skipAt++) {
    f.control.skipAt = skipAt;
    assert.equal((await f.preference(subscribe)).status, 503);
    assert.deepEqual(totals(f), { newsletter_preferences: 0, newsletter_preference_receipts: 0, audit_events: 0, outbox_events: 0 });
  }
  f.control.skipAt = -1;
  assert.equal((await f.preference(subscribe)).status, 201);
  const before = totals(f);
  f.control.failAt = 3;
  assert.equal((await f.preference(unsubscribe, 'newsletter-update-failure')).status, 503);
  assert.deepEqual(totals(f), before);
  assert.equal(f.raw.prepare('SELECT status FROM newsletter_preferences').get().status, 'subscribed');
});

test('a lost committed result is reconciled through the stored receipt without another mutation', async t => {
  const f = await fixture(t);
  const batch = f.db.batch;
  let lost = true;
  f.db.batch = async statements => { const result = await batch(statements); if (lost) { lost = false; throw new Error('response lost'); } return result; };
  const response = await f.preference(subscribe);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).replayed, true);
  assert.deepEqual(totals(f), { newsletter_preferences: 1, newsletter_preference_receipts: 1, audit_events: 1, outbox_events: 1 });
});

test('only the verified account primary email can change preferences, with same-origin protection', async t => {
  const f = await fixture(t);
  f.setUser(null);
  assert.equal((await f.preference(subscribe, undefined, { headers: { 'oai-authenticated-user-email': 'victim@example.test' } })).status, 401);
  assert.equal((await f.publicRoute.GET()).status, 401);
  f.setUser(verifiedUser());
  assert.deepEqual(await (await f.publicRoute.GET()).json(), { preferenceScope: await scopeOf(f), email: 'person@example.test', subscribed: false, version: 0, updatedAt: null });
  for (const value of [{ ...subscribe, email: 'victim@example.test' }, { ...unsubscribe, email: 'person@example.test' }, { ...subscribe, accountUserId: 'clerk:user_victim' }]) {
    assert.equal((await f.preference(value)).status, 400);
  }
  for (const headers of [{ origin: 'https://outside.example' }, { origin: '' }, { origin: 'https://tngotv.com.evil.test' }]) {
    assert.equal((await f.preference(subscribe, undefined, { headers })).status, 403);
  }
  assert.equal(totals(f).newsletter_preferences, 0);
  assert.equal((await f.preference(subscribe)).status, 201);
  assert.equal(f.raw.prepare('SELECT email FROM newsletter_preferences').get().email, 'person@example.test');
});

test('actual streamed byte count bounds JSON with absent, false or multibyte Content-Length; malformed JSON is400', async t => {
  const f = await fixture(t);
  const oversize = ' '.repeat(2048) + JSON.stringify(subscribe);
  for (const headers of [{}, { 'content-length': '1' }, { 'content-length': 'garbage' }, { 'content-length': '-1' }]) {
    assert.equal((await f.preference(subscribe, undefined, { headers, body: oversize })).status, 413);
  }
  assert.equal((await f.preference(subscribe, undefined, { body: JSON.stringify({ ...subscribe, padding: 'é'.repeat(1100) }) })).status, 413);
  assert.equal((await f.preference(subscribe, undefined, { body: '{bad' })).status, 400);
  assert.equal((await f.preference(subscribe, undefined, { body: '' })).status, 400);
  assert.equal((await f.preference(subscribe, undefined, { headers: { 'content-type': 'text/plain' } })).status, 415);
  let canceled = false;
  const stream = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(1200).fill(32)); }, cancel() { canceled = true; } });
  const response = await f.publicRoute.POST(new Request('https://tngotv.com/api/v1/newsletter-preferences', {
    method: 'POST', headers: { origin: 'https://tngotv.com', 'content-type': 'application/json', 'idempotency-key': 'newsletter-streamed-key' }, body: stream, duplex: 'half',
  }));
  assert.equal(response.status, 413);
  assert.equal(canceled, true, 'oversized streams are canceled instead of buffering the remainder');
  assert.equal(totals(f).newsletter_preferences, 0);
});

test('processed acknowledgement retries validate expectedVersion and the entire original receipt', async t => {
  const f = await fixture(t);
  await f.preference(subscribe);
  const event = (await (await f.bridge({ operation: 'next' })).json()).events[0];
  const envelope = await (await f.bridge({ operation: 'read', eventId: event.id, expectedVersion: 1 })).json();
  assert.equal(envelope.companyId, 1); assert.equal(envelope.organizationId, 'org_tngo');
  const ack = { operation: 'ack', eventId: event.id, expectedVersion: 1, sourceSha256: envelope.sourceSha256, contactId: 41, mailingContactId: 73 };
  assert.equal((await f.bridge(ack)).status, 200);
  for (const value of [{ expectedVersion: 2 }, { sourceSha256: 'f'.repeat(64) }, { contactId: 42 }, { mailingContactId: 74 }]) {
    assert.equal((await f.bridge({ ...ack, ...value })).status, 409);
  }
  assert.deepEqual(await (await f.bridge(ack)).json(), { acknowledged: true, replayed: true });
  assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='odoo.newsletter.reconciled'").get().n, 1);
});

test('concurrent exact bridge acknowledgements reconcile their durable audit receipt', async t => {
  const f = await fixture(t);
  await f.preference(subscribe);
  const event = (await (await f.bridge({ operation: 'next' })).json()).events[0];
  const envelope = await (await f.bridge({ operation: 'read', eventId: event.id, expectedVersion: 1 })).json();
  const ack = { operation: 'ack', eventId: event.id, expectedVersion: 1, sourceSha256: envelope.sourceSha256, contactId: 41, mailingContactId: 73 };
  const responses = await Promise.all([f.bridge(ack), f.bridge(ack)]);
  assert.ok(responses.every(response => response.status === 200));
  assert.deepEqual((await Promise.all(responses.map(response => response.json()))).map(value => value.replayed).sort(), [false, true]);
});

test('pending consent is bound to the original account and verified primary email, even with equal versions', async t => {
  const f = await fixture(t);
  const firstScope = await scopeOf(f);
  assert.match(firstScope, /^[a-f0-9]{64}$/);
  await f.preference(subscribe);
  assert.equal(await scopeOf(f), firstScope, 'scope is stable across preference mutations');
  const pending = { ...unsubscribe, preferenceScope: firstScope, expectedVersion: 1 };
  const before = totals(f);
  for (const user of [verifiedUser('newsletter2'), verifiedUser('newsletter1', 'changed@example.test')]) {
    f.setUser(user);
    assert.notEqual(await scopeOf(f), firstScope);
    const response = await f.preference(pending, 'newsletter-stale-scope');
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, 'PREFERENCE_SCOPE_CHANGED');
    assert.deepEqual(totals(f), before, 'stale scope never creates state, audit, outbox or receipt');
  }
  f.setUser(verifiedUser());
  for (const preferenceScope of [null, '', 'short', 'Z'.repeat(64)]) {
    assert.equal((await f.preference({ ...unsubscribe, preferenceScope })).status, 400);
  }
  assert.equal((await f.preference(pending, 'newsletter-stale-scope')).status, 201, 'rejected scope did not consume the key');
});

test('an acknowledgement completed between event and audit reads still replays the exact receipt', async t => {
  const f = await fixture(t);
  await f.preference(subscribe);
  const event = (await (await f.bridge({ operation: 'next' })).json()).events[0];
  const envelope = await (await f.bridge({ operation: 'read', eventId: event.id, expectedVersion: 1 })).json();
  const ack = { eventId: event.id, expectedVersion: 1, sourceSha256: envelope.sourceSha256, contactId: 41, mailingContactId: 73 };
  let afterEventRead = true;
  const interleaved = { ...f.db, prepare(sql) {
    const statement = f.db.prepare(sql);
    if (!afterEventRead || !sql.includes('FROM outbox_events')) return statement;
    return { bind(...args) {
      const bound = statement.bind(...args);
      return { async first() {
        const staleEvent = await bound.first();
        afterEventRead = false;
        await f.delivery.acknowledgeOdooNewsletterPreference(f.db, ack);
        return staleEvent;
      } };
    } };
  } };
  assert.deepEqual(await f.delivery.acknowledgeOdooNewsletterPreference(interleaved, ack), { acknowledged: true, replayed: true });
  assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='odoo.newsletter.reconciled'").get().n, 1);
});

test('a delayed never-committed subscribe cannot override a newer opt-out under a fresh key', async t => {
  const f = await fixture(t);
  const initial = await (await f.publicRoute.GET()).json();
  assert.equal(initial.version, 0);
  const delayedSubscribe = { ...subscribe, preferenceScope: initial.preferenceScope, expectedVersion: initial.version };
  await f.preference(unsubscribe, 'review-optout-0002');
  const before = totals(f);
  const response = await f.preference(delayedSubscribe, 'review-delayed-subscribe-0001');
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, 'PREFERENCE_VERSION_CHANGED');
  assert.deepEqual(totals(f), before);
  const current = await (await f.publicRoute.GET()).json();
  assert.equal(current.subscribed, false); assert.equal(current.version, 1);
  const renewedConsent = { ...subscribe, preferenceScope: current.preferenceScope, expectedVersion: current.version };
  assert.equal((await f.preference(renewedConsent, 'review-renewed-consent-0003')).status, 201);
});

test('expectedVersion is required and immutable for a committed idempotency key', async t => {
  const f = await fixture(t);
  const preferenceScope = await scopeOf(f);
  for (const expectedVersion of [null, -1, 0.5, '0', Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await f.preference({ ...subscribe, expectedVersion })).status, 400);
  }
  assert.equal((await f.preference(subscribe, undefined, { body: JSON.stringify({ ...subscribe, preferenceScope }) })).status, 400);
  assert.equal(totals(f).newsletter_preferences, 0);
  assert.equal((await f.preference({ ...subscribe, expectedVersion: 0 })).status, 201);
  assert.equal((await f.preference({ ...subscribe, expectedVersion: 1 })).status, 409);
  assert.equal((await f.preference({ ...subscribe, expectedVersion: 0 })).status, 200);
  assert.equal(totals(f).newsletter_preferences, 1);
});

test('an exact request committed between receipt and version reads returns its original receipt', async t => {
  const f = await fixture(t);
  const input = { ...subscribe, preferenceScope: await scopeOf(f), expectedVersion: 0 };
  const key = 'review-interleaved-receipt';
  let interleave = true;
  let committed;
  const racingDb = { ...f.db, prepare(sql) {
    const statement = f.db.prepare(sql);
    if (!interleave || !sql.startsWith('SELECT version FROM newsletter_preferences')) return statement;
    return { bind(...args) {
      const bound = statement.bind(...args);
      return { async first() {
        interleave = false;
        committed = await f.service.saveNewsletterPreference(input, key, verifiedUser(), f.db);
        return bound.first();
      } };
    } };
  } };
  const result = await f.service.saveNewsletterPreference(input, key, verifiedUser(), racingDb);
  assert.deepEqual(result, { ...committed, replayed: true });
  assert.deepEqual(totals(f), { newsletter_preferences: 1, newsletter_preference_receipts: 1, audit_events: 1, outbox_events: 1 });
});

test('a competing acknowledgement followed by opt-out cannot make another payload appear acknowledged', async t => {
  const f = await fixture(t);
  await f.preference(subscribe);
  const event = (await (await f.bridge({ operation: 'next' })).json()).events[0];
  const envelope = await (await f.bridge({ operation: 'read', eventId: event.id, expectedVersion: 1 })).json();
  const ackA = { eventId: event.id, expectedVersion: 1, sourceSha256: envelope.sourceSha256, contactId: 41, mailingContactId: 73 };
  const ackB = { ...ackA, contactId: 42, mailingContactId: 74 };
  let interleave = true;
  const racingDb = { ...f.db, async batch(statements) {
    if (interleave) {
      interleave = false;
      await f.delivery.acknowledgeOdooNewsletterPreference(f.db, ackB);
      assert.equal((await f.preference(unsubscribe, 'review-optout-0002')).status, 201);
    }
    return f.db.batch(statements);
  } };
  await assert.rejects(() => f.delivery.acknowledgeOdooNewsletterPreference(racingDb, ackA), error => error.code === 'ACK_CONFLICT' && error.status === 409);
  const receipt = JSON.parse(f.raw.prepare("SELECT payload_json FROM audit_events WHERE action='odoo.newsletter.reconciled'").get().payload_json);
  assert.equal(receipt.contactId, 42); assert.equal(receipt.mailingContactId, 74);
  assert.equal(f.raw.prepare('SELECT status FROM newsletter_preferences').get().status, 'unsubscribed');
  assert.equal(f.raw.prepare('SELECT version FROM newsletter_preferences').get().version, 2);
  assert.deepEqual(await f.delivery.acknowledgeOdooNewsletterPreference(f.db, ackB), { acknowledged: true, replayed: true });
  assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='odoo.newsletter.reconciled'").get().n, 1);
});

test('an exact request committed during failed-batch version reconciliation still replays its durable result', async t => {
  const f = await fixture(t);
  const input = { ...subscribe, preferenceScope: await scopeOf(f), expectedVersion: 0 };
  const key = 'review-late-commit-receipt';
  let versionReads = 0;
  let committed;
  const racingDb = { ...f.db,
    async batch() { throw new Error('transient failure before commit'); },
    prepare(sql) {
      const statement = f.db.prepare(sql);
      if (!sql.startsWith('SELECT version FROM newsletter_preferences')) return statement;
      return { bind(...args) {
        const bound = statement.bind(...args);
        return { async first() {
          versionReads++;
          if (versionReads === 2) committed = await f.service.saveNewsletterPreference(input, key, verifiedUser(), f.db);
          return bound.first();
        } };
      } };
    },
  };
  const result = await f.service.saveNewsletterPreference(input, key, verifiedUser(), racingDb);
  assert.deepEqual(result, { ...committed, replayed: true });
  assert.deepEqual(totals(f), { newsletter_preferences: 1, newsletter_preference_receipts: 1, audit_events: 1, outbox_events: 1 });
});

test('source-read races reconcile only exact acknowledged receipts and preserve stale unacknowledged rejection', async t => {
  for (const competing of ['exact', 'different', 'none']) {
    const f = await fixture(t);
    await f.preference(subscribe);
    const event = (await (await f.bridge({ operation: 'next' })).json()).events[0];
    const envelope = await (await f.bridge({ operation: 'read', eventId: event.id, expectedVersion: 1 })).json();
    const ack = { eventId: event.id, expectedVersion: 1, sourceSha256: envelope.sourceSha256, contactId: 41, mailingContactId: 73 };
    let interleave = true;
    const racingDb = { ...f.db, prepare(sql) {
      const statement = f.db.prepare(sql);
      if (!interleave || !sql.includes('FROM newsletter_preferences WHERE id=')) return statement;
      return { bind(...args) {
        const bound = statement.bind(...args);
        return { async first() {
          interleave = false;
          if (competing !== 'none') await f.delivery.acknowledgeOdooNewsletterPreference(f.db, { ...ack, contactId: competing === 'exact' ? 41 : 42 });
          assert.equal((await f.preference(unsubscribe, 'review-source-read-optout')).status, 201);
          return bound.first();
        } };
      } };
    } };
    if (competing === 'exact') {
      assert.deepEqual(await f.delivery.acknowledgeOdooNewsletterPreference(racingDb, ack), { acknowledged: true, replayed: true });
    } else {
      await assert.rejects(() => f.delivery.acknowledgeOdooNewsletterPreference(racingDb, ack),
        error => error.code === (competing === 'none' ? 'SOURCE_UNAVAILABLE' : 'ACK_CONFLICT') && error.status === 409);
    }
    assert.equal(f.raw.prepare('SELECT status FROM newsletter_preferences').get().status, 'unsubscribed');
    assert.equal(f.raw.prepare('SELECT version FROM newsletter_preferences').get().version, 2);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='odoo.newsletter.reconciled'").get().n, competing === 'none' ? 0 : 1);
  }
});

test('Task 8: preferences become one Odoo mailing contact on the TNGO list, opted in then out', async t => {
  const f = await fixture(t);
  const odoo = { partners: [], contacts: [], lists: [], subs: [], next: 500 };
  const call = async (model, method, body) => {
    const v = body.vals_list?.[0];
    const by = (rows, domain) => rows.filter(r => domain.every(([k, , val]) => (Array.isArray(r[k]) ? r[k][0] : r[k]) === val));
    if (method === 'search_read') return by({ 'res.partner': odoo.partners, 'mailing.contact': odoo.contacts, 'mailing.list': odoo.lists, 'mailing.subscription': odoo.subs }[model], body.domain);
    if (method === 'create') {
      const row = { id: odoo.next++, ...v };
      if (model === 'mailing.contact') { odoo.contacts.push(row); for (const [, l] of v.list_ids) odoo.subs.push({ id: odoo.next++, contact_id: row.id, list_id: l, opt_out: false }); }
      else ({ 'res.partner': odoo.partners, 'mailing.list': odoo.lists, 'mailing.subscription': odoo.subs }[model]).push(row);
      return [row.id];
    }
    if (model === 'mailing.subscription' && method === 'write') { for (const id of body.ids) Object.assign(odoo.subs.find(s => s.id === id), body.vals); return true; }
    throw new Error('unexpected ' + model + '.' + method);
  };
  const api = await load('lib/server/odoo-newsletter-mailing.ts', { ...f.delivery });
  const mailing = api.createOdooNewsletterMailing({ db: f.db, call, claim: (_k, task) => task(), listName: 'TNGO newsletter (test)' });
  assert.equal((await f.preference({ subscribed: true, consentConfirmed: true })).status, 201);
  assert.deepEqual((await mailing.deliverPending()).map(r => r.ok), [true]);
  assert.equal(odoo.lists.length, 1); assert.equal(odoo.contacts.length, 1); assert.equal(odoo.contacts[0].email, 'person@example.test');
  assert.equal(odoo.subs.length, 1); assert.equal(odoo.subs[0].opt_out, false);
  assert.deepEqual(await mailing.deliverPending(), [], 'delivered once');
  assert.equal((await f.preference({ subscribed: false, consentConfirmed: false }, 'newsletter-request-0002')).status, 201);
  assert.deepEqual((await mailing.deliverPending()).map(r => r.ok), [true]);
  assert.equal(odoo.contacts.length, 1, 'same contact'); assert.equal(odoo.subs.length, 1); assert.equal(odoo.subs[0].opt_out, true);
});
