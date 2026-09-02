import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  titleFromVideoFilename,
  uploadPrivateMediaQueue,
} from "../lib/client/media-upload-pipeline.ts";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationRoot = path.join(projectRoot, "drizzle");
const read = (relative) => readFile(path.join(projectRoot, relative), "utf8");

async function migrationFiles() {
  return (await readdir(migrationRoot))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();
}

async function applyMigration(db, name) {
  const source = await readFile(path.join(migrationRoot, name), "utf8");
  for (const statement of source.split("--> statement-breakpoint").map((value) => value.trim()).filter(Boolean)) {
    db.exec(statement);
  }
}

async function openDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const files = (await migrationFiles()).filter((name) => name < "0015_");
  assert.ok(files.includes("0014_portal_media_upload_scope.sql"));
  for (const file of files) await applyMigration(db, file);
  await applyMigration(db, "0014_portal_media_upload_scope.sql");
  return db;
}

test("Version 30 migration keeps portal-created media private and rejects target-scope drift", async () => {
  const db = await openDatabase();
  try {
    db.exec(`
      INSERT INTO organizations (id, slug, name, kind)
      VALUES ('v30_org', 'v30-org', 'V30', 'platform');
      INSERT INTO channels
        (id, organization_id, slug, name, channel_type, verification_status, publishing_status)
      VALUES
        ('v30_channel_a', 'v30_org', 'v30-a', 'V30 A', 'manufacturer', 'verified', 'active'),
        ('v30_channel_b', 'v30_org', 'v30-b', 'V30 B', 'manufacturer', 'verified', 'active');
      INSERT INTO media_assets
        (id, organization_id, kind, status, archive_provider, storage_key,
         filename, mime_type, byte_size, created_by)
      VALUES
        ('v30_asset', 'v30_org', 'video_master', 'uploading', 'r2_owned',
         'private-ingest/v30', 'film.mp4', 'video/mp4', 8, 'editor@example.com');
      INSERT INTO official_channel_media
        (id, organization_id, channel_id, source_provider, source_file_id,
         source_path, title, media_kind, mime_type, byte_size, inclusion_status,
         release_status, automatic_publish, automatic_syndication)
      VALUES
        ('official_media_v30private00000001', 'v30_org', 'v30_channel_a',
         'tngo_portal', 'v30_asset', 'tngo://private-ingest/v30/film.mp4',
         'Private film', 'video', 'video/mp4', 8, 'included_private', 'draft_only', 0, 0);
      INSERT INTO official_channel_media_playback
        (media_id, playback_status, source_kind)
      VALUES ('official_media_v30private00000001', 'awaiting_private_archive', 'none');
    `);

    assert.deepEqual(
      { ...db.prepare(`
        SELECT source_provider AS sourceProvider, inclusion_status AS inclusionStatus,
               release_status AS releaseStatus, automatic_publish AS automaticPublish,
               automatic_syndication AS automaticSyndication,
               archive_asset_id AS archiveAssetId,
               public_approved_at AS publicApprovedAt
        FROM official_channel_media WHERE id = 'official_media_v30private00000001'
      `).get() },
      {
        sourceProvider: "tngo_portal",
        inclusionStatus: "included_private",
        releaseStatus: "draft_only",
        automaticPublish: 0,
        automaticSyndication: 0,
        archiveAssetId: null,
        publicApprovedAt: null,
      },
    );

    assert.throws(() => db.exec(`
      INSERT INTO official_channel_media
        (id, organization_id, channel_id, source_provider, source_file_id,
         source_path, title, media_kind, mime_type, inclusion_status, release_status)
      VALUES ('official_media_v30public000000002', 'v30_org', 'v30_channel_a',
              'tngo_portal', 'bad', 'tngo://private-ingest/bad', 'Bad', 'video',
              'video/mp4', 'included_public', 'public_preview');
    `), /portal media must begin as a private non-automatic draft/);

    assert.throws(() => db.exec(`
      UPDATE official_channel_media SET automatic_publish = 1
      WHERE id = 'official_media_v30private00000001';
    `), /portal media cannot enable automatic publishing or syndication/);

    const uploadSql = (targetChannel) => `
      INSERT INTO media_uploads
        (id, organization_id, channel_id, target_media_id, asset_id, initiated_by,
         idempotency_key, initiation_request_sha256, manufacturer_name, title,
         content_category, rights_owner, filename, mime_type, byte_size,
         client_fingerprint_sha256, part_size, total_parts, storage_key,
         provider_upload_id, expires_at)
      VALUES
        ('upload_v30-00000000000000000001', 'v30_org', '${targetChannel}',
         'official_media_v30private00000001', 'v30_asset', 'editor@example.com',
         'idempotency-v30-0001', '${"a".repeat(64)}', 'V30 A', 'Private film',
         'product_overview', 'V30 A', 'film.mp4', 'video/mp4', 8,
         '${"b".repeat(64)}', 8388608, 1, 'private-ingest/v30',
         'provider-v30', '2099-01-01T00:00:00.000Z');
    `;
    assert.throws(
      () => db.exec(uploadSql("v30_channel_b")),
      /media upload target tenant or channel mismatch/,
    );
    db.exec(uploadSql("v30_channel_a"));
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM media_uploads WHERE organization_id = 'v30_org'").get().count, 1);
  } finally {
    db.close();
  }
});

function memoryStorage() {
  const values = new Map();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

function uploadFetchHarness(options = {}) {
  const calls = [];
  const sessions = new Map();
  let sequence = 0;
  let verificationPass = 0;
  const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
  const fetcher = async (input, init = {}) => {
    const url = String(input);
    calls.push({
      url,
      method: init.method ?? "GET",
      body: init.body,
      headers: init.headers,
      signal: init.signal,
    });
    if (url === "/api/studio/media-uploads" && init.method === "POST") {
      sequence += 1;
      const id = `upload_fake-${String(sequence).padStart(20, "0")}`;
      const body = JSON.parse(String(init.body));
      const upload = {
        id,
        assetId: `asset_fake-${sequence}`,
        targetMediaId: `official_media_fake${String(sequence).padStart(20, "0")}`,
        byteSize: body.byteSize,
        partSize: 4,
        totalParts: Math.ceil(body.byteSize / 4),
        clientFingerprintSha256: body.clientFingerprintSha256,
        uploadedParts: [],
      };
      sessions.set(id, upload);
      return json({ upload }, 201);
    }
    const detail = url.match(/^\/api\/studio\/media-uploads\/(upload_fake-[^/]+)$/);
    if (detail && !init.method) return json({ upload: sessions.get(detail[1]) });
    if (/\/parts\/\d+$/.test(url)) return json({ accepted: true }, 201);
    if (url.endsWith("/complete")) return json({ upload: { status: "uploaded_unverified" } });
    if (url.endsWith("/verify-archive")) {
      verificationPass += 1;
      if (options.verify) return options.verify({ pass: verificationPass, json });
      return json({
        upload: { status: "archive_validated" },
        verification: { complete: true },
        processingStatus: "awaiting_provider",
      });
    }
    if (url.includes("/attach-upload")) {
      const uploadId = JSON.parse(String(init.body)).uploadId;
      const upload = sessions.get(uploadId);
      return json({ media: {
        id: upload.targetMediaId,
        assetId: upload.assetId,
        processingJobId: `processing_${upload.assetId}_adaptive_package`,
      } });
    }
    if (url.endsWith("/submit")) return json({ job: { status: "processing" } }, 202);
    throw new Error(`Unexpected request: ${url}`);
  };
  return { calls, fetcher };
}

function privateMetadata(file, overrides = {}) {
  return {
    channelId: "channel_manufacturer_d0cdc8c13252ee71",
    title: titleFromVideoFilename(file.name),
    contentCategory: "product_overview",
    rightsOwner: "POF USA",
    rightsConfirmed: true,
    musicRightsStatus: "none",
    publicReleaseConfirmed: true,
    commercialDisclosure: "From POF USA's official channel.",
    processPrivately: false,
    ...overrides,
  };
}

test("one file and a multi-file queue share the same private pipeline without release or syndication", async () => {
  const firstHarness = uploadFetchHarness();
  const one = new File([new Uint8Array([1, 2, 3, 4, 5])], "Renegade-one.mp4", { type: "video/mp4" });
  const common = {
    channelId: "channel_manufacturer_d0cdc8c13252ee71",
    title: titleFromVideoFilename(one.name),
    contentCategory: "product_overview",
    rightsOwner: "POF USA",
    rightsConfirmed: true,
    musicRightsStatus: "none",
    publicReleaseConfirmed: true,
    commercialDisclosure: "From POF USA's official channel.",
    processPrivately: true,
  };
  const single = await uploadPrivateMediaQueue([{ file: one, metadata: common }], {
    fetcher: firstHarness.fetcher,
    storage: memoryStorage(),
    wait: async () => {},
  });
  assert.equal(single.length, 1);
  assert.equal(single[0].ok, true);
  assert.equal(firstHarness.calls.filter((call) => call.url === "/api/studio/media-uploads").length, 1);
  assert.equal(firstHarness.calls.filter((call) => call.url.endsWith("/submit")).length, 1);

  const batchHarness = uploadFetchHarness();
  const files = ["Alpha.mp4", "Bravo.mov", "Charlie.mkv"].map(
    (name, index) => new File([new Uint8Array([index + 1, 2, 3])], name, { type: name.endsWith(".mov") ? "video/quicktime" : name.endsWith(".mkv") ? "video/x-matroska" : "video/mp4" }),
  );
  const batch = await uploadPrivateMediaQueue(files.map((file) => ({
    file,
    metadata: {
      ...common,
      title: titleFromVideoFilename(file.name),
      rightsConfirmed: false,
      publicReleaseConfirmed: false,
      musicRightsStatus: "unconfirmed",
      processPrivately: false,
    },
  })), {
    fetcher: batchHarness.fetcher,
    storage: memoryStorage(),
    wait: async () => {},
  });
  assert.equal(batch.length, 3);
  assert.ok(batch.every((result) => result.ok));
  assert.equal(batchHarness.calls.filter((call) => call.url === "/api/studio/media-uploads").length, 3);
  assert.ok(batchHarness.calls.every((call) => !/\/release|distribution|syndicat/i.test(call.url)));
  assert.equal(batchHarness.calls.filter((call) => call.url.endsWith("/submit")).length, 0);
});

test("Brand Studio exposes a true one-or-many file control while public release remains owner-only", async () => {
  const [uploader, intake, create, auth, release, submit] = await Promise.all([
    read("app/brand-studio/brand-media-uploader.tsx"),
    read("app/studio/intake/page.tsx"),
    read("app/api/studio/media-uploads/route.ts"),
    read("lib/server/brand-studio.ts"),
    read("app/api/studio/official-channel-media/[mediaId]/release/route.ts"),
    read("app/api/studio/media-processing/[jobId]/submit/route.ts"),
  ]);
  assert.match(uploader, /type="file"[\s\S]*?multiple/);
  assert.match(uploader, /uploadDirectStreamQueue/);
  assert.match(intake, /canonicalMode: targetMediaId \? "existing" : "create"/);
  assert.doesNotMatch(intake, /disabled=\{!file \|\| !targetMediaId/);
  assert.match(create, /requireBrandStudio\(request, \{ sameOrigin: true \}\)/);
  assert.match(create, /channelAccess\.role === "owner" \|\| channelAccess\.role === "brand_admin"/);
  assert.match(auth, /channel\?\.role !== "brand_editor" \|\| upload\?\.initiatedBy === auth\.principal\.actor/);
  assert.match(release, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(submit, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
});

test("archive verification honors Retry-After and then completes without a request storm", async () => {
  const waits = [];
  const harness = uploadFetchHarness({
    verify: ({ pass, json }) => pass === 1
      ? json({
          upload: { status: "verifying_archive" },
          verification: { complete: false, verifiedParts: 1, totalParts: 2 },
        }, 202, { "retry-after": "2" })
      : json({
          upload: { status: "archive_validated" },
          verification: { complete: true, verifiedParts: 2, totalParts: 2 },
          processingStatus: "awaiting_provider",
        }),
  });
  const file = new File([new Uint8Array([1, 2, 3, 4, 5])], "Retry-after.mp4", { type: "video/mp4" });
  const result = await uploadPrivateMediaQueue([{ file, metadata: privateMetadata(file) }], {
    fetcher: harness.fetcher,
    storage: memoryStorage(),
    wait: async (milliseconds) => waits.push(milliseconds),
    random: () => 0.5,
  });
  assert.equal(result[0].ok, true);
  assert.deepEqual(waits, [2_000]);
  assert.equal(harness.calls.filter((call) => call.url.endsWith("/verify-archive")).length, 2);
});

test("stalled archive verification uses bounded increasing waits", async () => {
  const waits = [];
  const harness = uploadFetchHarness({
    verify: ({ pass, json }) => pass < 3
      ? json({
          upload: { status: "verifying_archive" },
          verification: { complete: false, verifiedParts: 0, totalParts: 2 },
        }, 202)
      : json({
          upload: { status: "archive_validated" },
          verification: { complete: true, verifiedParts: 2, totalParts: 2 },
        }),
  });
  const file = new File([new Uint8Array([1, 2, 3])], "Stalled.mp4", { type: "video/mp4" });
  const result = await uploadPrivateMediaQueue([{ file, metadata: privateMetadata(file) }], {
    fetcher: harness.fetcher,
    storage: memoryStorage(),
    wait: async (milliseconds) => waits.push(milliseconds),
    random: () => 0.5,
  });
  assert.equal(result[0].ok, true);
  assert.deepEqual(waits, [300, 600]);
});

test("Retry-After zero is floored and a busy archive verifier retries safely", async () => {
  const waits = [];
  const harness = uploadFetchHarness({
    verify: ({ pass, json }) => pass === 1
      ? json({ code: "ARCHIVE_VERIFICATION_BUSY", message: "Another verifier owns the lease." }, 409, { "retry-after": "0" })
      : json({
          upload: { status: "archive_validated" },
          verification: { complete: true, verifiedParts: 1, totalParts: 1 },
        }),
  });
  const file = new File([new Uint8Array([1])], "Busy.mp4", { type: "video/mp4" });
  const result = await uploadPrivateMediaQueue([{ file, metadata: privateMetadata(file) }], {
    fetcher: harness.fetcher,
    storage: memoryStorage(),
    wait: async (milliseconds) => waits.push(milliseconds),
    random: () => 0.5,
  });
  assert.equal(result[0].ok, true);
  assert.deepEqual(waits, [300]);
  assert.equal(harness.calls.filter((call) => call.url.endsWith("/verify-archive")).length, 2);
});

test("a terminal archive integrity conflict does not retry or attach", async () => {
  const waits = [];
  const harness = uploadFetchHarness({
    verify: ({ json }) => json({ code: "ARCHIVE_INTEGRITY_FAILED", message: "Archive integrity failed." }, 409),
  });
  const file = new File([new Uint8Array([1])], "Integrity.mp4", { type: "video/mp4" });
  const result = await uploadPrivateMediaQueue([{ file, metadata: privateMetadata(file) }], {
    fetcher: harness.fetcher,
    storage: memoryStorage(),
    wait: async (milliseconds) => waits.push(milliseconds),
  });
  assert.equal(result[0].ok, false);
  assert.match(result[0].error, /integrity failed/i);
  assert.equal(waits.length, 0);
  assert.equal(harness.calls.filter((call) => call.url.endsWith("/verify-archive")).length, 1);
  assert.equal(harness.calls.filter((call) => call.url.includes("/attach-upload")).length, 0);
});

test("archive verification stops safely after 500 attempts", async () => {
  const waits = [];
  const harness = uploadFetchHarness({
    verify: ({ json }) => json({
      upload: { status: "verifying_archive" },
      verification: { complete: false, verifiedParts: 0, totalParts: 1 },
    }, 202),
  });
  const file = new File([new Uint8Array([1])], "Bounded.mp4", { type: "video/mp4" });
  const result = await uploadPrivateMediaQueue([{ file, metadata: privateMetadata(file) }], {
    fetcher: harness.fetcher,
    storage: memoryStorage(),
    wait: async (milliseconds) => waits.push(milliseconds),
    random: () => 0.5,
  });
  assert.equal(result[0].ok, false);
  assert.match(result[0].error, /did not finish safely/i);
  assert.equal(harness.calls.filter((call) => call.url.endsWith("/verify-archive")).length, 500);
  assert.equal(waits.length, 499);
  assert.ok(waits.every((milliseconds) => milliseconds <= 5_000));
});

test("a cancelled queue makes no request for the next file", async () => {
  const controller = new AbortController();
  const base = uploadFetchHarness();
  const fetcher = async (input, init) => {
    const response = await base.fetcher(input, init);
    if (String(input).includes("/attach-upload")) controller.abort();
    return response;
  };
  const files = ["First.mp4", "Second.mp4"].map(
    (name) => new File([new Uint8Array([1, 2])], name, { type: "video/mp4" }),
  );
  await assert.rejects(
    uploadPrivateMediaQueue(files.map((file) => ({ file, metadata: privateMetadata(file) })), {
      fetcher,
      storage: memoryStorage(),
      signal: controller.signal,
      wait: async () => {},
    }),
    (reason) => reason?.name === "AbortError",
  );
  assert.equal(base.calls.filter((call) => call.url === "/api/studio/media-uploads").length, 1);
  assert.ok(base.calls.every((call) => call.signal === controller.signal));
});

test("pre-cancellation makes no request and a cancelled upload preserves its idempotency key", async () => {
  const preCancelled = new AbortController();
  preCancelled.abort();
  const untouched = uploadFetchHarness();
  const file = new File([new Uint8Array([1, 2, 3])], "Resume-me.mp4", { type: "video/mp4" });
  await assert.rejects(
    uploadPrivateMediaQueue([{ file, metadata: privateMetadata(file) }], {
      fetcher: untouched.fetcher,
      signal: preCancelled.signal,
    }),
    (reason) => reason?.name === "AbortError",
  );
  assert.equal(untouched.calls.length, 0);

  const storage = memoryStorage();
  const controller = new AbortController();
  const interrupted = uploadFetchHarness({
    verify: ({ json }) => {
      controller.abort();
      return json({
        upload: { status: "verifying_archive" },
        verification: { complete: false, verifiedParts: 0, totalParts: 1 },
      }, 202);
    },
  });
  await assert.rejects(
    uploadPrivateMediaQueue([{ file, metadata: privateMetadata(file) }], {
      fetcher: interrupted.fetcher,
      storage,
      signal: controller.signal,
      wait: async () => {},
    }),
    (reason) => reason?.name === "AbortError",
  );
  const preservedKey = [...storage.values.values()][0];
  assert.ok(preservedKey);

  const resumed = uploadFetchHarness();
  const retry = await uploadPrivateMediaQueue([{ file, metadata: privateMetadata(file) }], {
    fetcher: resumed.fetcher,
    storage,
    wait: async () => {},
  });
  assert.equal(retry[0].ok, true);
  const createCall = resumed.calls.find((call) => call.url === "/api/studio/media-uploads");
  assert.equal(createCall.headers["idempotency-key"], preservedKey);
  assert.equal(storage.values.size, 0);
});
