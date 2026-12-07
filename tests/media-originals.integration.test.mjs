import assert from "node:assert/strict";
import test from "node:test";
import {
  load,
  InputError,
  digest,
  scope,
  input,
  partRequest,
  fixture,
  retained,
} from "./support/media-original-fixture.mjs";
test("original bytes are retained, ranged-rehashed and immutably receipted; replay does not create another object", async () => {
  const f = await fixture();
  try {
    const key = crypto.randomUUID(),
      bytes = Buffer.from("original fixture");
    const row = await retained(f, { bytes, key });
    assert.equal(row.integrity.algorithm, "sha256_part_manifest_v1");
    assert.equal(
      (await f.service.startOriginal(scope, { ...input, byteSize: bytes.length }, key)).id,
      row.id,
    );
    assert.equal((await f.service.verifyOriginal(row.id, scope)).id, row.id);
    assert.deepEqual(f.counts(), { creates: 1, completes: 1 });
    const receipt = await f.service.requireOriginalReceipt(row.id, scope, {
      filename: input.filename,
      byteSize: bytes.length,
    });
    assert.equal(receipt.provenance, "authenticated_browser_original");
    assert.deepEqual(f.objects.get(receipt.storage_key).bytes, bytes);
    assert.throws(
      () => f.raw.prepare("UPDATE media_original_receipts SET checksum=?").run("f".repeat(64)),
      /immutable/,
    );
    assert.throws(() => f.raw.exec("DELETE FROM media_original_receipts"), /cannot be deleted/);
    assert.throws(() => f.raw.exec("UPDATE media_original_uploads SET byte_size=2"), /immutable/);
    await assert.rejects(
      () => f.service.startOriginal(scope, { ...input, filename: "different.mp4" }, key),
      (e) => e.code === "ORIGINAL_REQUEST_CONFLICT",
    );
  } finally {
    f.raw.close();
  }
});
test("incomplete and corrupt originals cannot become verified receipts", async () => {
  const f = await fixture();
  try {
    const row = await f.service.startOriginal(scope, input, crypto.randomUUID());
    await assert.rejects(
      () => f.service.verifyOriginal(row.id, scope),
      (e) => e.code === "ORIGINAL_INCOMPLETE",
    );
    const bytes = Buffer.alloc(15, 1);
    await f.service.uploadOriginalPart(row.id, scope, 1, partRequest(bytes));
    await assert.rejects(
      () => f.service.uploadOriginalPart(row.id, scope, 1, partRequest(Buffer.alloc(15, 2))),
      (e) => e.code === "ORIGINAL_PART_CONFLICT",
    );
    assert.equal(
      (await f.service.uploadOriginalPart(row.id, scope, 1, partRequest(bytes))).replayed,
      true,
    );
    f.corrupt();
    await assert.rejects(
      () => f.service.verifyOriginal(row.id, scope),
      (e) => e.code === "ORIGINAL_CHECKSUM_MISMATCH",
    );
    assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_receipts").get().n, 0);
    assert.equal(
      f.raw.prepare("SELECT status FROM media_original_uploads").get().status,
      "quarantined",
    );
  } finally {
    f.raw.close();
  }
});
test("verification spans bounded range batches and validates actual full length", async () => {
  const f = await fixture();
  try {
    const bytes = Buffer.alloc(8388608 * 3 + 123, 5);
    const started = await f.service.startOriginal(
      scope,
      { ...input, byteSize: bytes.length },
      crypto.randomUUID(),
    );
    for (let n = 1; n <= 4; n++)
      await f.service.uploadOriginalPart(
        started.id,
        scope,
        n,
        partRequest(bytes.subarray((n - 1) * 8388608, n * 8388608)),
      );
    const first = await f.service.verifyOriginal(started.id, scope);
    assert.equal(first.status, "verifying");
    assert.equal(first.uploadedParts.filter((p) => p.verifiedAt).length, 3);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_receipts").get().n, 0);
    const final = await f.service.verifyOriginal(started.id, scope);
    assert.equal(final.status, "verified");
    assert.equal(f.counts().completes, 1);
    const parts = f.raw
      .prepare("SELECT part_number,byte_size,sha256 FROM media_original_parts ORDER BY part_number")
      .all();
    const expected = await digest(
      JSON.stringify({
        algorithm: "sha256_part_manifest_v1",
        byteSize: bytes.length,
        partSize: 8388608,
        parts: parts.map((p) => ({
          partNumber: p.part_number,
          byteSize: p.byte_size,
          sha256: p.sha256,
        })),
      }),
    );
    assert.equal(final.integrity.checksum, expected);
  } finally {
    f.raw.close();
  }
});
test("oversized, truncated, late and concurrent archive part requests fail closed", async () => {
  const f = await fixture();
  try {
    const row = await f.service.startOriginal(scope, input, crypto.randomUUID());
    await assert.rejects(
      () => f.service.uploadOriginalPart(row.id, scope, 1, partRequest(Buffer.alloc(16))),
      (e) => e.code === "ORIGINAL_PART_LENGTH",
    );
    const dishonest = new Request("https://tngo.tv", {
      method: "PUT",
      headers: { "content-length": "15" },
      body: Buffer.alloc(16),
    });
    await assert.rejects(
      () => f.service.uploadOriginalPart(row.id, scope, 1, dishonest),
      (e) => e.code === "ORIGINAL_PART_LENGTH" && e.status === 413,
    );
    f.raw
      .prepare("UPDATE media_original_uploads SET lease_token='another',lease_until=? WHERE id=?")
      .run("2099-01-01T00:00:00Z", row.id);
    await assert.rejects(
      () => f.service.uploadOriginalPart(row.id, scope, 1, partRequest(Buffer.alloc(15))),
      (e) => e.code === "ORIGINAL_BUSY",
    );
    assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_parts").get().n, 0);
    f.raw
      .prepare("UPDATE media_original_uploads SET expires_at='2000-01-01' WHERE id=?")
      .run(row.id);
    await assert.rejects(
      () => f.service.uploadOriginalPart(row.id, scope, 1, partRequest(Buffer.alloc(15))),
      (e) => e.code === "ORIGINAL_NOT_WRITABLE",
    );
  } finally {
    f.raw.close();
  }
});
test("original API cannot bypass existing channel or course editor scope and uploader ownership", async () => {
  const f = await fixture();
  try {
    const row = await retained(f);
    let denied = false,
      actor = scope.actor,
      role = "brand_editor";
    const access = await load("lib/server/media-original-access.ts", {
      getD1: () => f.db,
      findOriginal: f.service.findOriginal,
      BrandStudioInputError: InputError,
      apiError: (error, message, status) => Response.json({ error, message }, { status }),
      requireBrandStudio: async (request, options) => {
        assert.equal(options.sameOrigin, request.method !== "GET");
        return denied
          ? { response: new Response(null, { status: 403 }) }
          : { principal: { actor, organizationId: scope.organizationId } };
      },
      brandChannelAccessById: (principal, id, min) => {
        assert.equal(min, "brand_editor");
        return role === "brand_editor" && id === scope.id ? {} : null;
      },
      requireAcademyCourse: async () => ({ response: new Response(null, { status: 403 }) }),
    });
    const request = new Request("https://tngo.tv/api/studio/originals", { method: "POST" });
    assert.equal((await access.existingOriginalAccess(request, row.id)).upload.id, row.id);
    denied = true;
    assert.equal((await access.existingOriginalAccess(request, row.id)).response.status, 403);
    denied = false;
    role = "brand_viewer";
    assert.equal((await access.existingOriginalAccess(request, row.id)).response.status, 404);
    role = "brand_editor";
    actor = "other@example.com";
    await assert.rejects(
      () => access.existingOriginalAccess(request, row.id),
      (e) => e.status === 404,
    );
    assert.equal(
      (await access.originalScopeAccess(request, "course", "course")).response.status,
      403,
    );
  } finally {
    f.raw.close();
  }
});
test("signed original source verifies domain-separated signature, range, and archive identity before bytes", async () => {
  const f = await fixture();
  try {
    const row = await retained(f);
    let signatureValid = false,
      served = 0;
    const route = await load("app/api/internal/original-source/[originalId]/route.ts", {
      getD1: () => f.db,
      getMediaBucket: () => f.bucket,
      verifyMediaSourceSignature: async (id) => {
        assert.equal(id, `original:${row.id}`);
        return signatureValid;
      },
      apiError: (error, message, status) => Response.json({ error, message }, { status }),
      serveR2Range: async ({ expectedEtag, includeBody }) => {
        served++;
        assert.ok(expectedEtag);
        return new Response(includeBody ? "fixture" : null);
      },
    });
    const request = new Request(
      "https://tngo.tv/api/internal/original-source/fixture?exp=1&sig=test",
    );
    const context = { params: Promise.resolve({ originalId: row.id }) };
    assert.equal((await route.GET(request, context)).status, 401);
    assert.equal(served, 0);
    signatureValid = true;
    assert.equal((await route.GET(request, context)).status, 200);
    assert.equal((await route.HEAD(request, context)).status, 200);
    [...f.objects.values()][0].etag = "changed";
    assert.equal((await route.GET(request, context)).status, 409);
    assert.equal(served, 2);
  } finally {
    f.raw.close();
  }
});

test("browser retention pipeline verifies bytes before success and resumes without uploading parts twice", async () => {
  const f = await fixture();
  try {
    const client = await load(
      "lib/client/original-upload-pipeline.ts",
      await load("lib/client/media-upload-pipeline.ts"),
    );
    const storageValues = new Map(),
      storage = {
        getItem: (key) => storageValues.get(key) ?? null,
        setItem: (key, value) => storageValues.set(key, value),
        removeItem: (key) => storageValues.delete(key),
      };
    const file = new File(["browser original"], input.filename, { type: input.mimeType });
    let partCalls = 0;
    const fetcher = async (path, init) => {
      try {
        if (path === "/api/studio/originals")
          return Response.json({
            upload: await f.service.startOriginal(
              scope,
              JSON.parse(init.body),
              init.headers["idempotency-key"],
            ),
          });
        const match = path.match(
          /^\/api\/studio\/originals\/(original_[a-f0-9-]+)(?:\/parts\/(\d+))?$/,
        );
        assert.ok(match);
        if (match[2]) {
          partCalls++;
          const bytes = await init.body.arrayBuffer();
          return Response.json(
            await f.service.uploadOriginalPart(
              match[1],
              scope,
              Number(match[2]),
              partRequest(bytes),
            ),
          );
        }
        return Response.json({ upload: await f.service.verifyOriginal(match[1], scope) });
      } catch (e) {
        return Response.json({ error: e.code, message: e.message }, { status: e.status ?? 500 });
      }
    };
    const result = await client.retainOriginal(
      file,
      { kind: "channel", id: scope.id },
      { fetcher, storage },
    );
    assert.equal(result.integrity.algorithm, "sha256_part_manifest_v1");
    assert.equal(partCalls, 1);
    const again = await client.retainOriginal(
      file,
      { kind: "channel", id: scope.id },
      { fetcher, storage },
    );
    assert.equal(again.originalId, result.originalId);
    assert.equal(partCalls, 1);
    [...f.objects.values()][0].etag = "replaced";
    await assert.rejects(
      () => client.retainOriginal(file, { kind: "channel", id: scope.id }, { fetcher, storage }),
      /missing or changed/,
    );
  } finally {
    f.raw.close();
  }
});
test("browser retention cannot proceed on forged receipt, cancellation or expired session; expiry changes only its own retry key", async () => {
  const deps = await load("lib/client/media-upload-pipeline.ts");
  const client = await load("lib/client/original-upload-pipeline.ts", deps);
  const file = new File(["fixture"], input.filename, { type: input.mimeType });
  const fingerprint = await deps.fileResumeFingerprint(file);
  const row = {
    id: "original_" + crypto.randomUUID(),
    status: "verified",
    filename: input.filename,
    byteSize: file.size,
    clientFingerprintSha256: fingerprint,
    partSize: 8388608,
    totalParts: 1,
    uploadedParts: [],
    verifiedAt: null,
    integrity: null,
  };
  const storageValues = new Map(),
    storage = {
      getItem: (key) => storageValues.get(key) ?? null,
      setItem: (key, value) => storageValues.set(key, value),
      removeItem: (key) => storageValues.delete(key),
    };
  await assert.rejects(
    () =>
      client.retainOriginal(
        file,
        { kind: "channel", id: scope.id },
        { storage, fetcher: async () => Response.json({ upload: row }) },
      ),
    /receipt is incomplete/,
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () =>
      client.retainOriginal(
        file,
        { kind: "channel", id: scope.id },
        {
          signal: controller.signal,
          fetcher: () => assert.fail("cancelled upload reached server"),
        },
      ),
    (e) => e.name === "AbortError",
  );
  let opened = 0;
  const keys = [];
  const result = await client.retainOriginal(
    file,
    { kind: "channel", id: scope.id },
    {
      storage,
      fetcher: async (path, init) => {
        if (path === "/api/studio/originals") {
          opened++;
          keys.push(init.headers["idempotency-key"]);
          if (opened === 1)
            return Response.json(
              { error: "ORIGINAL_EXPIRED", message: "Expired" },
              { status: 410 },
            );
        }
        return Response.json({
          upload: {
            ...row,
            verifiedAt: new Date().toISOString(),
            integrity: { algorithm: "sha256_part_manifest_v1", checksum: "c".repeat(64) },
          },
        });
      },
    },
  );
  assert.equal(result.originalId, row.id);
  assert.equal(opened, 2);
  assert.notEqual(keys[0], keys[1]);
});
test("concurrent requests with the same original key allocate at most one multipart upload", async () => {
  const f = await fixture();
  try {
    const key = crypto.randomUUID();
    const results = await Promise.allSettled([
      f.service.startOriginal(scope, input, key),
      f.service.startOriginal(scope, input, key),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length >= 1, true);
    assert.equal(f.counts().creates, 1);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_uploads").get().n, 1);
    const resumed = await f.service.startOriginal(scope, input, key);
    assert.equal(resumed.status, "uploading");
  } finally {
    f.raw.close();
  }
});

test("Mux adapter plan preserves the exact retained input and signed policy without executing or exposing account identity", async () => {
  const f = await fixture();
  try {
    const adapter = await load(
      "lib/server/mux-ingest-plan.ts",
      await load("lib/domain/video-providers.ts"),
    );
    const original = {
      originalId: "original_" + crypto.randomUUID(),
      organizationId: "org_tngo",
      byteSize: 16,
      checksumAlgorithm: "sha256_part_manifest_v1",
      checksum: "a".repeat(64),
    };
    const asset = "asset_" + "a".repeat(32);
    const url = new URL(`https://tngo.tv/api/internal/original-source/${original.originalId}`);
    url.searchParams.set("exp", String(Math.floor(Date.now() / 1000) + 3600));
    url.searchParams.set("sig", "b".repeat(64));
    const prepared = adapter.prepareMuxIngest(original, asset, url.toString());
    assert.equal(prepared.executable, false);
    assert.deepEqual(prepared.body.playback_policies, ["signed"]);
    assert.equal(prepared.body.inputs[0].url, url.toString());
    assert.equal(prepared.url, "https://api.mux.com/video/v1/assets");
    assert.equal(JSON.parse(prepared.body.passthrough).originalId, original.originalId);
    assert.equal(prepared.body.meta.external_id, asset);
    assert.ok(!JSON.stringify(prepared.body.meta).includes("owner@example.com"));
    for (const bad of [
      "https://attacker.example/video.mp4",
      url.toString().replace(original.originalId, "original_" + crypto.randomUUID()),
      url.toString().replace(/exp=\d+/, "exp=1"),
      url.toString().replace(/sig=[a-f0-9]+/, "sig=forged"),
    ])
      assert.throws(
        () => adapter.prepareMuxIngest(original, asset, bad),
        /PRIVATE_ORIGINAL_SOURCE_REQUIRED/,
      );
  } finally {
    f.raw.close();
  }
});

test("browser abort or lost part acknowledgement resumes exact stored parts and a second retention reuses the verified original", async () => {
  for (const fault of ["network", "abort"]) {
    const f = await fixture();
    try {
      const client = await load(
        "lib/client/original-upload-pipeline.ts",
        await load("lib/client/media-upload-pipeline.ts"),
      );
      const bytes = Buffer.alloc(8388608 + 123, 5),
        file = new File([bytes], input.filename, { type: input.mimeType });
      const values = new Map(),
        storage = {
          getItem: (k) => values.get(k) ?? null,
          setItem: (k, v) => values.set(k, v),
          removeItem: (k) => values.delete(k),
        };
      const controller = new AbortController();
      let injected = false;
      const parts = [];
      const fetcher = async (path, init) => {
        if (path === "/api/studio/originals")
          return Response.json({
            upload: await f.service.startOriginal(
              scope,
              JSON.parse(init.body),
              init.headers["idempotency-key"],
            ),
          });
        const match = path.match(
          /^\/api\/studio\/originals\/(original_[a-f0-9-]+)(?:\/parts\/(\d+))?$/,
        );
        assert.ok(match);
        if (match[2]) {
          const part = Number(match[2]);
          parts.push(part);
          const data = await init.body.arrayBuffer();
          const result = await f.service.uploadOriginalPart(
            match[1],
            scope,
            part,
            partRequest(data),
          );
          if (!injected) {
            injected = true;
            if (fault === "abort") {
              controller.abort();
              throw controller.signal.reason;
            }
            throw Error("lost part acknowledgement");
          }
          return Response.json(result);
        }
        return Response.json({ upload: await f.service.verifyOriginal(match[1], scope) });
      };
      await assert.rejects(
        () =>
          client.retainOriginal(
            file,
            { kind: "channel", id: scope.id },
            { fetcher, storage, signal: controller.signal },
          ),
        (e) =>
          fault === "abort" ? e.name === "AbortError" : /lost part acknowledgement/.test(e.message),
      );
      assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_parts").get().n, 1);
      assert.equal(f.objects.size, 0);
      const result = await client.retainOriginal(
        file,
        { kind: "channel", id: scope.id },
        { fetcher, storage },
      );
      assert.deepEqual(parts, [1, 2]);
      assert.equal(f.counts().creates, 1);
      assert.equal(f.counts().completes, 1);
      assert.deepEqual([...f.objects.values()][0].bytes, bytes);
      const restored = await client.retainOriginal(
        file,
        { kind: "channel", id: scope.id },
        { fetcher, storage },
      );
      assert.equal(restored.originalId, result.originalId);
      assert.deepEqual(parts, [1, 2]);
      assert.deepEqual(f.counts(), { creates: 1, completes: 1 });
      assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_receipts").get().n, 1);
    } finally {
      f.raw.close();
    }
  }
});
test("private source restores exact original bytes and ranges with real HMAC validation after encoding is unavailable", async () => {
  const f = await fixture();
  try {
    const bytes = Buffer.from("synthetic-original-restore-fixture"),
      original = await retained(f, { bytes });
    const signer = await load("lib/server/media-source-signature.ts", {
      ...(await load("lib/server/crypto.ts")),
      env: { TNGO_MEDIA_SOURCE_SIGNING_SECRET: "test-fixture-only-not-a-real-secret-0000000000" },
    });
    const apiError = (error, message, status) => Response.json({ error, message }, { status });
    const ranges = await load("lib/server/r2-range.ts", { apiError });
    const route = await load("app/api/internal/original-source/[originalId]/route.ts", {
      getD1: () => f.db,
      getMediaBucket: () => f.bucket,
      ...signer,
      ...ranges,
      apiError,
    });
    const expiry = Math.floor(Date.now() / 1000) + 3600;
    const sig = await signer.createMediaSourceSignature("original:" + original.id, expiry);
    const url =
      "https://tngo.tv/api/internal/original-source/" +
      original.id +
      "?exp=" +
      expiry +
      "&sig=" +
      sig;
    const ctx = { params: Promise.resolve({ originalId: original.id }) };
    const response = await route.GET(new Request(url), ctx);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    const selected = await route.GET(new Request(url, { headers: { range: "bytes=3-14" } }), ctx);
    assert.equal(selected.status, 206);
    assert.deepEqual(Buffer.from(await selected.arrayBuffer()), bytes.subarray(3, 15));
    const head = await route.HEAD(new Request(url, { method: "HEAD" }), ctx);
    assert.equal(head.status, 200);
    assert.equal(Number(head.headers.get("content-length")), bytes.length);
    assert.equal(await head.text(), "");
    assert.equal((await route.GET(new Request(url.replace(sig, "0".repeat(64))), ctx)).status, 401);
    assert.equal(
      (await route.GET(new Request(url.replace("exp=" + expiry, "exp=1")), ctx)).status,
      401,
    );
    const wrong = await retained(f, { bytes });
    assert.equal(
      (await route.GET(new Request(url), { params: Promise.resolve({ originalId: wrong.id }) }))
        .status,
      401,
    );
  } finally {
    f.raw.close();
  }
});
test("legacy archive inventory only reports verified coverage for the matching stored ETag and tenant metadata", async () => {
  const f = await fixture();
  try {
    function insert(table, values) {
      const data = { ...values };
      for (const col of f.raw.prepare("PRAGMA table_info(" + table + ")").all())
        if (col.notnull && col.dflt_value === null && !(col.name in data))
          data[col.name] = col.type.toLowerCase() === "integer" ? 0 : "";
      f.raw
        .prepare(
          "INSERT INTO " +
            table +
            " (" +
            Object.keys(data).join(",") +
            ") VALUES (" +
            Object.keys(data)
              .map(() => "?")
              .join(",") +
            ")",
        )
        .run(...Object.values(data));
    }
    insert("channels", {
      id: scope.id,
      organization_id: "org_tngo",
      slug: "fixture",
      name: "Fixture",
      channel_type: "manufacturer",
    });
    insert("media_assets", {
      id: "legacy_fixture",
      organization_id: "org_tngo",
      kind: "video_master",
      status: "processing",
      archive_provider: "r2_owned",
      storage_key: "archive/legacy",
      byte_size: 16,
      filename: "original.mp4",
      created_by: scope.actor,
    });
    insert("media_uploads", {
      id: "legacy_upload",
      organization_id: "org_tngo",
      channel_id: scope.id,
      asset_id: "legacy_fixture",
      storage_key: "archive/legacy",
      byte_size: 16,
      status: "archive_validated",
      archive_verification_status: "verified",
      archive_verified_at: new Date().toISOString(),
      archive_etag: "legacy-etag",
      integrity_manifest_sha256: "a".repeat(64),
      idempotency_key: crypto.randomUUID(),
    });
    const object = {
      size: 16,
      etag: "legacy-etag",
      customMetadata: { organization: "org_tngo", asset: "legacy_fixture" },
    };
    f.objects.set("archive/legacy", object);
    const inventory = await load("lib/server/media-original-inventory.ts", {
      getD1: () => f.db,
      getMediaBucket: () => f.bucket,
    });
    assert.equal(
      (await inventory.inspectOriginals("org_tngo", "")).items[0].retentionStatus,
      "legacy_verified_archive",
    );
    object.etag = "different";
    assert.equal(
      (await inventory.inspectOriginals("org_tngo", "")).items[0].retentionStatus,
      "archive_evidence_incomplete",
    );
    object.etag = "legacy-etag";
    object.customMetadata.organization = "org_other";
    assert.equal(
      (await inventory.inspectOriginals("org_tngo", "")).items[0].retentionStatus,
      "archive_evidence_incomplete",
    );
  } finally {
    f.raw.close();
  }
});
