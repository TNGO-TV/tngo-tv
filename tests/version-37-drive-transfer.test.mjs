import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationRoot = path.join(projectRoot, "drizzle");
const read = (relative) => readFile(path.join(projectRoot, relative), "utf8");

async function migrationFiles() {
  return (await readdir(migrationRoot)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
}

async function applyMigration(db, name) {
  const source = await readFile(path.join(migrationRoot, name), "utf8");
  for (const statement of source
    .split("--> statement-breakpoint")
    .map((value) => value.trim())
    .filter(Boolean)) {
    db.exec(statement);
  }
}

async function transferDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const files = await migrationFiles();
  assert.ok(files.includes("0018_drive_transfer_filename_guard.sql"));
  for (const file of files.filter((name) => name < "0017_")) await applyMigration(db, file);
  db.exec(`
    INSERT INTO organizations (id, slug, name, kind)
    VALUES ('org_tngo', 'tngo', 'TNGO TV', 'platform');
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type, verification_status, publishing_status)
    VALUES
      ('channel_manufacturer_079d83040836190d', 'org_tngo', 'hardy-rifles', 'Hardy Rifles', 'manufacturer', 'verified', 'active');
    INSERT INTO official_channel_media
      (id, organization_id, channel_id, source_provider, source_file_id, source_path,
       title, description, media_kind, mime_type, byte_size, collection,
       inclusion_status, release_status, automatic_publish, automatic_syndication, sort_order)
    VALUES
      ('official_media_transfer_valid_01', 'org_tngo', 'channel_manufacturer_079d83040836190d',
       'google_drive', 'drive-valid-01', 'Hardy Rifles/Product/Film.mp4', 'Film.mp4', '',
       'video', 'video/mp4', 9000000, 'Meet the line up', 'included_private', 'draft_only', 0, 0, 1),
      ('official_media_transfer_strategy', 'org_tngo', 'channel_manufacturer_079d83040836190d',
       'google_drive', 'drive-strategy-01', 'Hardy Rifles/01. Strategy/Film.mp4', 'Film.mp4', '',
       'video', 'video/mp4', 9000000, 'Strategy', 'included_private', 'draft_only', 0, 0, 2),
      ('official_media_transfer_legal', 'org_tngo', 'channel_manufacturer_079d83040836190d',
       'google_drive', '1lL8t21SdfkrcWqjxiF4b_uCkjvWYOnPg', 'Hardy Rifles/Legal/Film.mp4',
       'Letter of Demand Edco Services (Pty) Ltd .pdf', '', 'video', 'video/mp4', 9000000,
       'Legal', 'included_private', 'draft_only', 0, 0, 3),
      ('official_media_transfer_alias', 'org_tngo', 'channel_manufacturer_079d83040836190d',
       'google_drive', 'drive-alias-01', 'Hardy Rifles/Product/Alias.mp4', 'Alias.mp4', '',
       'video', 'video/mp4', 9000000, 'Alias', 'source_alias_private', 'draft_only', 0, 0, 4);
  `);
  await applyMigration(db, "0017_private_drive_transfer.sql");
  await applyMigration(db, "0018_drive_transfer_filename_guard.sql");
  return db;
}

function runInsert() {
  return `
    INSERT INTO drive_transfer_runs
      (id, organization_id, manifest_sha256, status, total_items, total_bytes,
       automatic_publish, automatic_syndication, started_by)
    VALUES ('drive_transfer_test', 'org_tngo', '${"a".repeat(64)}', 'running',
            1, 9000000, 0, 0, 'owner@tngo.tv');
  `;
}

function itemInsert({
  id = "drive_item_valid",
  mediaId = "official_media_transfer_valid_01",
  sourceFileId = "drive-valid-01",
  sourcePath = "Hardy Rifles/Product/Film.mp4",
  sourceFilename = "Film.mp4",
} = {}) {
  return `
    INSERT INTO drive_transfer_items
      (id, run_id, organization_id, media_id, channel_id, source_file_id,
       source_path, source_filename, mime_type, byte_size, status)
    VALUES ('${id}', 'drive_transfer_test', 'org_tngo', '${mediaId}',
            'channel_manufacturer_079d83040836190d', '${sourceFileId}',
            '${sourcePath.replaceAll("'", "''")}', '${sourceFilename.replaceAll("'", "''")}',
            'video/mp4', 9000000, 'waiting');
  `;
}

async function startItemsSql() {
  const route = await read("app/api/studio/drive-migration/route.ts");
  const match = route.match(/const driveTransferStartItemsSql = `([\s\S]*?)`;/);
  assert.ok(match, "the transfer route must expose its set-based ledger initializer");
  return { route, sql: match[1] };
}

function pendingLedgerItem({
  id = "drive_item_valid",
  mediaId = "official_media_transfer_valid_01",
  sourceFileId = "drive-valid-01",
  sourcePath = "Hardy Rifles/Product/Film.mp4",
  sourceFilename = "Film.mp4",
} = {}) {
  return {
    id,
    mediaId,
    channelId: "channel_manufacturer_079d83040836190d",
    sourceFileId,
    sourcePath,
    sourceFilename,
    mimeType: "video/mp4",
    byteSize: 9000000,
  };
}

test("Version 37 installs an idempotent, private and source-pinned transfer ledger", async () => {
  const journal = await read("drizzle/meta/_journal.json");
  assert.match(journal, /"tag": "0018_drive_transfer_filename_guard"/);
  const db = await transferDatabase();
  try {
    const columns = db.prepare("PRAGMA table_info(drive_transfer_items)").all();
    for (const name of ["source_content_sha256", "archive_object_version"]) {
      assert.equal(
        columns.find((column) => column.name === name)?.type.toUpperCase(),
        "TEXT",
        name,
      );
    }
    const before = db.prepare("SELECT COUNT(*) AS count FROM sqlite_master").get().count;
    await applyMigration(db, "0017_private_drive_transfer.sql");
    await applyMigration(db, "0018_drive_transfer_filename_guard.sql");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master").get().count, before);
    assert.equal(
      db
        .prepare(
          "SELECT status FROM drive_transfer_connections WHERE id = 'drive_connection_founding_library_v1'",
        )
        .get().status,
      "not_connected",
    );

    db.exec(runInsert());
    db.exec(itemInsert());
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM drive_transfer_items").get().count, 1);
    assert.throws(
      () =>
        db.exec(
          itemInsert({
            id: "drive_item_strategy",
            mediaId: "official_media_transfer_strategy",
            sourceFileId: "drive-strategy-01",
            sourcePath: "Hardy Rifles/01. Strategy/Film.mp4",
          }),
        ),
      /outside the immutable canonical source set/,
    );
    assert.throws(
      () =>
        db.exec(
          itemInsert({
            id: "drive_item_legal",
            mediaId: "official_media_transfer_legal",
            sourceFileId: "1lL8t21SdfkrcWqjxiF4b_uCkjvWYOnPg",
            sourcePath: "Hardy Rifles/Legal/Film.mp4",
            sourceFilename: "Letter of Demand Edco Services (Pty) Ltd .pdf",
          }),
        ),
      /outside the immutable canonical source set/,
    );
    assert.throws(
      () =>
        db.exec(
          itemInsert({
            id: "drive_item_alias",
            mediaId: "official_media_transfer_alias",
            sourceFileId: "drive-alias-01",
            sourcePath: "Hardy Rifles/Product/Alias.mp4",
            sourceFilename: "Alias.mp4",
          }),
        ),
      /outside the immutable canonical source set/,
    );
    assert.throws(
      () =>
        db.exec(
          "UPDATE drive_transfer_items SET source_path = 'Changed/Film.mp4' WHERE id = 'drive_item_valid'",
        ),
      /source identity is immutable/,
    );
    db.exec(
      `UPDATE drive_transfer_items SET source_snapshot_sha256 = '${"b".repeat(64)}' WHERE id = 'drive_item_valid'`,
    );
    assert.throws(
      () =>
        db.exec(
          `UPDATE drive_transfer_items SET source_snapshot_sha256 = '${"c".repeat(64)}' WHERE id = 'drive_item_valid'`,
        ),
      /source snapshot is immutable/,
    );
    db.exec(
      `UPDATE drive_transfer_items SET source_revision_id = 'revision-1', source_content_sha256 = '${"d".repeat(64)}' WHERE id = 'drive_item_valid'`,
    );
    assert.throws(
      () =>
        db.exec(
          "UPDATE drive_transfer_items SET source_revision_id = 'revision-2' WHERE id = 'drive_item_valid'",
        ),
      /source snapshot is immutable/,
    );
    assert.throws(
      () => db.exec("DELETE FROM drive_transfer_items WHERE id = 'drive_item_valid'"),
      /cannot be deleted/,
    );
    assert.throws(
      () =>
        db.exec(
          `UPDATE drive_transfer_runs SET automatic_publish = 1 WHERE id = 'drive_transfer_test'`,
        ),
      /drive_transfer_run_release_lock_check/,
    );
  } finally {
    db.close();
  }
});

test("the canonical filename guard uses an exact suffix without LIKE or GLOB", async () => {
  const db = await transferDatabase();
  try {
    const trigger = db
      .prepare(
        `
      SELECT sql FROM sqlite_schema
      WHERE type = 'trigger' AND name = 'drive_transfer_item_canonical_scope_insert'
    `,
      )
      .get().sql;
    const identityClause = trigger.slice(0, trigger.indexOf("OR instr("));
    assert.doesNotMatch(identityClause, /\bLIKE\b|\bGLOB\b/i);
    assert.match(identityClause, /replace\(media\.`source_path`, char\(92\), '\/'\)/);
    assert.match(
      identityClause,
      /substr\([\s\S]*length\(NEW\.`source_filename`\) \+ 1[\s\S]*'\/' \|\| NEW\.`source_filename`/,
    );
    assert.match(
      trigger,
      /instr\([\s\S]*replace\(NEW\.`source_path`, char\(92\), '\/'\)[\s\S]*\/01\. strategy\//i,
    );

    const sourceFilename = `${"Long exact source name ".repeat(8)}film.mp4`;
    const sourcePath = `Hardy Rifles/Product/${sourceFilename}`;
    db.exec(runInsert());
    db.prepare(
      `
      INSERT INTO official_channel_media
        (id, organization_id, channel_id, source_provider, source_file_id,
         source_path, title, description, media_kind, mime_type, byte_size,
         collection, inclusion_status, release_status, automatic_publish,
         automatic_syndication, sort_order)
      VALUES ('official_media_transfer_long_name', 'org_tngo',
              'channel_manufacturer_079d83040836190d', 'google_drive',
              'drive-long-name', ?, ?, '', 'video', 'video/mp4', 9000000,
              'Meet the line up', 'included_private', 'draft_only', 0, 0, 5)
    `,
    ).run(sourcePath, sourceFilename);
    db.prepare(
      `
      INSERT INTO drive_transfer_items
        (id, run_id, organization_id, media_id, channel_id, source_file_id,
         source_path, source_filename, mime_type, byte_size, status)
      VALUES ('drive_item_long_name', 'drive_transfer_test', 'org_tngo',
              'official_media_transfer_long_name',
              'channel_manufacturer_079d83040836190d', 'drive-long-name',
              ?, ?, 'video/mp4', 9000000, 'waiting')
    `,
    ).run(sourcePath, sourceFilename);
    assert.equal(
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM drive_transfer_items WHERE id = 'drive_item_long_name'",
        )
        .get().count,
      1,
    );
  } finally {
    db.close();
  }
});

test("Drive OAuth tokens are append-only and OAuth state consumption is one-way", async () => {
  const db = await transferDatabase();
  try {
    db.exec(`
      INSERT INTO drive_transfer_secret_versions
        (id, organization_id, connection_id, purpose, secret_version, kdf_salt,
         iv, aad_sha256, ciphertext, created_by)
      VALUES ('drive_secret_test', 'org_tngo', 'drive_connection_founding_library_v1',
              'oauth_token_bundle', 1, 'salt', 'iv', '${"d".repeat(64)}',
              'sealed', 'owner@tngo.tv');
      INSERT INTO drive_transfer_oauth_states
        (id, organization_id, connection_id, state_sha256, initiated_by, status,
         expires_at)
      VALUES ('drive_oauth_test', 'org_tngo', 'drive_connection_founding_library_v1',
              '${"e".repeat(64)}', 'owner@tngo.tv', 'pending', '2099-01-01T00:00:00.000Z');
    `);
    assert.throws(
      () =>
        db.exec(
          "UPDATE drive_transfer_secret_versions SET ciphertext = 'changed' WHERE id = 'drive_secret_test'",
        ),
      /append-only/,
    );
    assert.throws(
      () => db.exec("DELETE FROM drive_transfer_secret_versions WHERE id = 'drive_secret_test'"),
      /append-only/,
    );
    db.exec(
      "UPDATE drive_transfer_oauth_states SET status = 'consumed', consumed_at = '2026-09-01T00:00:00.000Z' WHERE id = 'drive_oauth_test'",
    );
    assert.throws(
      () =>
        db.exec(
          "UPDATE drive_transfer_oauth_states SET status = 'pending', consumed_at = NULL WHERE id = 'drive_oauth_test'",
        ),
      /invalid drive oauth state transition/,
    );
  } finally {
    db.close();
  }
});

test("the transfer ledger starts through one atomic set-based item insert", async () => {
  const { route, sql } = await startItemsSql();
  assert.match(sql, /FROM json_each\(\?\)/);
  assert.doesNotMatch(route, /for \(const item of preflight\.pending\)/);
  assert.match(route, /\.prepare\(driveTransferStartItemsSql\)/);
  assert.doesNotMatch(sql, /INSERT OR IGNORE|ON CONFLICT/i);

  const now = "2026-09-01T12:00:00.000Z";
  const db = await transferDatabase();
  try {
    db.exec(runInsert());
    db.prepare(sql).run(JSON.stringify([pendingLedgerItem()]), "drive_transfer_test", now, now);
    const inserted = db
      .prepare(
        `
      SELECT id, media_id AS mediaId, source_file_id AS sourceFileId,
             source_filename AS sourceFilename, byte_size AS byteSize,
             status, transferred_bytes AS transferredBytes
      FROM drive_transfer_items
    `,
      )
      .get();
    assert.deepEqual(
      { ...inserted },
      {
        id: "drive_item_valid",
        mediaId: "official_media_transfer_valid_01",
        sourceFileId: "drive-valid-01",
        sourceFilename: "Film.mp4",
        byteSize: 9000000,
        status: "waiting",
        transferredBytes: 0,
      },
    );
  } finally {
    db.close();
  }
});

test("the set-based ledger initializer rolls back every row on canonical-scope failure", async () => {
  const { sql } = await startItemsSql();
  const now = "2026-09-01T12:00:00.000Z";
  const db = await transferDatabase();
  try {
    db.exec("BEGIN IMMEDIATE");
    let failure;
    try {
      db.exec(runInsert());
      db.prepare(sql).run(
        JSON.stringify([
          pendingLedgerItem(),
          pendingLedgerItem({
            id: "drive_item_strategy",
            mediaId: "official_media_transfer_strategy",
            sourceFileId: "drive-strategy-01",
            sourcePath: "Hardy Rifles/01. Strategy/Film.mp4",
          }),
        ]),
        "drive_transfer_test",
        now,
        now,
      );
      db.exec("COMMIT");
    } catch (reason) {
      failure = reason;
      db.exec("ROLLBACK");
    }
    assert.match(String(failure), /outside the immutable canonical source set/);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM drive_transfer_runs").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM drive_transfer_items").get().count, 0);
  } finally {
    db.close();
  }
});

test("the pinned canonical manifest is exact and the pending transfer is the non-POF 37", async () => {
  const bytes = await readFile(path.join(projectRoot, "data/official-channel-media.json"));
  // This digest pins the sanitized catalogue. Existing transfer runs retain their original identity.
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    "c41fcdd35942377e6b3b342245ae7404f7dac64d676d64bde06218a31859a3a8",
  );
  const manifest = JSON.parse(bytes.toString("utf8"));
  const canonical = manifest.items.filter(
    (item) =>
      item.mediaKind === "video" &&
      ["included_private", "included_public"].includes(item.inclusionStatus),
  );
  assert.equal(canonical.length, 40);
  assert.equal(new Set(canonical.map((item) => item.sourceFileId)).size, 40);
  assert.equal(
    canonical.reduce((total, item) => total + item.byteSize, 0),
    5007016635,
  );
  assert.deepEqual(
    Object.fromEntries(
      ["hardy-rifles", "pof-usa", "archon-firearms", "grayboe-rifle-stocks"].map((slug) => [
        slug,
        canonical.filter((item) => item.channelSlug === slug).length,
      ]),
    ),
    { "hardy-rifles": 21, "pof-usa": 3, "archon-firearms": 10, "grayboe-rifle-stocks": 6 },
  );
  const pending = canonical.filter((item) => item.channelSlug !== "pof-usa");
  assert.equal(pending.length, 37);
  assert.equal(
    pending.reduce((total, item) => total + item.byteSize, 0),
    4969533398,
  );
  assert.equal(
    manifest.items.filter((item) => item.inclusionStatus === "source_alias_private").length,
    13,
  );
  assert.equal(
    canonical.some((item) =>
      /01\. Strategy|Letter of Demand Edco/i.test(`${item.sourcePath} ${item.title}`),
    ),
    false,
  );
});

test("the transfer stays owner-only, cloud-to-cloud and separate from Stream or release", async () => {
  const [route, page, css, google, migration, secret, attachment, verification] = await Promise.all(
    [
      read("app/api/studio/drive-migration/route.ts"),
      read("app/studio/intake/page.tsx"),
      read("app/studio/migration/migration.css"),
      read("lib/server/google-drive-transfer.ts"),
      read("lib/server/drive-migration.ts"),
      read("lib/server/drive-transfer-secret.ts"),
      read("app/api/studio/official-channel-media/[mediaId]/attach-upload/route.ts"),
      read("app/api/studio/media-uploads/[uploadId]/verify-archive/route.ts"),
    ],
  );
  assert.match(route, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.doesNotMatch(route, /DigestStream|full_r2_sha256/);
  assert.match(route, /google_drive_source_sha256_plus_ordered_r2_part_rehash/);
  assert.match(route, /source_content_sha256 = \?/);
  assert.match(route, /source_revision_id = \?/);
  assert.match(route, /archive_object_version = \?/);
  assert.match(route, /archive_manifest_sha256 = \?/);
  assert.match(route, /COALESCE\(MIN\(part_number\), 0\) AS min_part/);
  assert.match(route, /partManifest\.max !== partManifest\.count/);
  assert.match(route, /status IN \('completed_with_errors', 'paused'\)/);
  assert.match(route, /last_error_code = 'DRIVE_SOURCE_PREFLIGHT_CONFLICT' THEN 'waiting'/);
  assert.match(route, /SUM\(CASE WHEN status = 'failed' THEN 1 ELSE 0 END\) AS failed/);
  assert.match(
    route,
    /Number\(preflight\?\.initialized \?\? 0\) === 0 && Number\(preflight\?\.failed \?\? 0\) > 0/,
  );
  // Retry version conflicts and audit ownership are exercised by the actual-handler
  // concurrency tests in drive-migration-controls.integration.test.mjs.
  assert.match(route, /private archive attachment did not match its verified transfer evidence/i);
  assert.match(route, /attached archive no longer matches its verified transfer evidence/i);
  assert.match(route, /rightsConfirmed: false/);
  assert.match(route, /publicReleaseConfirmed: false/);
  assert.match(route, /musicRightsStatus: "unconfirmed"/);
  assert.doesNotMatch(
    route,
    /media-processing\/\$\{.*submit|approve_public|distribution_jobs|automatic_publish\s*=\s*1|automatic_syndication\s*=\s*1/,
  );
  assert.match(attachment, /intakeSource === "drive_cloud_migration"/);
  assert.match(attachment, /ARCHIVE_FULL_HASH_REQUIRED/);
  assert.match(attachment, /transferSourceSha256 !== record\.assetSha256/);
  assert.match(attachment, /head\.version !== record\.transferArchiveVersion/);

  assert.match(google, /https:\/\/www\.googleapis\.com\/auth\/drive\.readonly/);
  assert.doesNotMatch(google, /drive\.file|drive\.metadata|Bearer.*searchParams/);
  assert.match(google, /authorization: `Bearer \$\{input\.accessToken\}`/);
  assert.match(google, /range: `bytes=\$\{input\.offset\}-\$\{end\}`/);
  assert.match(google, /revisions\/\$\{encodeURIComponent\(input\.revisionId\)\}/);
  assert.match(google, /response\.status !== 206/);
  assert.match(google, /DRIVE_RATE_LIMITED/);
  assert.match(migration, /media\.inclusion_status IN \('included_private', 'included_public'\)/);
  assert.match(migration, /media\.release_status IN \('draft_only', 'public_preview'\)/);
  assert.doesNotMatch(migration, /row\.inclusionStatus !== expected\.inclusionStatus/);
  assert.doesNotMatch(migration, /row\.releaseStatus !== expected\.releaseStatus/);
  assert.match(verification, /DRIVE_MIGRATION_VERIFICATION_BATCH_SIZE = 1/);
  assert.match(verification, /onlyIf: \{ etagMatches: upload\.archiveEtag \}/);
  assert.match(verification, /archive_object_version = COALESCE/);
  assert.match(secret, /AES-GCM/);
  assert.match(secret, /HKDF/);
  assert.doesNotMatch(secret, /INSERT[\s\S]*accessToken|UPDATE[\s\S]*refreshToken/);

  assert.match(route, /needsReauthorization \|\|\s*!retryable \|\|/);
  assert.match(css, /overflow-x:clip/);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.match(css, /\.migrationItems article\{min-width:0;grid-template-columns:44px/);
});
