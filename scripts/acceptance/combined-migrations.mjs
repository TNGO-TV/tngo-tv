import {assertNightMigrationOrder} from '../../tests/helpers/migration-order.mjs';
// Local rehearsal only. Never connects to D1, R2 or a provider.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { getTableName, sql } from 'drizzle-orm';
import * as sqliteCore from 'drizzle-orm/sqlite-core';
import { insert, load } from '../../tests/helpers/studios-fixture.mjs';
import { seedPublishedPaidCourseWithCommerce } from '../../tests/support/academy-commerce-fixture.mjs';

const root = new URL('../../', import.meta.url);
const additions = [
  '0044_newsletter_preferences', '0045_channel_artwork_revisions',
  '0046_creator_submissions', '0047_academy_lesson_notes',
  '0048_academy_lesson_resume', '0049_academy_odoo_links',
  '0050_media_original_receipts', '0051_brand_capabilities', '0052_creator_public_profiles',
  '0053_creator_subscription_lifecycle', '0054_business_public_profiles', '0055_creator_media_publications',
  '0056_instructor_booking_usage', '0057_merchandise_commerce', '0058_channel_social_template_scope', '0059_merchandise_shipping', '0060_advertising_accounting', '0061_instructor_booking_payments', '0062_broadcast_original_capture', '0063_instructor_booking_operations', '0064_instructor_booking_mappings', '0065_broadcast_capture_control_attempts', '0066_merchandise_payment_operations', '0067_merchandise_refund_operations', '0068_merchandise_refund_credit_operations', '0069_odoo_backoffice_claims', '0070_sponsor_billing_orders', '0071_media_asset_mux_playback', '0072_news_articles', '0073_news_hero_images', '0074_brand_flares', '0075_brand_flare_visitors', '0076_watch_film_actions', '0077_watch_public_cache', '0078_home_news_calendar', '0079_academy_channel_scope', '0080_academy_odoo_additions', '0081_social_phase1', '0082_brand_channel_follows', '0083_social_stories_comments_settings',
];
const newTables = [
  'brandChannelFollows', 'watchFilmActions', 'watchPublicRevision',
  'newsletterPreferences', 'newsletterPreferenceReceipts',
  'channelArtworkApprovedVersions', 'channelArtworkRevocations',
  'creatorSubmissions', 'creatorSubmissionRevisions', 'creatorSubmissionEvents',
  'academyLessonNotes', 'academyLessonResume', 'academyOdooLinks',
  'academyOdooAnnotations', 'academyOdooInteractions', 'academyOdooViewEvents',
  'mediaOriginalUploads', 'mediaOriginalParts', 'mediaOriginalReceipts', 'mediaOriginalDeliveries', 'brandCapabilities',
  'creatorSubscriptions', 'creatorSubscriptionInvoices', 'creatorSubscriptionEvents', 'creatorSubscriptionCommands', 'creatorMediaPublications',
  'instructorBookingRecords', 'instructorBookingCancellations', 'instructorBookingUsage',
  'merchandiseCarts', 'merchandiseOrders', 'merchandiseOrderEvents', 'merchandiseShipping', 'merchandiseShippingEvents', 'advertisingAccountingContracts', 'advertisingAccountingObservations', 'instructorBookingPaymentContracts', 'instructorBookingPaymentObservations', 'broadcastCaptureSessions', 'broadcastCaptureReceipts', 'instructorBookingOperations', 'instructorBookingMappings', 'broadcastCaptureControlAttempts', 'merchandisePaymentOperations', 'merchandiseRefundOperations', 'merchandiseRefundCreditOperations',
];
const canonical = value => value.toLowerCase().replace(/["`]/g, '')
  .replace(/\b[a-z_][a-z_0-9]*\.(?=[a-z_])/g, '').replace(/\s+/g, '');
const definitions = db => db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
const tableColumns = (db, name) => db.prepare(`PRAGMA table_info("${name}")`).all().map(column => column.name);
// Later migrations may add columns; existing rows are compared on the columns they had before upgrade.
const rowSnapshot = (db, tables, columns = {}) => Object.fromEntries(tables.map(name => [name,
  db.prepare(`SELECT ${(columns[name] ?? ['*']).map(column => column === '*' ? '*' : `"${column}"`).join(',')} FROM "${name}"`).all().map(row => JSON.stringify(row)).sort(),
]));

function checkExpressions(statement) {
  const expressions = [];
  const pattern = /\bCHECK\s*\(/gi;
  while (pattern.exec(statement)) {
    const start = pattern.lastIndex;
    let depth = 1, quoted = false, end = start;
    for (; end < statement.length; end++) {
      const character = statement[end];
      if (character === "'") {
        if (quoted && statement[end + 1] === "'") { end++; continue; }
        quoted = !quoted;
      } else if (!quoted && character === '(') depth++;
      else if (!quoted && character === ')' && --depth === 0) break;
    }
    assert.equal(depth, 0, 'CHECK constraint must have balanced parentheses');
    expressions.push(canonical(statement.slice(start, end)));
    pattern.lastIndex = end + 1;
  }
  return expressions.sort();
}

async function compareSchema(db) {
  const schema = await load('db/schema.ts', { sql, ...sqliteCore });
  const dialect = new sqliteCore.SQLiteSyncDialect();
  const comparison = [];
  for (const exportName of newTables) {
    assert.ok(schema[exportName], `Schema export missing: ${exportName}`);
    const config = sqliteCore.getTableConfig(schema[exportName]);
    const primaryColumns = config.primaryKeys.flatMap(key => key.columns.map(column => column.name));
    const actualColumns = db.prepare(`PRAGMA table_info(${config.name})`).all().map(column => ({
      name: column.name, type: column.type, notnull: column.notnull, dflt_value: column.dflt_value, pk: column.pk,
    }));
    const expectedColumns = config.columns.map(column => ({
      name: column.name, type: column.getSQLType().toUpperCase(), notnull: Number(column.notNull),
      pk: column.primary ? 1 : Math.max(0, primaryColumns.indexOf(column.name) + 1),
      dflt_value: column.default === undefined ? null
        : typeof column.default === 'number' ? String(column.default)
          : typeof column.default === 'string' ? `'${column.default.replaceAll("'", "''")}'`
            : dialect.sqlToQuery(column.default).sql,
    }));
    assert.deepEqual(actualColumns, expectedColumns, `${config.name}: columns, defaults and primary key`);
    const foreignKeys = db.prepare(`PRAGMA foreign_key_list(${config.name})`).all().map(key => ({
      from: key.from, to: key.to, table: key.table,
      onDelete: key.on_delete.toLowerCase(), onUpdate: key.on_update.toLowerCase(),
    })).sort((a, b) => a.from.localeCompare(b.from) || a.table.localeCompare(b.table) || a.to.localeCompare(b.to));
    const expectedForeignKeys = config.foreignKeys.flatMap(key => {
      const reference = key.reference();
      return reference.columns.map((column, i) => ({ from: column.name, to: reference.foreignColumns[i].name,
        table: getTableName(reference.foreignTable), onDelete: key.onDelete ?? 'no action', onUpdate: key.onUpdate ?? 'no action' }));
    }).sort((a, b) => a.from.localeCompare(b.from) || a.table.localeCompare(b.table) || a.to.localeCompare(b.to));
    assert.deepEqual(foreignKeys, expectedForeignKeys, `${config.name}: foreign keys`);
    const indexes = db.prepare(`PRAGMA index_list(${config.name})`).all();
    const indexColumns = name => db.prepare(`PRAGMA index_xinfo(${name})`).all().filter(column => column.key)
      .map(column => canonical(column.name + (column.desc ? ' DESC' : '')));
    assert.deepEqual(indexes.filter(index => index.origin === 'c').map(index => ({ name: index.name,
      unique: Boolean(index.unique), columns: indexColumns(index.name),
      where: canonical(db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name=?").get(index.name).sql.match(/\bWHERE\s+(.+)$/is)?.[1]??"") })).sort((a, b) => a.name.localeCompare(b.name)),
    config.indexes.map(index => ({ name: index.config.name, unique: index.config.unique,
      columns: index.config.columns.map(column => canonical(column.name ?? dialect.sqlToQuery(column).sql)),
      where: index.config.where ? canonical(dialect.sqlToQuery(index.config.where).sql) : ""
    })).sort((a, b) => a.name.localeCompare(b.name)), `${config.name}: indexes`);
    // Drizzle retains column-level .unique() on columns rather than uniqueConstraints.
    const expectedUniqueConstraints = [
      ...config.uniqueConstraints.map(unique => unique.columns.map(column => canonical(column.name)).join(',')),
      ...config.columns.filter(column => column.isUnique).map(column => canonical(column.name)),
    ].sort();
    assert.deepEqual(indexes.filter(index => index.origin === 'u').map(index => indexColumns(index.name).join(',')).sort(),
      expectedUniqueConstraints, `${config.name}: unique constraints`);
    const statement = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(config.name).sql;
    assert.deepEqual(checkExpressions(statement), config.checks.map(check => canonical(dialect.sqlToQuery(check.value).sql)).sort(),
      `${config.name}: CHECK expressions`);
    comparison.push({ table: config.name, columns: actualColumns.length, foreignKeys: foreignKeys.length,
      indexes: config.indexes.length, uniqueConstraints: expectedUniqueConstraints.length, checks: config.checks.length });
  }
  assert.ok(schema.channelArtworkPublicVersions, 'Schema must retain the public artwork view declaration');
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='view' AND name='channel_artwork_public_versions'").get().n, 1);
  return comparison;
}

function adapter(raw) {
  class Statement {
    constructor(statement, args = []) { this.statement = statement; this.args = args; }
    bind(...args) { return new Statement(this.statement, args); }
    async first() { return raw.prepare(this.statement).get(...this.args) ?? null; }
    async all() { return { results: raw.prepare(this.statement).all(...this.args) }; }
    async run() { return { success: true, meta: { changes: Number(raw.prepare(this.statement).run(...this.args).changes) } }; }
  }
  return { prepare: statement => new Statement(statement), async batch(statements) {
    raw.exec('BEGIN IMMEDIATE');
    try { const result = []; for (const statement of statements) result.push(await statement.run()); raw.exec('COMMIT'); return result; }
    catch (error) { raw.exec('ROLLBACK'); throw error; }
  } };
}

async function seedUpgrade(raw) {
  seedPublishedPaidCourseWithCommerce(raw, { legacyAcademyChannel: true });
  raw.exec("UPDATE academy_courses SET paywall_enabled=0,version=version+1,updated_by='owner@tngo.test' WHERE programme_id='stripe_paid_course'");
  insert(raw, 'academy_enrollments', { id: 'migration_enrollment', organization_id: 'org_tngo', course_id: 'stripe_paid_course',
    account_user_id: 'migration_learner', user_email: 'learner@example.test', created_by: 'learner@example.test', updated_by: 'learner@example.test' });
  insert(raw, 'academy_lesson_progress', { id: 'migration_progress', organization_id: 'org_tngo', enrollment_id: 'migration_enrollment',
    lesson_episode_id: 'stripe_lesson', status: 'completed', progress_percent: 100, last_event_id: 'migration_event',
    last_event_sha256: 'e'.repeat(64), occurred_at: '2026-10-01T12:00:00Z', started_at: '2026-10-01T12:00:00Z', completed_at: '2026-10-01T12:00:00Z' });
  insert(raw, 'channels', { id: 'migration_brand', organization_id: 'org_tngo', slug: 'migration-brand', name: 'Migration Brand',
    channel_type: 'manufacturer', verification_status: 'pending', publishing_status: 'draft' });
  insert(raw, 'channel_studio_workspaces', { channel_id: 'migration_brand', organization_id: 'org_tngo', status: 'active',
    template_key: 'standard_channel_v1', template_version: 1, terms_version: 'manufacturer_media_terms_v1', created_by: 'owner@tngo.test', updated_by: 'owner@tngo.test' });
  const dependencies = { getD1: () => adapter(raw), requestId: () => crypto.randomUUID(),
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    ...await load('lib/server/crypto.ts') };
  Object.assign(dependencies, await load('lib/server/brand-studio.ts', dependencies), await load('lib/domain/channel-studio.ts'));
  const profile = await load('lib/server/brand-public-profiles.ts', dependencies);
  for (const [slot, status] of [['logo_on_light', 'approved'], ['channel_hero', 'approved'], ['channel_hero_mobile', 'approved'],
    ['compact_mark', 'pending_review'], ['logo_on_dark', 'hidden']]) {
    const spec = dependencies.CHANNEL_ARTWORK_SPECS.find(candidate => candidate.slot === slot);
    insert(raw, 'media_assets', { id: `migration_asset_${slot}`, organization_id: 'org_tngo', kind: 'channel_artwork',
      storage_key: `private/migration/${slot}`, sha256: 'a'.repeat(64), status: 'ready', archive_provider: 'r2_owned', mime_type: 'image/png', byte_size: 16 });
    insert(raw, 'channel_artwork_assets', { id: `migration_art_${slot}`, organization_id: 'org_tngo', channel_id: 'migration_brand',
      slot, asset_id: `migration_asset_${slot}`, width: spec.width, height: spec.height, alt_text: `Approved ${slot}`, status,
      submitted_by: 'owner@tngo.test', reviewed_by: status === 'approved' ? 'owner@tngo.test' : null,
      reviewed_at: status === 'approved' ? '2026-10-01T12:00:00Z' : null });
  }
  const request = new Request('https://fixture.test/profile');
  await profile.saveBrandPublicProfile('migration_brand', 'owner@tngo.test', request, { expectedVersion: 0,
    description: 'Preserved published manufacturer.', officialContactUrl: 'https://manufacturer.example/contact',
    recipients: [{ id: 'sales', label: 'Sales', email: 'sales@example.test' }] });
  await profile.reviewBrandPublicProfile('migration-brand', 'owner@tngo.test', request, { expectedVersion: 1,
    action: 'publish', officialChannelDisclosure: 'Official Migration Brand channel.' });
  for (const id of ['migration_manufacturer_enquiry', 'migration_tngo_enquiry']) {
    insert(raw, 'brand_enquiries', { id, public_reference: id, organization_id: 'org_tngo', channel_id: 'migration_brand',
      recipient_label: 'Sales', recipient_email: 'sales@example.test', sender_name: 'Migration fixture', reply_email: 'person@example.test',
      subject: 'Preserved enquiry', message: 'Existing private request.', message_sha256: 'b'.repeat(64),
      create_idempotency_key: id, create_request_sha256: 'c'.repeat(64), consent_confirmed: 1 });
  }
  insert(raw, 'audit_events', { id: 'migration_routing_audit', organization_id: 'org_tngo', actor_email: 'person@example.test',
    action: 'tngo_enquiry.routed', entity_type: 'brand_enquiry', entity_id: 'migration_tngo_enquiry',
    request_id: 'migration_request', payload_json: '{"synthetic":true}' });
  insert(raw, 'tngo_enquiry_routing', { organization_id: 'org_tngo', enquiry_id: 'migration_tngo_enquiry', enquiry_version: 1,
    schema_version: 1, destination: 'tngo', route_id: 'tngo.advertising', consent_confirmed: 1,
    recorded_at: '2026-10-01T12:00:00Z', source_request_sha256: 'c'.repeat(64), audit_event_id: 'migration_routing_audit' });
  insert(raw, 'outbox_events', { id: 'migration_outbox', organization_id: 'org_tngo', topic: 'tngo.enquiry.created',
    aggregate_type: 'brand_enquiry', aggregate_id: 'migration_tngo_enquiry', payload_json: '{"id":"migration_tngo_enquiry","version":1}',
    available_at: '2026-10-01T12:00:00Z' });
  insert(raw, 'official_channel_media', { id: 'migration_private_video', organization_id: 'org_tngo', channel_id: 'migration_brand',
    title: 'Preserved private video', collection: 'Private fixtures', media_kind: 'video', source_provider: 'google_drive',
    source_file_id: 'migration-private-source', inclusion_status: 'included_private', release_status: 'draft_only', automatic_publish: 0, automatic_syndication: 0 });
  return profile;
}

async function exerciseArtwork(raw, profile) {
  const publication = raw.prepare("SELECT published_json FROM channel_public_profiles WHERE channel_id='migration_brand'").get().published_json;
  const snapshot = JSON.parse(publication);
  assert.equal(snapshot.artwork.length, 3);
  const history = raw.prepare('SELECT * FROM channel_artwork_approved_versions ORDER BY id').all();
  assert.equal(history.length, 3, 'Only approved baseline revisions are backfilled');
  for (const artwork of snapshot.artwork) {
    const row = history.find(candidate => candidate.id === artwork.id);
    assert.equal(row.version, artwork.version); assert.equal(row.asset_id, artwork.assetId);
    assert.equal(row.alt_text, artwork.alt); assert.equal(row.reviewed_by, artwork.reviewedBy); assert.equal(row.reviewed_at, artwork.reviewedAt);
  }
  const beforeProfile = await profile.getPublishedBrandProfile('migration-brand');
  const beforeAsset = await profile.getPublishedBrandArtwork('migration-brand', 'channel_hero');
  assert.ok(beforeProfile, 'Existing published profile still resolves after backfill');
  assert.equal(beforeAsset.storageKey, 'private/migration/channel_hero');
  const trigger = name => raw.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name).sql;
  assert.match(trigger('channel_artwork_bytes_immutable'), /channel_artwork_approved_versions/);
  assert.match(trigger('official_media_editorial_brand_artwork_insert'), /channel_artwork_public_versions/);
  insert(raw, 'media_assets', { id: 'migration_replacement_asset', organization_id: 'org_tngo', kind: 'channel_artwork',
    storage_key: 'private/migration/replacement', sha256: 'f'.repeat(64), status: 'ready', archive_provider: 'r2_owned', mime_type: 'image/png', byte_size: 20 });
  raw.exec("UPDATE channel_artwork_assets SET asset_id='migration_replacement_asset',status='pending_review',reviewed_by=NULL,reviewed_at=NULL,version=version+1 WHERE id='migration_art_channel_hero'");
  assert.deepEqual(await profile.getPublishedBrandProfile('migration-brand'), beforeProfile, 'Working replacement must preserve the exact publication');
  assert.deepEqual(await profile.getPublishedBrandArtwork('migration-brand', 'channel_hero'), beforeAsset);
  assert.throws(() => raw.exec("UPDATE media_assets SET storage_key='private/changed' WHERE id='migration_asset_channel_hero'"), /immutable/,
    'Historical published bytes stay immutable after the working slot points elsewhere');
  raw.exec("UPDATE channel_artwork_assets SET status='approved',reviewed_by='owner@tngo.test',reviewed_at='2026-10-07T12:00:00Z',version=version+1 WHERE id='migration_art_channel_hero'");
  assert.equal(raw.prepare("SELECT count(*) AS n FROM channel_artwork_approved_versions WHERE id='migration_art_channel_hero'").get().n, 2);
  assert.deepEqual(await profile.getPublishedBrandArtwork('migration-brand', 'channel_hero'), beforeAsset, 'Replacement review cannot silently replace publication');
  raw.exec("UPDATE channel_artwork_assets SET status='hidden',version=version+1 WHERE id='migration_art_channel_hero'");
  assert.equal(raw.prepare("SELECT count(*) AS n FROM channel_artwork_revocations WHERE artwork_id='migration_art_channel_hero'").get().n, 2);
  assert.equal(await profile.getPublishedBrandProfile('migration-brand'), null);
  assert.equal(await profile.getPublishedBrandArtwork('migration-brand', 'channel_hero'), null);
  raw.exec("UPDATE channel_artwork_assets SET status='approved',reviewed_by='owner@tngo.test',reviewed_at='2026-10-07T12:01:00Z',version=version+1 WHERE id='migration_art_channel_hero'");
  assert.equal(await profile.getPublishedBrandProfile('migration-brand'), null, 'A later approval does not undo revocation of the published revision');
  assert.equal(raw.prepare("SELECT published_json FROM channel_public_profiles WHERE channel_id='migration_brand'").get().published_json, publication);
  assert.throws(() => raw.exec('UPDATE channel_artwork_approved_versions SET alt_text=alt_text'), /immutable/);
  assert.throws(() => raw.exec('DELETE FROM channel_artwork_revocations'), /cannot be deleted/);
  return { approvedBackfill: history.length, unpublishedRowsExcluded: 2, exactPublicationSurvivesReplacement: true,
    historicalBytesImmutable: true, hideRevokesBothApprovals: true, laterApprovalCannotRestoreRevokedPublication: true };
}

export async function rehearseCombinedInvitationMigrations() {
  const journal = JSON.parse(await readFile(new URL('drizzle/meta/_journal.json', root), 'utf8'));
  const numbered = (await readdir(new URL('drizzle/', root))).filter(name => /^\d+.*\.sql$/.test(name)).sort();
  assertNightMigrationOrder(numbered);
  const historical=numbered.filter(name=>Number(name.slice(0,4))<100),night=numbered.filter(name=>Number(name.slice(0,4))>=100);
  for(const name of night)assert.ok(/^\d{4}_/.test(name)&&Number(name.slice(0,4))<=159,'Night-run migrations must use assigned ranges 0100–0159');
  assert.deepEqual(journal.entries.map(entry => entry.idx), journal.entries.map((_, index) => index), 'Migration indexes must be unique and contiguous');
  const journalFiles = journal.entries.map(entry => `${entry.tag}.sql`);
  assert.deepEqual(journalFiles.filter(name => Number(name.slice(0, 4)) < 100), historical, 'Journal must list every historical migration in order');
  assert.deepEqual(journalFiles, numbered.filter(name => journalFiles.includes(name)), 'Journal entries must exist and follow file order');
  assert.equal(new Set(numbered.map(name => name.slice(0, 4))).size, numbered.length, 'Migration numbers must be unique');
  const journalTags = journal.entries.map(entry => entry.tag);
  assert.deepEqual(journalTags.slice(44).filter(tag => Number(tag.slice(0, 4)) < 100), additions, 'This receipt covers every registered combined Beta migration');
  assert.deepEqual(journalTags.filter(tag => Number(tag.slice(0, 4)) >= 100), night.map(name => name.replace(/\.sql$/, '')), 'Journal must list every night-run migration in file order');
  const files = await Promise.all(numbered.map(async name => ({ path: `drizzle/${name}`, sql: await readFile(new URL(`drizzle/${name}`, root), 'utf8') })));
  const fresh = new DatabaseSync(':memory:'), upgrade = new DatabaseSync(':memory:');
  try {
    for (const db of [fresh, upgrade]) db.exec('PRAGMA foreign_keys=ON');
    // Each numbered SQL is executed once per database; historical evidence copies are never applied.
    for (const file of files) fresh.exec(file.sql);
    for (const file of files.slice(0, 44)) upgrade.exec(file.sql);
    const profile = await seedUpgrade(upgrade);
    const existingTables = upgrade.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(table => table.name);
    const baselineColumns = Object.fromEntries(existingTables.map(name => [name, tableColumns(upgrade, name)]));
    const before = rowSnapshot(upgrade, existingTables, baselineColumns);
    for (const file of files.slice(44)) upgrade.exec(file.sql);
    const after = rowSnapshot(upgrade, existingTables, baselineColumns);
    const addedChannels = after.channels.filter(row => !before.channels.includes(row)).map(row => JSON.parse(row));
    assert.deepEqual(addedChannels.map(row => row.slug).sort(), ['advanced-skills', 'firearms-101', 'gunsmith', 'skills-and-training', 'sport-shooting']);
    for (const row of addedChannels) {
      assert.equal(row.organization_id, 'org_tngo');
      assert.equal(row.channel_type, 'platform');
      assert.equal(row.publishing_status, 'active');
    }
    after.channels = after.channels.filter(row => before.channels.includes(row));
    assert.deepEqual(after, before, 'Every existing table and row must be preserved by upgrade');
    assert.deepEqual(definitions(upgrade), definitions(fresh), 'Fresh and populated upgrade definitions must match');
    for (const name of ['newsletter_preferences', 'newsletter_preference_receipts', 'creator_submissions', 'creator_submission_revisions',
      'creator_submission_events', 'academy_lesson_notes', 'academy_lesson_resume', 'academy_odoo_links', 'channel_artwork_revocations',
      'media_original_uploads', 'media_original_parts', 'media_original_receipts', 'media_original_deliveries', 'brand_capabilities',
      'creator_subscriptions', 'creator_subscription_invoices', 'creator_subscription_events', 'creator_subscription_commands', 'creator_media_publications',
      'instructor_booking_records', 'instructor_booking_cancellations', 'instructor_booking_usage',
      'merchandise_carts', 'merchandise_orders', 'merchandise_order_events', 'merchandise_shipping', 'merchandise_shipping_events', 'advertising_accounting_contracts', 'advertising_accounting_observations', 'instructor_booking_payment_contracts', 'instructor_booking_payment_observations', 'broadcast_capture_sessions', 'broadcast_capture_receipts', 'instructor_booking_operations']) {
      assert.equal(upgrade.prepare(`SELECT count(*) AS n FROM ${name}`).get().n, 0, `${name}: migration must not fabricate subscriptions, attachments, notes or review receipts`);
    }
    assert.equal(upgrade.prepare("SELECT count(*) AS n FROM tngo_enquiry_routing WHERE enquiry_id='migration_manufacturer_enquiry'").get().n, 0,
      'Existing manufacturer requests must not acquire TNGo routing');
    const schema = await compareSchema(upgrade);
    const artwork = await exerciseArtwork(upgrade, profile);
    for (const db of [fresh, upgrade]) {
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
      assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    }
    return {
      scope: 'Local isolated SQLite only; no D1 connection, providers or migration deployment',
      numberedMigrations: files.length, baselineLastMigration: 43, integratedMigrations: [...additions,...night.map(name=>name.replace(/\.sql$/,''))],
      journalMatchesHistoricalFiles: true, nightRunMigrations: night, eachNumberedMigrationAppliedOnce: true,
      existingTablesPreserved: existingTables.length,
      existingRowsPreserved: Object.values(before).reduce((total, rows) => total + rows.length, 0),
      fixtures: ['published course and lesson', 'test-only commerce', 'learner enrollment and completed progress',
        'published brand snapshot and exact approved artwork', 'pending and hidden artwork', 'private video',
        'manufacturer and explicitly routed TNGo enquiries', 'audit and outbox'],
      freshAndUpgradeDefinitionsMatch: true, foreignKeyViolations: 0, integrityCheck: 'ok',
      drizzleMetadataMatches: schema, artwork,
      files: files.map(file => ({ path: file.path, sha256: createHash('sha256').update(file.sql).digest('hex') })),
    };
  } finally { fresh.close(); upgrade.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await rehearseCombinedInvitationMigrations(), null, 2));
}
