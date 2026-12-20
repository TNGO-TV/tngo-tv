import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationRoot = path.join(projectRoot, "drizzle");
const read = (relative) => readFile(path.join(projectRoot, relative), "utf8");

const brandStudioTables = [
  "channel_invitations",
  "channel_memberships",
  "channel_social_links",
  "channel_secret_versions",
  "channel_distribution_connections",
  "channel_distribution_destinations",
  "channel_oauth_states",
  "media_distribution_plans",
  "media_distribution_plan_versions",
  "media_distribution_plan_version_destinations",
  "media_distribution_approval_events",
  "media_distribution_final_confirmations",
  "channel_audit_events",
];

const requiredTriggers = [
  "channel_invitations_tenant_insert",
  "channel_invitations_tenant_update",
  "channel_invitations_transition_guard",
  "channel_invitations_no_delete",
  "channel_memberships_tenant_insert",
  "channel_memberships_tenant_update",
  "channel_memberships_transition_guard",
  "channel_memberships_active_brand_insert",
  "channel_memberships_active_brand_update",
  "channel_memberships_no_delete",
  "channel_social_links_tenant_insert",
  "channel_social_links_tenant_update",
  "channel_social_links_public_brand_insert",
  "channel_social_links_public_brand_update",
  "channel_secret_versions_tenant_insert",
  "channel_secret_versions_oauth_lifecycle_insert",
  "channel_secret_versions_destroy_only",
  "channel_secret_versions_no_delete",
  "channel_distribution_connections_tenant_insert",
  "channel_distribution_connections_tenant_update",
  "channel_distribution_destinations_tenant_insert",
  "channel_distribution_destinations_tenant_update",
  "channel_distribution_destinations_readiness_insert",
  "channel_distribution_destinations_readiness_update",
  "channel_oauth_states_tenant_insert",
  "channel_oauth_states_tenant_update",
  "channel_oauth_states_transition_guard",
  "media_distribution_plans_tenant_insert",
  "media_distribution_plans_tenant_update",
  "media_distribution_plans_transition_guard",
  "media_distribution_plan_versions_tenant_insert",
  "media_distribution_plan_versions_no_update",
  "media_distribution_plan_versions_no_delete",
  "media_distribution_plan_version_destinations_tenant_insert",
  "media_distribution_plan_version_destinations_no_update",
  "media_distribution_plan_version_destinations_no_delete",
  "media_distribution_approval_events_tenant_insert",
  "media_distribution_approval_events_no_update",
  "media_distribution_approval_events_no_delete",
  "media_distribution_final_confirmations_tenant_insert",
  "media_distribution_final_confirmations_no_update",
  "media_distribution_final_confirmations_no_delete",
  "channel_audit_events_tenant_insert",
  "channel_audit_events_youtube_oauth_connected_guard",
  "channel_audit_events_manual_destination_secured_guard",
  "channel_audit_events_no_update",
  "channel_audit_events_no_delete",
];

async function migrationFiles() {
  return (await readdir(migrationRoot)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
}

async function applyMigration(db, name) {
  const source = await readFile(path.join(migrationRoot, name), "utf8");
  const statements = source
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter(Boolean);
  for (const [index, statement] of statements.entries()) {
    try {
      db.exec(statement);
    } catch (error) {
      throw new Error(`${name} statement ${index + 1} failed: ${error.message}`, {
        cause: error,
      });
    }
  }
}

async function openMigratedDatabase({ replayVersion29 = false } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const files = (await migrationFiles()).filter((name) => name < "0019_");
  assert.deepEqual(
    files.map((name) => name.slice(0, 4)),
    Array.from({ length: 19 }, (_, index) => String(index).padStart(4, "0")),
    "the focused release test expects the complete 0000-0018 chain",
  );
  for (const name of files) await applyMigration(db, name);
  if (replayVersion29) await applyMigration(db, "0013_brand_studio_distribution.sql");
  return db;
}

function expectDatabaseRejection(action, pattern) {
  assert.throws(action, (error) => {
    assert.match(String(error?.message ?? error), pattern);
    return true;
  });
}

function insertOrganization(db, id, slug) {
  db.prepare("INSERT INTO organizations (id, slug, name, kind) VALUES (?, ?, ?, 'platform')").run(
    id,
    slug,
    slug,
  );
}

function insertBrandChannel(db, id, organizationId, slug) {
  db.prepare(
    `
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type,
       verification_status, publishing_status)
    VALUES (?, ?, ?, ?, 'manufacturer', 'verified', 'active')
  `,
  ).run(id, organizationId, slug, slug);
}

async function readSourceTree(relativeRoot) {
  const absoluteRoot = path.join(projectRoot, relativeRoot);
  const sources = [];
  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(target);
      else if (/\.(?:ts|tsx|mjs)$/.test(entry.name)) sources.push(await readFile(target, "utf8"));
    }
  }
  await visit(absoluteRoot);
  return sources.join("\n");
}

test("Version 29 applies the fresh migration chain, replays safely, and installs every guarded table", async () => {
  const [db, migration] = await Promise.all([
    openMigratedDatabase({ replayVersion29: true }),
    read("drizzle/0013_brand_studio_distribution.sql"),
  ]);
  try {
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => row.name),
    );
    for (const table of brandStudioTables) assert.ok(tables.has(table), `missing ${table}`);

    const triggers = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'")
        .all()
        .map((row) => row.name),
    );
    for (const trigger of requiredTriggers) assert.ok(triggers.has(trigger), `missing ${trigger}`);
    for (const table of brandStudioTables) {
      const ownedTriggers = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ?")
        .all(table);
      assert.ok(ownedTriggers.length > 0, `${table} must have a database guard`);
    }

    assert.ok(!tables.has("media_distribution_jobs"));
    assert.doesNotMatch(migration, /media_distribution_jobs|distribution_execution|dispatch_jobs/i);
    assert.doesNotMatch(
      migration,
      /provider\s*=\s*['\"]tngo['\"]|['\"]tngo['\"]\s*,\s*['\"]owned['\"]/i,
    );
    assert.doesNotMatch(
      migration,
      /INSERT\s+(?:OR\s+\w+\s+)?INTO/i,
      "0013 must not seed providers or jobs",
    );

    const membershipColumns = db.prepare("PRAGMA table_info(channel_memberships)").all();
    const accountUserIdColumn = membershipColumns.find((row) => row.name === "account_user_id");
    assert.ok(accountUserIdColumn, "channel memberships must bind the authenticated account id");
    assert.equal(accountUserIdColumn.notnull, 1);

    const connectionColumns = db
      .prepare("PRAGMA table_info(channel_distribution_connections)")
      .all()
      .map((row) => row.name);
    const destinationColumns = db
      .prepare("PRAGMA table_info(channel_distribution_destinations)")
      .all()
      .map((row) => row.name);
    assert.ok(connectionColumns.includes("current_secret_ref"));
    assert.ok(destinationColumns.includes("secret_ref"));
    assert.ok(!connectionColumns.includes("secret_ciphertext"));
    assert.ok(!destinationColumns.some((name) => /stream_key|ciphertext|password/i.test(name)));

    const indexes = new Map(
      db
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL")
        .all()
        .map((row) => [row.name, row.sql]),
    );
    assert.match(
      indexes.get("channel_memberships_open_account_unique") ?? "",
      /\(`channel_id`,`account_user_id`\).*status.*'active'/i,
    );
    assert.match(
      indexes.get("channel_distribution_connections_external_unique") ?? "",
      /\(`organization_id`,`provider`,`external_account_ref`\).*external_account_ref.*NOT NULL/i,
    );
    assert.match(
      migration,
      /media_distribution_plans_source_check[\s\S]*?'vod_publish'[\s\S]*?media_id[\s\S]*?live_event_id[\s\S]*?'live_simulcast'/,
    );
  } finally {
    db.close();
  }
});

test("invitation activation is hashed, exact-email, single-use, channel-only, and cross-channel writes are rejected", async () => {
  const db = await openMigratedDatabase();
  try {
    insertOrganization(db, "v29_org", "v29-org");
    insertOrganization(db, "v29_other_org", "v29-other-org");
    insertBrandChannel(db, "v29_channel_a", "v29_org", "v29-a");
    insertBrandChannel(db, "v29_channel_b", "v29_org", "v29-b");
    insertBrandChannel(db, "v29_channel_other", "v29_other_org", "v29-other");

    const rawToken = "A".repeat(43);
    const tokenSha256 = createHash("sha256").update(rawToken).digest("hex");
    db.prepare(
      `
      INSERT INTO channel_invitations
        (id, organization_id, channel_id, invited_email, role, token_sha256,
         status, expires_at, invited_by)
      VALUES ('v29_invite', 'v29_org', 'v29_channel_a', 'admin@example.com',
              'brand_admin', ?, 'pending', '2099-01-01T00:00:00.000Z', 'owner@example.com')
    `,
    ).run(tokenSha256);
    const storedInvitation = db
      .prepare(
        "SELECT token_sha256 AS tokenSha256 FROM channel_invitations WHERE id = 'v29_invite'",
      )
      .get();
    assert.equal(storedInvitation.tokenSha256, tokenSha256);
    assert.notEqual(storedInvitation.tokenSha256, rawToken);

    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        UPDATE channel_invitations
        SET status = 'accepted', accepted_by = 'wrong@example.com',
            accepted_at = '2026-08-31T00:00:00.000Z'
        WHERE id = 'v29_invite' AND status = 'pending'
      `,
          )
          .run(),
      /channel_invitations_resolution_check|constraint failed/i,
    );
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO channel_memberships
          (id, organization_id, channel_id, user_email, account_user_id, role, status,
           invitation_id, invited_by, invited_at, activated_by, activated_at)
        VALUES ('v29_too_early', 'v29_org', 'v29_channel_a', 'admin@example.com', 'acct_admin',
                'brand_admin', 'active', 'v29_invite', 'owner@example.com',
                '2026-08-31T00:00:00.000Z', 'admin@example.com', '2026-08-31T00:00:00.000Z')
      `,
          )
          .run(),
      /membership tenant or invitation mismatch/i,
    );

    const acceptedAt = "2026-08-31T00:00:00.000Z";
    const firstUse = db
      .prepare(
        `
      UPDATE channel_invitations
      SET status = 'accepted', accepted_by = 'admin@example.com', accepted_at = ?,
          version = version + 1, updated_at = ?
      WHERE id = 'v29_invite' AND invited_email = 'admin@example.com'
        AND token_sha256 = ? AND status = 'pending' AND expires_at > ?
    `,
      )
      .run(acceptedAt, acceptedAt, tokenSha256, acceptedAt);
    assert.equal(Number(firstUse.changes), 1);

    db.prepare(
      `
      INSERT INTO channel_memberships
        (id, organization_id, channel_id, user_email, account_user_id, role, status,
         invitation_id, invited_by, invited_at, activated_by, activated_at)
      VALUES ('v29_member', 'v29_org', 'v29_channel_a', 'admin@example.com', 'acct_admin',
              'brand_admin', 'active', 'v29_invite', 'owner@example.com',
              ?, 'admin@example.com', ?)
    `,
    ).run(acceptedAt, acceptedAt);
    assert.deepEqual(
      {
        ...db
          .prepare(
            `
        SELECT user_email AS userEmail, account_user_id AS accountUserId
        FROM channel_memberships WHERE id = 'v29_member'
      `,
          )
          .get(),
      },
      { userEmail: "admin@example.com", accountUserId: "acct_admin" },
    );

    const secondUse = db
      .prepare(
        `
      UPDATE channel_invitations
      SET status = 'accepted', accepted_by = 'admin@example.com', accepted_at = ?
      WHERE id = 'v29_invite' AND token_sha256 = ? AND status = 'pending'
    `,
      )
      .run(acceptedAt, tokenSha256);
    assert.equal(Number(secondUse.changes), 0);
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO channel_memberships
          (id, organization_id, channel_id, user_email, account_user_id, role, status,
           invitation_id, invited_by, invited_at, activated_by, activated_at)
        VALUES ('v29_member_again', 'v29_org', 'v29_channel_a', 'admin@example.com', 'acct_admin',
                'brand_admin', 'active', 'v29_invite', 'owner@example.com',
                ?, 'admin@example.com', ?)
      `,
          )
          .run(acceptedAt, acceptedAt),
      /UNIQUE constraint failed/i,
    );
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO channel_memberships
          (id, organization_id, channel_id, user_email, account_user_id, role, status,
           invitation_id, invited_by, invited_at, activated_by, activated_at)
        VALUES ('v29_cross_member', 'v29_org', 'v29_channel_b', 'admin@example.com', 'acct_admin',
                'brand_admin', 'active', 'v29_invite', 'owner@example.com',
                ?, 'admin@example.com', ?)
      `,
          )
          .run(acceptedAt, acceptedAt),
      /membership tenant or invitation mismatch/i,
    );

    db.prepare(
      `
      INSERT INTO channel_invitations
        (id, organization_id, channel_id, invited_email, role, token_sha256,
         status, expires_at, invited_by, accepted_by, accepted_at)
      VALUES ('v29_alias_invite', 'v29_org', 'v29_channel_a', 'alias@example.com',
              'brand_viewer', ?, 'accepted', '2099-01-01T00:00:00.000Z',
              'owner@example.com', 'alias@example.com', ?)
    `,
    ).run("2".repeat(64), acceptedAt);
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO channel_memberships
          (id, organization_id, channel_id, user_email, account_user_id, role, status,
           invitation_id, invited_by, invited_at, activated_by, activated_at)
        VALUES ('v29_alias_member', 'v29_org', 'v29_channel_a', 'alias@example.com',
                'acct_admin', 'brand_viewer', 'active', 'v29_alias_invite',
                'owner@example.com', ?, 'alias@example.com', ?)
      `,
          )
          .run(acceptedAt, acceptedAt),
      /UNIQUE constraint failed/i,
    );

    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO channel_social_links
          (id, organization_id, channel_id, provider, label, profile_url, created_by, updated_by)
        VALUES ('v29_cross_social', 'v29_org', 'v29_channel_other', 'website',
                'Official site', 'https://example.com', 'owner@example.com', 'owner@example.com')
      `,
          )
          .run(),
      /social link tenant mismatch/i,
    );

    db.prepare(
      `
      INSERT INTO channel_distribution_connections
        (id, organization_id, channel_id, provider, display_name, auth_mode,
         status, external_account_ref, capabilities_json, created_by, updated_by)
      VALUES ('v29_connection', 'v29_org', 'v29_channel_a', 'facebook',
              'Facebook Live', 'manual_live', 'connected', 'facebook-account-42',
              '["live_simulcast"]', 'admin@example.com', 'admin@example.com')
    `,
    ).run();
    assert.deepEqual(
      {
        ...db
          .prepare(
            `
        SELECT provider, auth_mode AS authMode, capabilities_json AS capabilitiesJson
        FROM channel_distribution_connections WHERE id = 'v29_connection'
      `,
          )
          .get(),
      },
      { provider: "facebook", authMode: "manual_live", capabilitiesJson: '["live_simulcast"]' },
    );
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO channel_distribution_connections
          (id, organization_id, channel_id, provider, display_name, auth_mode,
           status, external_account_ref, created_by, updated_by)
        VALUES ('v29_duplicate_identity', 'v29_org', 'v29_channel_b', 'facebook',
                'Same external account', 'manual_live', 'connected', 'facebook-account-42',
                'admin@example.com', 'admin@example.com')
      `,
          )
          .run(),
      /UNIQUE constraint failed/i,
    );
    db.prepare(
      `
      INSERT INTO channel_distribution_connections
        (id, organization_id, channel_id, provider, display_name, auth_mode,
         status, external_account_ref, created_by, updated_by)
      VALUES ('v29_other_org_identity', 'v29_other_org', 'v29_channel_other', 'facebook',
              'Other tenant account', 'manual_live', 'connected', 'facebook-account-42',
              'owner@example.com', 'owner@example.com')
    `,
    ).run();
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO channel_distribution_destinations
          (id, organization_id, channel_id, connection_id, external_destination_ref,
           destination_type, display_name, status, created_by, updated_by)
        VALUES ('v29_cross_destination', 'v29_org', 'v29_channel_b', 'v29_connection',
                'manual:wrong', 'live_endpoint', 'Wrong channel', 'ready',
                'admin@example.com', 'admin@example.com')
      `,
          )
          .run(),
      /destination (?:tenant, connection, or secret mismatch|readiness requires active credentials)/i,
    );
    db.prepare(
      `
      INSERT INTO channel_distribution_destinations
        (id, organization_id, channel_id, connection_id, external_destination_ref,
         destination_type, display_name, status, created_by, updated_by)
      VALUES ('v29_destination', 'v29_org', 'v29_channel_a', 'v29_connection',
               'manual:v29_destination', 'live_endpoint', 'Secure destination', 'draft',
              'admin@example.com', 'admin@example.com')
    `,
    ).run();

    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO channel_secret_versions
          (id, organization_id, channel_id, subject_type, subject_id, purpose,
           secret_version, key_version, kdf_salt, iv, aad_sha256, ciphertext, created_by)
        VALUES ('v29_cross_secret', 'v29_org', 'v29_channel_b',
                'distribution_destination', 'v29_destination', 'rtmp_stream_key',
                1, 1, 'salt', 'iv', ?, 'sealed', 'admin@example.com')
      `,
          )
          .run("a".repeat(64)),
      /secret tenant or subject mismatch/i,
    );

    db.prepare(
      `
      INSERT INTO official_channel_media
        (id, organization_id, channel_id, source_file_id, source_path,
         title, media_kind, mime_type)
      VALUES ('v29_media', 'v29_org', 'v29_channel_a', 'file-v29',
              'Brand/video.mp4', 'Exact film', 'video', 'video/mp4')
    `,
    ).run();
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO media_distribution_plans
          (id, organization_id, channel_id, media_id, distribution_kind, created_by, updated_by)
        VALUES ('v29_cross_plan', 'v29_org', 'v29_channel_b', 'v29_media',
                'vod_publish', 'admin@example.com', 'admin@example.com')
      `,
          )
          .run(),
      /plan tenant or source mismatch/i,
    );

    assert.equal(
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM organization_memberships WHERE organization_id = 'v29_org'",
        )
        .get().count,
      0,
      "channel invitation acceptance must not grant organization or Site membership",
    );
  } finally {
    db.close();
  }
});

test("sealed destination credentials and exact distribution decisions stay non-dispatching and immutable", async () => {
  const db = await openMigratedDatabase();
  try {
    insertOrganization(db, "v29_plan_org", "v29-plan-org");
    insertBrandChannel(db, "v29_plan_channel", "v29_plan_org", "v29-plan");
    db.prepare(
      `
      INSERT INTO channel_distribution_connections
        (id, organization_id, channel_id, provider, display_name, auth_mode,
         status, created_by, updated_by)
      VALUES ('v29_plan_connection', 'v29_plan_org', 'v29_plan_channel', 'custom_rtmp',
              'RTMPS hub', 'manual_live', 'connected', 'brand@example.com', 'brand@example.com')
    `,
    ).run();
    db.prepare(
      `
      INSERT INTO channel_distribution_destinations
        (id, organization_id, channel_id, connection_id, external_destination_ref,
         destination_type, display_name, status, created_by, updated_by)
      VALUES ('v29_plan_destination', 'v29_plan_org', 'v29_plan_channel',
              'v29_plan_connection', 'manual:v29_plan_destination', 'custom_rtmp',
               'RTMPS hub', 'draft', 'brand@example.com', 'brand@example.com')
    `,
    ).run();
    db.prepare(
      `
      INSERT INTO channel_secret_versions
        (id, organization_id, channel_id, subject_type, subject_id, purpose,
         secret_version, key_version, kdf_salt, iv, aad_sha256, ciphertext, created_by)
      VALUES ('v29_plan_secret', 'v29_plan_org', 'v29_plan_channel',
              'distribution_destination', 'v29_plan_destination', 'rtmp_stream_key',
              1, 1, 'base64url-salt', 'base64url-iv', ?, 'sealed-ciphertext-only',
              'brand@example.com')
    `,
    ).run("a".repeat(64));
    db.prepare(
      `
      UPDATE channel_distribution_destinations
      SET secret_ref = 'v29_plan_secret', status = 'ready'
      WHERE id = 'v29_plan_destination' AND status = 'draft' AND secret_ref IS NULL
    `,
    ).run();

    const destination = db
      .prepare(
        "SELECT secret_ref AS secretRef FROM channel_distribution_destinations WHERE id = 'v29_plan_destination'",
      )
      .get();
    assert.equal(destination.secretRef, "v29_plan_secret");
    const secret = db
      .prepare(
        "SELECT ciphertext, algorithm, kdf FROM channel_secret_versions WHERE id = 'v29_plan_secret'",
      )
      .get();
    assert.deepEqual(
      { ...secret },
      {
        ciphertext: "sealed-ciphertext-only",
        algorithm: "AES-256-GCM",
        kdf: "HKDF-SHA-256",
      },
    );

    db.prepare(
      `
      INSERT INTO official_channel_media
        (id, organization_id, channel_id, source_file_id, source_path,
         title, media_kind, mime_type)
      VALUES ('v29_plan_media', 'v29_plan_org', 'v29_plan_channel', 'file-plan',
              'Brand/exact.mp4', 'Exact programme', 'video', 'video/mp4')
    `,
    ).run();
    const publicationFlags = db
      .prepare(
        `
      SELECT automatic_publish AS automaticPublish,
             automatic_syndication AS automaticSyndication
      FROM official_channel_media WHERE id = 'v29_plan_media'
    `,
      )
      .get();
    assert.deepEqual({ ...publicationFlags }, { automaticPublish: 0, automaticSyndication: 0 });

    db.prepare(
      `
      INSERT INTO live_events
        (id, organization_id, channel_id, title, scheduled_start,
         status, ingest_provider, created_by)
      VALUES ('v29_live_event', 'v29_plan_org', 'v29_plan_channel', 'Exact live programme',
              '2099-01-01T00:00:00.000Z', 'draft', 'mux', 'brand@example.com')
    `,
    ).run();
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO media_distribution_plans
          (id, organization_id, channel_id, media_id, distribution_kind, created_by, updated_by)
        VALUES ('v29_live_with_media', 'v29_plan_org', 'v29_plan_channel', 'v29_plan_media',
                'live_simulcast', 'brand@example.com', 'brand@example.com')
      `,
          )
          .run(),
      /distribution plan tenant or source mismatch|media_distribution_plans_source_check|constraint failed/i,
    );
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO media_distribution_plans
          (id, organization_id, channel_id, live_event_id, distribution_kind, created_by, updated_by)
        VALUES ('v29_vod_with_live_event', 'v29_plan_org', 'v29_plan_channel', 'v29_live_event',
                'vod_publish', 'brand@example.com', 'brand@example.com')
      `,
          )
          .run(),
      /distribution plan tenant or source mismatch|media_distribution_plans_source_check|constraint failed/i,
    );
    db.prepare(
      `
      INSERT INTO media_distribution_plans
        (id, organization_id, channel_id, live_event_id, distribution_kind, created_by, updated_by)
      VALUES ('v29_live_plan', 'v29_plan_org', 'v29_plan_channel', 'v29_live_event',
              'live_simulcast', 'brand@example.com', 'brand@example.com')
    `,
    ).run();
    assert.deepEqual(
      {
        ...db
          .prepare(
            `
        SELECT distribution_kind AS distributionKind, media_id AS mediaId,
               live_event_id AS liveEventId, automatic_dispatch AS automaticDispatch
        FROM media_distribution_plans WHERE id = 'v29_live_plan'
      `,
          )
          .get(),
      },
      {
        distributionKind: "live_simulcast",
        mediaId: null,
        liveEventId: "v29_live_event",
        automaticDispatch: 0,
      },
    );

    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO media_distribution_plans
          (id, organization_id, channel_id, media_id, distribution_kind,
           automatic_dispatch, created_by, updated_by)
        VALUES ('v29_auto_plan', 'v29_plan_org', 'v29_plan_channel', 'v29_plan_media',
                'vod_publish', 1, 'brand@example.com', 'brand@example.com')
      `,
          )
          .run(),
      /media_distribution_plans_manual_dispatch_check|constraint failed/i,
    );
    db.prepare(
      `
      INSERT INTO media_distribution_plans
        (id, organization_id, channel_id, media_id, distribution_kind,
         current_version_number, created_by, updated_by)
      VALUES ('v29_plan', 'v29_plan_org', 'v29_plan_channel', 'v29_plan_media',
              'vod_publish', 1, 'brand@example.com', 'brand@example.com')
    `,
    ).run();
    assert.equal(
      db
        .prepare(
          "SELECT automatic_dispatch AS value FROM media_distribution_plans WHERE id = 'v29_plan'",
        )
        .get().value,
      0,
    );

    const snapshotSha256 = "b".repeat(64);
    const destinationSetSha256 = "c".repeat(64);
    db.prepare(
      `
      INSERT INTO media_distribution_plan_versions
        (id, organization_id, channel_id, plan_id, revision_number,
         destination_title, screening_status, screening_policy_version,
         screening_result_json, snapshot_json, snapshot_sha256,
         destination_set_sha256, created_by)
      VALUES ('v29_plan_version', 'v29_plan_org', 'v29_plan_channel', 'v29_plan', 1,
              'Exact programme', 'passed', 'tngo-social-preflight-v1', '{}', '{}',
              ?, ?, 'brand@example.com')
    `,
    ).run(snapshotSha256, destinationSetSha256);
    db.prepare(
      `
      INSERT INTO media_distribution_plan_version_destinations
        (id, organization_id, channel_id, plan_version_id, destination_id, position)
      VALUES ('v29_plan_version_destination', 'v29_plan_org', 'v29_plan_channel',
              'v29_plan_version', 'v29_plan_destination', 0)
    `,
    ).run();
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO media_distribution_approval_events
          (id, organization_id, channel_id, plan_id, plan_version_id, event_type,
           actor_email, actor_role, policy_version, evidence_sha256, request_id)
        VALUES ('v29_brand_approval', 'v29_plan_org', 'v29_plan_channel', 'v29_plan',
                'v29_plan_version', 'approved', 'brand@example.com', 'brand_admin',
                'tngo-social-preflight-v1', ?, 'v29-brand-approval-request')
      `,
          )
          .run("3".repeat(64)),
      /media_distribution_approval_events_role_check|constraint failed/i,
    );
    db.prepare(
      `
      INSERT INTO media_distribution_approval_events
        (id, organization_id, channel_id, plan_id, plan_version_id, event_type,
         actor_email, actor_role, policy_version, evidence_sha256, request_id)
      VALUES ('v29_approval', 'v29_plan_org', 'v29_plan_channel', 'v29_plan',
              'v29_plan_version', 'approved', 'owner@example.com', 'platform_owner',
              'tngo-social-preflight-v1', ?, 'v29-approval-request')
    `,
    ).run("d".repeat(64));

    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO media_distribution_final_confirmations
          (id, organization_id, channel_id, plan_id, plan_version_id,
           approval_event_id, actor_email, actor_role, snapshot_sha256,
           destination_set_sha256, scheduled_for, confirmation_sha256, request_id)
        VALUES ('v29_owner_confirmation', 'v29_plan_org', 'v29_plan_channel', 'v29_plan',
                'v29_plan_version', 'v29_approval', 'another-owner@example.com', 'platform_owner',
                ?, ?, NULL, ?, 'v29-owner-confirm-request')
      `,
          )
          .run(snapshotSha256, destinationSetSha256, "4".repeat(64)),
      /media_distribution_final_confirmations_role_check|constraint failed/i,
    );
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO media_distribution_final_confirmations
          (id, organization_id, channel_id, plan_id, plan_version_id,
           approval_event_id, actor_email, actor_role, snapshot_sha256,
           destination_set_sha256, scheduled_for, confirmation_sha256, request_id)
        VALUES ('v29_same_actor_confirmation', 'v29_plan_org', 'v29_plan_channel', 'v29_plan',
                'v29_plan_version', 'v29_approval', 'owner@example.com', 'brand_admin',
                ?, ?, NULL, ?, 'v29-same-actor-confirm-request')
      `,
          )
          .run(snapshotSha256, destinationSetSha256, "5".repeat(64)),
      /final confirmation tenant, snapshot, or approval mismatch/i,
    );

    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO media_distribution_final_confirmations
          (id, organization_id, channel_id, plan_id, plan_version_id,
           approval_event_id, actor_email, actor_role, snapshot_sha256,
           destination_set_sha256, scheduled_for, confirmation_sha256, request_id)
        VALUES ('v29_bad_confirmation', 'v29_plan_org', 'v29_plan_channel', 'v29_plan',
                'v29_plan_version', 'v29_approval', 'brand@example.com', 'brand_admin',
                ?, ?, '2099-01-01T00:00:00.000Z', ?, 'v29-bad-confirm-request')
      `,
          )
          .run(snapshotSha256, destinationSetSha256, "e".repeat(64)),
      /final confirmation tenant, snapshot, or approval mismatch/i,
    );
    db.prepare(
      `
      INSERT INTO media_distribution_final_confirmations
        (id, organization_id, channel_id, plan_id, plan_version_id,
         approval_event_id, actor_email, actor_role, snapshot_sha256,
         destination_set_sha256, scheduled_for, confirmation_sha256, request_id)
      VALUES ('v29_confirmation', 'v29_plan_org', 'v29_plan_channel', 'v29_plan',
              'v29_plan_version', 'v29_approval', 'brand@example.com', 'brand_admin',
              ?, ?, NULL, ?, 'v29-confirm-request')
    `,
    ).run(snapshotSha256, destinationSetSha256, "f".repeat(64));
    db.prepare(
      `
      INSERT INTO channel_audit_events
        (id, organization_id, channel_id, actor_email, actor_role, action,
         entity_type, entity_id, request_id, payload_sha256, occurred_at)
      VALUES ('v29_audit', 'v29_plan_org', 'v29_plan_channel', 'brand@example.com',
              'brand_admin', 'media_distribution_plan.brand_confirmed',
              'media_distribution_plan', 'v29_plan', 'v29-audit-request', ?,
              '2026-08-31T00:00:00.000Z')
    `,
    ).run("1".repeat(64));

    for (const [label, statement] of [
      [
        "plan version",
        "UPDATE media_distribution_plan_versions SET destination_title = 'changed' WHERE id = 'v29_plan_version'",
      ],
      [
        "destination set",
        "DELETE FROM media_distribution_plan_version_destinations WHERE id = 'v29_plan_version_destination'",
      ],
      [
        "approval",
        "UPDATE media_distribution_approval_events SET notes = 'changed' WHERE id = 'v29_approval'",
      ],
      [
        "final confirmation",
        "DELETE FROM media_distribution_final_confirmations WHERE id = 'v29_confirmation'",
      ],
      ["audit event", "UPDATE channel_audit_events SET action = 'changed' WHERE id = 'v29_audit'"],
    ]) {
      expectDatabaseRejection(() => db.exec(statement), /immutable/i);
      assert.ok(label);
    }

    db.prepare(
      `
      UPDATE channel_secret_versions
      SET kdf_salt = NULL, iv = NULL, ciphertext = NULL,
          destroyed_by = 'brand@example.com',
          destroyed_at = '2026-08-31T01:00:00.000Z',
          destruction_reason = 'destination_revoked'
      WHERE id = 'v29_plan_secret'
    `,
    ).run();
    assert.deepEqual(
      {
        ...db
          .prepare(
            `
        SELECT ciphertext, kdf_salt AS kdfSalt, iv, destroyed_at AS destroyedAt
        FROM channel_secret_versions WHERE id = 'v29_plan_secret'
      `,
          )
          .get(),
      },
      {
        ciphertext: null,
        kdfSalt: null,
        iv: null,
        destroyedAt: "2026-08-31T01:00:00.000Z",
      },
    );
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            "UPDATE channel_secret_versions SET ciphertext = 'restored' WHERE id = 'v29_plan_secret'",
          )
          .run(),
      /immutable except one-way destruction/i,
    );
  } finally {
    db.close();
  }
});

test("owner Studio and public profile boundaries stay separate from invited Brand Studio access", async () => {
  const [
    studioLayout,
    studioServer,
    brandStudioServer,
    requestAuth,
    ownerAccess,
    acceptance,
    acceptancePage,
    publicLinks,
  ] = await Promise.all([
    read("app/studio/layout.tsx"),
    read("lib/server/studio.ts"),
    read("lib/server/brand-studio.ts"),
    read("lib/server/request.ts"),
    read("app/api/studio/brand-access/route.ts"),
    read("app/api/brand-studio/invitations/accept/route.ts"),
    read("app/channel-access/access-client.tsx"),
    read("app/api/v1/channels/[slug]/social-links/route.ts"),
  ]);

  assert.match(studioLayout, /organization_memberships/);
  assert.match(studioLayout, /role IN \('owner', 'platform_owner'\)/);
  assert.doesNotMatch(studioLayout, /channel_memberships/);
  assert.match(studioServer, /role IN \('owner', 'platform_owner'\)/);
  assert.doesNotMatch(studioServer, /channel_memberships/);
  assert.match(ownerAccess, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);

  assert.match(ownerAccess, /crypto\.getRandomValues\(bytes\)/);
  assert.match(ownerAccess, /const tokenSha256 = await sha256Hex\(rawToken\)/);
  assert.match(ownerAccess, /\/channel-access#invite=/);
  assert.doesNotMatch(ownerAccess, /organization_memberships\s*\(/);
  assert.match(acceptance, /const tokenSha256 = await sha256Hex\(rawToken\)/);
  assert.match(acceptance, /const accountUserId = actorUserId\(\)/);
  assert.match(acceptance, /const actor = accountUserId/);
  assert.match(acceptance, /if \(!accountUserId\)/);
  assert.match(acceptance, /user_email, account_user_id, role, status/);
  assert.match(acceptance, /membershipId,\s+accountUserId,\s+actor,\s+now/);
  assert.match(
    acceptance,
    /account_identity_bindings WHERE table_name='channel_invitations' AND record_id=\? AND evidence_reference<>''/,
  );
  assert.match(acceptance, /if \(!binding \|\| binding\.account_user_id !== accountUserId\)/);
  assert.doesNotMatch(acceptance, /invitation\.invitedEmail\s*[!=]==?\s*actor/);
  assert.match(acceptance, /invited_email = \? AND token_sha256 = \?/);
  assert.match(acceptance, /status = 'pending' AND expires_at > \?/);
  assert.doesNotMatch(acceptance, /INSERT INTO organization_memberships|site_memberships/i);
  assert.doesNotMatch(requestAuth, /oai-authenticated-user-id/);
  assert.match(requestAuth, /getCustomerContext\(\)\?\.user\?\.accountUserId/);
  assert.match(brandStudioServer, /cm\.account_user_id = \?/);
  assert.match(brandStudioServer, /cm\.account_user_id = \?/);
  assert.match(brandStudioServer, /\.bind\(accountUserId\)/);
  assert.doesNotMatch(brandStudioServer, /cm\.user_email\s*=\s*\?/);
  assert.match(brandStudioServer, /brandStudioAccessForEmail\(actor, actorUserId\(\)\)/);
  assert.match(acceptancePage, /window\.location\.hash\.slice\(1\)/);
  assert.match(acceptancePage, /window\.history\.replaceState/);
  assert.match(acceptancePage, /sessionStorage\.removeItem\(storageKey\)/);

  assert.match(publicLinks, /csl\.visibility = 'public'/);
  assert.match(publicLinks, /c\.verification_status = 'verified'/);
  assert.match(publicLinks, /c\.publishing_status = 'active'/);
  assert.match(publicLinks, /profileUrl\.protocol !== "https:"/);
  assert.doesNotMatch(publicLinks, /pending_review|SELECT[^;]*secret_ref/is);
});

test("secret envelopes, VOD-only YouTube OAuth, owner review, and manual live inputs never expose credentials", async () => {
  const [
    envelope,
    store,
    youtubeStart,
    youtubeCallback,
    youtube,
    destinationReview,
    manual,
    createPlan,
    channelApi,
    studioUi,
    apiSources,
  ] = await Promise.all([
    read("lib/server/channel-secret-envelope.ts"),
    read("lib/server/channel-secret-store.ts"),
    read("app/api/brand-studio/channels/[slug]/youtube/start/route.ts"),
    read("app/api/brand-studio/oauth/youtube/callback/route.ts"),
    read("lib/server/youtube.ts"),
    read("app/api/brand-studio/channels/[slug]/destinations/[destinationId]/review/route.ts"),
    read("app/api/brand-studio/channels/[slug]/connections/manual/route.ts"),
    read("app/api/brand-studio/channels/[slug]/plans/route.ts"),
    read("app/api/brand-studio/channels/[slug]/route.ts"),
    read("app/brand-studio/studio-app.tsx"),
    readSourceTree("app/api/brand-studio"),
  ]);

  assert.match(envelope, /AES-256-GCM-HKDF-SHA256/);
  assert.match(envelope, /name: "AES-GCM"/);
  assert.match(envelope, /name: "HKDF"/);
  assert.match(envelope, /hash: "SHA-256"/);
  for (const field of [
    "context.organizationId",
    "context.channelId",
    "context.provider",
    "context.subjectId",
    "context.purpose",
    "String(context.version)",
  ]) {
    assert.ok(envelope.includes(field), `AAD omits ${field}`);
  }
  assert.match(envelope, /CHANNEL_SECRET_CONTEXT_MISMATCH/);
  assert.match(store, /algorithm, kdf, key_version, kdf_salt, iv/);
  assert.match(store, /'AES-256-GCM', 'HKDF-SHA-256'/);
  assert.match(store, /expectedSubjectType/);
  assert.match(store, /expectedSubjectId/);
  assert.match(store, /expectedPurpose/);
  assert.match(store, /destroyed_at IS NULL AND ciphertext IS NOT NULL/);

  assert.match(youtubeStart, /const stateSha256 = await sha256Hex\(rawState\)/);
  assert.match(youtubeStart, /subjectType: "oauth_state"/);
  assert.match(youtubeStart, /purpose: "pkce_verifier"/);
  assert.match(youtubeStart, /pkce_secret_ref, status/);
  assert.match(youtubeStart, /status = 'pending' AND pkce_secret_ref IS NULL/);
  assert.match(youtubeStart, /JSON\.stringify\(\["vod_upload"\]\)/);
  assert.match(youtube, /code_challenge_method: "S256"/);
  assert.match(youtube, /youtube\.upload/);
  assert.match(youtube, /youtube\.readonly/);
  assert.match(youtube, /const missing = YOUTUBE_SCOPES\.filter/);
  assert.match(youtube, /YOUTUBE_SCOPE_INCOMPLETE/);
  assert.match(youtube, /return \["vod_upload"\] as const/);
  assert.match(
    youtube,
    /expiresAt: new Date\(Date\.now\(\) \+ expiresIn \* 1000\)\.toISOString\(\)/,
  );
  assert.doesNotMatch(youtube, /youtube\.force-ssl|live_simulcast|live_streaming/);

  assert.match(youtubeCallback, /const stateSha256 = await sha256Hex\(rawState\)/);
  assert.match(youtubeCallback, /os\.initiated_by = \?/);
  assert.match(youtubeCallback, /dc\.organization_id = os\.organization_id/);
  assert.match(youtubeCallback, /dc\.channel_id = os\.channel_id/);
  assert.match(
    youtubeCallback,
    /principal\.channels\.find\(\(channel\) => channel\.id === state\.channelId\)/,
  );
  assert.match(youtubeCallback, /new Set\(\["owner", "brand_admin"\]\)/);
  assert.ok(
    youtubeCallback.indexOf("SET status = 'consumed'") <
      youtubeCallback.indexOf("readChannelSecret<"),
    "the callback must consume the one-time state before opening PKCE or exchanging a code",
  );
  assert.match(youtubeCallback, /expectedSubjectType: "oauth_state"/);
  assert.match(youtubeCallback, /expectedPurpose: "pkce_verifier"/);
  assert.match(youtubeCallback, /destruction_reason = 'oauth_state_consumed'/);
  assert.match(youtubeCallback, /returnTo\.startsWith\("\/channel-studio"\)/);
  assert.match(youtubeCallback, /youtubeGrantedCapabilities\(tokenBundle\.scope\)/);
  assert.match(youtubeCallback, /current_secret_ref = \?, token_expires_at = \?/);
  assert.match(youtubeCallback, /capabilities_json, status, last_verified_at/);
  assert.match(youtubeCallback, /'pending_review', NULL/);
  assert.match(youtubeCallback, /ownerIdentityReviewRequired: true/);
  assert.match(youtubeCallback, /pending_owner_review/);

  assert.match(destinationReview, /requireBrandChannel\(request, slug, "owner"/);
  assert.match(destinationReview, /destination\.status !== "pending_review"/);
  assert.match(destinationReview, /destination\.authMode !== "oauth"/);
  assert.match(
    destinationReview,
    /destination\.externalDestinationRef !== destination\.externalAccountRef/,
  );
  assert.match(destinationReview, /SET status = 'ready', last_verified_at = \?/);
  assert.match(destinationReview, /dispatch: \{ enabled: false, state: "not_sent" \}/);

  assert.match(
    channelApi,
    /token_expires_at IS NULL OR datetime\(token_expires_at\) <= datetime\('now'\)/,
  );
  assert.match(channelApi, /THEN 'reauthorization_required'/);
  assert.match(createPlan, /c\.token_expires_at IS NOT NULL/);
  assert.match(createPlan, /datetime\(c\.token_expires_at\) > datetime\(\?\)/);

  assert.match(manual, /new Set\(\["rtmps", "srt"\]\)/);
  for (const provider of [
    "youtube",
    "facebook",
    "instagram",
    "x",
    "tiktok",
    "rumble",
    "twitch",
    "custom_rtmp",
  ]) {
    assert.ok(manual.includes(`"${provider}"`), `manual live provider ${provider} is missing`);
  }
  assert.match(
    manual,
    /const provider = providerInput === "custom" \? "custom_rtmp" : providerInput/,
  );
  assert.match(manual, /authMode: "manual_live"/);
  assert.match(manual, /JSON\.stringify\(\["live_simulcast"\]\)/);
  assert.match(manual, /provider === "custom_rtmp" \? "custom_rtmp" : "live_endpoint"/);
  assert.match(manual, /url\.protocol !== `\$\{protocol\}:`/);
  assert.match(manual, /url\.username \|\| url\.password/);
  assert.match(manual, /channelSecretEncryptionConfigured\(\)/);
  assert.match(manual, /subjectType: "distribution_destination"/);
  assert.match(manual, /purpose: "rtmp_stream_key"/);
  assert.match(manual, /value: \{ protocol, serverUrl, streamKey \}/);
  const manualResponseStart = manual.indexOf("return Response.json(");
  const manualResponseEnd = manual.indexOf("  } catch", manualResponseStart);
  const manualResponse = manual.slice(manualResponseStart, manualResponseEnd);
  assert.doesNotMatch(manualResponse, /streamKey|serverUrl|ciphertext|secretRef|secret\.id/);
  const manualAudit = manual.slice(manual.indexOf("await writeChannelAudit"), manualResponseStart);
  assert.doesNotMatch(manualAudit, /streamKey|serverUrl|ciphertext/);
  assert.doesNotMatch(channelApi, /ciphertext|kdf_salt|\biv\b|token_secret|stream_key/i);
  assert.doesNotMatch(apiSources, /\bconsole\.(?:log|info|warn|error|debug)\s*\(/);
  assert.match(
    studioUi,
    /Secrets are encrypted when saved, never returned by the API and never shown again\./,
  );
});

test("exact plan approval remains owner-screened, brand-admin-confirmed, and visibly not sent", async () => {
  const [
    createPlan,
    submitPlan,
    approvePlan,
    confirmPlan,
    channelApi,
    session,
    studioUi,
    mediaMigration,
    migration,
  ] = await Promise.all([
    read("app/api/brand-studio/channels/[slug]/plans/route.ts"),
    read("app/api/brand-studio/channels/[slug]/plans/[planId]/submit/route.ts"),
    read("app/api/brand-studio/channels/[slug]/plans/[planId]/owner-approve/route.ts"),
    read("app/api/brand-studio/channels/[slug]/plans/[planId]/final-confirm/route.ts"),
    read("app/api/brand-studio/channels/[slug]/route.ts"),
    read("app/api/brand-studio/session/route.ts"),
    read("app/brand-studio/studio-app.tsx"),
    read("drizzle/0003_secret_absorbing_man.sql"),
    read("drizzle/0013_brand_studio_distribution.sql"),
  ]);

  assert.match(createPlan, /ocm\.organization_id = 'org_tngo'/);
  assert.match(createPlan, /ocm\.channel_id = \?/);
  assert.match(createPlan, /!media\.automaticPublish/);
  assert.match(createPlan, /!media\.automaticSyndication/);
  assert.match(createPlan, /new Set\(\["vod", "live"\]\)\.has\(mode\)/);
  assert.match(createPlan, /PLAN_MODE_INVALID/);
  assert.match(
    createPlan,
    /const requiredCapability = mode === "vod" \? "vod_upload" : "live_simulcast"/,
  );
  assert.match(
    createPlan,
    /const distributionKind = mode === "vod" \? "vod_publish" : "live_simulcast"/,
  );
  assert.match(createPlan, /distributionKind === "live_simulcast" && !scheduledFor/);
  assert.match(createPlan, /LIVE_PLAN_SCHEDULE_REQUIRED/);
  assert.match(createPlan, /distributionKind === "vod_publish" \? media\.id : null/);
  assert.match(createPlan, /const liveEventId = distributionKind === "live_simulcast"/);
  assert.match(createPlan, /MANUAL_ENDPOINT_NOT_EXTERNALLY_VERIFIED/);
  assert.match(createPlan, /const screeningStatus = findings\.length \? "warning" : "passed"/);
  assert.match(createPlan, /automaticDispatch: false/);
  assert.match(createPlan, /automatic_dispatch, version/);
  assert.match(createPlan, /dispatch: \{ enabled: false, state: "not_sent" \}/);
  assert.match(submitPlan, /screeningStatus/);
  assert.match(submitPlan, /new Set\(\["passed", "warning"\]\)/);
  assert.match(submitPlan, /automatic_dispatch = 0/);

  assert.match(approvePlan, /requireBrandChannel\(request, slug, "owner"/);
  assert.match(approvePlan, /actor_role, policy_version/);
  assert.match(approvePlan, /'platform_owner'/);
  assert.match(approvePlan, /new Set\(\["passed", "warning"\]\)/);
  assert.match(approvePlan, /plan\.version !== expectedVersion/);
  assert.match(approvePlan, /no dispatch authorized/i);
  assert.match(confirmPlan, /requireBrandChannel\(request, slug, "brand_admin"/);
  assert.match(confirmPlan, /auth\.principal\.isOwner \|\| auth\.channel\.role !== "brand_admin"/);
  assert.match(confirmPlan, /BRAND_ADMIN_CONFIRMATION_REQUIRED/);
  assert.match(confirmPlan, /ae\.actor_email <> \?/);
  assert.match(confirmPlan, /plan\.version !== expectedVersion/);
  assert.match(confirmPlan, /actor_role, snapshot_sha256/);
  assert.match(confirmPlan, /'brand_admin'/);
  assert.match(confirmPlan, /state: "screened_ready_not_sent"/);

  assert.match(session, /env\.SOCIAL_DISPATCH_ENABLED === "true"/);
  assert.match(channelApi, /pv\.revision_number AS revisionNumber/);
  assert.match(channelApi, /screeningFindings: readScreeningFindings\(plan\.screeningResultJson\)/);
  assert.match(channelApi, /finding\.code\.slice\(0, 100\)/);
  assert.match(studioUi, /mode: planMode/);
  assert.match(studioUi, /EXACT CONTENT VERSION \{plan\.revisionNumber \|\| 1\}/);
  assert.match(studioUi, /MANUAL_ENDPOINT_NOT_EXTERNALLY_VERIFIED/);
  assert.match(studioUi, /Manual destination warning/);
  assert.match(studioUi, /Owner-approve with warning/);
  assert.match(studioUi, /Approval records this exact content version only\./);
  assert.match(studioUi, /Screened and ready — not sent/);
  assert.match(studioUi, /Nothing is posted, syndicated or made live automatically\./);
  assert.match(studioUi, /No automatic posting/);
  assert.match(mediaMigration, /`automatic_publish` integer DEFAULT false NOT NULL/i);
  assert.match(mediaMigration, /`automatic_syndication` integer DEFAULT false NOT NULL/i);
  assert.match(migration, /`automatic_dispatch` integer DEFAULT 0 NOT NULL/i);
  assert.match(
    migration,
    /media_distribution_plans_manual_dispatch_check[^\n]*CHECK\(`automatic_dispatch` = 0\)/,
  );
  for (const route of [createPlan, submitPlan, approvePlan, confirmPlan]) {
    assert.match(route, /dispatch: \{ enabled: false/);
    assert.doesNotMatch(route, /media_distribution_jobs|enqueue|dispatchMedia|publishVideo/i);
  }
  assert.doesNotMatch(migration, /media_distribution_jobs|provider\s*=\s*['\"]tngo['\"]/i);
});

test("the age gate remains usable on short screens and TNGO icon assets are wired", async () => {
  const [ageGate, globalCss, layout, manifest, logoStats, faviconStats] = await Promise.all([
    read("app/age-gate.tsx"),
    read("app/globals.css"),
    read("app/layout.tsx"),
    read("public/manifest.webmanifest"),
    stat(path.join(projectRoot, "public/tngo-logo.png")),
    stat(path.join(projectRoot, "public/favicon.svg")),
  ]);

  assert.match(ageGate, /<dialog\b/);
  assert.match(ageGate, /aria-modal="true"/);
  assert.match(ageGate, /Built for Freedom\./);
  assert.match(ageGate, /I am 18 or older/);
  assert.doesNotMatch(ageGate, /does not facilitate firearm/i);
  assert.match(globalCss, /\.age\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(globalCss, /@media\s*\(max-height:\s*640px\)/);
  assert.match(
    globalCss,
    /@media\s*\(max-height:\s*640px\)\s*\{\s*\.age\s*\{\s*place-items:\s*start center;?\s*\}/,
  );
  assert.match(layout, /icon: "\/favicon\.svg\?v=20261008"/);
  assert.ok(
    JSON.parse(manifest).icons.some(
      (icon) => icon.src === "/icons/install-512.png" && icon.sizes === "512x512",
    ),
  );
  assert.ok(logoStats.size > 0);
  assert.ok(faviconStats.size > 0);
  const { createHash } = await import("node:crypto");
  const { readFile: readAsset } = await import("node:fs/promises");
  const [white, icon, favicon] = await Promise.all([
    readAsset(path.join(projectRoot, "public/branding/tngo-white.png")),
    readAsset(path.join(projectRoot, "public/branding/tngo-icon.png")),
    readAsset(path.join(projectRoot, "public/favicon.svg"), "utf8"),
  ]);
  assert.equal(
    createHash("sha256").update(white).digest("hex"),
    "dcb4799dadaa0897996995a017b1ea1eb331bf66795ebcf77d550da4e44f542a",
  );
  assert.equal(
    createHash("sha256").update(icon).digest("hex"),
    "8dd4ba16e328a74447fb3488c58cdc8aad32e08e27d8cf8f4de6d64119ebcc45",
  );
  const embedded = favicon.match(/data:image\/png;base64,([^"]+)/)?.[1];
  assert.ok(embedded, "Favicon must preserve the complete supplied icon bytes");
  assert.deepEqual(Buffer.from(embedded, "base64"), icon);
});
