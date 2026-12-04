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
    assert.deepEqual(f.counts(), { creates: 1, completes: 1, providerCalls: 0 });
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
test("missing, unverified, changed, foreign-tenant, foreign-uploader and wrong destination receipts cannot reach a provider", async () => {
  const f = await fixture();
  try {
    const row = await retained(f),
      args = {
        originalId: row.id,
        scope,
        assetId: "asset_" + "d".repeat(32),
        filename: input.filename,
        byteSize: 16,
        sourceOrigin: "https://tngo.tv",
      };
    for (const override of [
      { originalId: undefined },
      { scope: { ...scope, organizationId: "org_other" } },
      { scope: { ...scope, actor: "other@example.com" } },
      { scope: { ...scope, kind: "course" } },
      { scope: { ...scope, id: "another_channel" } },
      { byteSize: 17 },
      { filename: "other.mp4" },
      { fingerprint: "b".repeat(64) },
    ])
      await assert.rejects(
        () => f.provider.submitOriginalToStream({ ...args, ...override }),
        (e) => e.code === "ORIGINAL_REQUIRED",
      );
    const upload = await f.service.startOriginal(scope, input, crypto.randomUUID());
    await assert.rejects(
      () => f.provider.submitOriginalToStream({ ...args, originalId: upload.id, byteSize: 15 }),
      (e) => e.code === "ORIGINAL_REQUIRED",
    );
    const obj = [...f.objects.values()][0];
    obj.etag = "replaced";
    await assert.rejects(
      () => f.provider.submitOriginalToStream(args),
      (e) => e.code === "ORIGINAL_OBJECT_MISSING",
    );
    assert.equal(f.counts().providerCalls, 0);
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
test("provider receives only a signed exact-original source and repeated acceptance creates one job", async () => {
  const f = await fixture();
  try {
    const row = await retained(f);
    const args = {
      originalId: row.id,
      scope,
      assetId: "asset_" + "d".repeat(32),
      filename: input.filename,
      byteSize: 16,
      sourceOrigin: "https://tngo.tv",
    };
    const first = await f.provider.submitOriginalToStream(args);
    assert.equal(first.replayed, false);
    assert.equal(new URL(f.source()).pathname, `/api/internal/original-source/${row.id}`);
    assert.ok(new URL(f.source()).searchParams.get("sig"));
    const replay = await f.provider.submitOriginalToStream(args);
    assert.equal(replay.replayed, true);
    assert.equal(replay.uid, first.uid);
    assert.equal(f.counts().providerCalls, 1);
    assert.equal(first.plan.publication, "private_review_required");
    const other = await retained(f, { key: crypto.randomUUID() });
    await assert.rejects(
      () => f.provider.submitOriginalToStream({ ...args, originalId: other.id }),
      (e) => e.code === "ORIGINAL_DELIVERY_CONFLICT",
    );
    assert.equal(f.counts().providerCalls, 1);
  } finally {
    f.raw.close();
  }
});
test("ambiguous provider or R2 creation never causes automatic duplicate creation", async () => {
  const f = await fixture();
  try {
    const row = await retained(f);
    f.failProvider();
    const args = {
      originalId: row.id,
      scope,
      assetId: "asset_" + "d".repeat(32),
      filename: input.filename,
      byteSize: 16,
      sourceOrigin: "https://tngo.tv",
    };
    await assert.rejects(
      () => f.provider.submitOriginalToStream(args),
      (e) => e.code === "ORIGINAL_DELIVERY_UNCONFIRMED",
    );
    await assert.rejects(
      () => f.provider.submitOriginalToStream(args),
      (e) => e.code === "ORIGINAL_DELIVERY_UNCONFIRMED",
    );
    assert.equal(f.counts().providerCalls, 1);
    assert.equal(f.objects.size, 1);
    assert.equal(
      f.raw.prepare("SELECT status FROM media_original_deliveries").get().status,
      "unconfirmed",
    );
    f.failCreate();
    const key = crypto.randomUUID();
    await assert.rejects(() => f.service.startOriginal(scope, input, key));
    await assert.rejects(
      () => f.service.startOriginal(scope, input, key),
      (e) => e.code === "ORIGINAL_PROVISIONING_UNCONFIRMED",
    );
    assert.equal(f.counts().creates, 2);
  } finally {
    f.raw.close();
  }
});
test("four provider plans preserve signed access, archive identity and North America plus early Asia priority", async () => {
  const f = await fixture();
  try {
    const original = {
      originalId: "original_" + crypto.randomUUID(),
      organizationId: "org_tngo",
      byteSize: 12,
      checksumAlgorithm: "sha256_part_manifest_v1",
      checksum: "a".repeat(64),
    };
    for (const provider of f.plans.VIDEO_PROVIDERS) {
      const plan = f.plans.planVideoDelivery(provider, original);
      assert.equal(plan.playback, "signed");
      assert.deepEqual(plan.regions, ["north_america", "asia_early", "owner_selected"]);
      assert.equal(
        plan.execution,
        provider === "cloudflare_stream" ? "existing_connection" : "configuration_required",
      );
    }
    assert.throws(
      () => f.plans.planVideoDelivery("mux", { ...original, checksum: "provider-master" }),
      /VERIFIED_ORIGINAL_REQUIRED/,
    );
    assert.throws(
      () => f.plans.planVideoDelivery("unknown", original),
      /VERIFIED_ORIGINAL_REQUIRED/,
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
      verifyStreamSourceSignature: async (id) => {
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

test("real Brand create handler requires retained original and creates private legacy-compatible processing state", async () => {
  const f = await fixture();
  try {
    f.raw
      .exec(`INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status)VALUES('channel_fixture','org_tngo','fixture','Fixture','manufacturer','verified','active');
    INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by)VALUES('channel_fixture','org_tngo','active','terms_v1','owner@example.com','owner@example.com');`);
    const route = await load("app/api/brand-studio/channels/[slug]/stream-uploads/route.ts", {
      getD1: () => f.db,
      ...(await load("lib/domain/media-intake.ts")),
      ...(await load("lib/domain/upload-standard.ts")),
      ...f.provider,
      ...f.service,
      BrandStudioInputError: InputError,
      brandStudioError: (e) =>
        Response.json({ error: e.code, message: e.message }, { status: e.status ?? 500 }),
      requireBrandChannel: async () => ({
        principal: { actor: scope.actor, organizationId: scope.organizationId },
        channel: { id: scope.id, slug: "fixture", name: "Fixture", role: "owner" },
      }),
      STREAM_ALLOWED_ORIGINS: (await load("lib/server/cloudflare-stream.ts"))
        .STREAM_ALLOWED_ORIGINS,
      assertStreamProviderConfigured: () => {},
      readBoundedJson: (r) => r.json(),
      sha256Hex: digest,
      requestId: () => crypto.randomUUID(),
      apiError: (error, message, status) => Response.json({ error, message }, { status }),
      channelAuditStatement: async () => f.db.prepare("SELECT 1"),
    });
    const body = {
      ...input,
      byteSize: 16,
      title: "Retained fixture",
      contentCategory: "product_overview",
      rightsOwner: "Fixture",
      rightsConfirmed: true,
      musicRightsStatus: "none",
      publicReleaseConfirmed: true,
      durationSeconds: 60,
      width: 1920,
      height: 1080,
      orientation: "landscape",
    };
    const key = crypto.randomUUID(),
      ctx = { params: Promise.resolve({ slug: "fixture" }) };
    const request = (value) =>
      new Request("https://tngo.tv/api/brand-studio/channels/fixture/stream-uploads", {
        method: "POST",
        headers: { "idempotency-key": key, "content-type": "application/json" },
        body: JSON.stringify(value),
      });
    const rejected = await route.POST(request(body), ctx);
    assert.equal(rejected.status, 409);
    assert.equal((await rejected.json()).error, "ORIGINAL_REQUIRED");
    assert.equal(f.counts().providerCalls, 0);
    const retainedRow = await retained(f);
    const response = await route.POST(request({ ...body, originalId: retainedRow.id }), ctx);
    const payload = await response.json();
    assert.equal(response.status, 201, JSON.stringify(payload));
    assert.equal(payload.upload.transferComplete, true);
    assert.equal(payload.upload.status, "processing");
    assert.deepEqual(
      JSON.parse(f.raw.prepare("SELECT profile_json FROM media_processing_jobs").get().profile_json)
        .allowedOrigins,
      (await load("lib/server/cloudflare-stream.ts")).STREAM_ALLOWED_ORIGINS,
    );
    const saved = f.raw
      .prepare(
        "SELECT inclusion_status,release_status,automatic_publish,automatic_syndication FROM official_channel_media",
      )
      .get();
    assert.deepEqual(
      { ...saved },
      {
        inclusion_status: "included_private",
        release_status: "draft_only",
        automatic_publish: 0,
        automatic_syndication: 0,
      },
    );
    assert.equal(
      f.raw.prepare("SELECT status FROM stream_direct_uploads").get().status,
      "processing",
    );
    assert.equal(f.counts().providerCalls, 1);
    const replay = await route.POST(request({ ...body, originalId: retainedRow.id }), ctx);
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).upload.id, payload.upload.id);
    assert.equal(f.counts().providerCalls, 1);
    const equivalent = await retained(f);
    assert.equal(
      (await route.POST(request({ ...body, originalId: equivalent.id }), ctx)).status,
      200,
    );
    const different = await retained(f, { bytes: Buffer.from("modified fixture") });
    const conflicted = await route.POST(request({ ...body, originalId: different.id }), ctx);
    assert.equal(conflicted.status, 409);
    assert.equal((await conflicted.json()).error, "IDEMPOTENCY_CONFLICT");
    const savedReceipt = f.raw
      .prepare("SELECT storage_key FROM media_original_receipts WHERE original_id=?")
      .get(retainedRow.id);
    f.objects.get(savedReceipt.storage_key).etag = "changed";
    const stale = await route.POST(request({ ...body, originalId: equivalent.id }), ctx);
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).error, "ORIGINAL_OBJECT_MISSING");
    assert.equal(f.counts().providerCalls, 1);
  } finally {
    f.raw.close();
  }
});
test("real Academy reservation binds independent original to exact course before the provider can copy it", async () => {
  const f = await fixture();
  try {
    f.raw
      .exec(`INSERT INTO organization_memberships(id,organization_id,user_email,role,status)VALUES('academy_owner','org_tngo','owner@example.com','owner','active');
    INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status)VALUES('academy','org_tngo','firearms-101','Firearms 101','platform','verified','active');
    INSERT INTO programmes(id,organization_id,channel_id,slug,title,classification,rights_confirmed,created_by)VALUES('course','org_tngo','academy','course','Course','education',1,'owner@example.com');
    INSERT INTO academy_courses(programme_id,organization_id,academy_channel_id,create_idempotency_key,create_request_sha256,created_by,updated_by)VALUES('course','org_tngo','academy','fixture','${"a".repeat(64)}','owner@example.com','owner@example.com');`);
    const media = await load("lib/server/academy-media.ts", {
      getD1: () => f.db,
      ...(await load("lib/domain/media-intake.ts")),
      ...f.service,
      ...f.provider,
      sha256Hex: digest,
      AcademyStudioInputError: InputError,
      assertStreamProviderConfigured: () => {},
    });
    const body = {
      ...input,
      byteSize: 16,
      purpose: "trailer",
      idempotencyKey: crypto.randomUUID(),
      rightsOwner: "Fixture",
      rightsConfirmed: true,
      musicRights: "none",
    };
    await assert.rejects(
      () =>
        media.startAcademyMedia("course", scope.actor, "clerk:owner", 1, body, "https://tngo.tv"),
      (e) => e.code === "ORIGINAL_REQUIRED",
    );
    assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_media_uploads").get().n, 0);
    assert.equal(f.counts().providerCalls, 0);
    const original = await retained(f, { target: { ...scope, kind: "course", id: "course" } });
    const upload = await media.startAcademyMedia(
      "course",
      scope.actor,
      "clerk:owner",
      1,
      { ...body, originalId: original.id },
      "https://tngo.tv",
    );
    assert.equal(upload.processingFromOriginal, true);
    assert.equal(upload.uploadUrl, null);
    const replay = await media.startAcademyMedia(
      "course",
      scope.actor,
      "clerk:owner",
      1,
      { ...body, originalId: original.id },
      "https://tngo.tv",
    );
    assert.equal(replay.id, upload.id);
    assert.equal(replay.processingFromOriginal, true);
    assert.equal(f.counts().providerCalls, 1);
    assert.equal(f.raw.prepare("SELECT status FROM academy_courses").get().status, "draft");
  } finally {
    f.raw.close();
  }
});
test("owner inventory shows provider-only gaps without pretending Stream keys are original storage", async () => {
  const f = await fixture();
  try {
    f.raw
      .exec(`INSERT INTO media_assets(id,organization_id,kind,status,archive_provider,storage_key,filename,mime_type,byte_size,created_by)
    VALUES('asset_only','org_tngo','stream_source','ready','cloudflare_stream','stream-direct/unknown','old.mp4','video/mp4',16,'owner@example.com');`);
    const inventory = await load("lib/server/media-original-inventory.ts", {
      getD1: () => f.db,
      getMediaBucket: () => f.bucket,
    });
    const first = await inventory.inspectOriginals("org_tngo", "");
    assert.equal(first.items[0].retentionStatus, "provider_only_original_missing");
    assert.equal(first.checksumRecomputed, false);
    const row = await retained(f);
    await f.provider.submitOriginalToStream({
      originalId: row.id,
      scope,
      assetId: "asset_only",
      filename: input.filename,
      byteSize: 16,
      sourceOrigin: "https://tngo.tv",
    });
    const next = await inventory.inspectOriginals("org_tngo", "");
    assert.equal(next.items[0].retentionStatus, "retained_original_binding_unverified");
    f.raw.exec(
      `INSERT INTO channels(id,organization_id,slug,name,channel_type)VALUES('channel_fixture','org_tngo','fixture','Fixture','manufacturer');`,
    );
    const uid = f.raw
      .prepare("SELECT provider_asset_id FROM media_original_deliveries")
      .get().provider_asset_id;
    f.raw
      .prepare("UPDATE media_assets SET filename=?,provider_asset_id=? WHERE id='asset_only'")
      .run(input.filename, uid);
    const upload = {
      id: "inventory_upload",
      organization_id: "org_tngo",
      channel_id: scope.id,
      asset_id: "asset_only",
      initiated_by: scope.actor,
      filename: input.filename,
      mime_type: input.mimeType,
      byte_size: 16,
      idempotency_key: "inventory_fixture",
    };
    for (const c of f.raw.prepare("PRAGMA table_info(media_uploads)").all())
      if (c.notnull && c.dflt_value === null && !(c.name in upload))
        upload[c.name] = c.type.toLowerCase() === "integer" ? 0 : "";
    f.raw
      .prepare(
        "INSERT INTO media_uploads (" +
          Object.keys(upload).join(",") +
          ") VALUES (" +
          Object.keys(upload)
            .map(() => "?")
            .join(",") +
          ")",
      )
      .run(...Object.values(upload));
    assert.equal(
      (await inventory.inspectOriginals("org_tngo", "")).items[0].retentionStatus,
      "verified_owned_original",
    );
    for (const mutation of [
      "UPDATE media_uploads SET initiated_by='other@fixture.test'",
      "UPDATE media_original_deliveries SET status='unconfirmed'",
      "UPDATE media_assets SET provider_asset_id='foreign'",
      "UPDATE media_assets SET mime_type='video/webm'",
    ]) {
      f.raw.exec("SAVEPOINT inventory_case");
      f.raw.exec(mutation);
      assert.equal(
        (await inventory.inspectOriginals("org_tngo", "")).items[0].retentionStatus,
        "retained_original_binding_unverified",
      );
      f.raw.exec("ROLLBACK TO inventory_case; RELEASE inventory_case");
    }
    [...f.objects.values()][0].etag = "changed";
    assert.equal(
      (await inventory.inspectOriginals("org_tngo", "")).items[0].retentionStatus,
      "original_missing_or_changed",
    );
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
    const adapter = await load("lib/server/mux-ingest-plan.ts", f.plans);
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
    assert.equal(f.counts().providerCalls, 0);
  } finally {
    f.raw.close();
  }
});

test("Stream response identity and signed policy must be verified before accepting a retained-original delivery", async () => {
  for (const override of [
    { uid: "bad" },
    { creator: "other-org" },
    { meta: { name: "tngo:other", tngoAssetId: "other", tngoAttempt: "1" } },
    { requireSignedURLs: false },
    { allowedOrigins: [] },
  ]) {
    const f = await fixture();
    try {
      const row = await retained(f);
      f.providerOverride(override);
      const args = {
        originalId: row.id,
        scope,
        assetId: "asset_" + "d".repeat(32),
        filename: input.filename,
        byteSize: 16,
        sourceOrigin: "https://tngo.tv",
      };
      await assert.rejects(
        () => f.provider.submitOriginalToStream(args),
        (e) => e.code === "ORIGINAL_DELIVERY_UNCONFIRMED",
      );
      await assert.rejects(
        () => f.provider.submitOriginalToStream(args),
        (e) => e.code === "ORIGINAL_DELIVERY_UNCONFIRMED",
      );
      assert.equal(f.counts().providerCalls, 1);
      assert.equal(
        f.raw.prepare("SELECT status FROM media_original_deliveries").get().status,
        "unconfirmed",
      );
      assert.deepEqual([...f.objects.values()][0].bytes, Buffer.from("original fixture"));
    } finally {
      f.raw.close();
    }
  }
});
test("browser abort or lost part acknowledgement resumes exact stored parts, then retained source supports a distinct encoding without reupload", async () => {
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
      const base = {
        originalId: result.originalId,
        scope,
        filename: input.filename,
        byteSize: file.size,
        sourceOrigin: "https://tngo.tv",
      };
      await f.provider.submitOriginalToStream({ ...base, assetId: "asset_" + "d".repeat(32) });
      await f.provider.submitOriginalToStream({ ...base, assetId: "asset_" + "e".repeat(32) });
      const restored = await client.retainOriginal(
        file,
        { kind: "channel", id: scope.id },
        { fetcher, storage },
      );
      assert.equal(restored.originalId, result.originalId);
      assert.deepEqual(parts, [1, 2]);
      assert.deepEqual(f.counts(), { creates: 1, completes: 1, providerCalls: 2 });
      assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_receipts").get().n, 1);
    } finally {
      f.raw.close();
    }
  }
});
test("Brand processing never emits completed while its provider acknowledgement is pending", async () => {
  const deps = await load("lib/client/media-upload-pipeline.ts"),
    stages = [];
  const pipeline = await load("lib/client/stream-upload-pipeline.ts", {
    ...deps,
    retainOriginal: async (file, scope, options) => {
      options.onProgress({ stage: "complete", percent: 100, message: "Retained" });
      return {
        originalId: "original_" + crypto.randomUUID(),
        clientFingerprintSha256: "a".repeat(64),
      };
    },
    Upload: class {
      constructor() {
        assert.fail("retained original must not use browser TUS");
      }
    },
  });
  const file = new File(["fixture"], input.filename, { type: input.mimeType });
  await assert.rejects(
    () =>
      pipeline.uploadOneDirectStreamMedia(
        file,
        {
          channelId: scope.id,
          channelSlug: "fixture",
          title: "Fixture",
          contentCategory: "product_overview",
          rightsOwner: "Fixture",
          rightsConfirmed: true,
          musicRightsStatus: "none",
          publicReleaseConfirmed: true,
          commercialDisclosure: "",
          durationSeconds: 10,
          width: 1920,
          height: 1080,
          orientation: "landscape",
        },
        {
          onProgress: (p) => stages.push(p.stage),
          fetcher: async () => {
            assert.ok(!stages.includes("complete"));
            throw Error("processing request interrupted");
          },
        },
      ),
    /processing request interrupted/,
  );
  assert.ok(stages.includes("verifying"));
  assert.ok(!stages.includes("complete"));
});

test("private source restores exact original bytes and ranges with real HMAC validation after encoding is unavailable", async () => {
  const f = await fixture();
  try {
    const bytes = Buffer.from("synthetic-original-restore-fixture"),
      original = await retained(f, { bytes });
    const signer = await load("lib/server/cloudflare-stream.ts", {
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
    const sig = await signer.createStreamSourceSignature("original:" + original.id, expiry);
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
    assert.equal(f.counts().providerCalls, 0);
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

test("lost Cloudflare acknowledgement reconciles the exact retained-original job without another copy", async () => {
  const f = await fixture();
  try {
    const original = await retained(f),
      args = {
        originalId: original.id,
        scope,
        assetId: "asset_recovery",
        filename: input.filename,
        byteSize: 16,
        sourceOrigin: "https://tngo.tv",
      };
    f.loseAck();
    await assert.rejects(
      () => f.provider.submitOriginalToStream(args),
      (e) => e.code === "ORIGINAL_DELIVERY_UNCONFIRMED",
    );
    const before = f.raw.prepare("SELECT * FROM media_original_deliveries").get();
    assert.equal(before.status, "unconfirmed");
    assert.equal(f.providerVideos.length, 1);
    const [one, two] = await Promise.all([
      f.provider.submitOriginalToStream(args),
      f.provider.submitOriginalToStream(args),
    ]);
    assert.equal(one.uid, two.uid);
    assert.equal(one.replayed, true);
    assert.equal(two.replayed, true);
    assert.equal(f.counts().providerCalls, 1);
    const after = f.raw.prepare("SELECT * FROM media_original_deliveries").get();
    assert.equal(after.id, before.id);
    assert.equal(after.status, "accepted");
    assert.equal(after.provider_asset_id, one.uid);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_receipts").get().n, 1);
  } finally {
    f.raw.close();
  }
});
for (const field of [
  "tngoDeliveryId",
  "tngoOriginalId",
  "tngoOriginalChecksum",
  "tngoOriginalByteSize",
  "tngoAttempt",
])
  test(
    "Cloudflare reconciliation rejects substituted " + field + " without replacement delivery",
    async () => {
      const f = await fixture();
      try {
        const original = await retained(f),
          args = {
            originalId: original.id,
            scope,
            assetId: "asset_recovery",
            filename: input.filename,
            byteSize: 16,
            sourceOrigin: "https://tngo.tv",
          };
        f.loseAck();
        await assert.rejects(() => f.provider.submitOriginalToStream(args));
        f.providerVideos[0].meta[field] = "substituted";
        await assert.rejects(
          () => f.provider.submitOriginalToStream(args),
          (e) => e.code === "ORIGINAL_DELIVERY_UNCONFIRMED",
        );
        assert.equal(f.counts().providerCalls, 1);
        assert.equal(
          f.raw.prepare("SELECT status FROM media_original_deliveries").get().status,
          "unconfirmed",
        );
      } finally {
        f.raw.close();
      }
    },
  );
test("duplicate matching provider assets and missing current originals never satisfy reconciliation", async () => {
  const f = await fixture();
  try {
    const original = await retained(f),
      args = {
        originalId: original.id,
        scope,
        assetId: "asset_recovery",
        filename: input.filename,
        byteSize: 16,
        sourceOrigin: "https://tngo.tv",
      };
    f.loseAck();
    await assert.rejects(() => f.provider.submitOriginalToStream(args));
    f.providerVideos.push({ ...f.providerVideos[0], uid: "b".repeat(32) });
    await assert.rejects(
      () => f.provider.submitOriginalToStream(args),
      (e) => e.code === "ORIGINAL_DELIVERY_UNCONFIRMED",
    );
    f.providerVideos.pop();
    f.onLookup(() => {
      f.objects.clear();
    });
    await assert.rejects(
      () => f.provider.submitOriginalToStream(args),
      (e) => e.code === "ORIGINAL_OBJECT_MISSING",
    );
    assert.equal(f.counts().providerCalls, 1);
    assert.equal(
      f.raw.prepare("SELECT provider_asset_id FROM media_original_deliveries").get()
        .provider_asset_id,
      null,
    );
  } finally {
    f.raw.close();
  }
});
test("cross-company and changed originals cannot inspect or adopt an ambiguous provider receipt", async () => {
  const f = await fixture();
  try {
    const original = await retained(f),
      args = {
        originalId: original.id,
        scope,
        assetId: "asset_recovery",
        filename: input.filename,
        byteSize: 16,
        sourceOrigin: "https://tngo.tv",
      };
    f.loseAck();
    await assert.rejects(() => f.provider.submitOriginalToStream(args));
    let lookups = 0;
    f.onLookup(() => {
      lookups++;
    });
    for (const override of [
      { scope: { ...scope, organizationId: "org_other" } },
      { scope: { ...scope, actor: "other@test.test" } },
      { byteSize: 17 },
    ])
      await assert.rejects(
        () => f.provider.submitOriginalToStream({ ...args, ...override }),
        (e) => e.code === "ORIGINAL_REQUIRED",
      );
    assert.equal(lookups, 0);
    assert.equal(f.counts().providerCalls, 1);
  } finally {
    f.raw.close();
  }
});
test("original changed while initial provider request completes cannot be accepted", async () => {
  const f = await fixture();
  try {
    const original = await retained(f),
      args = {
        originalId: original.id,
        scope,
        assetId: "asset_recovery",
        filename: input.filename,
        byteSize: 16,
        sourceOrigin: "https://tngo.tv",
      };
    f.onCopy(() => {
      f.objects.clear();
    });
    await assert.rejects(
      () => f.provider.submitOriginalToStream(args),
      (e) => e.code === "ORIGINAL_DELIVERY_UNCONFIRMED",
    );
    assert.equal(f.counts().providerCalls, 1);
    assert.equal(
      f.raw.prepare("SELECT status FROM media_original_deliveries").get().status,
      "unconfirmed",
    );
  } finally {
    f.raw.close();
  }
});
test("retained source bytes restore and re-ingest through selected adapter with exact signed-source identity", async () => {
  const f = await fixture();
  try {
    const bytes = Buffer.alloc(8388608 + 23, 5);
    bytes.set(Buffer.from("independently retained original"));
    const original = await retained(f, { bytes }),
      apiError = (error, message, status) => Response.json({ error, message }, { status });
    const ranges = await load("lib/server/r2-range.ts", { apiError });
    const route = await load("app/api/internal/original-source/[originalId]/route.ts", {
      getD1: () => f.db,
      getMediaBucket: () => f.bucket,
      ...f.signer,
      ...ranges,
      apiError,
    });
    const received = [];
    f.onCopy(async (url) => {
      const response = await route.GET(new Request(url), {
        params: Promise.resolve({ originalId: original.id }),
      });
      assert.equal(response.status, 200);
      const restored = Buffer.from(await response.arrayBuffer());
      assert.deepEqual(restored, bytes);
      received.push(await digest(restored));
    });
    const args = {
      originalId: original.id,
      scope,
      assetId: "asset_initial_delivery",
      filename: input.filename,
      byteSize: bytes.length,
      sourceOrigin: "https://tngo.tv",
    };
    const first = await f.provider.submitOriginalToStream(args);
    // Only the synthetic provider record is removed; the independent archive stays.
    f.providerVideos.splice(0);
    const second = await f.provider.submitOriginalToStream({
      ...args,
      assetId: "asset_restore_delivery",
    });
    assert.notEqual(first.uid, second.uid);
    assert.deepEqual(received, [await digest(bytes), await digest(bytes)]);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_receipts").get().n, 1);
    assert.equal(
      f.raw
        .prepare("SELECT count(*) n FROM media_original_deliveries WHERE status='accepted'")
        .get().n,
      2,
    );
    assert.equal(f.counts().creates, 1);
    assert.equal(f.counts().providerCalls, 2);
    assert.equal(second.plan.publication, "private_review_required");
  } finally {
    f.raw.close();
  }
});
test("actual Cloudflare copy contract sends only exact opaque custody metadata and private playback controls", async () => {
  const original = {
    deliveryId: "delivery_" + crypto.randomUUID(),
    originalId: "original_" + crypto.randomUUID(),
    checksum: "a".repeat(64),
    byteSize: 123,
  };
  let calls = 0;
  const provider = await load("lib/server/cloudflare-stream.ts", {
    env: {
      CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
      CLOUDFLARE_STREAM_API_TOKEN: "fixture-provider-token-not-real",
    },
    fetch: async (url, options) => {
      calls++;
      assert.equal(new URL(url).pathname.endsWith("/stream/copy"), true);
      const body = JSON.parse(options.body);
      assert.equal(body.meta.tngoDeliveryId, original.deliveryId);
      assert.equal(body.meta.tngoOriginalId, original.originalId);
      assert.equal(body.meta.tngoOriginalChecksum, original.checksum);
      assert.equal(body.meta.tngoOriginalByteSize, "123");
      assert.equal(body.requireSignedURLs, true);
      assert.equal(body.creator, "tngo-org_tngo");
      assert.ok(body.allowedOrigins.includes("tngo.tv"));
      assert.equal(JSON.stringify(body).includes("owner@example.com"), false);
      return Response.json({ success: true, result: { uid: "c".repeat(32) } });
    },
  });
  await provider.copyAssetToStream(
    "asset_fixture",
    "https://tngo.tv/private-signed-fixture",
    1,
    original,
  );
  await assert.rejects(
    () =>
      provider.copyAssetToStream("asset_fixture", "https://tngo.tv/private-signed-fixture", 1, {
        ...original,
        checksum: "bad",
      }),
    /STREAM_ORIGINAL_IDENTITY_INVALID/,
  );
  assert.equal(calls, 1);
});

async function academyOriginalRecoveryFixture() {
  const f = await fixture();
  f.raw
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('fixture-owner','org_tngo',?,'owner','active')",
    )
    .run(scope.actor);
  f.raw.exec(
    "INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('academy','org_tngo','firearms-101','Firearms 101','platform','verified','active')",
  );
  f.raw
    .prepare(
      "INSERT INTO programmes(id,organization_id,channel_id,slug,title,classification,rights_confirmed,created_by) VALUES('course','org_tngo','academy','course','Fixture course','education',1,?)",
    )
    .run(scope.actor);
  f.raw
    .prepare(
      "INSERT INTO academy_courses(programme_id,organization_id,academy_channel_id,create_idempotency_key,create_request_sha256,created_by,updated_by) VALUES('course','org_tngo','academy','fixture-key',?,?,?)",
    )
    .run("a".repeat(64), scope.actor, scope.actor);
  const original = await retained(f, { target: { ...scope, kind: "course", id: "course" } });
  const service = await load("lib/server/academy-media.ts", {
    getD1: () => f.db,
    ...f.service,
    ...f.provider,
    ...(await load("lib/domain/media-intake.ts")),
    sha256Hex: digest,
    AcademyStudioInputError: InputError,
    assertStreamProviderConfigured: () => {},
  });
  const request = {
    purpose: "trailer",
    originalId: original.id,
    filename: input.filename,
    mimeType: input.mimeType,
    byteSize: 16,
    idempotencyKey: crypto.randomUUID(),
    rightsOwner: "Fixture owner",
    rightsConfirmed: true,
    musicRights: "none",
  };
  const start = (version = 1) =>
    service.startAcademyMedia(
      "course",
      scope.actor,
      "clerk:user_fixture",
      version,
      request,
      "https://tngo.tv",
    );
  return { ...f, academy: service, start };
}
test("actual Academy retry recovers its retained original and exact ambiguous provider job in the same reservation", async () => {
  const f = await academyOriginalRecoveryFixture();
  try {
    f.loseAck();
    await assert.rejects(
      () => f.start(),
      (e) => e.code === "ACADEMY_STREAM_RESERVATION_UNCONFIRMED",
    );
    const original = f.raw.prepare("SELECT * FROM academy_media_uploads").get();
    assert.equal(original.status, "provisioning");
    const restored = await f.start();
    assert.equal(restored.id, original.id);
    assert.equal(restored.status, "uploading");
    assert.equal(restored.processingFromOriginal, true);
    assert.equal(restored.uploadUrl, null);
    assert.equal(f.counts().providerCalls, 1);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_media_uploads").get().n, 1);
    assert.equal(
      f.raw.prepare("SELECT provider_asset_id FROM media_assets WHERE id=?").get(original.asset_id)
        .provider_asset_id,
      f.providerVideos[0].uid,
    );
    assert.equal((await f.start()).id, original.id);
    assert.equal(f.counts().providerCalls, 1);
  } finally {
    f.raw.close();
  }
});
test("Academy recovery preserves provider receipt but rolls back attachment after a draft version conflict", async () => {
  const f = await academyOriginalRecoveryFixture();
  try {
    f.loseAck();
    await assert.rejects(() => f.start());
    f.onLookup(() => {
      f.raw.exec("UPDATE academy_courses SET version=version+1");
    });
    await assert.rejects(() => f.start());
    assert.equal(
      f.raw.prepare("SELECT status FROM academy_media_uploads").get().status,
      "provisioning",
    );
    assert.equal(
      f.raw.prepare("SELECT provider_asset_id FROM media_assets").get().provider_asset_id,
      null,
    );
    assert.equal(
      f.raw.prepare("SELECT status FROM media_original_deliveries").get().status,
      "accepted",
    );
    f.onLookup(null);
    assert.equal((await f.start(2)).status, "uploading");
    assert.equal(f.counts().providerCalls, 1);
  } finally {
    f.raw.close();
  }
});
test("Academy owner recovery requires its independently retained original even when provider video exists", async () => {
  const f = await academyOriginalRecoveryFixture();
  try {
    f.loseAck();
    await assert.rejects(() => f.start());
    const row = f.raw.prepare("SELECT * FROM academy_media_uploads").get();
    f.objects.clear();
    await assert.rejects(
      () => f.academy.reconcileAcademyReservation(row, row.version),
      (e) => e.code === "ORIGINAL_OBJECT_MISSING",
    );
    assert.equal(
      f.raw.prepare("SELECT status FROM academy_media_uploads").get().status,
      "provisioning",
    );
    assert.equal(f.counts().providerCalls, 1);
  } finally {
    f.raw.close();
  }
});
