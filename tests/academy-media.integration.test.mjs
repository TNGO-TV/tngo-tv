import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import test from "node:test";
import ts from "typescript";
import { d1Fixture } from "./support/academy-d1-fixture.mjs";
async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter(
      (node) =>
        !ts.isImportDeclaration(node) && !(ts.isExportDeclaration(node) && node.moduleSpecifier),
    )
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = `__media_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((name) => /^\d.*\.sql$/.test(name))
    .sort())
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  raw.exec(`INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform');
    INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('owner','org_tngo','owner@example.com','owner','active');
    INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('academy','org_tngo','firearms-101','Firearms 101','platform','verified','active');
    INSERT INTO programmes(id,organization_id,channel_id,slug,title,classification,rights_confirmed,created_by) VALUES('course','org_tngo','academy','course','Fixture course','education',1,'owner@example.com');
    INSERT INTO academy_courses(programme_id,organization_id,academy_channel_id,create_idempotency_key,create_request_sha256,created_by,updated_by) VALUES('course','org_tngo','academy','fixture-key','${"a".repeat(64)}','owner@example.com','owner@example.com');`);
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return { meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        const result = [];
        for (const statement of statements) result.push(await statement.run());
        raw.exec("COMMIT");
        return result;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  let calls = 0;
  let providerVideo = {};
  let tokenCalls = 0;
  class InputError extends Error {
    constructor(code, message, status) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const provider = {
    assertStreamProviderConfigured: () => {},
    submitOriginalToStream: async ({ assetId }) => {
      calls++;
      providerVideo = {
        uid: "a".repeat(32),
        meta: { tngoAssetId: assetId },
        requireSignedURLs: true,
        readyToStream: true,
        status: { state: "ready" },
      };
      return { uid: "a".repeat(32), uploadUrl: "https://upload.videodelivery.net/fixture" };
    },
    getStreamVideo: async () => providerVideo,
    createStreamPlaybackToken: async () => {
      tokenCalls++;
      return "fixture.token.signature";
    },
    streamSignedHlsUrl: () =>
      "https://customer-fixture.cloudflarestream.com/fixture/manifest/video.m3u8",
  };
  const moderation = await load("lib/server/academy-moderation.ts", {
    getD1: () => db,
    ...provider,
    AcademyStudioInputError: InputError,
  });
  const limits = await load("lib/server/academy-upload-limits.ts", {
    getD1: () => db,
    AcademyStudioInputError: InputError,
  });
  const service = await load("lib/server/academy-media.ts", {
    requireOriginalReceipt: async () => ({ original_id: "original_fixture" }),
    ...moderation,
    ...limits,
    getD1: () => db,
    ...(await load("lib/domain/media-intake.ts")),
    ...provider,
    sha256Hex: async (value) => createHash("sha256").update(value).digest("hex"),
    AcademyStudioInputError: InputError,
  });
  const playbackProvider = await load("lib/server/recorded-video-playback.ts", provider);
  const playback = await load("lib/server/academy-playback.ts", {
    getD1: () => db,
    ...playbackProvider,
    apiError: (error, message, status) => Response.json({ error, message }, { status }),
  });
  return {
    raw,
    db,
    service,
    playback,
    moderation,
    limits,
    calls: () => calls,
    tokens: () => tokenCalls,
    changeVideo: (values) => {
      providerVideo = { ...providerVideo, ...values };
    },
  };
}
const input = {
  purpose: "trailer",
  filename: "trailer.mp4",
  mimeType: "video/mp4",
  byteSize: 1024,
  idempotencyKey: "request_fixture_1234",
  rightsOwner: "Fixture owner",
  rightsConfirmed: true,
  musicRights: "none",
};
test("private media reservation is idempotent, quarantined, owner-reviewed and attached with version checks", async () => {
  const f = await fixture();
  try {
    const upload = await f.service.startAcademyMedia(
      "course",
      "owner@example.com",
      "clerk:user_owner",
      1,
      input,
    );
    assert.equal(upload.status, "uploading");
    assert.equal(upload.uploadUrl, null);
    assert.equal(upload.processingFromOriginal, true);
    assert.equal(
      (
        await f.service.startAcademyMedia(
          "course",
          "owner@example.com",
          "clerk:user_owner",
          1,
          input,
        )
      ).id,
      upload.id,
    );
    assert.equal(f.calls(), 1);
    await assert.rejects(
      () =>
        f.service.startAcademyMedia("course", "owner@example.com", "clerk:user_owner", 1, {
          ...input,
          byteSize: 2048,
        }),
      /different file details/,
    );
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM official_channel_media").get().n, 0);
    let row = await f.service.findAcademyMedia("course", upload.id);
    f.changeVideo({ requireSignedURLs: false });
    await assert.rejects(() => f.service.refreshAcademyMedia(row), /privacy settings/);
    f.changeVideo({ requireSignedURLs: true });
    assert.deepEqual(await f.service.recoverAcademyMedia(), {
      checked: 1,
      quarantined: 1,
      errors: 0,
      moderation: { checked: 1, manualRequired: 1, errors: 0 },
    });
    row = await f.service.findAcademyMedia("course", upload.id);
    assert.equal(row.upload_url, null);
    await assert.rejects(
      () => f.service.attachAcademyMedia(row, "owner@example.com", 1, 0),
      /Only an approved video/,
    );
    await assert.rejects(
      async () =>
        f.service.reviewAcademyMedia(
          row,
          "attacker@example.com",
          "approve",
          "Reviewed content and rights",
          row.version,
          (await f.moderation.findScreening(row.id)).revision,
        ),
      /owner review/,
    );
    await f.service.reviewAcademyMedia(
      row,
      "owner@example.com",
      "approve",
      "Reviewed content and rights",
      row.version,
      (await f.moderation.findScreening(row.id)).revision,
    );
    row = await f.service.findAcademyMedia("course", upload.id);
    assert.equal(
      (await f.service.attachAcademyMedia(row, "owner@example.com", 1, 0)).courseVersion,
      2,
    );
    assert.equal(
      f.raw.prepare("SELECT trailer_asset_id AS id FROM academy_courses").get().id,
      row.asset_id,
    );
    assert.equal(f.raw.prepare("SELECT status FROM media_assets").get().status, "ready");
    await assert.rejects(
      () => f.service.attachAcademyMedia(row, "owner@example.com", 1, 0),
      /draft changed/,
    );
    assert.equal(f.raw.prepare("SELECT version FROM academy_courses").get().version, 2);
    assert.equal((await f.playback.academyPlaybackResponse("course", null)).status, 404);
    assert.equal(f.tokens(), 0, "draft media must never mint a public playback token");
    assert.throws(
      () =>
        f.raw
          .prepare("UPDATE academy_media_uploads SET provider_asset_id=? WHERE id=?")
          .run("b".repeat(32), row.id),
      /immutable/,
    );
  } finally {
    f.raw.close();
  }
});
test("media reservation rolls back if course version or destination is invalid", async () => {
  const f = await fixture();
  try {
    await assert.rejects(() =>
      f.service.startAcademyMedia("course", "owner@example.com", "clerk:user_owner", 9, input),
    );
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM media_assets").get().n, 0);
    assert.equal(f.calls(), 0);
    await assert.rejects(
      () =>
        f.service.startAcademyMedia("course", "owner@example.com", "clerk:user_owner", 1, {
          ...input,
          purpose: "lesson",
          lessonId: "someone_elses_lesson",
        }),
      /Choose a video lesson/,
    );
    assert.equal(f.calls(), 0);
  } finally {
    f.raw.close();
  }
});
test("lesson playback uses the existing enrollment gate before media token generation", async (t) => {
  // Learner playback now authorizes against D1 enrolments (authorizeD1Lesson) before d1LessonPlayback signs a token.
  const d1 = await d1Fixture(t);
  d1.raw.exec("UPDATE lessons SET kind='video',mux_playback_id='playback'");
  d1.raw.exec(
    "INSERT INTO lessons(id,course_id,title,kind,sequence,status,mux_playback_id) VALUES('draft-lesson','course','Draft','video',2,'draft','playback')",
  );
  d1.raw.exec(
    "INSERT INTO enrolments(id,course_id,account_user_id,status,source) VALUES('e1','course','learner','active','free'),('e2','course','revoked-learner','revoked','free')",
  );
  let tokens = 0;
  let principal = null;
  const route = await load(
    "app/api/academy/learner/courses/[courseId]/lessons/[lessonId]/playback/route.ts",
    {
      requireAcademyLearner: async () =>
        principal ? { principal } : { response: new Response(null, { status: 401 }) },
      authorizeD1Lesson: d1.core.authorizeD1Lesson,
      d1LessonPlayback: async (lesson) => {
        tokens++;
        return Response.json({ lessonId: lesson.id });
      },
      academyLearnerError: (error) =>
        Response.json({ error: error.code }, { status: error.status ?? 500 }),
    },
  );
  const call = (lessonId = "lesson", courseId = "course") =>
    route.GET(new Request("https://tngo.tv"), { params: Promise.resolve({ courseId, lessonId }) });
  assert.equal((await call()).status, 401, "signed-out learners are rejected");
  principal = { accountUserId: "stranger" };
  assert.equal((await call()).status, 404, "no enrolment");
  principal = { accountUserId: "revoked-learner" };
  assert.equal((await call()).status, 404, "revoked enrolment");
  principal = { accountUserId: "learner" };
  assert.equal((await call("other")).status, 404, "lesson outside the course");
  assert.equal((await call("draft-lesson")).status, 404, "unpublished lesson");
  assert.equal((await call("lesson", "other-course")).status, 404, "course outside the enrolment");
  assert.equal(tokens, 0, "no token is minted before the enrolment gate passes");
  d1.raw.exec("UPDATE courses SET status='archived'");
  assert.equal((await call()).status, 404, "unpublished course");
  d1.raw.exec("UPDATE courses SET status='published'");
  const ok = await call();
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { lessonId: "lesson" });
  assert.equal(tokens, 1);
});
test("approved lesson video binds only to its original lesson and advances the draft atomically", async () => {
  const f = await fixture();
  try {
    f.raw
      .exec(`INSERT INTO academy_modules(id,organization_id,course_id,slug,title,sort_order,create_idempotency_key,create_request_sha256,created_by,updated_by) VALUES('module','org_tngo','course','module','Fixture module',1,'module-key','${"b".repeat(64)}','owner@example.com','owner@example.com');
      INSERT INTO episodes(id,organization_id,programme_id,slug,title,created_by) VALUES('lesson','org_tngo','course','lesson','Fixture lesson','owner@example.com');
      INSERT INTO academy_lessons(episode_id,organization_id,course_id,module_id,lesson_type,create_idempotency_key,create_request_sha256,created_by,updated_by) VALUES('lesson','org_tngo','course','module','video','lesson-key','${"c".repeat(64)}','owner@example.com','owner@example.com');`);
    const result = await f.service.startAcademyMedia(
      "course",
      "owner@example.com",
      "clerk:user_owner",
      1,
      { ...input, purpose: "lesson", lessonId: "lesson" },
    );
    let row = await f.service.findAcademyMedia("course", result.id);
    await f.service.refreshAcademyMedia(row);
    row = await f.service.findAcademyMedia("course", result.id);
    await f.moderation.runAcademyScreening(row.id);
    await f.service.reviewAcademyMedia(
      row,
      "owner@example.com",
      "approve",
      "Content and rights reviewed",
      row.version,
      (await f.moderation.findScreening(row.id)).revision,
    );
    row = await f.service.findAcademyMedia("course", result.id);
    await assert.rejects(
      () => f.service.attachAcademyMedia(row, "owner@example.com", 1, 9),
      /draft changed/,
    );
    assert.equal(f.raw.prepare("SELECT version FROM academy_courses").get().version, 1);
    await f.service.attachAcademyMedia(row, "owner@example.com", 1, 1);
    assert.deepEqual(
      { ...f.raw.prepare("SELECT video_asset_id,status,version FROM academy_lessons").get() },
      { video_asset_id: row.asset_id, status: "ready", version: 2 },
    );
    assert.equal(f.raw.prepare("SELECT status FROM episodes").get().status, "ready");
    assert.equal(f.raw.prepare("SELECT status FROM academy_courses").get().status, "draft");
  } finally {
    f.raw.close();
  }
});
test("signed playback requires approved matching media and verified provider privacy", async () => {
  const raw = new DatabaseSync(":memory:");
  let minted = 0;
  let signed = true;
  raw.exec(`CREATE TABLE academy_courses(programme_id TEXT,organization_id TEXT,status TEXT,trailer_asset_id TEXT);
    CREATE TABLE academy_media_uploads(id TEXT,version INTEGER,course_id TEXT,organization_id TEXT,status TEXT,reviewed_by TEXT,asset_id TEXT,provider_asset_id TEXT,purpose TEXT,lesson_id TEXT);
    CREATE TABLE academy_media_screenings(upload_id TEXT,asset_id TEXT,provider_asset_id TEXT,media_version INTEGER,decision TEXT);
    INSERT INTO academy_media_screenings VALUES('upload','asset','provider',3,'approve');
    CREATE TABLE media_assets(id TEXT,organization_id TEXT,status TEXT,video_provider TEXT,stream_access_policy TEXT,provider_asset_id TEXT);
    CREATE TABLE academy_lessons(episode_id TEXT,organization_id TEXT,course_id TEXT,lesson_type TEXT,status TEXT,video_asset_id TEXT);
    CREATE TABLE episodes(id TEXT,organization_id TEXT,programme_id TEXT,status TEXT,published_revision_id TEXT);
    CREATE TABLE content_revisions(id TEXT,organization_id TEXT,subject_type TEXT,subject_id TEXT,status TEXT);
    INSERT INTO academy_courses VALUES('course','org_tngo','published','asset');
    INSERT INTO academy_media_uploads VALUES('upload',4,'course','org_tngo','approved','owner','asset','provider','trailer',NULL);
    INSERT INTO media_assets VALUES('asset','org_tngo','ready','cloudflare_stream','signed_required','provider');`);
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              return raw.prepare(sql).get(...args) ?? null;
            },
          };
        },
      };
    },
  };
  const playbackProvider = await load("lib/server/recorded-video-playback.ts", {
    getStreamVideo: async () => ({
      uid: "provider",
      meta: { tngoAssetId: "asset" },
      readyToStream: true,
      requireSignedURLs: signed,
    }),
    createStreamPlaybackToken: async () => {
      minted++;
      return "signed";
    },
    streamSignedHlsUrl: () => "https://stream.example/manifest.m3u8",
  });
  const route = await load("lib/server/academy-playback.ts", {
    getD1: () => db,
    ...playbackProvider,
    apiError: (error, message, status) => Response.json({ error, message }, { status }),
  });
  try {
    assert.equal((await route.academyPlaybackResponse("course", null)).status, 200);
    assert.equal(minted, 1);
    assert.equal((await route.academyPlaybackResponse("course", "other-lesson")).status, 404);
    assert.equal(minted, 1);
    signed = false;
    assert.equal((await route.academyPlaybackResponse("course", null)).status, 503);
    assert.equal(minted, 1);
    signed = true;
    raw.exec("UPDATE academy_media_uploads SET status='rejected'");
    assert.equal((await route.academyPlaybackResponse("course", null)).status, 404);
    assert.equal(minted, 1);
  } finally {
    raw.close();
  }
});
test("missing Stream configuration returns an actionable unavailable response before reservation", async () => {
  const f = await fixture();
  try {
    class InputError extends Error {
      constructor(code, message, status) {
        super(message);
        this.code = code;
        this.status = status;
      }
    }
    const service = await load("lib/server/academy-media.ts", {
      requireOriginalReceipt: async () => ({ original_id: "original_fixture" }),
      getD1: () => f.db,
      ...(await load("lib/domain/media-intake.ts")),
      sha256Hex: async () => "a".repeat(64),
      AcademyStudioInputError: InputError,
      assertStreamProviderConfigured: () => {
        throw new Error("STREAM_PROVIDER_NOT_CONFIGURED");
      },
    });
    await assert.rejects(
      () => service.startAcademyMedia("course", "owner@example.com", "clerk:owner", 1, input),
      (error) => error.status === 503 && error.code === "ACADEMY_STREAM_NOT_CONFIGURED",
    );
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_media_uploads").get().n, 0);
  } finally {
    f.raw.close();
  }
});

test("ambiguous provider reservation failure is actionable and cannot create duplicate provider jobs", async () => {
  const f = await fixture();
  try {
    let calls = 0;
    class InputError extends Error {
      constructor(code, message, status) {
        super(message);
        this.code = code;
        this.status = status;
      }
    }
    const service = await load("lib/server/academy-media.ts", {
      requireOriginalReceipt: async () => ({ original_id: "original_fixture" }),
      getD1: () => f.db,
      ...(await load("lib/domain/media-intake.ts")),
      sha256Hex: async () => "a".repeat(64),
      AcademyStudioInputError: InputError,
      assertStreamProviderConfigured: () => {},
      submitOriginalToStream: async () => {
        calls++;
        throw new Error("provider unavailable");
      },
    });
    await assert.rejects(
      () => service.startAcademyMedia("course", "owner@example.com", "clerk:owner", 1, input),
      (e) => e.status === 503 && e.code === "ACADEMY_STREAM_RESERVATION_UNCONFIRMED",
    );
    const replay = await service.startAcademyMedia(
      "course",
      "owner@example.com",
      "clerk:owner",
      1,
      input,
    );
    const audit = f.raw
      .prepare(
        "SELECT payload_json FROM audit_events WHERE action='academy.upload_connection_failed'",
      )
      .get();
    assert.deepEqual(JSON.parse(audit.payload_json), {
      assetId: f.raw.prepare("SELECT asset_id FROM academy_media_uploads").get().asset_id,
      mediaVersion: 1,
      providerCode: "STREAM_DIRECT_REQUEST_FAILED",
    });
    assert.equal(JSON.stringify(audit).includes("provider unavailable"), false);
    assert.equal(replay.status, "provisioning");
    assert.equal(replay.uploadUrl, undefined);
    assert.equal(calls, 1);
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_media_uploads").get().n, 1);
  } finally {
    f.raw.close();
  }
});

test("reservation inspection reads exact media only, redacts failures, never reserves or approves", async () => {
  const row = {
    id: "upload_test",
    asset_id: "asset_test",
    version: 3,
    status: "provisioning",
    provider_asset_id: null,
  };
  let calls = 0;
  const service = await load("lib/server/academy-media.ts", {
    getD1: () => ({ prepare: () => ({ bind: () => ({ first: async () => null }) }) }),
    findExistingStreamVideo: async (id) => {
      calls++;
      assert.equal(id, row.asset_id);
      return { uid: "provider", requireSignedURLs: true, meta: { tngoAssetId: id } };
    },
  });
  const result = await service.inspectAcademyReservation(row);
  assert.equal(result.state, "found");
  assert.equal(result.mediaVersion, 3);
  assert.equal(result.providerReference, "provider");
  assert.equal(row.status, "provisioning");
  assert.equal(calls, 1);
  const missing = await load("lib/server/academy-media.ts", {
    requireOriginalReceipt: async () => ({ original_id: "original_fixture" }),
    getD1: () => ({ prepare: () => ({ bind: () => ({ first: async () => null }) }) }),
    findExistingStreamVideo: async () => null,
  });
  assert.equal((await missing.inspectAcademyReservation(row)).state, "not_found");
  for (const [message, code] of [
    ["STREAM_LIST_10000", "STREAM_LIST_10000"],
    ["private provider body with token", "STREAM_INSPECTION_FAILED"],
  ]) {
    const unavailable = await load("lib/server/academy-media.ts", {
      requireOriginalReceipt: async () => ({ original_id: "original_fixture" }),
      getD1: () => ({ prepare: () => ({ bind: () => ({ first: async () => null }) }) }),
      findExistingStreamVideo: async () => {
        throw new Error(message);
      },
    });
    const result = await unavailable.inspectAcademyReservation(row);
    assert.equal(result.code, code);
    assert.equal(result.state, "unavailable");
    assert.equal(JSON.stringify(result).includes("private provider body"), false);
  }
  const insecure = await load("lib/server/academy-media.ts", {
    requireOriginalReceipt: async () => ({ original_id: "original_fixture" }),
    getD1: () => ({ prepare: () => ({ bind: () => ({ first: async () => null }) }) }),
    findExistingStreamVideo: async () => ({ uid: "provider", requireSignedURLs: false }),
  });
  assert.equal((await insecure.inspectAcademyReservation(row)).state, "needs_review");
});

test("reservation recovery requires current production playback while retaining identity and privacy checks", async () => {
  const row = {
    id: "upload",
    asset_id: "asset",
    version: 2,
    status: "failed",
    provider_asset_id: null,
  };
  const valid = {
    uid: "a".repeat(32),
    meta: { tngoAssetId: "asset" },
    requireSignedURLs: true,
    allowedOrigins: ["tngo.tv"],
    readyToStream: true,
    status: { state: "ready" },
  };
  for (const [change, recoverable] of [
    [{}, true],
    [{ allowedOrigins: ["tngo-tv.zenas-capetown.chatgpt.site"] }, false],
    [{ allowedOrigins: ["tngo.tv.evil.example"] }, false],
    [{ allowedOrigins: ["other.example"] }, false],
    [{ requireSignedURLs: false }, false],
    [{ meta: { tngoAssetId: "other" } }, false],
  ]) {
    const service = await load("lib/server/academy-media.ts", {
      AcademyStudioInputError: class extends Error {},
      getD1: () => ({
        prepare: () => ({ bind: () => ({ first: async () => null }) }),
        batch: () => assert.fail("rejected recovery mutated database"),
      }),
      findExistingStreamVideo: async () => ({ ...valid, ...change }),
    });
    assert.equal((await service.inspectAcademyReservation(row)).recoverable, recoverable);
    if (!recoverable)
      await assert.rejects(
        () => service.reconcileAcademyReservation(row, 2),
        /ACADEMY_RECOVERY_IDENTITY/,
      );
  }
});

test("original inventory uses HEAD only and separates absence, size mismatch and hash metadata", async () => {
  const rows = [
    { id: "a", storage_key: "a", byte_size: 10, sha256: "saved" },
    { id: "b", storage_key: "b", byte_size: 20, sha256: null },
    { id: "c", storage_key: "c", byte_size: 5 },
    { id: "d", storage_key: "d", byte_size: 5 },
  ];
  const service = await load("lib/server/media-original-inventory.ts", {
    getD1: () => ({
      prepare: () => ({
        bind: (org, after) => {
          assert.equal(org, "org_tngo");
          assert.equal(after, "");
          return { all: async () => ({ results: rows }) };
        },
      }),
    }),
    getMediaBucket: () => ({
      head: async (key) => {
        if (key === "d") throw Error("private failure");
        return key === "b" ? null : { size: 10 };
      },
    }),
  });
  const result = await service.inspectOriginals("org_tngo", "");
  assert.deepEqual(
    result.items.map((x) => x.presence),
    ["present", "absent", "present", "check_failed"],
  );
  assert.equal(result.items[2].sizeMatches, false);
  assert.equal(result.items[1].checksumRecorded, false);
  assert.equal(result.checksumRecomputed, false);
});

test("recovery refuses unfinished provider uploads without database mutation", async () => {
  const service = await load("lib/server/academy-media.ts", {
    requireOriginalReceipt: async () => ({ original_id: "original_fixture" }),
    AcademyStudioInputError: class extends Error {},
    findExistingStreamVideo: async () => ({
      uid: "a".repeat(32),
      meta: { tngoAssetId: "asset" },
      requireSignedURLs: true,
      allowedOrigins: ["tngo.tv", "tngo-tv.zenas-capetown.chatgpt.site"],
      readyToStream: false,
      status: { state: "pendingupload" },
    }),
    getD1: () => ({
      prepare: () => ({ bind: () => ({ first: async () => null }) }),
      batch: () => assert.fail("unfinished upload mutated database"),
    }),
  });
  await assert.rejects(
    () =>
      service.reconcileAcademyReservation(
        { id: "upload", asset_id: "asset", status: "failed", version: 2 },
        2,
      ),
    /ACADEMY_RECOVERY_NOT_PROCESSED/,
  );
});

test("only a matching ready private video is recovered into quarantine with the same reservation", async () => {
  const f = await fixture();
  try {
    const starter = await load("lib/server/academy-media.ts", {
      requireOriginalReceipt: async () => ({ original_id: "original_fixture" }),
      getD1: () => f.db,
      ...(await load("lib/domain/media-intake.ts")),
      sha256Hex: async () => "a".repeat(64),
      AcademyStudioInputError: class extends Error {},
      assertStreamProviderConfigured: () => {},
      submitOriginalToStream: async () => {
        throw Error("lost response");
      },
    });
    await assert.rejects(() =>
      starter.startAcademyMedia("course", "owner@example.com", "clerk:owner", 1, input),
    );
    const upload = await starter.startAcademyMedia(
      "course",
      "owner@example.com",
      "clerk:owner",
      1,
      input,
    );
    f.raw.prepare("UPDATE academy_media_uploads SET status='failed' WHERE id=?").run(upload.id);
    const row = await f.service.findAcademyMedia("course", upload.id);
    const service = await load("lib/server/academy-media.ts", {
      requireOriginalReceipt: async () => ({ original_id: "original_fixture" }),
      getD1: () => f.db,
      AcademyStudioInputError: class extends Error {},
      findExistingStreamVideo: async () => ({
        uid: "a".repeat(32),
        meta: { tngoAssetId: row.asset_id },
        requireSignedURLs: true,
        allowedOrigins: ["tngo.tv"],
        readyToStream: true,
        status: { state: "ready" },
      }),
    });
    await service.reconcileAcademyReservation(row, row.version);
    const current = await f.service.findAcademyMedia("course", upload.id);
    assert.equal(current.status, "quarantined");
    assert.equal(current.reviewed_by, null);
    assert.equal(current.id, upload.id);
    assert.equal(f.calls(), 0);
    assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM academy_media_uploads").get().n, 1);
  } finally {
    f.raw.close();
  }
});

test("original inventory owner denial happens before database or storage access", async () => {
  const route = await load("app/api/studio/media-review/route.ts", {
    requireStudioOwner: async () => ({ response: new Response(null, { status: 401 }) }),
    inspectOriginals: () => assert.fail("owner gate bypassed"),
  });
  assert.equal(
    (await route.GET(new Request("https://tngo.tv/api/studio/media-review?originals=1"))).status,
    401,
  );
});

test("direct Stream accepts the Cloudflare upload host, verifies identity and enforces private origins", async () => {
  const assetId = "asset_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const uid = "b".repeat(32);
  const calls = [];
  const service = await load("lib/server/cloudflare-stream.ts", {
    env: {
      CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
      CLOUDFLARE_STREAM_API_TOKEN: "fixture-provider-token-not-real",
    },
    fetch: async (url, options) => {
      calls.push({ url, options });
      if (url.includes("?direct_user=true"))
        return new Response(null, {
          status: 201,
          headers: {
            "stream-media-id": uid,
            location: "https://upload.cloudflarestream.com/tus/private-fixture?token=fixture",
          },
        });
      if (options?.method === "POST") {
        const body = JSON.parse(options.body);
        assert.equal(body.requireSignedURLs, true);
        assert.deepEqual(body.allowedOrigins, [
          "tngo.tv",
          "tngo-tv.zenas-capetown.chatgpt.site",
          "academy.tngo.tv",
          "brands.tngo.tv",
          "creators.tngo.tv",
        ]);
        return Response.json({
          success: true,
          result: {
            uid,
            requireSignedURLs: true,
            allowedOrigins: [
              "tngo.tv",
              "tngo-tv.zenas-capetown.chatgpt.site",
              "academy.tngo.tv",
              "brands.tngo.tv",
              "creators.tngo.tv",
            ],
          },
        });
      }
      return Response.json({
        success: true,
        result: {
          uid,
          creator: "tngo-org_tngo",
          meta: { tngoAssetId: assetId },
          requireSignedURLs: true,
          allowedOrigins: ['["tngo.tv"]'],
        },
      });
    },
  });
  const result = await service.createDirectStreamUpload({
    assetId,
    filename: "test.webm",
    mimeType: "video/webm",
    byteSize: 1024,
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  });
  assert.equal(new URL(result.uploadUrl).hostname, "upload.cloudflarestream.com");
  assert.equal(result.uid, uid);
  assert.equal(calls.length, 3);
});

test("direct Stream refuses untrusted upload destinations before any follow-up fetch", async () => {
  for (const location of [
    "https://upload.cloudflarestream.com.attacker.example/tus/x",
    "https://upload.cloudflarestream.com:8443/tus/x",
    "http://upload.cloudflarestream.com/tus/x",
    "https://user:password@upload.cloudflarestream.com/tus/x",
  ]) {
    let calls = 0;
    const service = await load("lib/server/cloudflare-stream.ts", {
      env: {
        CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
        CLOUDFLARE_STREAM_API_TOKEN: "fixture-provider-token-not-real",
      },
      fetch: async () => {
        calls++;
        return new Response(null, {
          status: 201,
          headers: { "stream-media-id": "b".repeat(32), location },
        });
      },
    });
    await assert.rejects(
      () =>
        service.createDirectStreamUpload({
          assetId: "asset_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          filename: "test.webm",
          mimeType: "video/webm",
          byteSize: 1,
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        }),
      /STREAM_DIRECT_INVALID_LOCATION/,
    );
    assert.equal(calls, 1);
  }
});

test("Stream requires signed playback on all TNGO origins and repairs legacy policy on explicit secure", async () => {
  const uid = "c".repeat(32),
    origins = [
      "tngo.tv",
      "tngo-tv.zenas-capetown.chatgpt.site",
      "academy.tngo.tv",
      "brands.tngo.tv",
      "creators.tngo.tv",
    ];
  let edits = 0;
  const service = await load("lib/server/cloudflare-stream.ts", {
    env: {
      CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
      CLOUDFLARE_STREAM_API_TOKEN: "fixture-provider-token-not-real",
    },
    fetch: async (url, options) => {
      edits++;
      assert.equal(options.method, "POST");
      const body = JSON.parse(options.body);
      assert.deepEqual(body.allowedOrigins, origins);
      assert.equal(body.requireSignedURLs, true);
      return Response.json({
        success: true,
        result: { uid, requireSignedURLs: true, allowedOrigins: origins },
      });
    },
  });
  for (const allowedOrigins of [
    ["tngo.tv"],
    ["tngo.tv.evil.example", "tngo-tv.zenas-capetown.chatgpt.site"],
    ["*.chatgpt.site"],
    [],
  ])
    assert.equal(
      service.streamVideoPlaybackPolicyValid({ uid, requireSignedURLs: true, allowedOrigins }),
      false,
    );
  assert.equal(
    service.streamVideoPlaybackPolicyValid({
      uid,
      requireSignedURLs: false,
      allowedOrigins: origins,
    }),
    false,
  );
  const current = await service.secureStreamVideo({
    uid,
    requireSignedURLs: true,
    allowedOrigins: ["tngo.tv"],
  });
  assert.equal(edits, 1);
  assert.equal(service.streamVideoPlaybackPolicyValid(current), true);
  await service.secureStreamVideo(current);
  assert.equal(edits, 1);
});

test("explicit ready direct-upload reconcile obtains missing trusted metadata instead of returning early", async () => {
  let reads = 0,
    persisted = 0;
  const uid = "d".repeat(32),
    assetId = "asset_fixture";
  const record = {
    uploadId: "upload",
    assetId,
    mediaId: "media",
    jobId: "job",
    providerAssetId: uid,
    directStatus: "ready",
    jobStatus: "ready",
    playbackStatus: "stream_ready",
    trustedMetadataReady: 0,
  };
  const route = await load(
    "app/api/brand-studio/channels/[slug]/stream-uploads/[uploadId]/reconcile/route.ts",
    {
      requireBrandMediaUpload: async () => ({
        channel: { slug: "brand", id: "channel" },
        principal: { actor: "fixture" },
      }),
      getD1: () => ({ prepare: () => ({ bind: () => ({ first: async () => record }) }) }),
      validStreamUid: () => true,
      getStreamVideo: async () => {
        reads++;
        return { uid, creator: "tngo-org_tngo", meta: { tngoAssetId: assetId, tngoAttempt: 1 } };
      },
      secureStreamVideo: async (video) => video,
      streamVideoPlaybackPolicyValid: () => true,
      persistStreamVideoState: async () => {
        persisted++;
        return { ready: true, failed: false, jobStatus: "ready" };
      },
      requestId: () => "fixture",
      brandStudioError: (error) => {
        throw error;
      },
    },
  );
  const request = new Request("https://tngo.tv/reconcile", { method: "POST" }),
    context = { params: Promise.resolve({ slug: "brand", uploadId: "upload" }) };
  assert.equal((await route.POST(request, context)).status, 200);
  assert.equal(reads, 1);
  assert.equal(persisted, 1);
  record.trustedMetadataReady = 1;
  const response = await route.POST(request, context);
  assert.equal((await response.json()).replayed, true);
  assert.equal(reads, 1);
});
