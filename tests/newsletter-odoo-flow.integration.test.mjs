import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import test from 'node:test';
import { createTngoEnquiryFixture, loadTngoTestModule as load, testCrypto, testRequest } from './helpers/tngo-enquiry-fixture.mjs';

const secret = 'c'.repeat(64);
async function fixture(t) {
  const f = await createTngoEnquiryFixture(t);
  const domain = await load('lib/domain/newsletter-preferences.ts');
  const service = await load('lib/server/newsletter-preferences.ts', { getD1: () => f.db, ...domain, ...testCrypto });
  const publicRoute = await load('app/api/v1/newsletter-preferences/route.ts', { ...service, apiError: testRequest.apiError });
  const delivery = await load('lib/server/odoo-newsletter-delivery.ts', testCrypto);
  const auth = await load('lib/server/odoo-bridge-auth.ts', { timingSafeEqual });
  const body = await load('lib/server/odoo-bridge-body.ts');
  const env = { TNGO_ODOO_CRM_TOKEN: secret };
  let dbReads = 0;
  const internalRoute = await load('app/api/internal/odoo/newsletter-preferences/route.ts', {
    env, ...auth, ...body, ...delivery, apiError: testRequest.apiError,
    getD1: () => { dbReads++; return f.db; },
  });
  const preference = (value, key = 'newsletter-request-0001') => publicRoute.POST(new Request('https://tngotv.com/api/v1/newsletter-preferences', {
    method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(value),
  }));
  const bridge = value => internalRoute.POST(new Request('https://tngotv.com/api/internal/odoo/newsletter-preferences', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` }, body: JSON.stringify(value),
  }));
  return { ...f, env, delivery, preference, bridge, dbReads: () => dbReads };
}

test('consented signup is company scoped, stable, private and retry safe', async t => {
  const f = await fixture(t);
  const input = { email: ' Person@Example.Test ', subscribed: true, consentConfirmed: true };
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
    { email: 'person@example.test', subscribed: true, consentConfirmed: false },
    { email: 'not-an-email', subscribed: true, consentConfirmed: true },
    { email: 'person@example.test', subscribed: 'yes', consentConfirmed: true },
    { email: 'person@example.test', subscribed: true, consentConfirmed: true, companyId: 3 },
  ]) assert.equal((await f.preference(value)).status, 400);
  assert.equal(f.raw.prepare('SELECT count(*) n FROM newsletter_preferences').get().n, 0);
});

test('latest preference is exported to Odoo and reconciled idempotently', async t => {
  const f = await fixture(t);
  await f.preference({ email: 'person@example.test', subscribed: true, consentConfirmed: true });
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
  const subscribed = await (await f.preference({ email: 'person@example.test', subscribed: true, consentConfirmed: true })).json();
  const unsubscribed = await (await f.preference({ email: 'PERSON@example.test', subscribed: false, consentConfirmed: false }, 'newsletter-request-0002')).json();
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
