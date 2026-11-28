import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { legacySourceFixture } from "../../tests/support/legacy-original-source-fixture.mjs";
import { digest } from "../../tests/support/media-original-fixture.mjs";
const output = path.resolve(process.argv[2] || ".sites-runtime/legacy-retained-reingest");
assert.ok(output.startsWith(path.resolve(".sites-runtime") + path.sep));
await mkdir(output, { mode: 0o700 });
const bytes = await readFile("public/tngo-system-test.mp4"),
  f = await legacySourceFixture({ data: bytes });
try {
  const whole = await digest(bytes),
    object = f.objects.get(f.key);
  object.customMetadata = {
    organization: "org_tngo",
    channel: "channel_fixture",
    asset: f.assetId,
    targetMedia: "media_fixture",
  };
  f.raw
    .prepare("UPDATE media_assets SET sha256=?,filename='retained.mp4',mime_type='video/mp4'")
    .run(whole);
  f.raw.exec(
    "UPDATE media_uploads SET initiated_by='owner@example.com',filename='retained.mp4',mime_type='video/mp4',intake_source='owner_assisted',archive_verified_at='2026-10-08'",
  );
  const tables = [
    "media_assets",
    "media_uploads",
    "official_channel_media",
    "channels",
    "media_upload_parts",
  ];
  const snapshot = {
    tables: tables.map((name) => {
      const q = f.raw.prepare("SELECT * FROM " + name),
        columns = q.columns().map((c) => ({ name: c.name, hidden: 0 }));
      return {
        name,
        rowid: null,
        columns,
        rows: q
          .all()
          .map((row) =>
            columns.map((c) =>
              row[c.name] === null
                ? ["null", null]
                : typeof row[c.name] === "number"
                  ? ["integer", String(row[c.name])]
                  : ["text", row[c.name]],
            ),
          ),
      };
    }),
  };
  await writeFile(path.join(output, "retained-object.mp4"), object.bytes, { mode: 0o600 });
  const metadata = {
    key: f.key,
    size: bytes.length,
    etag: object.etag,
    version: "isolated-fixture-version",
    customMetadata: object.customMetadata,
  };
  await writeFile(
    path.join(output, "objects.json"),
    JSON.stringify([{ metadata, file: "retained-object.mp4", sha256: whole }]),
    { mode: 0o600 },
  );
  await writeFile(path.join(output, "database.json"), JSON.stringify(snapshot), { mode: 0o600 });
  f.objects.clear();
  assert.equal((await f.get()).status, 409);
  const python = `import importlib.util,json,sys
from pathlib import Path
s=importlib.util.spec_from_file_location('custody','scripts/capture-owner-recovery.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
p=Path(sys.argv[1]);print(json.dumps(m.verify_original_custody(json.loads((p/'database.json').read_text()),json.loads((p/'objects.json').read_text()),p)))`;
  const verification = spawnSync("python3", ["-B", "-c", python, output], { encoding: "utf8" });
  assert.equal(verification.status, 0, verification.stderr);
  const custody = JSON.parse(verification.stdout);
  assert.equal(custody.legacy_verified_originals, 1);
  assert.equal(custody.legacy_verified_bytes, bytes.length);
  const restored = await readFile(path.join(output, custody.legacy_receipts[0].file));
  assert.equal(await digest(restored), whole);
  f.objects.set(f.key, { ...object, bytes: restored });
  assert.deepEqual(Buffer.from(await (await f.get()).arrayBuffer()), restored);
  f.raw.exec(
    "UPDATE media_processing_jobs SET status='awaiting_provider',attempts=0; UPDATE media_assets SET provider_asset_id=NULL",
  );
  const apiError = (code, message, status = 400) => Response.json({ code, message }, { status }),
    state = await f.load("lib/server/stream-state.ts", f.signer);
  let copies = 0,
    video = null,
    providerInputHash = null;
  const route = await f.load("app/api/studio/media-processing/[jobId]/submit/route.ts", {
    ...f.signer,
    ...state,
    ...(await f.load("lib/server/r2-multipart.ts")),
    getD1: () => f.db,
    getMediaBucket: () => f.bucket,
    requireStudioOwner: async () => ({ organizationId: "org_tngo", actor: "owner@example.com" }),
    apiError,
    requestId: () => crypto.randomUUID(),
    assertStreamProviderConfigured: () => {},
    secureStreamVideo: async (v) => v,
    getStreamVideo: async () => video,
    findExistingStreamVideo: async () => video,
    copyAssetToStream: async (asset, url, attempt) => {
      copies++;
      assert.equal(asset, f.assetId);
      assert.equal(attempt, 1);
      const ranges = await f.load("lib/server/r2-range.ts", { apiError });
      const source = await f.load("app/api/internal/stream-source/[assetId]/route.ts", {
        ...f.signer,
        ...ranges,
        getD1: () => f.db,
        getMediaBucket: () => f.bucket,
        apiError,
      });
      const response = await source.GET(new Request(url), {
        params: Promise.resolve({ assetId: f.assetId }),
      });
      assert.equal(response.status, 200);
      const delivered = Buffer.from(await response.arrayBuffer());
      assert.deepEqual(delivered, restored);
      providerInputHash = await digest(delivered);
      await writeFile(path.join(output, "provider-input.mp4"), delivered, { mode: 0o600 });
      video = {
        uid: "b".repeat(32),
        creator: "tngo-org_tngo",
        meta: { name: "tngo:" + asset, tngoAssetId: asset, tngoAttempt: 1 },
        requireSignedURLs: true,
        allowedOrigins: ["tngo.tv", "tngo.tv", "tngo-tv.zenas-capetown.chatgpt.site"],
        readyToStream: false,
        status: { state: "inprogress" },
      };
      throw Error("synthetic lost reply after exact source fetch");
    },
  });
  const request = () =>
      new Request("https://tngo.tv/api/studio/media-processing/job_fixture/submit", {
        method: "POST",
        headers: { origin: "https://tngo.tv" },
      }),
    ctx = { params: Promise.resolve({ jobId: "job_fixture" }) };
  const first = await route.POST(request(), ctx);
  assert.equal(first.status, 503, JSON.stringify(await first.clone().json()));
  const recovered = await route.POST(request(), ctx);
  assert.equal(recovered.status, 200, JSON.stringify(await recovered.clone().json()));
  assert.equal((await route.POST(request(), ctx)).status, 200);
  assert.equal(copies, 1);
  const report = {
    passed: true,
    path: "legacy_owner_or_Drive_retained_master_processing",
    bytes: restored.length,
    sha256: whole,
    providerInputHash,
    offlineCustody: custody.legacy_receipts[0],
    missingObjectRejected: true,
    actualSignedSourceAndSubmitRoute: true,
    lostReplyRecoveredWithoutSecondCopy: true,
    sourceUploadOrGoogleDownloadExecuted: false,
    restoreObjectIdentity:
      "Explicit isolated object adapter preserving fixture metadata/ETag; no real R2 object restore claimed",
    realProviderDelivery: false,
  };
  await writeFile(path.join(output, "results.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report));
} finally {
  f.raw.close();
}
