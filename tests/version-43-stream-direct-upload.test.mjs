import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";

const read = (relative) => readFile(new URL(`../${relative}`, import.meta.url), "utf8");
const streamPipelineSource = await read("lib/client/stream-upload-pipeline.ts");
const runnableStreamPipeline = streamPipelineSource
  .replace(
    'import { retainOriginal } from "./original-upload-pipeline";',
    'const retainOriginal = async () => ({originalId:"original_00000000-0000-0000-0000-000000000001",clientFingerprintSha256:"d".repeat(64)});',
  )
  .replace(
    'import { Upload } from "tus-js-client";',
    "class Upload { constructor() { throw new Error('TUS should be injected in this test'); } }",
  )
  .replace(
    /import \{[\s\S]*?\} from "\.\/media-upload-pipeline";/,
    `const fileResumeFingerprint = async () => "d".repeat(64);
     const inferredVideoMimeType = (file) => file.type || "video/mp4";
     const isUploadAbortError = (reason) => reason?.name === "AbortError";
     const titleFromVideoFilename = (name) => name.replace(/\\.[^.]+$/, "");`,
  );
const compiledStreamPipeline = transpileFixture(runnableStreamPipeline, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { uploadDirectStreamQueue, uploadOneDirectStreamMedia } = await import(
  `data:text/javascript;base64,${Buffer.from(compiledStreamPipeline).toString("base64")}`
);

function metadata(overrides = {}) {
  return {
    channelId: "channel_test",
    channelSlug: "pof-usa",
    title: "Private test film",
    contentCategory: "product_overview",
    rightsOwner: "POF USA",
    rightsConfirmed: true,
    musicRightsStatus: "none",
    publicReleaseConfirmed: true,
    commercialDisclosure: "From POF USA’s official channel.",
    durationSeconds: 90,
    width: 1920,
    height: 1080,
    orientation: "landscape",
    ...overrides,
  };
}

function statements(source) {
  return source
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter(Boolean);
}

function memoryStorage(entries = []) {
  const values = new Map(entries);
  return {
    values,
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    removeItem(key) {
      values.delete(key);
    },
  };
}

test("direct Stream migration replaces the Version 14 portal guard, replays, and preserves both safe intake forms", async () => {
  const [portalScopeSource, directStreamSource] = await Promise.all([
    read("drizzle/0014_portal_media_upload_scope.sql"),
    read("drizzle/0021_direct_stream_studio.sql"),
  ]);
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE organizations (id TEXT PRIMARY KEY);
    CREATE TABLE channels (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL);
    CREATE TABLE media_assets (
      id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, kind TEXT NOT NULL,
      status TEXT NOT NULL, archive_provider TEXT NOT NULL, video_provider TEXT,
      provider_asset_id TEXT, stream_access_policy TEXT
    );
    CREATE TABLE official_channel_media (
      id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, channel_id TEXT NOT NULL,
      source_provider TEXT NOT NULL, source_file_id TEXT NOT NULL, source_path TEXT NOT NULL,
      media_kind TEXT NOT NULL, archive_asset_id TEXT, inclusion_status TEXT NOT NULL,
      release_status TEXT NOT NULL, automatic_publish INTEGER NOT NULL,
      automatic_syndication INTEGER NOT NULL, public_approved_at TEXT, public_approved_by TEXT
    );
    CREATE TABLE media_uploads (
      id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, channel_id TEXT NOT NULL,
      asset_id TEXT NOT NULL, target_media_id TEXT, byte_size INTEGER NOT NULL
    );
  `);
  for (const statement of statements(portalScopeSource)) db.exec(statement);
  for (const statement of statements(directStreamSource)) db.exec(statement);
  for (const statement of statements(directStreamSource)) db.exec(statement);
  const uid = "a".repeat(32);
  db.exec(`
    INSERT INTO organizations VALUES ('org_tngo');
    INSERT INTO channels VALUES ('channel_test', 'org_tngo');
    INSERT INTO media_assets VALUES
      ('asset_test', 'org_tngo', 'stream_source', 'uploading', 'cloudflare_stream',
       'cloudflare_stream', '${uid}', 'signed_required');
    INSERT INTO official_channel_media VALUES
      ('media_test', 'org_tngo', 'channel_test', 'tngo_portal', '${uid}',
       'cloudflare-stream://${uid}', 'video', 'asset_test', 'included_private',
       'draft_only', 0, 0, NULL, NULL);
    INSERT INTO media_uploads VALUES
      ('upload_test', 'org_tngo', 'channel_test', 'asset_test', 'media_test', 100);
    INSERT INTO stream_direct_uploads
      (id, organization_id, channel_id, upload_id, asset_id, media_id,
       provider_asset_id, upload_url, upload_length, reserved_duration_seconds, expires_at)
    VALUES
      ('direct_test', 'org_tngo', 'channel_test', 'upload_test', 'asset_test',
       'media_test', '${uid}', 'https://upload.videodelivery.net/tus/${uid}', 100,
       180, '2099-01-01T00:00:00.000Z');

    INSERT INTO official_channel_media VALUES
      ('media_legacy', 'org_tngo', 'channel_test', 'tngo_portal', 'legacy.mp4',
       'tngo://private-ingest/channel_test/legacy.mp4', 'video', NULL,
       'included_private', 'draft_only', 0, 0, NULL, NULL);
  `);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM stream_direct_uploads").get().count, 1);
  assert.equal(
    db
      .prepare("SELECT COUNT(*) AS count FROM official_channel_media WHERE id = 'media_legacy'")
      .get().count,
    1,
  );

  const invalidDirectForms = [
    {
      asset: "asset_wrong_kind",
      uid: "b".repeat(32),
      kind: "video_master",
      path: `cloudflare-stream://${"b".repeat(32)}`,
      sourceFileId: "b".repeat(32),
      automaticPublish: 0,
    },
    {
      asset: "asset_wrong_path",
      uid: "c".repeat(32),
      kind: "stream_source",
      path: "https://upload.videodelivery.net/not-an-internal-source",
      sourceFileId: "c".repeat(32),
      automaticPublish: 0,
    },
    {
      asset: "asset_automatic",
      uid: "d".repeat(32),
      kind: "stream_source",
      path: `cloudflare-stream://${"d".repeat(32)}`,
      sourceFileId: "d".repeat(32),
      automaticPublish: 1,
    },
  ];
  for (const [index, form] of invalidDirectForms.entries()) {
    db.prepare(
      `
      INSERT INTO media_assets
        (id, organization_id, kind, status, archive_provider, video_provider,
         provider_asset_id, stream_access_policy)
      VALUES (?, 'org_tngo', ?, 'uploading', 'cloudflare_stream',
              'cloudflare_stream', ?, 'signed_required')
    `,
    ).run(form.asset, form.kind, form.uid);
    assert.throws(
      () =>
        db
          .prepare(
            `
        INSERT INTO official_channel_media
          (id, organization_id, channel_id, source_provider, source_file_id, source_path,
           media_kind, archive_asset_id, inclusion_status, release_status,
           automatic_publish, automatic_syndication, public_approved_at, public_approved_by)
        VALUES (?, 'org_tngo', 'channel_test', 'tngo_portal', ?, ?, 'video', ?,
                'included_private', 'draft_only', ?, 0, NULL, NULL)
      `,
          )
          .run(
            `media_invalid_${index}`,
            form.sourceFileId,
            form.path,
            form.asset,
            form.automaticPublish,
          ),
      /portal media must begin as a private non-automatic draft/,
    );
  }

  assert.throws(
    () =>
      db.exec(
        "UPDATE stream_direct_uploads SET provider_asset_id = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' WHERE id = 'direct_test'",
      ),
    /identity is immutable/,
  );
  db.close();
});

test("an interrupted completion acknowledgement retains the retry key and the second attempt does not transfer bytes again", async () => {
  const calls = [];
  const uid = "b".repeat(32);
  const file = new File([new Uint8Array([1, 2, 3, 4])], "Renegade.mp4", { type: "video/mp4" });
  const storage = memoryStorage();
  let serverCompleted = false;
  let transferCalls = 0;
  let completionCalls = 0;
  const fetcher = async (input, init = {}) => {
    const url = String(input);
    calls.push({
      url,
      method: init.method ?? "GET",
      idempotencyKey: new Headers(init.headers).get("idempotency-key"),
    });
    if (url.endsWith("/stream-uploads")) {
      const body = JSON.parse(String(init.body));
      return Response.json(
        {
          upload: {
            id: "upload_00000000-0000-0000-0000-000000000001",
            assetId: "asset_00000000-0000-0000-0000-000000000001",
            mediaId: "official_media_00000000000000000000000000000001",
            title: body.title,
            filename: body.filename,
            byteSize: body.byteSize,
            clientFingerprintSha256: body.clientFingerprintSha256,
            status: "provisioned",
            providerAssetId: uid,
            uploadUrl: `https://upload.videodelivery.net/tus/${uid}`,
            expiresAt: "2099-01-01T00:00:00.000Z",
            chunkSize: 52_428_800,
            transferComplete: serverCompleted,
          },
        },
        { status: 201 },
      );
    }
    if (url.endsWith("/complete")) {
      completionCalls += 1;
      if (completionCalls === 1) {
        serverCompleted = true;
        throw new Error("tab connection closed after transfer");
      }
      return Response.json(
        {
          upload: {
            id: "upload_00000000-0000-0000-0000-000000000001",
            providerAssetId: uid,
            status: "processing",
            safeToClose: true,
          },
        },
        { status: 202 },
      );
    }
    throw new Error(`unexpected request: ${url}`);
  };
  const options = {
    fetcher,
    storage,
    transfer: async (_file, session) => {
      assert.equal(session.providerAssetId, uid);
      transferCalls += 1;
    },
  };

  await assert.rejects(
    uploadOneDirectStreamMedia(file, metadata(), options),
    /Cloudflare received the transfer, but TNGO could not confirm it yet/,
  );
  assert.equal(transferCalls, 1);
  assert.equal(
    storage.values.size,
    1,
    "the same idempotency key must survive a lost acknowledgement",
  );

  const result = await uploadOneDirectStreamMedia(file, metadata(), options);
  assert.equal(transferCalls, 1, "a provider-confirmed transfer must not resend the file");
  assert.equal(result.status, "processing_private");
  assert.equal(result.providerAssetId, uid);
  assert.equal(
    storage.values.size,
    0,
    "the retry key is cleared only after TNGO acknowledges completion",
  );
  assert.equal(calls.filter((call) => call.url.endsWith("/stream-uploads")).length, 2);
  assert.equal(calls.filter((call) => call.url.endsWith("/complete")).length, 2);
  const sessionKeys = calls
    .filter((call) => call.url.endsWith("/stream-uploads"))
    .map((call) => call.idempotencyKey);
  assert.equal(sessionKeys[0], sessionKeys[1]);
  assert.ok(calls.every((call) => !call.url.includes("/api/studio/media-uploads")));
});

test("apiError string codes replace stale direct-session keys and retry once", async () => {
  const fingerprint = "d".repeat(64);
  const file = new File([new Uint8Array([1, 2, 3, 4])], "Renegade.mp4", { type: "video/mp4" });
  const storageKey = `tngo:stream-upload:pof-usa:${file.size}:${encodeURIComponent(file.name)}:${fingerprint}`;
  const staleKey = "stale-idempotency-key-0001";
  const storage = memoryStorage([[storageKey, staleKey]]);
  const seenKeys = [];
  await assert.rejects(
    uploadOneDirectStreamMedia(file, metadata(), {
      storage,
      fetcher: async (input, init = {}) => {
        assert.ok(String(input).endsWith("/stream-uploads"));
        const key = new Headers(init.headers).get("idempotency-key");
        seenKeys.push(key);
        if (seenKeys.length === 2) {
          return Response.json(
            {
              error: "STREAM_DIRECT_REQUEST_FAILED",
              message: "A fresh private session could not be opened.",
            },
            { status: 503 },
          );
        }
        return Response.json(
          { error: "DIRECT_UPLOAD_EXPIRED", message: "The saved resumable link expired." },
          { status: 409 },
        );
      },
    }),
    /A fresh private session could not be opened\./,
  );
  assert.equal(seenKeys.length, 2);
  assert.equal(seenKeys[0], staleKey);
  assert.notEqual(seenKeys[1], staleKey);
  assert.equal(storage.values.get(storageKey), seenKeys[1]);
});

test("a recovered canonical session reports metadata reuse and keeps duration and orientation in the request", async () => {
  const uid = "e".repeat(32);
  const file = new File([new Uint8Array([1, 2, 3, 4])], "Portrait.mov", {
    type: "video/quicktime",
  });
  let requestBody;
  const progress = [];
  const result = await uploadOneDirectStreamMedia(
    file,
    metadata({
      title: "New local title",
      durationSeconds: 121.25,
      width: 1080,
      height: 1920,
      orientation: "portrait",
    }),
    {
      storage: memoryStorage(),
      onProgress: (value) => progress.push(value),
      fetcher: async (input, init = {}) => {
        const url = String(input);
        if (url.endsWith("/stream-uploads")) {
          requestBody = JSON.parse(String(init.body));
          return Response.json({
            upload: {
              id: "upload_00000000-0000-0000-0000-000000000002",
              assetId: "asset_00000000-0000-0000-0000-000000000002",
              mediaId: "official_media_00000000000000000000000000000002",
              title: "Saved canonical title",
              filename: requestBody.filename,
              byteSize: requestBody.byteSize,
              clientFingerprintSha256: requestBody.clientFingerprintSha256,
              status: "processing",
              providerAssetId: uid,
              uploadUrl: `https://upload.videodelivery.net/tus/${uid}`,
              expiresAt: "2099-01-01T00:00:00.000Z",
              chunkSize: 52_428_800,
              transferComplete: true,
              canonicalMetadataReused: true,
            },
          });
        }
        if (url.endsWith("/complete")) {
          return Response.json(
            {
              upload: {
                id: "upload_00000000-0000-0000-0000-000000000002",
                providerAssetId: uid,
                status: "processing",
                safeToClose: true,
              },
            },
            { status: 202 },
          );
        }
        throw new Error(`unexpected request: ${url}`);
      },
      transfer: async () => {
        throw new Error("a recovered completed transfer must not run TUS again");
      },
    },
  );

  assert.equal(requestBody.durationSeconds, 121.25);
  assert.equal(requestBody.width, 1080);
  assert.equal(requestBody.height, 1920);
  assert.equal(requestBody.orientation, "portrait");
  assert.equal(result.title, "Saved canonical title");
  assert.match(result.metadataNotice, /Saved canonical title/);
  assert.ok(progress.some((value) => /existing metadata/.test(value.message)));
});

test("batch transfers use three workers and preserve successful indexes for retry-only-failed UI", async () => {
  const files = ["One.mp4", "Two.mp4", "Three.mp4", "Four.mp4", "Five.mp4"].map(
    (name) => new File([new Uint8Array([1])], name, { type: "video/mp4" }),
  );
  let active = 0;
  let maximumActive = 0;
  const results = await uploadDirectStreamQueue(
    files.map((file) => ({ file, metadata: metadata({ title: file.name }) })),
    {
      uploadOne: async (file, itemMetadata) => {
        active += 1;
        maximumActive = Math.max(maximumActive, active);
        await new Promise((resolve) => setTimeout(resolve, 10));
        active -= 1;
        if (file.name === "Two.mp4") throw new Error("temporary transfer failure");
        return {
          uploadId: `upload_${file.name}`,
          mediaId: `media_${file.name}`,
          assetId: `asset_${file.name}`,
          providerAssetId: "c".repeat(32),
          title: itemMetadata.title,
          status: "processing_private",
        };
      },
    },
  );
  assert.equal(maximumActive, 3);
  assert.deepEqual(
    results.map((result) => result.index),
    [0, 1, 2, 3, 4],
  );
  assert.deepEqual(
    results.filter((result) => result.ok).map((result) => result.index),
    [0, 2, 3, 4],
  );
  assert.equal(results[1].ok, false);
});

test("batch cancellation returns partial successes, waits for workers, and leaves only unfinished files retryable", async () => {
  const files = ["Done.mp4", "Cancel.mp4", "Waiting.mp4"].map(
    (name) => new File([new Uint8Array([1])], name, { type: "video/mp4" }),
  );
  const controller = new AbortController();
  const started = [];
  let activeWorkers = 0;
  const results = await uploadDirectStreamQueue(
    files.map((file) => ({ file, metadata: metadata({ title: file.name }) })),
    {
      concurrency: 2,
      signal: controller.signal,
      uploadOne: async (file) => {
        started.push(file.name);
        activeWorkers += 1;
        if (file.name === "Done.mp4") {
          activeWorkers -= 1;
          return {
            uploadId: "upload_done",
            mediaId: "media_done",
            assetId: "asset_done",
            providerAssetId: "c".repeat(32),
            title: "Done",
            status: "processing_private",
          };
        }
        controller.abort();
        await new Promise((resolve) => setTimeout(resolve, 10));
        activeWorkers -= 1;
        throw new DOMException("cancelled", "AbortError");
      },
    },
  );

  assert.equal(
    activeWorkers,
    0,
    "the queue must not return while a transfer worker is still cleaning up",
  );
  assert.deepEqual(started, ["Done.mp4", "Cancel.mp4"]);
  assert.equal(results.length, 3);
  assert.equal(results[0].ok, true, "a completed acknowledgement must survive a later batch abort");
  assert.deepEqual(
    results.filter((result) => !result.ok).map((result) => [result.index, result.cancelled]),
    [
      [1, true],
      [2, true],
    ],
  );
});

test("brand upload route keeps Cloudflare processing private and webhook-driven", async () => {
  const [route, complete, uploader, webhook, stream, streamState] = await Promise.all([
    read("app/api/brand-studio/channels/[slug]/stream-uploads/route.ts"),
    read("app/api/brand-studio/channels/[slug]/stream-uploads/[uploadId]/complete/route.ts"),
    read("app/brand-studio/brand-media-uploader.tsx"),
    read("app/api/webhooks/cloudflare-stream/route.ts"),
    read("lib/server/cloudflare-stream.ts"),
    read("lib/server/stream-state.ts"),
  ]);
  assert.match(
    route,
    /requireBrandChannel\(request, slug, "brand_editor", \{ sameOrigin: true \}\)/,
  );
  assert.match(route, /requireOriginalReceipt/);
  assert.match(route, /submitOriginalToStream/);
  assert.match(route, /'included_private', 'draft_only', 0, 0/);
  assert.match(route, /automaticPublish: false/);
  assert.match(route, /automaticSyndication: false/);
  assert.match(complete, /safeToClose: true/);
  assert.match(uploader, /uploadDirectStreamQueue/);
  assert.match(uploader, /Studio may be closed/);
  assert.doesNotMatch(uploader, /uploadPrivateMediaQueue/);
  assert.match(webhook, /STREAM_WEBHOOK_TARGET_SQL/);
  assert.match(streamState, /stream_direct_uploads/);
  assert.match(stream, /\?direct_user=true/);
  assert.match(stream, /"Tus-Resumable": "1\.0\.0"/);
  assert.match(stream, /"Upload-Creator": "tngo-org_tngo"/);
});

test("owner schema maintenance is fixed, same-origin, transactional and replay-safe", async () => {
  const [route, page, control] = await Promise.all([
    read("app/api/studio/schema/direct-stream/route.ts"),
    read("app/studio/schema/direct-stream/schema-control.tsx"),
    read("app/studio/schema/direct-stream/schema-control.tsx"),
  ]);

  assert.match(route, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(route, /DIRECT_STREAM_MIGRATION\.split\("--> statement-breakpoint"\)/);
  assert.match(route, /await d1\.batch\(\[/);
  assert.match(route, /\.\.\.DIRECT_STREAM_STATEMENTS\.map/);
  assert.match(route, /auditStatement,/);
  assert.doesNotMatch(route, /\.exec\(DIRECT_STREAM_MIGRATION\)/);
  assert.match(route, /DIRECT_STREAM_SCHEMA_CONFLICT/);
  assert.match(route, /columnConflicts/);
  assert.match(route, /objectConflicts/);
  assert.match(page, /DirectStreamSchemaControl/);
  assert.match(control, /fetch\("\/api\/studio\/schema\/direct-stream"/);
  assert.match(control, /method: "POST"/);
  assert.match(control, /role="status"/);
  assert.doesNotMatch(route, /automatic_publish\s*=\s*1|automatic_syndication\s*=\s*1/);
});
