import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import test from "node:test";
import ts from "typescript";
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
  let override = null;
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
        uid: calls.toString(16).padStart(32, "0"),
        meta: { tngoAssetId: assetId },
        requireSignedURLs: true,
        readyToStream: true,
        status: { state: "ready" },
      };
      return {
        uid: calls.toString(16).padStart(32, "0"),
        uploadUrl: "https://upload.videodelivery.net/fixture",
      };
    },
    getStreamVideo: async () => (override ? await override(providerVideo) : providerVideo),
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
    overrideProvider: (value) => {
      override = value;
    },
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
async function quarantined(f, key = input.idempotencyKey) {
  const upload = await f.service.startAcademyMedia(
    "course",
    "owner@example.com",
    "clerk:owner",
    1,
    { ...input, idempotencyKey: key },
  );
  let row = await f.service.findAcademyMedia("course", upload.id);
  await f.service.refreshAcademyMedia(row);
  return f.service.findAcademyMedia("course", upload.id);
}
async function decide(f, row, decision = "approve", actor = "owner@example.com") {
  return f.service.reviewAcademyMedia(
    row,
    actor,
    decision,
    "Watched entire video and checked rights",
    row.version,
    (await f.moderation.findScreening(row.id)).revision,
  );
}
test("replacement receives independent quarantine and cannot inherit the rejected file decision", async () => {
  const f = await fixture();
  try {
    const original = await quarantined(f);
    await f.moderation.runAcademyScreening(original.id);
    await decide(f, original, "reject");
    const replacement = await quarantined(f, "replacement_request_1234");
    assert.notEqual(replacement.asset_id, original.asset_id);
    const fresh = await f.moderation.findScreening(replacement.id);
    assert.equal(fresh.status, "pending");
    assert.equal(fresh.decision, null);
    assert.equal(fresh.attempts, 0);
    await assert.rejects(() => decide(f, replacement), /completed technical checks/);
    await assert.rejects(
      () => f.service.attachAcademyMedia(replacement, "owner@example.com", 1, 0),
      /Only an approved/,
    );
    const findings = await f.moderation.runAcademyScreening(replacement.id);
    assert.equal(findings.automaticContentScreening, "not_connected");
    assert.equal(findings.mediaVersion, replacement.version);
    await decide(f, replacement);
    const reviewed = await f.service.findAcademyMedia("course", replacement.id);
    await f.service.attachAcademyMedia(reviewed, "owner@example.com", 1, 0);
    assert.equal((await f.moderation.findScreening(original.id)).decision, "reject");
    assert.equal(
      f.raw.prepare("SELECT trailer_asset_id AS id FROM academy_courses").get().id,
      replacement.asset_id,
    );
    assert.throws(
      () =>
        f.raw
          .prepare("UPDATE academy_media_screenings SET asset_id=? WHERE upload_id=?")
          .run(replacement.asset_id, original.id),
      /immutable/,
    );
  } finally {
    f.raw.close();
  }
});
test("provider failure retries are delayed, capped and leave no automatic approval", async () => {
  const f = await fixture();
  try {
    const row = await quarantined(f);
    f.overrideProvider(async () => {
      throw new Error("secret provider error must not persist");
    });
    assert.equal((await f.moderation.runAcademyScreening(row.id)).status, "retry_wait");
    await assert.rejects(() => f.moderation.runAcademyScreening(row.id), /next retry/);
    for (let attempt = 2; attempt <= 3; attempt++) {
      f.raw.exec("UPDATE academy_media_screenings SET next_attempt_at='2000-01-01'");
      const result = await f.moderation.runAcademyScreening(row.id);
      assert.equal(result.attempts, attempt);
      assert.equal(result.status, attempt === 3 ? "failed" : "retry_wait");
    }
    await assert.rejects(() => f.moderation.runAcademyScreening(row.id), /next retry/);
    const failed = await f.moderation.findScreening(row.id);
    assert.equal(failed.last_error, "STREAM_CHECK_UNAVAILABLE");
    assert.equal(JSON.parse(failed.findings_json).length, 3);
    await assert.rejects(() => decide(f, row), /completed technical checks/);
    assert.equal((await f.service.findAcademyMedia("course", row.id)).status, "quarantined");
  } finally {
    f.raw.close();
  }
});
test("recovery resumes due transient jobs and expires a lost final lease", async () => {
  const f = await fixture();
  try {
    const row = await quarantined(f);
    f.overrideProvider(async () => {
      throw new Error("unavailable");
    });
    await f.moderation.runAcademyScreening(row.id);
    f.overrideProvider(null);
    f.raw.exec("UPDATE academy_media_screenings SET next_attempt_at='2000-01-01'");
    assert.equal((await f.moderation.recoverAcademyScreenings()).manualRequired, 1);
    const other = await quarantined(f, "lost_lease_request_1234");
    f.raw
      .prepare(
        "UPDATE academy_media_screenings SET status='running',attempts=3,lease_until='2000-01-01' WHERE upload_id=?",
      )
      .run(other.id);
    await f.moderation.recoverAcademyScreenings();
    assert.equal((await f.moderation.findScreening(other.id)).status, "failed");
  } finally {
    f.raw.close();
  }
});
test("privacy mismatch blocks approval; rejection and late results preserve exact owner decision", async () => {
  const f = await fixture();
  try {
    const row = await quarantined(f);
    f.changeVideo({ requireSignedURLs: false });
    assert.equal((await f.moderation.runAcademyScreening(row.id)).status, "blocked");
    await assert.rejects(() => decide(f, row), /completed technical checks/);
    await decide(f, row, "reject");
    f.changeVideo({ requireSignedURLs: true });
    const next = await quarantined(f, "late_provider_request_1234");
    let resolve;
    let started;
    const ready = new Promise((r) => {
      started = r;
    });
    f.overrideProvider(
      (video) =>
        new Promise((r) => {
          resolve = () => r(video);
          started();
        }),
    );
    const running = f.moderation.runAcademyScreening(next.id);
    await ready;
    await decide(f, next, "reject");
    resolve();
    await running;
    assert.equal((await f.moderation.findScreening(next.id)).decision, "reject");
    assert.equal((await f.service.findAcademyMedia("course", next.id)).status, "rejected");
  } finally {
    f.raw.close();
  }
});
test("atomic action limits reject concurrent excess and recover after the window", async () => {
  const f = await fixture();
  try {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => f.limits.consumeAcademyLimit("actor:fixture", 2, 60)),
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 2);
    for (const r of results.filter((r) => r.status === "rejected"))
      assert.equal(r.reason.status, 429);
    f.raw.exec("UPDATE academy_upload_limits SET reset_at=0");
    await f.limits.consumeAcademyLimit("actor:fixture", 2, 60);
    assert.equal(f.raw.prepare("SELECT hits FROM academy_upload_limits").get().hits, 1);
  } finally {
    f.raw.close();
  }
});
test("reservation cap stops provider calls and rolls back excess assets; existing request resumes", async () => {
  const f = await fixture();
  try {
    for (let i = 0; i < 5; i++)
      await f.service.startAcademyMedia("course", "owner@example.com", "clerk:owner", 1, {
        ...input,
        idempotencyKey: `reservation_request_${i}`,
      });
    await assert.rejects(
      () =>
        f.service.startAcademyMedia("course", "owner@example.com", "clerk:owner", 1, {
          ...input,
          idempotencyKey: "reservation_request_6",
        }),
      (error) => error.status === 429,
    );
    assert.equal(f.calls(), 5);
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM media_assets").get().n, 5);
    await f.service.startAcademyMedia("course", "owner@example.com", "clerk:owner", 1, {
      ...input,
      idempotencyKey: "reservation_request_0",
    });
    assert.equal(f.calls(), 5);
  } finally {
    f.raw.close();
  }
});
test("daily account and repeated-destination caps also apply after processing finishes", async () => {
  const f = await fixture();
  try {
    for (let i = 0; i < 21; i++) {
      const course = `daily_course_${Math.floor(i / 5)}`;
      if (i % 5 === 0)
        f.raw
          .exec(`INSERT INTO programmes(id,organization_id,channel_id,slug,title,classification,rights_confirmed,created_by) VALUES('${course}','org_tngo','academy','${course}','Fixture course','education',1,'owner@example.com');
     INSERT INTO academy_courses(programme_id,organization_id,academy_channel_id,create_idempotency_key,create_request_sha256,created_by,updated_by) VALUES('${course}','org_tngo','academy','${course}','${"a".repeat(64)}','owner@example.com','owner@example.com');`);
      const start = () =>
        f.service.startAcademyMedia(course, "owner@example.com", "clerk:owner", 1, {
          ...input,
          idempotencyKey: `daily_reservation_${i}`,
        });
      if (i === 20) {
        await assert.rejects(start, (error) => error.status === 429);
        break;
      }
      const upload = await start();
      f.raw.prepare("UPDATE academy_media_uploads SET status='failed' WHERE id=?").run(upload.id);
    }
    assert.equal(f.calls(), 20);
    await assert.rejects(
      () =>
        f.service.startAcademyMedia("daily_course_0", "owner@example.com", "clerk:another", 1, {
          ...input,
          idempotencyKey: "repeated_destination_1234",
        }),
      (error) => error.status === 429,
    );
    assert.equal(f.calls(), 20);
  } finally {
    f.raw.close();
  }
});
