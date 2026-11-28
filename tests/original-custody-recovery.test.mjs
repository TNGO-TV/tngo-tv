import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readFile, readdir, writeFile, mkdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createWorker, scriptManifest } from "./support/miniflare.mjs";
import { insert } from "./helpers/studios-fixture.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const partSize = 8388608;
const compiled = await build({
  entryPoints: [resolve(root, "worker/owner-backup.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { ownerBackup } = await import(
  "data:text/javascript;base64," + Buffer.from(compiled.outputFiles[0].text).toString("base64")
);
const token = "7".repeat(64);
const captureScript = process.env.TNGO_RECOVERY_SCRIPT || "scripts/capture-owner-recovery.py";
const exec = async (command, args, options = {}) => {
  const process = spawn(command, args, {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
  let stdout = "",
    stderr = "";
  process.stdout.on("data", (b) => {
    stdout += b;
  });
  process.stderr.on("data", (b) => {
    stderr += b;
  });
  const [code] = await once(process, "close");
  return { code, stdout, stderr };
};
function binding(raw) {
  const db = {
    prepare(sql) {
      return {
        async all() {
          return { success: true, results: raw.prepare(sql).all() };
        },
      };
    },
    async batch(queries) {
      raw.exec("BEGIN");
      try {
        const out = [];
        for (const q of queries) out.push(await q.all());
        raw.exec("COMMIT");
        return out;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
    withSession() {
      return db;
    },
  };
  return db;
}
async function fixture({ legacy = false } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "tngo-original-custody-"));
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort())
    raw.exec(await readFile(new URL("../drizzle/" + file, import.meta.url), "utf8"));
  insert(raw, "organizations", { id: "org_tngo", slug: "tngo", name: "TNGO", kind: "platform" });
  const runtime = createWorker({
    manifest: scriptManifest('export default {fetch(){return new Response("fixture only")}}'),
    compatibilityDate: "2026-05-22",
    env: { BUCKET: { type: "r2", name: "BUCKET" } },
  });
  const bucket = await runtime.getR2Bucket("BUCKET");
  const originalId = "original_" + crypto.randomUUID(),
    storageKey = "originals/org_tngo/" + originalId + "/fixture.mp4";
  const bytes = Buffer.alloc(partSize + 23, 17);
  bytes.fill(29, partSize);
  const metadata = {
    organization: "org_tngo",
    original: originalId,
    scopeKind: "channel",
    scopeId: "channel_fixture",
  };
  const stored = await bucket.put(storageKey, bytes, {
    customMetadata: metadata,
    httpMetadata: { contentType: "video/mp4", cacheControl: "private, no-store" },
  });
  const timestamp = "2026-10-08T01:00:00.000Z";
  insert(raw, "media_original_uploads", {
    id: originalId,
    organization_id: "org_tngo",
    scope_kind: "channel",
    scope_id: "channel_fixture",
    actor: "custody@fixture.test",
    idempotency_key: "fixture_original_custody",
    request_sha256: "a".repeat(64),
    filename: "fixture.mp4",
    mime_type: "video/mp4",
    byte_size: bytes.length,
    client_fingerprint_sha256: "b".repeat(64),
    storage_key: storageKey,
    part_size: partSize,
    total_parts: 2,
    status: "uploading",
    expires_at: "2099-01-01",
    created_at: timestamp,
    updated_at: timestamp,
  });
  const parts = [];
  for (let n = 1; n <= 2; n++) {
    const data = bytes.subarray((n - 1) * partSize, n * partSize),
      checksum = sha(data);
    parts.push({ partNumber: n, byteSize: data.length, sha256: checksum });
    insert(raw, "media_original_parts", {
      original_id: originalId,
      part_number: n,
      byte_size: data.length,
      etag: "part-identity-" + n,
      sha256: checksum,
      verified_at: timestamp,
    });
  }
  const manifest = sha(
    JSON.stringify({
      algorithm: "sha256_part_manifest_v1",
      byteSize: bytes.length,
      partSize,
      parts,
    }),
  );
  raw
    .prepare(
      "UPDATE media_original_uploads SET status='verified',object_etag=?,manifest_sha256=?,verified_at=? WHERE id=?",
    )
    .run(stored.etag, manifest, timestamp, originalId);
  raw.exec(
    "INSERT INTO media_original_receipts(original_id,organization_id,scope_kind,scope_id,actor,storage_key,object_etag,byte_size,filename,mime_type,checksum_algorithm,checksum,provenance,verified_at) SELECT id,organization_id,scope_kind,scope_id,actor,storage_key,object_etag,byte_size,filename,mime_type,'sha256_part_manifest_v1',manifest_sha256,'authenticated_browser_original',verified_at FROM media_original_uploads",
  );
  insert(raw, "channels", {
    id: "channel_fixture",
    organization_id: "org_tngo",
    slug: "custody-fixture",
    name: "Custody Fixture",
    channel_type: "platform",
  });
  insert(raw, "media_assets", {
    id: "retained_original_asset",
    organization_id: "org_tngo",
    kind: "stream_source",
    status: "ready",
    archive_provider: "cloudflare_stream",
    provider_asset_id: "c".repeat(32),
    filename: "fixture.mp4",
    mime_type: "video/mp4",
    byte_size: bytes.length,
  });
  insert(raw, "media_uploads", {
    id: "retained_original_upload",
    organization_id: "org_tngo",
    channel_id: "channel_fixture",
    asset_id: "retained_original_asset",
    initiated_by: "custody@fixture.test",
    filename: "fixture.mp4",
    mime_type: "video/mp4",
    byte_size: bytes.length,
    idempotency_key: "retained_custody_upload",
    storage_key: "",
    provider_upload_id: "",
  });
  insert(raw, "media_original_deliveries", {
    id: "fixture_retained_delivery",
    original_id: originalId,
    organization_id: "org_tngo",
    asset_id: "retained_original_asset",
    provider: "cloudflare_stream",
    status: "accepted",
    provider_asset_id: "c".repeat(32),
    created_at: timestamp,
    updated_at: timestamp,
  });
  insert(raw, "media_assets", {
    id: "legacy_provider_only",
    organization_id: "org_tngo",
    kind: "stream_source",
    status: "ready",
    archive_provider: "cloudflare_stream",
    provider_asset_id: "d".repeat(32),
    byte_size: 120,
  });
  insert(raw, "media_original_deliveries", {
    id: "fixture_wrong_legacy_link",
    original_id: originalId,
    organization_id: "org_tngo",
    asset_id: "legacy_provider_only",
    provider: "cloudflare_stream",
    status: "accepted",
    provider_asset_id: "d".repeat(32),
    created_at: timestamp,
    updated_at: timestamp,
  });
  if (!raw.prepare("SELECT 1 FROM channels WHERE id='channel_tngo_originals'").get())
    insert(raw, "channels", {
      id: "channel_tngo_originals",
      organization_id: "org_tngo",
      slug: "tngo-originals",
      name: "TNGO Originals",
      channel_type: "platform",
    });
  insert(raw, "broadcast_events", {
    id: "fixture_stopped_live",
    organization_id: "org_tngo",
    channel_id: "channel_tngo_originals",
    title: "Uncaptured fixture event",
    source_type: "live_encoder",
    content_policy: "general",
    cloudflare_input_id: "e".repeat(32),
    status: "stopped",
    create_idempotency_key: "fixture_broadcast_custody",
    create_request_sha256: "f".repeat(64),
    created_by: "custody@fixture.test",
    updated_by: "custody@fixture.test",
    created_at: timestamp,
    updated_at: timestamp,
  });
  let legacySource = null;
  if (legacy) {
    const assetId = "legacy_owned_asset",
      uploadId = "legacy_owned_upload",
      mediaId = "legacy_owned_media",
      key = "masters/org_tngo/legacy-fixture.mp4",
      filename = "legacy-fixture.mp4";
    const data = Buffer.alloc(partSize + 31, 41);
    data.fill(67, partSize);
    const meta = {
      organization: "org_tngo",
      channel: "channel_fixture",
      asset: assetId,
      targetMedia: mediaId,
    };
    const object = await bucket.put(key, data, {
      customMetadata: meta,
      httpMetadata: { contentType: "video/mp4" },
    });
    const legacyParts = [1, 2].map((n) => {
      const bytes = data.subarray((n - 1) * partSize, n * partSize);
      return { partNumber: n, sha256: sha(bytes), byteSize: bytes.length };
    });
    const legacyManifest = sha(JSON.stringify(legacyParts));
    insert(raw, "media_assets", {
      id: assetId,
      organization_id: "org_tngo",
      kind: "video_master",
      status: "archive_validated",
      archive_provider: "r2_owned",
      storage_key: key,
      filename,
      mime_type: "video/mp4",
      byte_size: data.length,
      sha256: sha(data),
    });
    insert(raw, "official_channel_media", {
      id: mediaId,
      organization_id: "org_tngo",
      channel_id: "channel_fixture",
      title: filename,
      source_provider: "owner_upload",
      source_file_id: uploadId,
      source_path: filename,
      media_kind: "video",
      mime_type: "video/mp4",
      byte_size: data.length,
      archive_asset_id: assetId,
      inclusion_status: "included_private",
      release_status: "draft_only",
    });
    insert(raw, "media_uploads", {
      id: uploadId,
      organization_id: "org_tngo",
      channel_id: "channel_fixture",
      asset_id: assetId,
      target_media_id: mediaId,
      initiated_by: "custody@fixture.test",
      filename,
      mime_type: "video/mp4",
      byte_size: data.length,
      idempotency_key: "legacy_custody_upload",
      storage_key: key,
      provider_upload_id: "legacy-multipart-fixture",
      part_size: partSize,
      total_parts: 2,
      status: "archive_validated",
      archive_verification_status: "verified",
      archive_verified_at: timestamp,
      archive_etag: object.etag,
      integrity_manifest_sha256: legacyManifest,
      client_sha256: sha(data),
      intake_source: "owner_assisted",
    });
    for (const part of legacyParts)
      insert(raw, "media_upload_parts", {
        id: uploadId + "_" + part.partNumber,
        upload_id: uploadId,
        part_number: part.partNumber,
        etag: "legacy-part-" + part.partNumber,
        sha256: part.sha256,
        byte_size: part.byteSize,
        uploaded_by: "custody@fixture.test",
        archive_verified_at: timestamp,
      });
    legacySource = {
      assetId,
      uploadId,
      mediaId,
      key,
      bytes: data,
      manifest: legacyManifest,
      metadata: meta,
    };
  }
  const env = {
    DB: binding(raw),
    BUCKET: bucket,
    TNGO_BACKUP_ENABLED: "true",
    TNGO_BACKUP_SHA256: sha(token),
    TNGO_BACKUP_UNTIL: String(Date.now() + 600000),
  };
  const request = (body) =>
    new Request("http://127.0.0.1/api/internal/owner-backup", {
      method: "POST",
      headers: { "x-owner-backup-token": token },
      body: JSON.stringify(body),
    });
  const captured = await ownerBackup(request({ action: "database" }), env);
  assert.equal(captured.status, 200);
  const snapshot = await captured.json(),
    objects = (await (await ownerBackup(request({ action: "objects" }), env)).json()).objects;
  await mkdir(join(directory, "objects"));
  const inventory = [];
  for (const [n, object] of objects.entries()) {
    const data = object.key === storageKey ? bytes : legacySource.bytes,
      file = "objects/" + String(n).padStart(8, "0") + ".bin";
    await writeFile(join(directory, file), data, { mode: 0o600 });
    inventory.push({ metadata: object, file, sha256: sha(data) });
  }
  await writeFile(join(directory, "database.json"), JSON.stringify(snapshot), { mode: 0o600 });
  await writeFile(join(directory, "objects.json"), JSON.stringify(inventory), { mode: 0o600 });
  return {
    directory,
    raw,
    runtime,
    bucket,
    bytes,
    metadata,
    storageKey,
    originalId,
    manifest,
    env,
    snapshot,
    inventory,
    legacySource,
    async close() {
      raw.close();
      await runtime.dispose();
      const target = resolve(directory);
      assert.ok(target.startsWith(resolve(tmpdir()) + "/tngo-original-custody-"));
      await rm(target, { recursive: true, force: true });
    },
  };
}
const pythonLoad = `import importlib.util,json,sys,copy,hashlib
from pathlib import Path
spec=importlib.util.spec_from_file_location('recovery','scripts/capture-owner-recovery.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
folder=Path(sys.argv[1])
snapshot=json.loads((folder/'database.json').read_text())
manifest=json.loads((folder/'objects.json').read_text())
`;

test("offline custody verifier rehashes exact captured source bytes and rejects missing, forged and corrupt evidence", async () => {
  const f = await fixture();
  try {
    const result = await exec("python3", [
      "-c",
      pythonLoad +
        `
good=m.verify_original_custody(snapshot,manifest,folder)
assert good['verified_originals']==1 and good['verified_bytes']==8388631
assert good['receipts'][0]['checksum_algorithm']=='sha256_part_manifest_v1'
assert good['receipts'][0]['checksum']!=good['receipts'][0]['restored_file_sha256']
assert len(good['historical_gaps'])==1 and not good['full_original_coverage']
assert good['historical_gaps'][0]['reason']=='retained_original_binding_unverified'
assert len(good['live_capture_gaps'])==1 and good['live_capture_gaps'][0]['reason']=='independent_live_capture_missing'
assert good['second_cloud_replication_verified'] is False
def cell(s,table,column,value,index=0):
 t=next(t for t in s['tables'] if t['name']==table)
 names=([t['rowid']] if t['rowid'] else [])+[c['name'] for c in t['columns']]
 t['rows'][index][names.index(column)]=['null',None] if value is None else ['integer',str(value)] if isinstance(value,int) else ['text',value]
def check(code,s=None,o=None):
 try:m.verify_original_custody(s or snapshot,manifest if o is None else o,folder)
 except m.OriginalCustodyError as error:assert error.code==code,(error.code,code)
 else:raise AssertionError('accepted '+code)
# The real migrated fixture has a valid retained delivery and a misleading legacy link.
# Wrong provider identity or actor must remain a visible gap, never confer coverage.
for table,column,value in [('media_original_deliveries','provider_asset_id','wrong'),('media_original_deliveries','status','unconfirmed'),('media_uploads','initiated_by','foreign@fixture.test')]:
 bad=copy.deepcopy(snapshot);cell(bad,table,column,value)
 assert len(m.verify_original_custody(bad,manifest,folder)['historical_gaps'])==2
cases=0
check('ORIGINAL_CAPTURE_MISSING',o=[]);cases+=1
for field,value in [('etag','changed'),('version',''),('size',1)]:
 bad=copy.deepcopy(manifest);bad[0]['metadata'][field]=value
 check('ORIGINAL_CAPTURE_IDENTITY_MISMATCH',o=bad);cases+=1
for field,value in [('organization','org_other'),('scopeKind','course'),('scopeId','foreign'),('original','original_foreign')]:
 bad=copy.deepcopy(manifest);bad[0]['metadata']['customMetadata'][field]=value
 check('ORIGINAL_CAPTURE_IDENTITY_MISMATCH',o=bad);cases+=1
for column,value in [('actor','other@fixture.test'),('organization_id','org_other'),('scope_id','other'),('byte_size',1),('object_etag','other')]:
 bad=copy.deepcopy(snapshot);cell(bad,'media_original_receipts',column,value)
 check('ORIGINAL_RECEIPT_IDENTITY_MISMATCH',s=bad);cases+=1
bad=copy.deepcopy(snapshot);next(t for t in bad['tables'] if t['name']=='media_original_receipts')['rows']=[]
check('ORIGINAL_RECEIPT_MISSING',s=bad);cases+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_original_parts','verified_at',None)
check('ORIGINAL_PART_EVIDENCE_INVALID',s=bad);cases+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_original_parts','sha256','f'*64)
check('ORIGINAL_CAPTURE_CHECKSUM_MISMATCH',s=bad);cases+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_original_receipts','checksum','a'*64);cell(bad,'media_original_uploads','manifest_sha256','a'*64)
check('ORIGINAL_CAPTURE_MANIFEST_MISMATCH',s=bad);cases+=1
bad=copy.deepcopy(manifest);bad[0]['file']='../outside.bin'
check('ORIGINAL_CAPTURE_FILE_INVALID',o=bad);cases+=1
link=folder/'objects'/'linked.bin';link.symlink_to(folder/'objects'/'00000000.bin')
bad=copy.deepcopy(manifest);bad[0]['file']='objects/linked.bin'
check('ORIGINAL_CAPTURE_FILE_INVALID',o=bad);cases+=1
bad=copy.deepcopy(manifest);bad[0]['sha256']='f'*64
check('ORIGINAL_CAPTURE_FILE_DIGEST_MISMATCH',o=bad);cases+=1
file=folder/'objects'/'00000000.bin';original=file.read_bytes()
# Keep size and forge the local full-file hash: authoritative part hashes still catch corruption.
corrupt=bytes([99])+original[1:];file.write_bytes(corrupt)
bad=copy.deepcopy(manifest);bad[0]['sha256']=hashlib.sha256(corrupt).hexdigest()
check('ORIGINAL_CAPTURE_CHECKSUM_MISMATCH',o=bad);cases+=1
file.write_bytes(original+b'x');check('ORIGINAL_CAPTURE_SIZE_MISMATCH');cases+=1
file.write_bytes(original)
assert m.verify_original_custody(snapshot,manifest,folder)['verified_originals']==1
print(json.dumps({'adversarialChecks':cases,'verifiedOriginals':good['verified_originals'],'verifiedBytes':good['verified_bytes'],'historicalGaps':len(good['historical_gaps'])}))
`,
      f.directory,
    ]);
    assert.equal(result.code, 0, result.stderr + result.stdout);
    assert.deepEqual(JSON.parse(result.stdout), {
      adversarialChecks: 22,
      verifiedOriginals: 1,
      verifiedBytes: f.bytes.length,
      historicalGaps: 1,
    });
  } finally {
    await f.close();
  }
});

async function serve(f, { changeObject = false } = {}) {
  const actions = new Set();
  let changed = false;
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks),
        input = JSON.parse(body);
      actions.add(input.action);
      if (changeObject && !changed && input.action === "object") {
        changed = true;
        await f.bucket.put(f.storageKey, Buffer.alloc(f.bytes.length, 99), {
          customMetadata: f.metadata,
        });
      }
      const response = await ownerBackup(
        new Request("http://127.0.0.1/api/internal/owner-backup", {
          method: req.method,
          headers: req.headers,
          body,
        }),
        f.env,
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) Readable.fromWeb(response.body).pipe(res);
      else res.end();
    } catch {
      res.writeHead(500);
      res.end("fixture failure");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    actions,
    url: "http://127.0.0.1:" + server.address().port + "/api/internal/owner-backup",
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("actual read-only exporter, Python capture and encrypted restore preserve independent original custody", async () => {
  const f = await fixture(),
    server = await serve(f);
  try {
    const settingMarker = "owner-recovery-setting-canary";
    f.env.CLERK_SECRET_KEY = settingMarker;
    const control = join(f.directory, "control.json"),
      key = join(f.directory, "fixture-key.txt"),
      output = join(f.directory, "capture");
    await writeFile(control, JSON.stringify({ token }), { mode: 0o600 });
    await writeFile(key, "inert fixture encryption passphrase only\n", { mode: 0o600 });
    const run = await exec("python3", [
      captureScript,
      "--url",
      server.url,
      "--control",
      control,
      "--key",
      key,
      "--output",
      output,
    ]);
    assert.equal(run.code, 0, run.stdout + run.stderr);
    const verification = JSON.parse(await readFile(join(output, "VERIFICATION.json"), "utf8"));
    assert.deepEqual(server.actions, new Set(["health", "objects", "object", "database"]));
    assert.ok(!Object.hasOwn(verification, "runtime_keys"));
    assert.ok(!JSON.stringify(verification).includes(settingMarker));
    for (const folder of ["isolated-restore", "TNGO-Application-Recovery.tar-verified"]) {
      const directory = join(output, folder);
      const entries = await readdir(directory, { recursive: true, withFileTypes: true });
      for (const entry of entries.filter((entry) => entry.isFile())) {
        assert.notEqual(entry.name, "runtime.json");
        const content = await readFile(join(entry.parentPath, entry.name));
        assert.ok(!content.includes(settingMarker), entry.name);
      }
      const receipt = JSON.parse(
        await readFile(join(directory, "APPLICATION-VERIFICATION.json"), "utf8"),
      );
      assert.ok(!Object.hasOwn(receipt, "runtime_keys"));
    }
    assert.equal(verification.application_recovery_verified, true);
    assert.equal(verification.full_production_recovery_complete, false);
    assert.equal(verification.original_receipts_verified, 1);
    assert.equal(verification.original_bytes_verified, f.bytes.length);
    assert.equal(verification.historical_original_gaps, 1);
    assert.equal(verification.live_capture_gaps, 1);
    assert.equal(verification.full_original_coverage, false);
    assert.equal(verification.second_cloud_replication_verified, false);
    assert.equal(verification.encrypted_archive.restored_original_receipts_verified, 1);
    assert.equal(verification.encrypted_archive.restored_original_bytes_verified, f.bytes.length);
    const custody = JSON.parse(
      await readFile(
        join(output, "TNGO-Application-Recovery.tar-verified/ORIGINAL-CUSTODY-VERIFICATION.json"),
        "utf8",
      ),
    );
    assert.equal(custody.receipts[0].checksum, f.manifest);
    assert.equal(custody.receipts[0].restored_file_sha256, sha(f.bytes));
    assert.doesNotMatch(
      run.stdout + run.stderr,
      new RegExp(token + "|inert fixture encryption passphrase"),
    );
  } finally {
    await server.close();
    await f.close();
  }
});

test("object replacement during capture fails conditional identity and never produces a success receipt", async () => {
  const f = await fixture(),
    server = await serve(f, { changeObject: true });
  try {
    const control = join(f.directory, "control.json"),
      key = join(f.directory, "fixture-key.txt"),
      output = join(f.directory, "capture");
    await writeFile(control, JSON.stringify({ token }), { mode: 0o600 });
    await writeFile(key, "inert fixture key\n", { mode: 0o600 });
    const run = await exec("python3", [
      captureScript,
      "--url",
      server.url,
      "--control",
      control,
      "--key",
      key,
      "--output",
      output,
    ]);
    assert.equal(run.code, 1);
    assert.match(run.stdout, /HTTP 412/);
    await assert.rejects(readFile(join(output, "VERIFICATION.json")), { code: "ENOENT" });
    await assert.rejects(readFile(join(output, "TNGO-Application-Recovery.tar.gpg")), {
      code: "ENOENT",
    });
  } finally {
    await server.close();
    await f.close();
  }
});

test("actual recovery capture rejects missing and cross-tenant originals without a success receipt", async () => {
  for (const scenario of ["missing", "cross-tenant"]) {
    const f = await fixture();
    if (scenario === "missing") await f.bucket.delete(f.storageKey);
    else
      await f.bucket.put(f.storageKey, f.bytes, {
        customMetadata: { ...f.metadata, organization: "org_foreign" },
      });
    const server = await serve(f);
    try {
      const control = join(f.directory, "control.json"),
        key = join(f.directory, "fixture-key.txt"),
        output = join(f.directory, "capture");
      await writeFile(control, JSON.stringify({ token }), { mode: 0o600 });
      await writeFile(key, "inert fixture key\n", { mode: 0o600 });
      const run = await exec("python3", [
        captureScript,
        "--url",
        server.url,
        "--control",
        control,
        "--key",
        key,
        "--output",
        output,
      ]);
      assert.equal(run.code, 1, scenario);
      assert.match(
        run.stdout,
        new RegExp(
          scenario === "missing"
            ? "ORIGINAL_CAPTURE_MISSING"
            : "ORIGINAL_CAPTURE_IDENTITY_MISMATCH",
        ),
      );
      await assert.rejects(readFile(join(output, "VERIFICATION.json")), { code: "ENOENT" });
      await assert.rejects(readFile(join(output, "TNGO-Application-Recovery.tar.gpg")), {
        code: "ENOENT",
      });
      assert.doesNotMatch(run.stdout + run.stderr, new RegExp(token + "|inert fixture key"));
    } finally {
      await server.close();
      await f.close();
    }
  }
});

test("legacy independently owned originals are included in byte-verified custody and encrypted restore", async () => {
  const f = await fixture({ legacy: true }),
    server = await serve(f);
  try {
    const control = join(f.directory, "control.json"),
      key = join(f.directory, "fixture-key.txt"),
      output = join(f.directory, "legacy-capture");
    await writeFile(control, JSON.stringify({ token }), { mode: 0o600 });
    await writeFile(key, "inert fixture key only\n", { mode: 0o600 });
    const run = await exec("python3", [
      captureScript,
      "--url",
      server.url,
      "--control",
      control,
      "--key",
      key,
      "--output",
      output,
    ]);
    assert.equal(run.code, 0, run.stdout + run.stderr);
    const receipt = JSON.parse(await readFile(join(output, "VERIFICATION.json"), "utf8"));
    assert.equal(receipt.legacy_originals_verified, 1);
    assert.equal(receipt.legacy_original_bytes_verified, f.legacySource.bytes.length);
    assert.equal(receipt.encrypted_archive.restored_legacy_originals_verified, 1);
    assert.equal(
      receipt.encrypted_archive.restored_legacy_original_bytes_verified,
      f.legacySource.bytes.length,
    );
    const custody = JSON.parse(
      await readFile(
        join(output, "TNGO-Application-Recovery.tar-verified/ORIGINAL-CUSTODY-VERIFICATION.json"),
        "utf8",
      ),
    );
    assert.equal(custody.legacy_receipts[0].checksum, f.legacySource.manifest);
    assert.equal(custody.legacy_receipts[0].restored_file_sha256, sha(f.legacySource.bytes));
    assert.equal(custody.legacy_receipts[0].source_provenance, "owner_assisted");
    assert.equal(custody.full_original_coverage, false);
    if (process.env.TNGO_CUSTODY_EVIDENCE) {
      await mkdir(process.env.TNGO_CUSTODY_EVIDENCE, { recursive: true });
      await writeFile(
        join(process.env.TNGO_CUSTODY_EVIDENCE, "legacy-restore-verification.json"),
        JSON.stringify(receipt, null, 2) + "\n",
      );
      await writeFile(
        join(process.env.TNGO_CUSTODY_EVIDENCE, "legacy-restored-custody.json"),
        JSON.stringify(custody, null, 2) + "\n",
      );
    }
  } finally {
    await server.close();
    await f.close();
  }
});

test("legacy custody rejects missing, substituted, cross-tenant and corrupt originals and preserves honest historical gaps", async () => {
  const f = await fixture({ legacy: true });
  try {
    const result = await exec("python3", [
      "-c",
      pythonLoad +
        `
def cell(s,table,column,value,identity=None):
 t=next(t for t in s['tables'] if t['name']==table)
 names=([t['rowid']] if t['rowid'] else [])+[c['name'] for c in t['columns']]
 row=next(r for r in t['rows'] if identity is None or r[names.index('id')][1]==identity)
 row[names.index(column)]=['null',None] if value is None else ['integer',str(value)] if type(value)==int else ['text',value]
def check(code,s=None,o=None):
 try:m.verify_original_custody(snapshot if s is None else s,manifest if o is None else o,folder)
 except m.OriginalCustodyError as error:assert error.code==code,(error.code,code)
 else:raise AssertionError('accepted '+code)
index=next(i for i,o in enumerate(manifest) if o['metadata']['key'].startswith('masters/'))
good=m.verify_original_custody(snapshot,manifest,folder)
assert good['legacy_verified_originals']==1 and good['legacy_verified_bytes']==8388639
checks=0
check('LEGACY_CAPTURE_MISSING',o=[o for i,o in enumerate(manifest) if i!=index]);checks+=1
for field,value in [('etag','changed'),('version',''),('size',1)]:
 bad=copy.deepcopy(manifest);bad[index]['metadata'][field]=value
 check('LEGACY_CAPTURE_IDENTITY_MISMATCH',o=bad);checks+=1
for field,value in [('organization','foreign'),('channel','foreign'),('asset','foreign'),('targetMedia','foreign')]:
 bad=copy.deepcopy(manifest);bad[index]['metadata']['customMetadata'][field]=value
 check('LEGACY_CAPTURE_IDENTITY_MISMATCH',o=bad);checks+=1
for field,value in [('organization_id','foreign'),('channel_id','foreign'),('storage_key','foreign'),('filename','foreign.mp4'),('byte_size',1)]:
 bad=copy.deepcopy(snapshot);cell(bad,'media_uploads',field,value,'legacy_owned_upload')
 check('LEGACY_UPLOAD_IDENTITY_MISMATCH',s=bad);checks+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_uploads','target_media_id','foreign','legacy_owned_upload')
check('LEGACY_TARGET_IDENTITY_MISMATCH',s=bad);checks+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_upload_parts','archive_verified_at',None)
check('LEGACY_PART_EVIDENCE_INVALID',s=bad);checks+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_upload_parts','sha256','f'*64)
check('LEGACY_CAPTURE_PART_CHECKSUM_MISMATCH',s=bad);checks+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_uploads','integrity_manifest_sha256','f'*64,'legacy_owned_upload')
check('LEGACY_CAPTURE_MANIFEST_MISMATCH',s=bad);checks+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_assets','sha256','f'*64,'legacy_owned_asset')
check('LEGACY_CAPTURE_CHECKSUM_MISMATCH',s=bad);checks+=1
bad=copy.deepcopy(manifest);bad[index]['sha256']='f'*64
check('LEGACY_CAPTURE_FILE_DIGEST_MISMATCH',o=bad);checks+=1
bad=copy.deepcopy(manifest);bad[index]['file']='../outside.bin'
check('LEGACY_CAPTURE_FILE_INVALID',o=bad);checks+=1
link=folder/'objects/legacy-linked.bin';link.symlink_to(folder/manifest[index]['file'])
bad=copy.deepcopy(manifest);bad[index]['file']='objects/legacy-linked.bin'
check('LEGACY_CAPTURE_FILE_INVALID',o=bad);checks+=1
file=folder/manifest[index]['file'];original=file.read_bytes();corrupt=b'x'+original[1:];file.write_bytes(corrupt)
bad=copy.deepcopy(snapshot);cell(bad,'media_assets','sha256',None,'legacy_owned_asset');cell(bad,'media_uploads','client_sha256',None,'legacy_owned_upload')
obj=copy.deepcopy(manifest);obj[index]['sha256']=hashlib.sha256(corrupt).hexdigest()
check('LEGACY_CAPTURE_PART_CHECKSUM_MISMATCH',s=bad,o=obj);checks+=1
file.write_bytes(original+b'x');check('LEGACY_CAPTURE_SIZE_MISMATCH');checks+=1
file.write_bytes(original)
bad=copy.deepcopy(snapshot);cell(bad,'media_uploads','intake_source','legacy_exact_attachment','legacy_owned_upload')
obj=copy.deepcopy(manifest);del obj[index]['metadata']['customMetadata']['targetMedia']
assert m.verify_original_custody(bad,obj,folder)['legacy_verified_originals']==1
full_only=copy.deepcopy(snapshot);cell(full_only,'media_uploads','integrity_manifest_sha256',None,'legacy_owned_upload')
next(t for t in full_only['tables'] if t['name']=='media_upload_parts')['rows']=[]
assert m.verify_original_custody(full_only,manifest,folder)['legacy_receipts'][0]['checksum_algorithm']=='sha256'
bad=copy.deepcopy(full_only);cell(bad,'media_assets','sha256',None,'legacy_owned_asset');cell(bad,'media_uploads','client_sha256',None,'legacy_owned_upload')
check('LEGACY_INTEGRITY_EVIDENCE_MISSING',s=bad);checks+=1
bad=copy.deepcopy(snapshot);cell(bad,'media_uploads','archive_verification_status','pending','legacy_owned_upload')
gap=m.verify_original_custody(bad,manifest,folder)
assert gap['legacy_verified_originals']==0 and any(g['reason']=='legacy_archive_evidence_incomplete' for g in gap['historical_gaps']) and not gap['full_original_coverage']
bad=copy.deepcopy(snapshot);cell(bad,'media_assets','archive_provider','cloudflare_stream','legacy_owned_asset')
provider=m.verify_original_custody(bad,manifest,folder)
assert provider['legacy_verified_originals']==0 and any(g['asset_id']=='legacy_owned_asset' and g['reason']=='provider_only_original_missing' for g in provider['historical_gaps'])
drive=copy.deepcopy(snapshot)
cell(drive,'media_uploads','intake_source','drive_cloud_migration','legacy_owned_upload')
cell(drive,'official_channel_media','source_provider','google_drive','legacy_owned_media')
cell(drive,'official_channel_media','source_file_id','inert-drive-source','legacy_owned_media')
cell(drive,'official_channel_media','source_path','Video/legacy-fixture.mp4','legacy_owned_media')
receipt=good['legacy_receipts'][0]
row={'id':'drive-fixture','upload_id':'legacy_owned_upload','organization_id':'org_tngo','channel_id':'channel_fixture','media_id':'legacy_owned_media','source_file_id':'inert-drive-source','source_path':'Video/legacy-fixture.mp4','source_filename':'legacy-fixture.mp4','source_revision_id':'fixture-revision-1','source_snapshot_sha256':'a'*64,'source_content_sha256':receipt['restored_file_sha256'],'sha256':receipt['restored_file_sha256'],'archive_object_version':manifest[index]['metadata']['version'],'archive_manifest_sha256':receipt['checksum'],'byte_size':8388639,'mime_type':'video/mp4','hashed_bytes':8388639,'transferred_bytes':8388639,'hashed_parts':2,'status':'archived_private'}
table=next(t for t in drive['tables'] if t['name']=='drive_transfer_items')
names=([table['rowid']] if table['rowid'] else [])+[c['name'] for c in table['columns']]
table['rows']=[[['null',None] if row.get(n) is None else ['integer',str(row[n])] if type(row[n])==int else ['text',row[n]] for n in names]]
assert m.verify_original_custody(drive,manifest,folder)['legacy_receipts'][0]['drive_source_revision']=='fixture-revision-1'
for field,value in [('organization_id','foreign'),('media_id','foreign'),('source_file_id','foreign'),('source_revision_id',''),('source_filename','foreign.mp4'),('source_content_sha256','f'*64),('archive_object_version','foreign'),('archive_manifest_sha256','f'*64),('hashed_bytes',1)]:
 bad=copy.deepcopy(drive);cell(bad,'drive_transfer_items',field,value)
 check('LEGACY_DRIVE_PROVENANCE_INVALID',s=bad);checks+=1
bad=copy.deepcopy(drive)
cell(bad,'drive_transfer_items','source_path','01. Strategy/legacy-fixture.mp4')
cell(bad,'official_channel_media','source_path','01. Strategy/legacy-fixture.mp4','legacy_owned_media')
check('LEGACY_DRIVE_SOURCE_EXCLUDED',s=bad);checks+=1
print(json.dumps({'adversarialChecks':checks,'legacyBytes':good['legacy_verified_bytes'],'historicalAndProviderGapsPreserved':True,'exactAttachmentCompatibility':True,'driveSourceEvidenceChecked':True}))
`,
      f.directory,
    ]);
    assert.equal(result.code, 0, result.stdout + result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.adversarialChecks, 34);
    assert.equal(report.legacyBytes, f.legacySource.bytes.length);
    if (process.env.TNGO_CUSTODY_EVIDENCE) {
      await mkdir(process.env.TNGO_CUSTODY_EVIDENCE, { recursive: true });
      await writeFile(
        join(process.env.TNGO_CUSTODY_EVIDENCE, "adversarial.json"),
        JSON.stringify(report, null, 2) + "\n",
      );
    }
  } finally {
    await f.close();
  }
});

test("actual recovery capture fails on missing or replaced verified legacy original before success receipt", async () => {
  for (const scenario of ["missing", "substituted"]) {
    const f = await fixture({ legacy: true });
    if (scenario === "missing") await f.bucket.delete(f.legacySource.key);
    else
      await f.bucket.put(f.legacySource.key, Buffer.alloc(f.legacySource.bytes.length, 99), {
        customMetadata: f.legacySource.metadata,
      });
    const server = await serve(f);
    try {
      const control = join(f.directory, "control.json"),
        key = join(f.directory, "fixture-key.txt"),
        output = join(f.directory, "failed-legacy-capture");
      await writeFile(control, JSON.stringify({ token }), { mode: 0o600 });
      await writeFile(key, "inert fixture key only\n", { mode: 0o600 });
      const run = await exec("python3", [
        captureScript,
        "--url",
        server.url,
        "--control",
        control,
        "--key",
        key,
        "--output",
        output,
      ]);
      assert.equal(run.code, 1);
      assert.match(
        run.stdout,
        new RegExp(
          scenario === "missing" ? "LEGACY_CAPTURE_MISSING" : "LEGACY_CAPTURE_IDENTITY_MISMATCH",
        ),
      );
      await assert.rejects(readFile(join(output, "VERIFICATION.json")), { code: "ENOENT" });
      await assert.rejects(readFile(join(output, "TNGO-Application-Recovery.tar.gpg")), {
        code: "ENOENT",
      });
    } finally {
      await server.close();
      await f.close();
    }
  }
});
