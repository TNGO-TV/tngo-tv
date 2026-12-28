import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";
import { loadDirector } from "./helpers/director-loader.mjs";

const LOW_ENTROPY_SECRET_A = "a".repeat(48);
const LOW_ENTROPY_SECRET_B = "b".repeat(48);
const VALID_VTT_A = "WEBVTT\n\n00:00.000 --> 00:02.000\nAlpha certified cue";
const VALID_VTT_B = "WEBVTT\n\n00:00.000 --> 00:02.500\nBeta updated cue";

function seedEpisode(raw, id, { updatedAt, createdAt, rightsConfirmed = 1, status = "published" }) {
  const programmeId = `prog_${id}`;
  const revId = `rev_${id}`;
  const assetId = `asset_${id}`;
  raw
    .prepare(
      `INSERT OR IGNORE INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status)
       VALUES('chan_cat','org_tngo','cat-chan','Catalog Channel','manufacturer','verified','active')`,
    )
    .run();
  raw
    .prepare(
      `INSERT INTO programmes(id,organization_id,channel_id,slug,title,synopsis,classification,disclosure,status,rights_confirmed,created_by,created_at,updated_at)
       VALUES(?,'org_tngo','chan_cat',?,?,'Synopsis','All','Disclosure',?,?,'trigger:owner',?,?)`,
    )
    .run(
      programmeId,
      `slug_${id}`,
      `Programme ${id}`,
      status,
      rightsConfirmed,
      createdAt,
      updatedAt,
    );
  raw
    .prepare(
      `INSERT INTO episodes(id,organization_id,programme_id,slug,title,status,published_revision_id,created_by,created_at,updated_at)
       VALUES(?,'org_tngo',?,?,?,?,?,'trigger:owner',?,?)`,
    )
    .run(id, programmeId, `ep_${id}`, `Episode ${id}`, status, revId, createdAt, updatedAt);
  raw
    .prepare(
      `INSERT INTO content_revisions(id,organization_id,subject_type,subject_id,revision_number,snapshot_json,snapshot_sha256,status,created_by,created_at)
       VALUES(?,'org_tngo','episode',?,1,'{}',?,'approved','trigger:owner',?)`,
    )
    .run(revId, id, "0".repeat(64), createdAt);
  raw
    .prepare(
      `INSERT INTO media_assets(id,organization_id,kind,video_provider,provider_asset_id,status,duration_ms,filename,mime_type,created_by)
       VALUES(?,'org_tngo','video_master','mux',?,'ready',600000,'ep.mp4','video/mp4','trigger:owner')`,
    )
    .run(assetId, `Mux${id.replace(/[^A-Za-z0-9]/g, "")}`);
  raw
    .prepare(
      `INSERT INTO media_bindings(id,organization_id,episode_id,asset_id,role,language,ordinal)
       VALUES(?,'org_tngo',?,?,'primary_video','en',0)`,
    )
    .run(`bind_${id}`, id, assetId);
}

// ---------------------------------------------------------------------------
// 02/W09 — Cross-device playback progress repair on identical replay + OpenAPI
// ---------------------------------------------------------------------------
test("02/W09: identical replay repairs missing or older projection while preserving newer progress and conflicts", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const now = new Date().toISOString();
  seedEpisode(f.raw, "ep_w09", { updatedAt: now, createdAt: now });

  let currentAccount = "trigger:viewer_a";
  const cryptoMod = await load("lib/server/crypto.ts");
  const route = await load("app/api/v1/progress/route.ts", {
    ...f.deps,
    ...cryptoMod,
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    requireViewer: async () => ({
      principal: { accountUserId: currentAccount, email: "" },
    }),
  });

  const t1 = new Date(Date.now() - 20_000).toISOString();
  const t2 = new Date(Date.now() - 10_000).toISOString();
  const body1 = {
    eventId: "ev_w09_1",
    episodeId: "ep_w09",
    positionSeconds: 45,
    durationSeconds: 600,
    completed: false,
    occurredAt: t1,
  };
  const put = (payload) =>
    route.PUT(
      new Request("https://tngo.local/api/v1/progress", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );

  // Simulate losing the response after a committed write, on both the old and
  // batched paths. The accepted identity must never become available for reuse.
  const rawPrepare = f.db.prepare.bind(f.db);
  const rawBatch = f.db.batch.bind(f.db);
  const lost = {
    ...body1,
    eventId: "lost_w09",
    positionSeconds: 10,
    occurredAt: new Date(Date.now() - 30000).toISOString(),
  };
  try {
    f.db.prepare = (sql) => {
      const statement = rawPrepare(sql);
      if (!/INSERT INTO playback_progress\s/.test(sql)) return statement;
      return {
        bind(...args) {
          const bound = statement.bind(...args);
          const run = bound.run.bind(bound);
          bound.run = async () => {
            await run();
            throw Error("projection reply lost");
          };
          return bound;
        },
      };
    };
    f.db.batch = async (statements) => {
      const restored = statements.map((stmt) => rawPrepare(stmt.sql).bind(...stmt.args));
      await rawBatch(restored);
      throw Error("projection reply lost");
    };
    await assert.rejects(put(lost), /projection reply lost/);
  } finally {
    f.db.prepare = rawPrepare;
    f.db.batch = rawBatch;
  }
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM playback_progress_events WHERE id=?").get(lost.eventId).n,
    1,
  );
  assert.equal((await put({ ...lost, positionSeconds: 11 })).status, 409);
  assert.equal((await put(lost)).status, 204);
  // First commit succeeds and creates both event receipt and projection.
  assert.equal((await put(body1)).status, 204);
  assert.equal(
    f.raw
      .prepare("SELECT position_ms FROM playback_progress WHERE account_user_id=? AND episode_id=?")
      .get(currentAccount, "ep_w09")?.position_ms,
    45_000,
  );

  // Simulate partial write where event receipt persisted but projection row was lost.
  f.raw
    .prepare("DELETE FROM playback_progress WHERE account_user_id=? AND episode_id=?")
    .run(currentAccount, "ep_w09");
  assert.equal((await put(body1)).status, 204);
  assert.equal(
    f.raw
      .prepare("SELECT position_ms FROM playback_progress WHERE account_user_id=? AND episode_id=?")
      .get(currentAccount, "ep_w09")?.position_ms,
    45_000,
    "identical replay must repair a missing projection",
  );

  // Advance projection to newer event t2, then replay older event t1: newer position must survive.
  const body2 = { ...body1, eventId: "ev_w09_2", positionSeconds: 120, occurredAt: t2 };
  assert.equal((await put(body2)).status, 204);
  assert.equal((await put(body1)).status, 204);
  assert.equal(
    f.raw
      .prepare("SELECT position_ms FROM playback_progress WHERE account_user_id=? AND episode_id=?")
      .get(currentAccount, "ep_w09")?.position_ms,
    120_000,
    "replaying an older event must not regress a newer projection",
  );

  // Equal timestamp tie-break: higher position at exact same timestamp t2 advances cleanly.
  const body2Higher = { ...body2, eventId: "ev_w09_2b", positionSeconds: 180 };
  assert.equal((await put(body2Higher)).status, 204);
  assert.equal(
    f.raw
      .prepare("SELECT position_ms FROM playback_progress WHERE account_user_id=? AND episode_id=?")
      .get(currentAccount, "ep_w09")?.position_ms,
    180_000,
  );

  // Reusing same eventId with different data or another account returns 409 conflict.
  assert.equal((await put({ ...body1, positionSeconds: 99 })).status, 409);
  currentAccount = "trigger:viewer_b";
  assert.equal((await put(body1)).status, 409);

  // OpenAPI documents /v1/progress status variants.
  const openapi = await readFile("contracts/tngo-platform.openapi.yaml", "utf8");
  const progressSection = openapi.slice(
    openapi.indexOf("/v1/progress:"),
    openapi.indexOf("components:"),
  );
  for (const status of ['"204":', '"400":', '"401":', '"404":', '"409":']) {
    assert.ok(progressSection.includes(status), `OpenAPI /v1/progress documents ${status}`);
  }
});

// ---------------------------------------------------------------------------
// 02/W34 — Watch progress heartbeat validation before effects + single jitter
// ---------------------------------------------------------------------------
test("02/W34: rejected heartbeats leave resume untouched, jitter is granted once, and duplicates/late beats match 30s control", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());

  let now = Date.parse("2026-12-20T12:00:00.000Z");
  t.mock.method(Date, "now", () => now);

  const domain = await load("lib/domain/social.ts");
  const d1Changes = await load("lib/server/d1-changes.ts");
  const films = new Map([
    ["film_a", { id: "film_a", title: "Film A", shortForm: false, durationMs: 300_000 }],
    ["film_b", { id: "film_b", title: "Film B", shortForm: false, durationMs: 300_000 }],
  ]);
  const service = await load("lib/server/watch-progress.ts", {
    ...domain,
    ...d1Changes,
    getD1: () => f.db,
    getPublicWatchFilm: async (id) => films.get(id) ?? null,
  });

  // Establish initial resume at 10,000 ms (legacy position-only save).
  assert.deepEqual(
    await service.saveWatchProgress("viewer_1", "film_a", {
      positionMs: 10_000,
      durationMs: 300_000,
      occurredAt: new Date(now).toISOString(),
    }),
    { ok: true },
  );

  // Incomplete heartbeat pair (session without watchedMs, watchedMs without session) must NOT move resume.
  now += 5_000;
  await assert.rejects(
    service.saveWatchProgress("viewer_1", "film_a", {
      positionMs: 55_000,
      durationMs: 300_000,
      occurredAt: new Date(now).toISOString(),
      session: "session_bbbbbbbbbbbbbbbb",
    }),
    (e) => e.code === "INVALID_PROGRESS",
  );
  await assert.rejects(
    service.saveWatchProgress("viewer_1", "film_a", {
      positionMs: 65_000,
      durationMs: 300_000,
      occurredAt: new Date(now).toISOString(),
      watchedMs: 5_000,
    }),
    (e) => e.code === "INVALID_PROGRESS",
  );
  assert.equal(
    (await service.readWatchProgress("viewer_1", "film_a")).positionMs,
    10_000,
    "rejected incomplete heartbeat must not move resume point",
  );

  // Open session on film_a, then try reusing that session on film_b: film_b resume must NOT be created.
  const sess = "session_cccccccccccccccc";
  now += 1_000;
  assert.deepEqual(
    await service.saveWatchProgress("viewer_1", "film_a", {
      positionMs: 12_000,
      durationMs: 300_000,
      occurredAt: new Date(now).toISOString(),
      eventId: "beat_open",
      session: sess,
      watchedMs: 0,
    }),
    { ok: true, creditedMs: 0 },
  );
  now += 5_000;
  await assert.rejects(
    service.saveWatchProgress("viewer_1", "film_b", {
      positionMs: 25_000,
      durationMs: 300_000,
      occurredAt: new Date(now).toISOString(),
      eventId: "beat_wrong_film",
      session: sess,
      watchedMs: 5_000,
    }),
    (e) => e.code === "INVALID_PROGRESS",
  );
  assert.equal((await service.readWatchProgress("viewer_1", "film_b")).positionMs, 0);

  // 30,000 ms control with duplicates and late events on a fresh session.
  const controlSession = "session_dddddddddddddddd";
  const t0 = now;
  await service.saveWatchProgress("viewer_1", "film_a", {
    positionMs: 15_000,
    durationMs: 300_000,
    occurredAt: new Date(t0).toISOString(),
    eventId: "ctrl_0",
    session: controlSession,
    watchedMs: 0,
  });

  // Beat 1 at +15s
  now = t0 + 15_000;
  const b1 = await service.saveWatchProgress("viewer_1", "film_a", {
    positionMs: 30_000,
    durationMs: 300_000,
    occurredAt: new Date(t0 + 15_000).toISOString(),
    eventId: "ctrl_1",
    session: controlSession,
    watchedMs: 15_000,
  });
  assert.equal(b1.creditedMs, 15_000);

  // Duplicate of Beat 1 arriving 2s later (retry): must credit 0!
  now = t0 + 17_000;
  const dup1 = await service.saveWatchProgress("viewer_1", "film_a", {
    positionMs: 30_000,
    durationMs: 300_000,
    occurredAt: new Date(t0 + 15_000).toISOString(),
    eventId: "ctrl_1",
    session: controlSession,
    watchedMs: 15_000,
  });
  assert.equal(dup1.creditedMs, 0, "duplicate heartbeat event must credit 0");

  // Beat 2 at +30s
  now = t0 + 30_000;
  const b2 = await service.saveWatchProgress("viewer_1", "film_a", {
    positionMs: 45_000,
    durationMs: 300_000,
    occurredAt: new Date(t0 + 30_000).toISOString(),
    eventId: "ctrl_2",
    session: controlSession,
    watchedMs: 15_000,
  });
  assert.equal(b2.creditedMs, 15_000);

  // Late out-of-order beat with occurredAt +20s arriving at +31s: must credit 0!
  now = t0 + 31_000;
  const late = await service.saveWatchProgress("viewer_1", "film_a", {
    positionMs: 35_000,
    durationMs: 300_000,
    occurredAt: new Date(t0 + 20_000).toISOString(),
    eventId: "ctrl_late",
    session: controlSession,
    watchedMs: 5_000,
  });
  assert.equal(late.creditedMs, 0, "late out-of-order beat must credit 0");

  const ctrlRow = f.raw
    .prepare("SELECT credited_ms FROM watch_time_sessions WHERE viewer_hash=? AND session_id=?")
    .get("viewer_1", controlSession);
  assert.equal(ctrlRow.credited_ms, 30_000, "control total matches exact 30,000 ms");

  // Single jitter allowance: 15 rapid beats over 30s each claiming 5,000ms cannot exceed 30,000 + 2,000 = 32,000ms.
  const jitterSession = "session_eeeeeeeeeeeeeeee";
  const j0 = now + 5_000;
  now = j0;
  await service.saveWatchProgress("viewer_1", "film_a", {
    positionMs: 50_000,
    durationMs: 300_000,
    occurredAt: new Date(j0).toISOString(),
    eventId: "jit_0",
    session: jitterSession,
    watchedMs: 0,
  });
  for (let i = 1; i <= 15; i += 1) {
    now = j0 + i * 2_000;
    await service.saveWatchProgress("viewer_1", "film_a", {
      positionMs: 50_000 + i * 2_000,
      durationMs: 300_000,
      occurredAt: new Date(now).toISOString(),
      eventId: `jit_${i}`,
      session: jitterSession,
      watchedMs: 5_000,
    });
  }
  const jitterRow = f.raw
    .prepare("SELECT credited_ms FROM watch_time_sessions WHERE viewer_hash=? AND session_id=?")
    .get("viewer_1", jitterSession);
  assert.ok(
    jitterRow.credited_ms <= 32_000,
    `jitter allowance must be granted at most once (got ${jitterRow.credited_ms}ms over 30,000ms)`,
  );
});

// ---------------------------------------------------------------------------
// 02/W10 — Academy learner library constant statement budget & pagination
// ---------------------------------------------------------------------------
test("02/W10: d1LearnerLibrary runs constant O(1) statements per page at 0, 1, 25 and 100 enrolments", async (t) => {
  const f = await d1Fixture(t);
  let statementCount = 0;
  const countingDb = {
    prepare(sql) {
      statementCount += 1;
      return f.db.prepare(sql);
    },
  };
  const core = await loadD1Module("lib/server/academy-d1.ts", {
    getD1: () => countingDb,
    AcademyLearnerInputError: class extends Error {
      constructor(code, message, status = 400) {
        super(message);
        this.code = code;
        this.status = status;
      }
    },
  });

  // 0 enrolments
  statementCount = 0;
  const empty = await core.d1LearnerLibrary("trigger:learner_a");
  assert.equal(empty.length, 0);
  assert.ok(statementCount <= 2, `0 enrolments used ${statementCount} statements`);

  // Seed 100 published courses + 1 draft + 1 revoked + 1 other-account enrolment
  for (let i = 1; i <= 100; i += 1) {
    const cid = `course_${String(i).padStart(3, "0")}`;
    const eid = `enrol_${String(i).padStart(3, "0")}`;
    const enrolledAt = `2026-12-01T00:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z`;
    f.raw
      .prepare(
        `INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status,price_minor)
         VALUES(?,'org_tngo','firearms-101','instructor',?,?,'published',0)`,
      )
      .run(cid, cid, `Course ${i}`);
    f.raw
      .prepare(
        `INSERT INTO lessons(id,course_id,title,kind,sequence,duration_seconds,status)
         VALUES(?,?,'Lesson 1','video',1,300,'published'),
               (?,?,'Lesson 2','document',2,120,'published')`,
      )
      .run(`${cid}_l1`, cid, `${cid}_l2`, cid);
    f.raw
      .prepare(
        `INSERT INTO enrolments(id,course_id,account_user_id,source,status,enrolled_at,completed_at)
         VALUES(?,?,'trigger:learner_a','free',?,?,?)`,
      )
      .run(eid, cid, i === 100 ? "completed" : "active", enrolledAt, i === 100 ? enrolledAt : null);
    if (i === 100) {
      f.raw
        .prepare(
          `INSERT INTO lesson_progress(enrolment_id,course_id,lesson_id,percent,version,completed_at)
           VALUES(?,?,?,100,1,?),(?,?,?,50,1,NULL)`,
        )
        .run(eid, cid, `${cid}_l1`, enrolledAt, eid, cid, `${cid}_l2`);
    }
  }
  // Draft course enrolled -> must not appear
  f.raw
    .prepare(
      `INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status)
       VALUES('course_draft','org_tngo','firearms-101','instructor','course_draft','Draft','draft')`,
    )
    .run();
  f.raw
    .prepare(
      `INSERT INTO enrolments(id,course_id,account_user_id,source,status,enrolled_at)
       VALUES('enrol_draft','course_draft','trigger:learner_a','free','active','2026-12-02T00:00:00.000Z')`,
    )
    .run();
  // Unrelated account enrolment -> must not appear
  f.raw
    .prepare(
      `INSERT INTO enrolments(id,course_id,account_user_id,source,status,enrolled_at)
       VALUES('enrol_other','course_001','trigger:learner_b','free','active','2026-12-02T00:00:00.000Z')`,
    )
    .run();

  // Page through all 100 enrolments in pages of 25: each page must use <= 2 DB statements!
  const seen = new Set();
  let cursor = null;
  let pages = 0;
  let firstCourse = null;
  do {
    statementCount = 0;
    const page = await core.d1LearnerLibrary("trigger:learner_a", { cursor, limit: 25 });
    assert.ok(
      statementCount <= 2,
      `page ${pages + 1} with 100 enrolments used ${statementCount} statements (must be <= 2)`,
    );
    if (!firstCourse) firstCourse = page[0];
    for (const item of page) {
      assert.ok(!seen.has(item.id), `duplicate course ${item.id}`);
      seen.add(item.id);
    }
    cursor = page.nextCursor;
    if (cursor && pages === 0) {
      const decoded = Buffer.from(cursor, "base64url").toString();
      assert.ok(!decoded.includes("trigger:learner_a"), "library URL must omit the subject");
      const legacy = JSON.parse(decoded);
      legacy[1] = "academy-library:trigger:learner_a";
      const old = Buffer.from(JSON.stringify(legacy)).toString("base64url");
      for (const candidate of [cursor, old]) {
        await assert.rejects(
          core.d1LearnerLibrary("trigger:learner_b", { cursor: candidate }),
          { code: "INVALID_CURSOR" },
        );
      }
      const continued = await core.d1LearnerLibrary("trigger:learner_a", { cursor: old, limit: 25 });
      assert.equal(continued[0].id, "course_075");
      assert.ok(!Buffer.from(continued.nextCursor, "base64url").toString().includes("trigger:"));
    }
    pages += 1;
  } while (cursor);

  assert.equal(seen.size, 100, "all 100 published active/completed enrolments paginated");
  assert.equal(pages, 4);
  assert.equal(firstCourse.id, "course_100");
  assert.equal(firstCourse.enrollmentStatus, "completed");
  assert.equal(firstCourse.progressPercent, 75);
  assert.equal(firstCourse.lessonCount, 2);
});

// ---------------------------------------------------------------------------
// 02/W11 — Personalised catalogue home bounded cursor pagination & rights recheck
// ---------------------------------------------------------------------------
test("02/W11: /api/v1/catalog/home pages deterministically across tied timestamps, caps resume window, and enforces viewer & rights on every page", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());

  const tiedTime = "2026-12-10T10:00:00.000Z";
  for (let i = 1; i <= 35; i += 1) {
    const id = `ep_cat_${String(i).padStart(3, "0")}`;
    seedEpisode(f.raw, id, { updatedAt: tiedTime, createdAt: tiedTime });
    if (i <= 20) {
      f.raw
        .prepare(
          `INSERT INTO playback_progress(id,user_email,account_user_id,episode_id,position_ms,duration_ms,completed,last_event_id,occurred_at,updated_at)
           VALUES(?,'','trigger:viewer_a',?,30000,600000,0,?,?,?)`,
        )
        .run(
          `pp_${i}`,
          id,
          `ev_cat_${i}`,
          `2026-12-10T10:${String(i).padStart(2, "0")}:00.000Z`,
          tiedTime,
        );
    }
  }

  let currentAccount = "trigger:viewer_a";
  const route = await loadD1Module("app/api/v1/catalog/home/route.ts", {
    ...f.deps,
    requireViewer: async () => ({
      principal: { accountUserId: currentAccount, email: "" },
    }),
  });

  // First page with limit=10
  const res1 = await route.GET(new Request("https://tngo.local/api/v1/catalog/home?limit=10"));
  assert.equal(res1.status, 200);
  assert.equal(res1.headers.get("cache-control"), "private, no-store");
  const page1 = await res1.json();
  assert.ok(typeof page1.generatedAt === "string");
  const cw = page1.rails.find((r) => r.id === "continue-watching");
  const originals1 = page1.rails.find((r) => r.id === "tngo-originals");
  assert.ok(cw && cw.items.length <= 12, "continue-watching window is capped at <= 12 items");
  assert.equal(originals1.items.length, 10, "catalogue page respects limit");
  assert.ok(typeof page1.nextCursor === "string" && page1.nextCursor.length > 0);

  const decoded = Buffer.from(page1.nextCursor, "base64url").toString();
  assert.ok(!decoded.includes(currentAccount), "catalogue URL must omit the subject");
  const legacy = JSON.parse(decoded);
  legacy[1] = "catalog-home:trigger:viewer_a";
  const old = Buffer.from(JSON.stringify(legacy)).toString("base64url");
  const oldRequest = () =>
    new Request(`https://tngo.local/api/v1/catalog/home?limit=10&cursor=${old}`);
  const continued = await route.GET(oldRequest());
  assert.equal(continued.status, 200);
  const next = (await continued.json()).nextCursor;
  assert.ok(!Buffer.from(next, "base64url").toString().includes("trigger:"));

  // Account switch with Account A's cursor MUST be rejected (400).
  currentAccount = "trigger:viewer_b";
  assert.equal((await route.GET(oldRequest())).status, 400);
  const switched = await route.GET(
    new Request(
      `https://tngo.local/api/v1/catalog/home?limit=10&cursor=${encodeURIComponent(page1.nextCursor)}`,
    ),
  );
  assert.equal(switched.status, 400, "foreign account cursor must be rejected");

  // Revoke rights on ep_cat_001 before fetching subsequent pages for Account A.
  currentAccount = "trigger:viewer_a";
  f.raw.prepare("UPDATE programmes SET rights_confirmed=0 WHERE id='prog_ep_cat_001'").run();

  const seen = new Set(originals1.items.map((item) => item.id));
  let cursor = page1.nextCursor;
  while (cursor) {
    const res = await route.GET(
      new Request(
        `https://tngo.local/api/v1/catalog/home?limit=10&cursor=${encodeURIComponent(cursor)}`,
      ),
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    const body = await res.json();
    const rail = body.rails.find((r) => r.id === "tngo-originals");
    for (const item of rail?.items ?? []) {
      assert.ok(!seen.has(item.id), `duplicate item ${item.id} across tied timestamps`);
      seen.add(item.id);
    }
    cursor = body.nextCursor ?? null;
  }
  assert.equal(seen.has("ep_cat_001"), false, "revoked rights item omitted on subsequent page");
  assert.equal(seen.size, 34, "all remaining 34 published items paged cleanly across ties");
});

// ---------------------------------------------------------------------------
// 02/W15 — Calendar filters use pressed buttons + named schedule region
// ---------------------------------------------------------------------------
test("02/W15: CalendarShowcase replaces incomplete tablist/tab ARIA with pressed filter buttons and a named region", async () => {
  const src = await readFile("app/calendar/calendar-showcase.tsx", "utf8");
  assert.doesNotMatch(src, /role="tablist"/, "must not declare incomplete tablist role");
  assert.doesNotMatch(src, /role="tab"/, "must not declare incomplete tab role");
  assert.match(src, /role="group"/);
  assert.match(src, /aria-pressed=\{filter === key\}/);
  assert.match(src, /aria-pressed=\{selectedOrg === "ALL"\}/);
  assert.match(src, /aria-pressed=\{selectedOrg === org\.name\}/);
  assert.match(src, /role="region"/);
});

// ---------------------------------------------------------------------------
// 02/W35 — Brand Studio overview paging, independent totals, and error/empty separation
// ---------------------------------------------------------------------------
test("02/W35: overview API pages deterministically with independent totals and UI separates unavailable/loading/partial from empty", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());

  const channel = f.raw.prepare("SELECT id,slug,name FROM channels WHERE slug='pof-usa'").get();
  const tiedUpdated = "2026-12-15T12:00:00.000Z";
  for (let i = 1; i <= 55; i += 1) {
    insert(f.raw, "brand_flares", {
      id: `flare_w35_${String(i).padStart(3, "0")}`,
      organization_id: "org_tngo",
      channel_id: channel.id,
      body: `Flare update ${i}`,
      image_key: `flares/w35_${i}.jpg`,
      image_width: 1080,
      image_height: 1350,
      image_alt: `Flare image ${i}`,
      rights_confirmed: 1,
      status: i <= 30 ? "live" : "removed",
      created_by: f.auth.actor,
      created_at: tiedUpdated,
      removed_at: i <= 30 ? null : tiedUpdated,
    });
  }

  const brandStudio = await load("lib/server/brand-studio.ts", f.deps);
  const route = await f.route("app/api/brand-studio/channels/[slug]/overview/route.ts", {
    ...brandStudio,
    requireBrandChannel: async () => ({ principal: f.auth, channel }),
    getVerifiedBrandChannel: async () => ({
      channelPath: "/brands/pof-usa",
      description: "Desc",
      websiteUrl: "https://pof.invalid",
    }),
  });
  const ctx = { params: Promise.resolve({ slug: "pof-usa" }) };

  const res1 = await route.GET(
    new Request("https://tngo.local/api/brand-studio/channels/pof-usa/overview?limit=20"),
    ctx,
  );
  assert.equal(res1.status, 200);
  const page1 = await res1.json();
  assert.equal(page1.media.length, 20);
  assert.equal(page1.hasMore, true);
  assert.ok(typeof page1.nextCursor === "string" && page1.nextCursor.length > 0);
  assert.ok(page1.totals.total >= 55, "independent totals reflect entire channel, not just page 1");
  assert.equal(page1.totals.publishedFlares, 30);

  // Walk all pages and confirm zero duplicates across tied timestamps.
  const ids = new Set(page1.media.map((m) => m.id));
  let cursor = page1.nextCursor;
  while (cursor) {
    const r = await route.GET(
      new Request(
        `https://tngo.local/api/brand-studio/channels/pof-usa/overview?limit=20&cursor=${encodeURIComponent(cursor)}`,
      ),
      ctx,
    );
    assert.equal(r.status, 200);
    const body = await r.json();
    for (const item of body.media) {
      assert.ok(!ids.has(item.id), `duplicate overview item ${item.id}`);
      ids.add(item.id);
    }
    cursor = body.nextCursor;
  }
  assert.equal(ids.size, page1.totals.total);

  // Invalid cursor fails closed with 400.
  const bad = await route.GET(
    new Request("https://tngo.local/api/brand-studio/channels/pof-usa/overview?cursor=not-valid"),
    ctx,
  );
  assert.equal(bad.status, 400);

  // UI explicitly separates unavailable/loading/partial vs confirmed empty.
  const uiSrc = await readFile("app/brand-studio/studio-overview.tsx", "utf8");
  assert.match(uiSrc, /"unavailable"/);
  assert.match(uiSrc, /"loading"/);
  assert.match(uiSrc, /"partial"/);
  assert.match(uiSrc, /Retry/);
});

// ---------------------------------------------------------------------------
// 03/M06 — Studio captions bind asset, language, and revision across track & sidecar
// ---------------------------------------------------------------------------
test("03/M06: captions bind asset, language, digest and revision across upload, edit, and sidecar delivery", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());

  const channel = f.raw.prepare("SELECT id,slug,name FROM channels WHERE slug='pof-usa'").get();
  const errors = await load("lib/server/brand-studio.ts", f.deps);
  const validator = await load("lib/server/studio-vtt.ts", errors);
  const service = await load("lib/server/studio-captions.ts", {
    ...f.deps,
    ...errors,
    ...validator,
  });
  insert(f.raw, "media_assets", {
    id: "cap_asset_1",
    organization_id: "org_tngo",
    kind: "video_master",
    video_provider: "mux",
    provider_asset_id: "MuxCapAssetM061",
    status: "ready",
    filename: "film.mp4",
    mime_type: "video/mp4",
    created_by: f.auth.actor,
  });
  f.raw
    .prepare(
      "UPDATE official_channel_media SET archive_asset_id='cap_asset_1', inclusion_status='included_public', release_status='public_preview' WHERE id='media_ui_fixture'",
    )
    .run();

  const scope = { channel, principal: f.auth };
  const saved1 = await service.saveStudioCaptions(scope, {
    mediaId: "media_ui_fixture",
    version: 0,
    language: "en-US",
    vtt: VALID_VTT_A,
  });
  assert.equal(saved1.status, "ready");
  assert.equal(saved1.assetId, "cap_asset_1");
  assert.equal(saved1.language, "en-US");
  assert.equal(saved1.version, 1);
  assert.match(saved1.vttSha256, /^[a-f0-9]{64}$/);

  const route = await f.route("app/api/v1/watch/[itemId]/captions/route.ts", {
    getPublicWatchFilm: async () => ({ id: "media_ui_fixture" }),
  });
  const ctx = { params: Promise.resolve({ itemId: "media_ui_fixture" }) };

  // Matching asset + revision + language + digest returns certified VTT and headers.
  const okRes = await route.GET(
    new Request(
      `https://tngo.local/api/v1/watch/media_ui_fixture/captions?asset=cap_asset_1&rev=1&lang=en-US&sha256=${saved1.vttSha256}`,
    ),
    ctx,
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get("content-language"), "en-US");
  assert.equal(okRes.headers.get("x-tngo-caption-asset"), "cap_asset_1");
  assert.equal(okRes.headers.get("x-tngo-caption-revision"), "1");
  assert.equal(okRes.headers.get("x-tngo-caption-sha256"), saved1.vttSha256);
  assert.equal(await okRes.text(), VALID_VTT_A);

  // Wrong language or wrong revision fails closed (409).
  const wrongLang = await route.GET(
    new Request("https://tngo.local/api/v1/watch/media_ui_fixture/captions?lang=fr"),
    ctx,
  );
  assert.equal(wrongLang.status, 409);

  // Edit captions -> revision 2 invalidates revision 1 request.
  const saved2 = await service.saveStudioCaptions(scope, {
    mediaId: "media_ui_fixture",
    version: 1,
    language: "en-US",
    vtt: VALID_VTT_B,
  });
  assert.equal(saved2.version, 2);
  assert.notEqual(saved2.vttSha256, saved1.vttSha256);

  const staleRev = await route.GET(
    new Request(
      `https://tngo.local/api/v1/watch/media_ui_fixture/captions?asset=cap_asset_1&rev=1&sha256=${saved1.vttSha256}`,
    ),
    ctx,
  );
  assert.equal(staleRev.status, 409, "stale caption revision must fail closed");
});

// ---------------------------------------------------------------------------
// 10/T01 — TNGO Director migration_required distinct read-only state
// ---------------------------------------------------------------------------
test("10/T01: Director represents migration_required as a distinct read-only state with no retry or implicit conversion", async () => {
  const { parseOpliProject, createOpliDirectorClient } = await loadDirector(
    "lib/client/director-opli.ts",
  );
  const { directorOpliRequest } = await loadDirector("lib/server/director-opli.ts");
  const { parseSnapshot } = await loadDirector("lib/domain/director.ts");

  for (const rawState of ["migration_required", "migration-required"]) {
    const parsed = parseOpliProject({
      project: { id: "legacy_1", title: "Legacy Studio project" },
      job: {
        state: rawState,
        review_state: "unavailable",
        publication_state: "unapproved",
        review_artifacts: {},
        id: null,
        detail: "Requires explicit migration",
        version: null,
        attempts: 0,
        approval: null,
      },
      originals: [],
      cuts: [],
    });
    assert.equal(parsed.job.state, "migration_required");
    assert.equal(parsed.job.review_state, "unavailable");
  }

  // Client blocks all mutating operations on migration_required projects.
  const legacyProject = parseOpliProject({
    project: { id: "legacy_1", title: "Legacy Studio project" },
    job: {
      state: "migration_required",
      review_state: "unavailable",
      publication_state: "unapproved",
      review_artifacts: {},
      id: null,
      detail: null,
      version: null,
      attempts: 0,
      approval: null,
    },
    originals: [],
    cuts: [],
  });
  const client = createOpliDirectorClient(async () => {
    throw new Error("should not call server for migration_required mutation");
  });
  await assert.rejects(client.retry(legacyProject), /migration|failed/i);
  await assert.rejects(client.approve(legacyProject), /migration|completed/i);
  await assert.rejects(client.review(legacyProject, "a.mp4"), /migration|completed/i);

  // Server returns 200 read-only on GET and 409 on retry/approve (never 503 generic error).
  const service = {
    fetch: async (req) => {
      const p = new URL(req.url).pathname;
      if (p === "/scope") return Response.json({ tenantId: "tenant_a", mode: "offline" });
      if (p === "/api/projects/legacy_1") {
        return Response.json({
          project: { id: "legacy_1", title: "Legacy Studio project", tenant_id: "tenant_a" },
          job: {
            state: "migration-required",
            review_state: "unavailable",
            publication_state: "unapproved",
            review_artifacts: {},
            id: null,
            detail: null,
            version: null,
            attempts: 0,
            approval: null,
          },
          originals: [],
          cuts: [],
        });
      }
      return new Response(null, { status: 404 });
    },
  };
  const getRes = await directorOpliRequest(
    new Request("http://localhost/api/studio/director/opli/projects/legacy_1"),
    service,
    "org_tngo:owner",
    { secret: LOW_ENTROPY_SECRET_A },
  );
  assert.equal(getRes.status, 200);
  assert.equal((await getRes.json()).job.state, "migration_required");

  const retryRes = await directorOpliRequest(
    new Request("http://localhost/api/studio/director/opli/projects/legacy_1/retry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }),
    service,
    "org_tngo:owner",
    { secret: LOW_ENTROPY_SECRET_A },
  );
  assert.equal(retryRes.status, 409);

  // Director snapshot contract also recognizes migration_required as read-only.
  const snap = parseSnapshot({
    contract: "tngo.director.v1",
    enabled: true,
    fixture: false,
    role: "director",
    jobs: [
      {
        id: "job_legacy",
        revision: 1,
        title: "Legacy job",
        brief: { story: "Story", targetSeconds: 60, mustUse: "", omit: "" },
        state: "migration-required",
        safeToClose: false,
        sources: [],
        artifacts: [],
        revisions: [],
        newsroomDraft: null,
      },
    ],
  });
  assert.equal(snap.jobs[0].state, "migration_required");
});

// ---------------------------------------------------------------------------
// 10/T02 — TNGO Director stateless portable preview grants across isolates
// ---------------------------------------------------------------------------
test("10/T02: portable preview grants work across isolated workers, key rotation/retirement, HEAD/Range, and byte bounds", async () => {
  // Load two completely separate instances of lib/server/director-opli.ts (zero shared module memory!).
  const isolateA = await load("lib/server/director-opli.ts", {
    ...(await load("lib/client/director-artifacts.ts")),
    ...(await load("lib/client/director-opli.ts", await load("lib/client/director-artifacts.ts"))),
  });
  const isolateB = await load("lib/server/director-opli.ts", {
    ...(await load("lib/client/director-artifacts.ts")),
    ...(await load("lib/client/director-opli.ts", await load("lib/client/director-artifacts.ts"))),
  });
  assert.notEqual(isolateA, isolateB);

  const hash = "a".repeat(64);
  let currentHash = hash;
  let version = "render_1";
  let payloadBytes = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const service = {
    fetch: async (req) => {
      const url = new URL(req.url);
      if (url.pathname === "/scope")
        return Response.json({ tenantId: "tenant_a", mode: "offline" });
      if (url.pathname === "/api/projects/proj_1") {
        return Response.json({
          project: { id: "proj_1", title: "Portable", tenant_id: "tenant_a" },
          job: {
            state: "done",
            id: version,
            version,
            approval: null,
            attempts: 1,
            review_state: "ready_for_review",
            publication_state: "unapproved",
            review_artifacts: { "clip.mp4": currentHash },
          },
          cuts: [],
          originals: [],
        });
      }
      if (url.pathname === "/api/projects/proj_1/review") {
        return Response.json({
          purpose: "review",
          mode: "offline",
          review_state: "ready_for_review",
          tenant_id: "tenant_a",
          project_id: "proj_1",
          version,
          artifact: "clip.mp4",
          sha256: currentHash,
          expires_at: Math.floor(Date.now() / 1000) + 120,
          url: `/api/projects/proj_1/review/${version}/files/clip.mp4?token=upstream.secret.value`,
        });
      }
      if (url.pathname.includes("/review/")) {
        return new Response(payloadBytes, {
          status: req.headers.get("range") ? 206 : 200,
          headers: {
            "content-type": "video/mp4",
            "content-length": String(payloadBytes.byteLength),
            ...(req.headers.get("range")
              ? { "content-range": `bytes 0-${payloadBytes.byteLength - 1}/100` }
              : {}),
            "accept-ranges": "bytes",
          },
        });
      }
      return new Response(null, { status: 404 });
    },
  };

  // Isolate A mints preview grant under Secret A.
  const reviewRes = await isolateA.directorOpliRequest(
    new Request("http://localhost/api/studio/director/opli/projects/proj_1/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ version, artifact: "clip.mp4", sha256: hash }),
    }),
    service,
    "org_tngo:director_1",
    { secret: LOW_ENTROPY_SECRET_A },
  );
  assert.equal(reviewRes.status, 200);
  const reviewText = await reviewRes.text();
  assert.doesNotMatch(reviewText, /token|upstream|tenant_a/);
  const grant = JSON.parse(reviewText);

  // Isolate B (different worker instance!) serves HEAD and Range GET using the grant!
  const headRes = await isolateB.directorOpliRequest(
    new Request(`http://localhost${grant.url}`, { method: "HEAD" }),
    service,
    "org_tngo:director_1",
    { secret: LOW_ENTROPY_SECRET_A },
  );
  assert.equal(headRes.status, 200);
  const rangeRes = await isolateB.directorOpliRequest(
    new Request(`http://localhost${grant.url}`, { headers: { range: "bytes=0-5" } }),
    service,
    "org_tngo:director_1",
    { secret: LOW_ENTROPY_SECRET_A },
  );
  assert.equal(rangeRes.status, 206);
  assert.deepEqual([...new Uint8Array(await rangeRes.arrayBuffer())], [1, 2, 3, 4, 5, 6]);

  // Key rotation (Secret B current, Secret A previous): grant still works cleanly!
  const rotatedRes = await isolateB.directorOpliRequest(
    new Request(`http://localhost${grant.url}`, { headers: { range: "bytes=0-5" } }),
    service,
    "org_tngo:director_1",
    { secret: LOW_ENTROPY_SECRET_B, previousSecret: LOW_ENTROPY_SECRET_A },
  );
  assert.equal(rotatedRes.status, 206);

  // Key retirement (Secret B only): grant from retired Secret A is rejected!
  const retiredRes = await isolateB.directorOpliRequest(
    new Request(`http://localhost${grant.url}`),
    service,
    "org_tngo:director_1",
    { secret: LOW_ENTROPY_SECRET_B },
  );
  assert.equal(retiredRes.status, 404);

  // Replaced artifact digest invalidates the grant immediately (409) even with valid key!
  currentHash = "b".repeat(64);
  const replacedRes = await isolateB.directorOpliRequest(
    new Request(`http://localhost${grant.url}`),
    service,
    "org_tngo:director_1",
    { secret: LOW_ENTROPY_SECRET_A },
  );
  assert.equal(replacedRes.status, 409);

  // Stream byte bound rejects oversized response.
  currentHash = hash;
  payloadBytes = new Uint8Array(1024);
  const oversizedRes = await isolateB.directorOpliRequest(
    new Request(`http://localhost${grant.url}`),
    service,
    "org_tngo:director_1",
    { secret: LOW_ENTROPY_SECRET_A, maxStreamBytes: 100 },
  );
  assert.equal(oversizedRes.status, 503);
});
