import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFile, readdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { insert, load } from './helpers/studios-fixture.mjs';
import { listStudioTemplates } from '../lib/domain/studio-templates/index.js';

const owner = 'owner@operations.test';
const origin = 'https://tngotv.com';
const request = (method, value, headers = {}) => new Request(`${origin}/api/studio/odoo-operations`, {
  method, headers: { origin, 'content-type': 'application/json', ...headers },
  ...(value === undefined ? {} : { body: JSON.stringify(value) }),
});

async function fixture(t) {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  raw.exec('PRAGMA foreign_keys=ON');
  for (const file of (await readdir(new URL('../drizzle/', import.meta.url))).filter(name => /^\d.*\.sql$/.test(name)).sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), 'utf8'));
    if (file.startsWith('0000_')) insert(raw, 'organizations', { id: 'org_tngo', slug: 'tngo', name: 'TNGO', kind: 'platform' });
  }
  const control = { failAt: -1, skipAt: -1, beforeBatch: null, reads: 0, network: 0 };
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first() { control.reads++; return raw.prepare(this.sql).get(...this.args) ?? null; }
    async all() { control.reads++; return { results: raw.prepare(this.sql).all(...this.args) }; }
    async run() { return { success: true, meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) } }; }
  }
  let tail = Promise.resolve();
  const db = {
    withSession(hint) { assert.equal(hint, 'first-primary'); return db; },
    prepare: sql => new Statement(sql),
    batch(statements) {
      const pending = tail.then(async () => {
        const callback = control.beforeBatch; control.beforeBatch = null;
        if (callback) callback();
        raw.exec('BEGIN IMMEDIATE');
        try {
          const results = [];
          for (let index = 0; index < statements.length; index++) {
            if (index === control.failAt) throw Error('Operations fixture atomic failure');
            results.push(index === control.skipAt ? { success: true, meta: { changes: 0 } } : await statements[index].run());
          }
          raw.exec('COMMIT'); return results;
        } catch (error) { raw.exec('ROLLBACK'); throw error; }
      });
      tail = pending.catch(() => {}); return pending;
    },
  };
  insert(raw, 'organization_memberships', { id: 'operations_owner', organization_id: 'org_tngo', user_email: owner, role: 'owner', status: 'active' });
  const channel = raw.prepare("SELECT id,slug FROM channels WHERE slug='pof-usa'").get();
  const other = raw.prepare("SELECT id,slug FROM channels WHERE slug='hardy-rifles'").get();
  const fetch = () => { control.network++; throw Error('Network calls forbidden in operations preparation'); };
  t.mock.method(globalThis, 'fetch', fetch);
  const dependencies = { getD1: () => db, AsyncLocalStorage, listStudioTemplates, fetch };
  for (const file of ['lib/server/crypto.ts', 'lib/server/customer-context.ts', 'lib/server/request.ts', 'lib/server/studio.ts', 'lib/server/distribution-readiness.ts', 'lib/server/odoo-bridge-body.ts']) {
    Object.assign(dependencies, await load(file, dependencies));
  }
  let customer = { user: { email: owner, accountUserId: 'clerk:operations_owner' }, clerkSessionPresent: true, canUseOwnerMembership: true };
  const runAsOwner = callback => dependencies.withCustomerContext(customer, callback);
  t.after(() => assert.equal(control.network, 0));
  const f = { raw, db, channel, other, dependencies, control, runAsOwner, setCustomer: value => { customer = value; } };
  return f;
}

function seedEditorial(f, id = 'operations_film', version = 1) {
  if (!f.raw.prepare('SELECT id FROM official_channel_media WHERE id=?').get(id)) {
    const asset = `${id}_asset`;
    insert(f.raw, 'media_assets', {
      id: asset, organization_id: 'org_tngo', kind: 'source_video', status: 'ready', archive_provider: 'r2_owned',
      storage_key: `private/fixtures/${id}.mp4`, video_provider: 'cloudflare_stream',
      provider_asset_id: Buffer.from(id).toString('hex').padEnd(32, '0').slice(0, 32), stream_access_policy: 'signed_required',
      filename: `${id}.mp4`, mime_type: 'video/mp4', byte_size: 1024, sha256: 'b'.repeat(64), created_by: owner,
    });
    insert(f.raw, 'official_channel_media', {
    id, organization_id: 'org_tngo', channel_id: f.channel.id, source_file_id: id,
    source_provider: 'google_drive', source_path: `Fixture/${id}.mp4`, title: 'Private fixture source',
    media_kind: 'video', mime_type: 'video/mp4', inclusion_status: 'included_private', release_status: 'draft_only',
    automatic_publish: 0, automatic_syndication: 0, archive_asset_id: asset,
    });
    insert(f.raw, 'media_uploads', {
      id: `${id}_upload`, organization_id: 'org_tngo', channel_id: f.channel.id, target_media_id: id, asset_id: asset,
      initiated_by: owner, intake_source: 'owner_assisted', idempotency_key: `${id}_upload`, initiation_request_sha256: 'a'.repeat(64),
      manufacturer_name: 'Fixture brand', title: 'Private fixture source', content_category: 'Official films', rights_owner: 'Fixture brand',
      rights_confirmed: 1, public_release_confirmed: 1, music_rights_status: 'none', filename: `${id}.mp4`, mime_type: 'video/mp4',
      byte_size: 1024, client_fingerprint_sha256: 'c'.repeat(64), part_size: 1024, total_parts: 1, uploaded_bytes: 1024,
      storage_key: `private/fixtures/${id}.mp4`, provider_upload_id: `${id}_provider_upload`, status: 'archive_validated',
      archive_verification_status: 'verified', archive_verified_at: '2026-10-01T12:00:00.000Z', expires_at: '2099-01-01T00:00:00.000Z',
    });
    insert(f.raw, 'media_processing_jobs', {
      id: `${id}_processing`, organization_id: 'org_tngo', asset_id: asset, job_type: 'adaptive_package',
      provider: 'cloudflare_stream', status: 'ready', input_storage_key: `private/fixtures/${id}.mp4`,
      output_prefix: `private/fixtures/${id}`, profile_json: '{}', requested_by: owner,
    });
    insert(f.raw, 'official_channel_media_playback', { media_id: id, playback_status: 'stream_ready' });
  }
  insert(f.raw, 'official_channel_media_editorial_versions', {
    id: `${id}_editorial_${version}`, media_id: id, version, curated_title: `Private editorial version ${version}`,
    curated_synopsis: 'Fixture editorial for inactive internal preparation.', channel_section: 'Official films',
    display_order: 0, card_artwork_path: '/brands/pof/media/fixture.webp', status: 'draft', created_by: owner,
  });
  return id;
}

function seedPartner(f, id = 'operations_partner') {
  insert(f.raw, 'partner_messages', {
    id, organization_id: 'org_tngo', internal_name: 'Private partner fixture', partner_name: 'Fixture partner',
    disclosure_label: 'partner_message', headline: 'Fixture draft headline', body: 'Inactive preparation only.',
    slot_key: 'home_after_origin', status: 'draft', version: 1, created_by: owner, updated_by: owner,
    create_idempotency_key: `${id}_create`, create_request_sha256: 'a'.repeat(64),
  });
  return id;
}

async function seedDistribution(f, options = {}) {
  const id = options.id ?? 'operations_plan';
  const connection = `${id}_connection`, destination = `${id}_destination`, secret = `${id}_secret`;
  const media = seedEditorial(f, `${id}_film`), version = `${id}_version`, approval = `${id}_approval`;
  const capabilities = ['vod_upload'];
  insert(f.raw, 'channel_distribution_connections', {
    id: connection, organization_id: 'org_tngo', channel_id: f.channel.id, provider: 'youtube',
    display_name: 'Fixture destination', auth_mode: 'oauth', status: 'authorization_pending',
    capabilities_json: JSON.stringify(capabilities), created_by: owner, updated_by: owner,
  });
  insert(f.raw, 'channel_secret_versions', {
    id: secret, organization_id: 'org_tngo', channel_id: f.channel.id, subject_type: 'distribution_connection',
    subject_id: connection, purpose: 'oauth_token_bundle', secret_version: 1, key_version: 1, kdf_salt: 'fixture-salt',
    iv: 'fixture-iv', aad_sha256: 'a'.repeat(64), ciphertext: 'fixture-sealed-placeholder', created_by: owner,
  });
  f.raw.prepare("UPDATE channel_distribution_connections SET status='connected',current_secret_ref=?,external_account_ref=?,token_expires_at='2099-01-01T00:00:00.000Z' WHERE id=?").run(secret, `fixture:${destination}`, connection);
  insert(f.raw, 'channel_distribution_destinations', {
    id: destination, organization_id: 'org_tngo', channel_id: f.channel.id, connection_id: connection,
    external_destination_ref: `fixture:${destination}`, destination_type: 'channel', display_name: 'Fixture destination',
    capabilities_json: JSON.stringify(capabilities), status: 'ready', created_by: owner, updated_by: owner,
  });
  const scheduledFor = null;
  insert(f.raw, 'media_distribution_plans', {
    id, organization_id: 'org_tngo', channel_id: f.channel.id, media_id: media, distribution_kind: 'vod_publish',
    status: 'draft', current_version_number: 1, automatic_dispatch: 0, version: 1, created_by: owner, updated_by: owner,
  });
  const snapshot = {
    schemaVersion: 1, organizationId: 'org_tngo', channelId: f.channel.id, distributionKind: 'vod_publish',
    media: { id: media, title: 'Private fixture source', archiveAssetId: `${media}_asset`, archiveSha256: 'b'.repeat(64),
      archiveIntegrity: { scheme: 'sha256_full_object', digest: 'b'.repeat(64) }, providerCustody: null,
      archiveByteSize: 1024, durationMs: null, orientation: 'unknown' },
    metadata: { title: 'Fixture programme', description: 'Private fixture programme.', privacy: 'private', scheduledFor, timezone: 'UTC' },
    destinations: [{ id: destination, provider: 'youtube', displayName: 'Fixture destination', authMode: 'oauth', capabilities }],
    automaticDispatch: false,
    ...options.snapshotOverrides,
  };
  const snapshotJson = JSON.stringify(snapshot);
  const snapshotSha256 = options.invalidHash ? '0'.repeat(64) : await f.dependencies.sha256Hex(snapshotJson);
  const destinationSetSha256 = await f.dependencies.sha256Hex(JSON.stringify([destination]));
  const screeningResultJson = JSON.stringify({ status: 'passed', policyVersion: 'tngo-social-preflight-v1', findings: [] });
  insert(f.raw, 'media_distribution_plan_versions', {
    id: version, organization_id: 'org_tngo', channel_id: f.channel.id, plan_id: id, revision_number: 1,
    destination_title: snapshot.metadata.title, destination_description: snapshot.metadata.description, privacy_status: 'private',
    scheduled_for: scheduledFor, timezone: 'UTC', screening_status: 'passed', screening_policy_version: 'tngo-social-preflight-v1',
    screening_result_json: screeningResultJson, snapshot_json: snapshotJson, snapshot_sha256: snapshotSha256,
    destination_set_sha256: destinationSetSha256, created_by: owner,
  });
  insert(f.raw, 'media_distribution_plan_version_destinations', {
    id: `${id}_version_destination`, organization_id: 'org_tngo', channel_id: f.channel.id,
    plan_version_id: version, destination_id: destination, position: 0,
  });
  const evidence = await f.dependencies.sha256Hex(JSON.stringify({
    planVersionId: version, screeningStatus: 'passed', screeningPolicyVersion: 'tngo-social-preflight-v1',
    screeningResultJson, snapshotSha256, destinationSetSha256,
  }));
  insert(f.raw, 'media_distribution_approval_events', {
    id: approval, organization_id: 'org_tngo', channel_id: f.channel.id, plan_id: id, plan_version_id: version,
    event_type: 'approved', actor_email: owner, actor_role: 'platform_owner', policy_version: 'tngo-social-preflight-v1',
    evidence_sha256: options.invalidApprovalHash ? '0'.repeat(64) : evidence, request_id: `${id}_approval_request`,
  });
  const actor = 'brand-admin@operations.test';
  const confirmationSha256 = await f.dependencies.sha256Hex(JSON.stringify({ planId: id, planVersionId: version,
    approvalEventId: approval, actor, actorRole: 'brand_admin', snapshotSha256, destinationSetSha256, scheduledFor, automaticDispatch: false }));
  insert(f.raw, 'media_distribution_final_confirmations', {
    id: `${id}_confirmation`, organization_id: 'org_tngo', channel_id: f.channel.id, plan_id: id, plan_version_id: version,
    approval_event_id: approval, actor_email: actor, actor_role: 'brand_admin', snapshot_sha256: snapshotSha256,
    destination_set_sha256: destinationSetSha256, scheduled_for: scheduledFor,
    confirmation_sha256: options.invalidConfirmationHash ? '0'.repeat(64) : confirmationSha256,
    request_id: `${id}_confirmation_request`,
  });
  for (const status of ['pending_review', 'approved', 'awaiting_final_confirmation', 'confirmed']) {
    f.raw.prepare('UPDATE media_distribution_plans SET status=?,version=version+1 WHERE id=?').run(status, id);
  }
  return { id, connection, destination, secret, media, version, approval, snapshotSha256, expectedVersion: 5 };
}

async function operationsFixture(t) {
  const f = await fixture(t);
  for (const file of ['lib/domain/odoo-operations.ts', 'lib/server/odoo-operations.ts']) {
    Object.assign(f.dependencies, await load(file, f.dependencies));
  }
  const route = await load('app/api/studio/odoo-operations/route.ts', { ...f.dependencies, env: {} });
  const get = () => f.runAsOwner(() => route.GET(request('GET')));
  const post = (body, headers = {}) => f.runAsOwner(() => route.POST(request('POST', body, headers)));
  const input = async (sourceId, workflowId) => {
    const response = await get(); assert.equal(response.status, 200);
    const dashboard = await response.json();
    const source = dashboard.sources.find(value => value.id === sourceId);
    assert.ok(source, `Expected source ${sourceId} in ${JSON.stringify(dashboard.sources)}`);
    return { action: 'prepare', preparationScope: dashboard.preparationScope, workflowId: workflowId ?? source.workflowIds[0],
      workflowVersion: 1, sourceKind: source.kind, sourceId: source.id, sourceVersion: source.version,
      sourceSha256: source.sha256, target: source.target };
  };
  return { ...f, route, get, post, input };
}

const totals = f => ({ audit_events: f.raw.prepare("SELECT count(*) AS n FROM audit_events WHERE action='odoo.operations.prepare.inactive'").get().n,
  outbox_events: f.raw.prepare('SELECT count(*) AS n FROM outbox_events').get().n });
const sourceRows = f => Object.fromEntries(['official_channel_media', 'official_channel_media_editorial_versions', 'media_uploads',
  'partner_messages', 'media_distribution_plans', 'media_distribution_plan_versions', 'media_distribution_final_confirmations']
  .map(table => [table, f.raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));

test('operations SQLite fixtures preserve immutable approval evidence and private source state', async t => {
  const f = await fixture(t);
  seedPartner(f);
  const plan = await seedDistribution(f);
  assert.equal(f.raw.prepare('SELECT status FROM media_distribution_plans WHERE id=?').get(plan.id).status, 'confirmed');
  const ready = f.dependencies.exactPlanDestinationsReadySql('p');
  assert.equal(f.raw.prepare(`SELECT CASE WHEN ${ready} THEN 1 ELSE 0 END AS ready FROM media_distribution_plans p WHERE p.id=?`).get(plan.id).ready, 1);
  assert.throws(() => f.raw.prepare("UPDATE media_distribution_plan_versions SET snapshot_json='{}' WHERE id=?").run(plan.version), /immutable/);
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});

test('Odoo module readiness requires fresh tenant-scoped verification rather than historical setup', async () => {
  const domain = await load('lib/domain/odoo-operations.ts', { listStudioTemplates });
  const now = Date.parse('2026-10-08T12:00:00.000Z');
  const evidence = { organizationId: 'org_tngo', companyId: 1, siteId: 1, status: 'verified',
    observedAt: '2026-10-08T11:00:00.000Z', modules: ['social', 'mass_mailing'] };
  assert.equal(domain.capabilityReadiness(undefined, now).state, 'unknown');
  assert.equal(domain.capabilityReadiness(evidence, now).state, 'fresh');
  assert.equal(domain.capabilityReadiness({ ...evidence, companyId: 3 }, now).state, 'unknown');
  assert.equal(domain.capabilityReadiness({ ...evidence, observedAt: '2026-09-08T11:00:00.000Z' }, now).state, 'stale');
  assert.deepEqual(domain.capabilityReadiness({ ...evidence, status: 'failed' }, now).modules, []);
  assert.equal(domain.capabilityReadiness({ ...evidence, observedAt: '2099-01-01T00:00:00.000Z' }, now).state, 'unknown');
  assert.equal(domain.operationsWorkflows().filter(workflow => workflow.preparationSupported).length, 6);
  assert.equal(domain.operationsWorkflows().filter(workflow => workflow.href === '/course-studio').length, 3);
});

test('owner dashboard and preparation reject unauthenticated, unbound, non-owner and cross-origin requests', async t => {
  const f = await operationsFixture(t);
  const id = seedPartner(f);
  const body = await f.input(id);
  for (const [customer, status] of [
    [{ user: null, clerkSessionPresent: false }, 401],
    [{ user: { email: owner, accountUserId: 'clerk:unbound' }, clerkSessionPresent: true, canUseOwnerMembership: false }, 403],
    [{ user: { email: 'member@operations.test', accountUserId: 'clerk:member' }, clerkSessionPresent: true, canUseOwnerMembership: true }, 403],
  ]) {
    f.setCustomer(customer);
    assert.equal((await f.get()).status, status);
    assert.equal((await f.post(body, { 'oai-authenticated-user-email': owner })).status, status);
  }
  f.setCustomer({ user: { email: owner, accountUserId: 'clerk:operations_owner' }, clerkSessionPresent: true, canUseOwnerMembership: true });
  assert.equal((await f.post(body, { origin: 'https://other.test' })).status, 403);
  f.raw.exec("UPDATE organization_memberships SET status='suspended' WHERE id='operations_owner'");
  assert.equal((await f.get()).status, 403);
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});

test('preparation scope is bound to the authenticated account subject even when owner emails match', async t => {
  const f = await operationsFixture(t), id = seedPartner(f), original = await f.input(id);
  f.setCustomer({ user: { email: owner, accountUserId: 'clerk:different_operations_owner' },
    clerkSessionPresent: true, canUseOwnerMembership: true });
  const current = await f.input(id);
  assert.notEqual(current.preparationScope, original.preparationScope);
  assert.equal(current.sourceSha256, original.sourceSha256);
  const denied = await f.post(original);
  assert.equal(denied.status, 409);
  assert.equal((await denied.json()).code, 'PREPARATION_SCOPE_CHANGED');
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
  assert.equal((await f.post(current)).status, 201);
  assert.deepEqual(totals(f), { audit_events: 1, outbox_events: 1 });
});

test('private draft and approved distribution preparation persist inactive receipts without altering sources or enqueuing sends', async t => {
  const f = await operationsFixture(t);
  const editorial = seedEditorial(f), partner = seedPartner(f), distribution = await seedDistribution(f);
  const dashboardResponse = await f.get();
  assert.match(dashboardResponse.headers.get('cache-control'), /private.*no-store/);
  const dashboard = await dashboardResponse.json();
  assert.match(dashboard.preparationScope, /^[a-f0-9]{64}$/);
  assert.equal(dashboard.sources.find(source => source.id === editorial).target, 'social.post');
  assert.equal(dashboard.sources.find(source => source.id === partner).target, 'marketing.campaign');
  assert.equal(dashboard.sources.find(source => source.id === distribution.id).target, 'social.post');
  const before = sourceRows(f);
  for (const sourceId of [editorial, partner, distribution.id]) {
    const body = await f.input(sourceId);
    const response = await f.post(body);
    assert.equal(response.status, 201, await response.clone().text());
    const result = await response.json();
    assert.equal(result.replayed, false);
    assert.equal(result.receipt.state, 'inactive');
    assert.equal(result.receipt.remoteConfirmation, 'not_requested');
    assert.equal(result.receipt.sourceId, sourceId);
    assert.equal(result.receipt.sourceSha256, body.sourceSha256);
    assert.equal(result.receipt.target, body.target);
    const replay = await f.post(body);
    assert.equal(replay.status, 200);
    assert.deepEqual(await replay.json(), { ...result, replayed: true });
  }
  assert.deepEqual(sourceRows(f), before);
  assert.equal(totals(f).outbox_events, 3);
  const queued = f.raw.prepare('SELECT topic,aggregate_type,processed_at,payload_json FROM outbox_events').all();
  for (const event of queued) {
    assert.equal(event.topic, 'tngo.odoo.operations.prepare.inactive');
    assert.equal(event.aggregate_type, 'odoo_operation_preparation');
    assert.equal(event.processed_at, null);
    assert.doesNotMatch(event.payload_json, /fixture-sealed-placeholder|fixture-salt|private\/fixtures\//);
  }
});

test('preparation strictly binds scope, source hash/version, workflow version and target', async t => {
  const f = await operationsFixture(t);
  const id = seedPartner(f), body = await f.input(id);
  for (const changes of [
    { preparationScope: '0'.repeat(64) }, { sourceVersion: body.sourceVersion + 1 }, { sourceSha256: '0'.repeat(64) },
    { sourceId: 'outside_tenant_source' }, { target: 'mailing.mailing' }, { workflowVersion: 2 },
    { workflowId: 'unregistered-workflow' }, { workflowId: 'academy-programme' }, { companyId: 3 }, { websiteId: 3 }, { action: 'send' },
  ]) {
    const response = await f.post({ ...body, ...changes });
    assert.ok([400, 404, 409].includes(response.status), `${JSON.stringify(changes)} unexpectedly returned ${response.status}`);
  }
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});

test('newer editorial versions, revoked rights and active partner records invalidate previously read sources', async t => {
  const f = await operationsFixture(t);
  const media = seedEditorial(f), partner = seedPartner(f);
  const editorialBody = await f.input(media), partnerBody = await f.input(partner);
  seedEditorial(f, media, 2);
  assert.equal((await f.post(editorialBody)).status, 409);
  const updatedBody = await f.input(media);
  f.raw.prepare('UPDATE media_uploads SET rights_confirmed=0 WHERE target_media_id=?').run(media);
  assert.ok([404, 409].includes((await f.post(updatedBody)).status));
  f.raw.prepare("UPDATE partner_messages SET status='active',version=version+1 WHERE id=?").run(partner);
  assert.ok([404, 409].includes((await f.post(partnerBody)).status));
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});

test('competing identical preparations create one durable inactive receipt', async t => {
  const f = await operationsFixture(t);
  const body = await f.input(seedPartner(f));
  const before = totals(f);
  const results = await Promise.all(Array.from({ length: 8 }, () => f.post(body)));
  assert.deepEqual(results.map(response => response.status).sort(), [200, 200, 200, 200, 200, 200, 200, 201]);
  const values = await Promise.all(results.map(response => response.json()));
  for (const value of values) assert.deepEqual(value.receipt, values[0].receipt);
  assert.equal(values.filter(value => !value.replayed).length, 1);
  assert.equal(totals(f).outbox_events, before.outbox_events + 1);
  assert.equal(totals(f).audit_events, before.audit_events + 1);
});

test('a changed partner payload cannot replace a committed receipt at the same source version', async t => {
  const f = await operationsFixture(t), id = seedPartner(f), body = await f.input(id);
  const first = await f.post(body); assert.equal(first.status, 201);
  const receipt = (await first.json()).receipt;
  const stored = f.raw.prepare('SELECT payload_json FROM outbox_events WHERE id=?').get(receipt.id);
  f.raw.prepare("UPDATE partner_messages SET headline='Different source at same version' WHERE id=?").run(id);
  const changed = await f.input(id);
  assert.equal(changed.sourceVersion, body.sourceVersion);
  assert.notEqual(changed.sourceSha256, body.sourceSha256);
  const response = await f.post(changed);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'PREPARATION_CONFLICT');
  assert.deepEqual(f.raw.prepare('SELECT payload_json FROM outbox_events WHERE id=?').get(receipt.id), stored);
  assert.deepEqual(totals(f), { audit_events: 1, outbox_events: 1 });
});

test('an atomic source race creates no receipt and does not rebase the stale command', async t => {
  const f = await operationsFixture(t);
  const id = seedPartner(f), body = await f.input(id);
  f.control.beforeBatch = () => f.raw.prepare("UPDATE partner_messages SET headline='Changed during preparation',version=version+1 WHERE id=?").run(id);
  const response = await f.post(body);
  assert.equal(response.status, 409, await response.clone().text());
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
  assert.equal(f.raw.prepare('SELECT version FROM partner_messages WHERE id=?').get(id).version, 2);
});

test('owner revocation between preflight and commit rejects the operation without either receipt record', async t => {
  const f = await operationsFixture(t), body = await f.input(seedPartner(f));
  f.control.beforeBatch = () => f.raw.exec("UPDATE organization_memberships SET status='revoked' WHERE id='operations_owner'");
  assert.equal((await f.post(body)).status, 403);
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});

test('failed receipt persistence rolls back and leaves the same command retryable', async t => {
  const f = await operationsFixture(t);
  const body = await f.input(seedPartner(f));
  f.raw.exec("CREATE TRIGGER operations_fail_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END");
  const response = await f.post(body);
  assert.equal(response.status, 503, await response.clone().text());
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
  f.raw.exec('DROP TRIGGER operations_fail_audit');
  assert.equal((await f.post(body)).status, 201);
});

test('every failed atomic statement and missing conditional write leaves neither receipt record', async t => {
  const f = await operationsFixture(t), body = await f.input(seedPartner(f));
  for (const index of [0, 1, 2]) {
    f.control.failAt = index;
    assert.equal((await f.post(body)).status, 503);
    assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
  }
  f.control.failAt = -1;
  for (const index of [0, 1]) {
    f.control.skipAt = index;
    assert.equal((await f.post(body)).status, 503);
    assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
  }
  f.control.skipAt = -1;
  assert.equal((await f.post(body)).status, 201);
});

test('outbox failure rolls back its audit and a lost committed response replays both records once', async t => {
  const f = await operationsFixture(t);
  const body = await f.input(seedPartner(f));
  f.raw.exec("CREATE TRIGGER operations_fail_outbox BEFORE INSERT ON outbox_events BEGIN SELECT RAISE(ABORT,'fixture outbox failure'); END");
  assert.equal((await f.post(body)).status, 503);
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
  f.raw.exec('DROP TRIGGER operations_fail_outbox');
  const originalBatch = f.db.batch;
  let loseOnce = true;
  f.db.batch = async statements => {
    const result = await originalBatch(statements);
    if (loseOnce) { loseOnce = false; throw Error('Fixture response lost after commit'); }
    return result;
  };
  const response = await f.post(body);
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await response.json()).replayed, true);
  assert.deepEqual(totals(f), { audit_events: 1, outbox_events: 1 });
});

test('distribution preparation rejects revoked plans, approvals, connections and suspended workspaces', async t => {
  const mutations = {
    plan(f, plan) { f.raw.prepare("UPDATE media_distribution_plans SET status='revoked',revoked_by=?,revoked_at='2026-10-07T00:00:00Z',revocation_reason='Fixture withdrawal',version=version+1 WHERE id=?").run(owner, plan.id); },
    approval(f, plan) { insert(f.raw, 'media_distribution_approval_events', { id: `${plan.id}_revocation`, organization_id: 'org_tngo',
      channel_id: f.channel.id, plan_id: plan.id, plan_version_id: plan.version, event_type: 'revoked', supersedes_approval_id: plan.approval,
      actor_email: owner, actor_role: 'platform_owner', policy_version: 'tngo-social-preflight-v1', evidence_sha256: 'e'.repeat(64), request_id: `${plan.id}_revoke_request` }); },
    connection(f, plan) { f.raw.prepare("UPDATE channel_distribution_connections SET status='revoked',revoked_by=?,revoked_at='2026-10-07T00:00:00Z',revocation_reason='Fixture withdrawal',version=version+1 WHERE id=?").run(owner, plan.connection); },
    workspace(f) { f.raw.prepare("UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?").run(f.channel.id); },
    sourceRights(f, plan) { f.raw.prepare('UPDATE media_uploads SET public_release_confirmed=0 WHERE target_media_id=?').run(plan.media); },
  };
  for (const [name, mutate] of Object.entries(mutations)) await t.test(name, async subtest => {
    const f = await operationsFixture(subtest), plan = await seedDistribution(f);
    const body = await f.input(plan.id);
    mutate(f, plan);
    assert.ok([404, 409].includes((await f.post(body)).status));
    const dashboard = await (await f.get()).json();
    assert.equal(dashboard.sources.some(source => source.id === plan.id), false);
    assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
  });
});

test('expired credentials or unavailable credentials permit only explicitly inactive unconfigured preparation', async t => {
  const mutations = {
    expiry(f, plan) { f.raw.prepare("UPDATE channel_distribution_connections SET token_expires_at='2000-01-01T00:00:00Z' WHERE id=?").run(plan.connection); },
    destroyed(f, plan) { f.raw.prepare("UPDATE channel_secret_versions SET ciphertext=NULL,kdf_salt=NULL,iv=NULL,destroyed_by=?,destroyed_at='2026-10-07T00:00:00Z',destruction_reason='Fixture destruction' WHERE id=?").run(owner, plan.secret); },
    error(f, plan) { f.raw.prepare("UPDATE channel_distribution_connections SET status='error',version=version+1 WHERE id=?").run(plan.connection); },
  };
  for (const [name, mutate] of Object.entries(mutations)) await t.test(name, async subtest => {
    const f = await operationsFixture(subtest), plan = await seedDistribution(f);
    mutate(f, plan);
    const dashboard = await (await f.get()).json();
    assert.equal(dashboard.sources.find(source => source.id === plan.id).accountReadiness, 'needs_configuration');
    const response = await f.post(await f.input(plan.id));
    assert.equal(response.status, 201, await response.clone().text());
    const receipt = (await response.json()).receipt;
    assert.equal(receipt.state, 'inactive');
    assert.equal(receipt.remoteConfirmation, 'not_requested');
    assert.equal(f.raw.prepare('SELECT topic FROM outbox_events').get().topic, 'tngo.odoo.operations.prepare.inactive');
  });
});

test('stored plan hash corruption never becomes an eligible distribution source', async t => {
  const f = await operationsFixture(t);
  const plan = await seedDistribution(f, { invalidHash: true });
  const response = await f.get(); assert.equal(response.status, 200);
  const dashboard = await response.json();
  assert.equal(dashboard.sources.some(source => source.id === plan.id), false);
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});

test('validly shaped but false approval, confirmation or tenant proofs cannot produce a preparation source', async t => {
  for (const [name, options] of Object.entries({
    approval: { invalidApprovalHash: true }, confirmation: { invalidConfirmationHash: true },
    tenant: { snapshotOverrides: { organizationId: 'org_other' } },
    channel: { snapshotOverrides: { channelId: 'different_channel' } },
  })) await t.test(name, async subtest => {
    const f = await operationsFixture(subtest), plan = await seedDistribution(f, options);
    const response = await f.get(); assert.equal(response.status, 200);
    const dashboard = await response.json();
    assert.equal(dashboard.sources.some(source => source.id === plan.id), false);
    assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
  });
});

test('replacing an archive after final confirmation invalidates the plan before reading and at commit', async t => {
  for (const race of [false, true]) await t.test(race ? 'during preparation' : 'before preparation', async subtest => {
    const f = await operationsFixture(subtest), plan = await seedDistribution(f);
    const body = await f.input(plan.id);
    const replaceArchive = () => f.raw.prepare('UPDATE media_assets SET sha256=? WHERE id=?').run('d'.repeat(64), `${plan.media}_asset`);
    if (race) f.control.beforeBatch = replaceArchive;
    else replaceArchive();
    assert.equal((await f.post(body)).status, 409);
    const response = await f.get(); assert.equal(response.status, 200);
    assert.equal((await response.json()).sources.some(source => source.id === plan.id), false);
    assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
  });
});

test('a connection revoked between preflight and commit atomically prevents inactive preparation', async t => {
  const f = await operationsFixture(t), plan = await seedDistribution(f);
  const body = await f.input(plan.id);
  f.control.beforeBatch = () => f.raw.prepare("UPDATE channel_distribution_connections SET status='revocation_pending',version=version+1 WHERE id=?").run(plan.connection);
  assert.equal((await f.post(body)).status, 409);
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});

test('preparation preserves existing delivery queues and generic audit records', async t => {
  const f = await operationsFixture(t), body = await f.input(seedPartner(f));
  insert(f.raw, 'outbox_events', { id: 'operations_unrelated_event', organization_id: 'org_tngo', topic: 'tngo.enquiry.export',
    aggregate_type: 'tngo_enquiry', aggregate_id: 'operations_unrelated_enquiry', payload_json: '{"fixture":true}', available_at: '2099-01-01T00:00:00Z' });
  const before = f.raw.prepare("SELECT * FROM outbox_events WHERE id='operations_unrelated_event'").get();
  const audits = f.raw.prepare("SELECT * FROM audit_events WHERE action<>'odoo.operations.prepare.inactive' ORDER BY id").all();
  assert.equal((await f.post(body)).status, 201);
  assert.deepEqual(f.raw.prepare("SELECT * FROM outbox_events WHERE id='operations_unrelated_event'").get(), before);
  assert.deepEqual(f.raw.prepare("SELECT * FROM audit_events WHERE action<>'odoo.operations.prepare.inactive' ORDER BY id").all(), audits);
});

test('newsletter preparation exposes aggregate consent only and rejects a stale opt-out snapshot', async t => {
  const f = await operationsFixture(t);
  insert(f.raw, 'newsletter_preferences', { id: 'operations_consent', organization_id: 'org_tngo', email: 'private-person@example.test',
    external_id: 'operations_private_consent', status: 'subscribed', version: 1, source: 'account',
    consent_text_version: 'tngo-newsletter-2026-10-07', request_sha256: 'a'.repeat(64) });
  const body = await f.input('current-newsletter', 'brand-campaign');
  assert.equal(body.sourceKind, 'newsletter_audience'); assert.equal(body.target, 'mailing.mailing');
  const dashboard = await (await f.get()).text();
  assert.doesNotMatch(dashboard, /private-person@example\.test|operations_private_consent/);
  f.raw.exec("UPDATE newsletter_preferences SET status='unsubscribed',version=version+1 WHERE id='operations_consent'");
  assert.equal((await f.post(body)).status, 409);
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});

test('newsletter fingerprints detect swapped consent states even when summed versions are unchanged', async t => {
  const f = await operationsFixture(t);
  for (const [id, status] of [['first', 'subscribed'], ['second', 'unsubscribed']]) {
    insert(f.raw, 'newsletter_preferences', { id: `operations_${id}`, organization_id: 'org_tngo', email: `${id}@example.test`,
      external_id: `operations_external_${id}`, status, version: 1, source: 'account',
      consent_text_version: 'tngo-newsletter-2026-10-07', request_sha256: 'a'.repeat(64) });
  }
  const body = await f.input('current-newsletter', 'brand-campaign');
  f.raw.exec("UPDATE newsletter_preferences SET status=CASE WHEN status='subscribed' THEN 'unsubscribed' ELSE 'subscribed' END");
  const changed = await f.input('current-newsletter', 'brand-campaign');
  assert.equal(changed.sourceVersion, body.sourceVersion);
  assert.notEqual(changed.sourceSha256, body.sourceSha256);
  assert.equal((await f.post(body)).status, 409);
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});

test('oversized streamed JSON is bounded by actual bytes even with a forged content length', async t => {
  const f = await operationsFixture(t);
  let cancelled = false, pulled = 0;
  const stream = new ReadableStream({
    pull(controller) { pulled++; controller.enqueue(new TextEncoder().encode('x'.repeat(4096))); },
    cancel() { cancelled = true; },
  });
  const incoming = new Request(`${origin}/api/studio/odoo-operations`, { method: 'POST', duplex: 'half',
    headers: { origin, 'content-type': 'application/json', 'content-length': '1' }, body: stream });
  const response = await f.runAsOwner(() => f.route.POST(incoming));
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
  assert.ok(pulled < 40, 'the handler must cancel a bounded stream rather than buffering indefinitely');
  assert.deepEqual(totals(f), { audit_events: 0, outbox_events: 0 });
});
