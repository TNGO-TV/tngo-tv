import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";

// Execute the actual TS modules with only transport/runtime bindings replaced.
async function load(file, dependencies = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter(
      (node) =>
        !ts.isImportDeclaration(node) && !(ts.isExportDeclaration(node) && node.moduleSpecifier),
    )
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = `__recorded_video_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const js = transpileFixture(
    `const {${Object.keys(dependencies).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}

const uid = "a".repeat(32);
const reference = {
  provider: "cloudflare_stream",
  assetId: "asset",
  providerAssetId: uid,
  accessPolicy: "signed_required",
};
const token = "fixture.token.signature";
const manifestUrl = `https://customer-fixture.cloudflarestream.com/${token}/manifest/video.m3u8`;
const apiError = (error, message, status) => Response.json({ error, message }, { status });

async function harness() {
  const requests = [];
  const state = {
    video: { uid, meta: { tngoAssetId: "asset" }, readyToStream: true, requireSignedURLs: true },
    failAt: null,
    token,
  };
  const stream = await load("lib/server/cloudflare-stream.ts", {
    env: {
      CLOUDFLARE_ACCOUNT_ID: "fixture_account",
      CLOUDFLARE_STREAM_API_TOKEN: "fixture-only-not-a-real-secret",
      CLOUDFLARE_STREAM_CUSTOMER_CODE: "fixture",
    },
    fetch: async (url, init) => {
      const operation = String(url).endsWith("/token") ? "token" : "inspect";
      requests.push({ url: String(url), operation, method: init.method ?? "GET", body: init.body });
      if (state.failAt === operation)
        throw new Error("Private provider body with credential and URL");
      return Response.json({
        success: true,
        result: operation === "token" ? { token: state.token } : state.video,
      });
    },
  });
  return { state, requests, provider: await load("lib/server/recorded-video-playback.ts", stream) };
}

test("provider boundary uses real Stream inspection and signing without changing its URL or token policy", async () => {
  const h = await harness();
  const before = Math.floor(Date.now() / 1000);
  assert.deepEqual(await h.provider.issueRecordedVideoPlayback(reference), { manifestUrl });
  assert.deepEqual(
    h.requests.map((request) => request.operation),
    ["inspect", "token"],
  );
  assert.ok(h.requests[0].url.endsWith(`/stream/${uid}`));
  assert.ok(h.requests[1].url.endsWith(`/stream/${uid}/token`));
  const policy = JSON.parse(h.requests[1].body);
  assert.equal(policy.downloadable, false);
  assert.ok(policy.exp >= before + 7200 && policy.exp <= Math.floor(Date.now() / 1000) + 7200);
});

test("unknown providers and unsigned/empty references never reach the provider", async () => {
  const h = await harness();
  for (const provider of ["mux", "ffmpeg", "", undefined, "cloudflare_stream_other"]) {
    await assert.rejects(() => h.provider.issueRecordedVideoPlayback({ ...reference, provider }), {
      code: "RECORDED_VIDEO_PROVIDER_UNSUPPORTED",
    });
  }
  for (const value of [
    null,
    { ...reference, accessPolicy: "public" },
    { ...reference, assetId: " " },
    { ...reference, providerAssetId: "" },
  ]) {
    await assert.rejects(() => h.provider.issueRecordedVideoPlayback(value), {
      code: "RECORDED_VIDEO_REFERENCE_INVALID",
    });
  }
  assert.equal(h.requests.length, 0);
});

test("wrong asset, incomplete encoding and public policy cannot mint a token", async () => {
  for (const change of [
    { meta: { tngoAssetId: "different-asset" } },
    { meta: undefined },
    { readyToStream: false },
    { requireSignedURLs: false },
  ]) {
    const h = await harness();
    Object.assign(h.state.video, change);
    await assert.rejects(() => h.provider.issueRecordedVideoPlayback(reference), {
      code: "RECORDED_VIDEO_VERIFICATION_FAILED",
    });
    assert.deepEqual(
      h.requests.map((request) => request.operation),
      ["inspect"],
    );
  }
});

test("the real Stream adapter rejects a mismatched provider ID before signing", async () => {
  const h = await harness();
  h.state.video.uid = "b".repeat(32);
  await assert.rejects(() => h.provider.issueRecordedVideoPlayback(reference), {
    code: "RECORDED_VIDEO_PROVIDER_UNAVAILABLE",
  });
  assert.deepEqual(
    h.requests.map((request) => request.operation),
    ["inspect"],
  );
});

test("transport/signing failures are sanitized and never produce a public fallback", async () => {
  for (const stage of ["inspect", "token"]) {
    const h = await harness();
    h.state.failAt = stage;
    await assert.rejects(
      () => h.provider.issueRecordedVideoPlayback(reference),
      (error) => {
        assert.equal(error.code, "RECORDED_VIDEO_PROVIDER_UNAVAILABLE");
        assert.equal(error.message, "RECORDED_VIDEO_PROVIDER_UNAVAILABLE");
        assert.equal(Object.hasOwn(error, "cause"), false);
        return true;
      },
    );
  }
  const h = await harness();
  h.state.token = "https://untrusted.example/public.mp4";
  await assert.rejects(() => h.provider.issueRecordedVideoPlayback(reference), {
    code: "RECORDED_VIDEO_PROVIDER_UNAVAILABLE",
  });
});

async function academyFixture() {
  const h = await harness();
  const raw = new DatabaseSync(":memory:");
  raw.exec(`
    CREATE TABLE academy_courses(programme_id TEXT,organization_id TEXT,status TEXT,trailer_asset_id TEXT);
    CREATE TABLE academy_media_uploads(id TEXT,version INTEGER,course_id TEXT,organization_id TEXT,status TEXT,reviewed_by TEXT,asset_id TEXT,provider_asset_id TEXT,purpose TEXT,lesson_id TEXT);
    CREATE TABLE academy_media_screenings(upload_id TEXT,asset_id TEXT,provider_asset_id TEXT,media_version INTEGER,decision TEXT);
    CREATE TABLE media_assets(id TEXT,organization_id TEXT,status TEXT,video_provider TEXT,stream_access_policy TEXT,provider_asset_id TEXT);
    CREATE TABLE academy_lessons(episode_id TEXT,course_id TEXT,status TEXT,video_asset_id TEXT);
    INSERT INTO academy_courses VALUES('course','org_tngo','published','asset');
    INSERT INTO academy_media_uploads VALUES('upload',4,'course','org_tngo','approved','owner','asset','${uid}','trailer',NULL);
    INSERT INTO academy_media_screenings VALUES('upload','asset','${uid}',3,'approve');
    INSERT INTO media_assets VALUES('asset','org_tngo','ready','cloudflare_stream','signed_required','${uid}');
  `);
  let queries = 0;
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              queries++;
              return raw.prepare(sql).get(...args) ?? null;
            },
          };
        },
      };
    },
  };
  const playback = await load("lib/server/academy-playback.ts", {
    getD1: () => db,
    ...h.provider,
    apiError,
  });
  return { ...h, raw, playback, queries: () => queries };
}

test("Academy response shape and privacy headers remain unchanged through the real provider boundary", async () => {
  const f = await academyFixture();
  try {
    const response = await f.playback.academyPlaybackResponse("course", null);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { manifestUrl });
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.deepEqual(
      f.requests.map((request) => request.operation),
      ["inspect", "token"],
    );
  } finally {
    f.raw.close();
  }
});

test("real Academy SQL denies wrong ownership, review, attachment, state and provider before adapter calls", async () => {
  const mutations = [
    "UPDATE academy_courses SET organization_id='other'",
    "UPDATE academy_courses SET status='draft'",
    "UPDATE academy_courses SET trailer_asset_id='other'",
    "UPDATE academy_media_uploads SET status='rejected'",
    "UPDATE academy_media_uploads SET reviewed_by=NULL",
    "UPDATE academy_media_uploads SET provider_asset_id='other'",
    "UPDATE academy_media_screenings SET media_version=2",
    "UPDATE academy_media_screenings SET decision='reject'",
    "UPDATE media_assets SET status='processing'",
    "UPDATE media_assets SET video_provider='mux'",
    "UPDATE media_assets SET stream_access_policy='public'",
  ];
  for (const mutation of mutations) {
    const f = await academyFixture();
    try {
      f.raw.exec(mutation);
      const response = await f.playback.academyPlaybackResponse("course", null);
      assert.equal(response.status, 404, mutation);
      assert.equal(f.requests.length, 0, mutation);
    } finally {
      f.raw.close();
    }
  }
});

test("enrollment denial and a guessed lesson do not reach Academy SQL or provider transport", async () => {
  const f = await academyFixture();
  const context = { params: Promise.resolve({ courseId: "course", lessonId: "lesson" }) };
  try {
    // Denied learner, then an enrolled learner asking for a lesson that is not in the course.
    class NotFound extends Error {
      status = 404;
    }
    let playbackCalls = 0;
    for (const auth of [
      { response: new Response(null, { status: 403 }) },
      { principal: { accountUserId: "learner" } },
    ]) {
      const route = await load(
        "app/api/academy/learner/courses/[courseId]/lessons/[lessonId]/playback/route.ts",
        {
          requireAcademyLearner: async () => auth,
          academyLearnerError: (error) => new Response(null, { status: error.status ?? 500 }),
          authorizeD1Lesson: async () => {
            throw new NotFound("Course access required.");
          },
          d1LessonPlayback: async () => {
            playbackCalls++;
            return new Response(null, { status: 200 });
          },
          ...f.playback,
          apiError,
        },
      );
      assert.ok(
        [403, 404].includes((await route.GET(new Request("https://tngo.tv/"), context)).status),
      );
    }
    assert.equal(playbackCalls, 0);
    assert.equal(f.queries(), 0);
    assert.equal(f.requests.length, 0);
  } finally {
    f.raw.close();
  }
});

test("Academy masks provider failures without changing its unavailable response", async () => {
  const f = await academyFixture();
  try {
    f.state.failAt = "token";
    const response = await f.playback.academyPlaybackResponse("course", null);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: "ACADEMY_VIDEO_UNAVAILABLE",
      message: "This video is temporarily unavailable.",
    });
  } finally {
    f.raw.close();
  }
});
