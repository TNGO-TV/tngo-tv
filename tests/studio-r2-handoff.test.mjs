import { readFile, cp, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { publicWorker } from "./helpers/public-worker.mjs";
import { isolatedTriggerIssuer, triggerFixtureLogin } from "./support/trigger-identity-fixture.mjs";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { inspectPage, PLACEHOLDER_WORDS } from "../scripts/acceptance/rendered-pages-rules.mjs";
import { triggerWorker } from "./helpers/trigger-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import test from "node:test";
import { studiosFixture, load } from "./helpers/studios-fixture.mjs";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const secret = crypto.randomUUID();
const film = "b".repeat(20),
  production = "a".repeat(20);
const base = "p/" + production + "/films/" + film;
const video = Buffer.from(
  "000000186674797069736f6d0000020069736f6d6d703432000000096d64617401",
  "hex",
);
const subtitle = "1\n00:00:00,000 --> 00:00:02,000\nScore: 2,000\n- Go!\n";
const sha256 = digest(video);
function signed(core) {
  const keys = new Set();
  JSON.stringify(core, (k, v) => {
    keys.add(k);
    return v;
  });
  const canonical = JSON.stringify(core, [...keys].sort());
  const manifest_sha256 = digest(canonical);
  return {
    ...core,
    manifest_sha256,
    signature_alg: "HMAC-SHA256",
    signature: createHmac("sha256", secret)
      .update(manifest_sha256 + ":" + canonical)
      .digest("hex"),
  };
}
function exportFilm(channelId) {
  const now = new Date().toISOString();
  return {
    contract: "tngo.media-review.handoff.v1",
    production_id: production,
    film_id: film,
    tenant_id: channelId,
    production_title: "Sports highlights",
    cut_id: null,
    cut_name: "",
    cut_rev: null,
    shape: "16:9",
    quality: "master",
    r2_video_key: base + ".mp4",
    r2_poster_key: base + ".jpg",
    captions_srt_key: base + ".captions.srt",
    captions_vtt_key: null,
    sha256,
    etag: null,
    bytes: video.length,
    duration: 2,
    width: 1920,
    height: 1080,
    lufs: -18,
    true_peak_dbtp: -1,
    audio_qc: null,
    qc_verdict: {
      verdict: "pass",
      passed: true,
      film_sha256: sha256,
      broadcast_grade: 9,
      reasons: [],
      policy_version: "v1",
      checked_at: now,
    },
    approved_at: now,
    approved_by: "synthetic",
    created_at: now,
  };
}
function readerFor(get) {
  return async (request) => {
    assert.equal(request.method, "GET");
    assert.equal(request.url, "https://studio.internal/export");
    const token = request.headers.get("x-export");
    const c = JSON.parse(decodeURIComponent(token));
    assert.equal(
      request.headers.get("x-export-mac"),
      createHmac("sha256", secret)
        .update("studio-read-v1:" + token)
        .digest("hex"),
    );
    assert.equal(c.aud, "tngo-tv");
    assert.match(c.actor, /^[0-9a-f]{64}$/);
    assert.equal(c.production, production);
    assert.equal(c.film, film);
    const json = await get(base + ".handoff.json");
    const manifest = JSON.parse(Buffer.from(json).toString());
    const headers = { "x-export-version": manifest.manifest_sha256 };
    if (c.op === "manifest") return new Response(json, { headers });
    if (c.version !== manifest.manifest_sha256 || c.tenant !== manifest.tenant_id)
      return new Response(null, { status: 403 });
    if (c.op === "confirm") return new Response(null, { headers, status: 204 });
    const data = await get(base + (c.op === "video" ? ".mp4" : ".captions." + c.op));
    if (!data) return new Response(null, { status: 403 });
    return new Response(data, {
      headers: {
        ...headers,
        "x-export-etag": digest(Buffer.from(data)),
        "x-export-size": String(data.byteLength),
        "x-caption-sha256": digest(Buffer.from(data)),
      },
    });
  };
}

async function setup(t) {
  const f = await studiosFixture();
  t.after(() => f.close());
  const user = { email: "", accountUserId: "trigger:fixture" };
  f.raw
    .prepare(
      "UPDATE organization_memberships SET account_user_id=? WHERE id='studio-fixture-owner'",
    )
    .run(user.accountUserId);
  const channelId = f.raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get().id;
  const core = exportFilm(channelId);
  const files = new Map([
    [core.r2_video_key, video],
    [core.captions_srt_key, Buffer.from(subtitle)],
  ]);
  const saved = new Map();
  const env = {
    TNGO_STUDIO_HANDOFF_SECRET: secret,
    TNGO_STUDIO_READER: { fetch: readerFor((key) => files.get(key)) },
    BUCKET: {
      async delete(k) {
        saved.delete(k);
      },
      async head(k) {
        return saved.get(k);
      },
      async put(k, body, opts) {
        assert.equal(opts.onlyIf.etagDoesNotMatch, "*");
        const data = Buffer.from(await new Response(body).arrayBuffer());
        assert.deepEqual(data, video);
        assert.equal(opts.sha256, sha256);
        if (saved.has(k)) return null;
        const result = {
          size: data.length,
          etag: digest(Buffer.from(data)),
          customMetadata: opts.customMetadata,
          checksums: { sha256: new Uint8Array(createHash("sha256").update(data).digest()).buffer },
        };
        saved.set(k, result);
        return result;
      },
    },
  };
  const deps = {
    ...f.deps,
    FixedLengthStream: class extends TransformStream {
      constructor(length) {
        let count = 0;
        super({
          transform(chunk, controller) {
            count += chunk.byteLength;
            controller.enqueue(chunk);
          },
          flush() {
            assert.equal(count, length);
          },
        });
      }
    },
    env,
    ownerIdentityAllowed: (_, id) => id === "trigger:fixture",
    createHash,
    timingSafeEqual,
    ...(await load("lib/server/request.ts", { getCustomerContext: () => ({ user }) })),
    ...(await load("lib/server/d1-changes.ts")),
  };
  Object.assign(deps, await load("lib/server/brand-studio.ts", deps));
  Object.assign(deps, await load("lib/server/studio-vtt.ts", deps));
  Object.assign(deps, await load("lib/server/studio-captions.ts", deps));
  Object.assign(deps, await load("lib/server/studio-handoff.ts", deps));
  const paths = ["studio/media-review/handoff", "brand-studio/handoff"];
  const routes = await Promise.all(
    paths.map((path) => load("app/api/" + path + "/route.ts", deps)),
  );
  async function send(
    manifest = signed(core),
    { route = 0, origin = "https://tngo.tv", ...overrides } = {},
  ) {
    files.set(base + ".handoff.json", Buffer.from(JSON.stringify(manifest)));
    return routes[route].POST(
      new Request("https://tngo.tv/api/" + paths[route], {
        method: "POST",
        headers: { ...(origin ? { origin } : {}), "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ channelId, manifestKey: base + ".handoff.json", ...overrides }),
      }),
    );
  }
  return { ...f, send, core, saved, user, files, deps };
}
test("signed Opli export via both routes keeps one private review, caption and rights-gated Mux job", async (t) => {
  const { send, saved, raw } = await setup(t);
  const responses = await Promise.all([send(), send(undefined, { route: 1 })]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 201]);
  assert.equal(saved.size, 1);
  const rows = raw
    .prepare(
      "SELECT m.archive_asset_id,m.inclusion_status,u.initiated_by,j.status AS jobStatus,c.* FROM official_channel_media m JOIN media_uploads u ON u.target_media_id=m.id JOIN media_processing_jobs j ON j.asset_id=m.archive_asset_id JOIN studio_media_captions c ON c.media_id=m.id WHERE j.provider='mux'",
    )
    .all();
  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.equal(row.archive_asset_id, row.asset_id);
  assert.equal(row.language, "en");
  assert.equal(row.version, 1);
  assert.equal(row.vtt_sha256, digest(row.vtt));
  assert.match(row.vtt, /Score: 2,000\n- Go!/);
  assert.equal(row.inclusion_status, "included_private");
  assert.equal(row.initiated_by, "trigger:fixture");
  assert.equal(row.jobStatus, "blocked_rights");
});
test("no writes on bad signature, skew, QC, path, bytes, metadata, origin or access", async (t) => {
  const { send, saved, raw, core, user, files } = await setup(t);
  const changes = () => raw.prepare("SELECT total_changes() AS n").get().n;
  const before = changes();
  for (const patch of [
    { signature: null },
    { signature: "0".repeat(64) },
    { production_title: "tampered" },
  ])
    assert.equal((await send({ ...signed(core), ...patch })).status, 401);
  for (const offset of [-305, 305])
    assert.equal(
      (
        await send(
          signed({ ...core, created_at: new Date(Date.now() + offset * 1000).toISOString() }),
        )
      ).status,
      401,
    );
  for (const patch of [
    { contract: "v2" },
    { qc_verdict: null },
    { qc_verdict: { ...core.qc_verdict, passed: false } },
    { qc_verdict: { ...core.qc_verdict, film_sha256: "0".repeat(64) } },
    { bytes: 1 },
    { duration: -1 },
    { lufs: null },
    { true_peak_dbtp: "0" },
    { captions_srt_key: "elsewhere.srt" },
    ...["../", "https://", "p/other/", "\\", "%2e%2e/"].map((s) => ({
      r2_video_key: s + core.r2_video_key,
    })),
  ])
    assert.equal((await send(signed({ ...core, ...patch }))).status, 422);
  for (const origin of [null, "https://other.test"])
    assert.equal((await send(undefined, { origin })).status, 403);
  assert.equal(
    (await send(undefined, { manifestKey: "../" + base + ".handoff.json" })).status,
    422,
  );
  assert.equal((await send(signed({ ...core, tenant_id: "other" }))).status, 403);
  files.set(core.r2_video_key, Buffer.alloc(video.length));
  assert.equal((await send()).status, 422);
  user.accountUserId = "trigger:stranger";
  assert.equal((await send()).status, 403);
  user.accountUserId = "";
  assert.equal((await send()).status, 401);
  assert.equal(changes(), before);
  assert.equal(saved.size, 0);
});
test("interrupted D1 batch retries from retained archive without duplicating the job", async (t) => {
  const { db, send, raw, saved } = await setup(t);
  const batch = db.batch;
  db.batch = async () => {
    throw Error("synthetic interruption");
  };
  assert.equal((await send()).status, 503);
  assert.equal(saved.size, 1);
  const [interrupted] = saved.keys();
  db.batch = batch;
  assert.equal((await send()).status, 201);
  assert.deepEqual([...saved.keys()], [interrupted]);
  assert.equal(
    raw.prepare("SELECT count(*) AS n FROM media_assets WHERE status='handoff_retry'").get().n,
    0,
  );
  assert.equal((await send()).status, 200);
  assert.equal(
    raw.prepare("SELECT count(*) n FROM media_processing_jobs WHERE provider='mux'").get().n,
    1,
  );
});
test("a lost D1 acknowledgment never removes a committed archive", async (t) => {
  const { db, send, saved, raw } = await setup(t);
  const batch = db.batch;
  db.batch = async (statements) => {
    await batch(statements);
    throw Error("synthetic lost response");
  };
  assert.equal((await send()).status, 200);
  const committed = raw
    .prepare("SELECT storage_key FROM media_uploads WHERE initiated_by=?")
    .get("trigger:fixture");
  assert.deepEqual([...saved.keys()], [committed.storage_key]);
  assert.equal((await send()).status, 200);
  assert.equal(
    raw.prepare("SELECT count(*) AS n FROM media_processing_jobs WHERE provider='mux'").get().n,
    1,
  );
});
test("active Trigger editor imports channel VTT and the actual Media Review reader finds it", async (t) => {
  const { user, raw, core, files, send, deps } = await setup(t);
  const now = new Date().toISOString();
  user.accountUserId = "trigger:editor";
  raw
    .prepare(
      "INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by) VALUES('invite','org_tngo',?,'editor@fixture.test','brand_editor',?,'pending','2099-01-01T00:00:00.000Z','owner@fixture.test')",
    )
    .run(core.tenant_id, digest("invite"));
  raw
    .prepare(
      "INSERT INTO account_identity_bindings(table_name,record_id,account_user_id,evidence_reference) VALUES('channel_invitations','invite',?,'review:fixture')",
    )
    .run(user.accountUserId);
  raw
    .prepare(
      "UPDATE channel_invitations SET status='accepted',accepted_by=invited_email,accepted_at=?,version=version+1,updated_at=? WHERE id='invite'",
    )
    .run(now, now);
  raw
    .prepare(
      "INSERT INTO channel_memberships(id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at) VALUES('editor','org_tngo',?,'editor@fixture.test',?,'brand_editor','active','invite','owner@fixture.test',?,'editor@fixture.test',?)",
    )
    .run(core.tenant_id, user.accountUserId, now, now);
  core.captions_vtt_key = base + ".captions.vtt";
  const vtt = "WEBVTT\n\nSpeaker\n00:00.000 --> 00:02.000\n- Bien joué !";
  files.set(core.captions_vtt_key, Buffer.from(vtt));
  assert.equal((await send(undefined, { route: 1, language: "../" })).status, 422);
  const response = await send(undefined, { route: 1, language: "fr-CA" });
  assert.equal(response.status, 201);
  const { mediaId } = await response.json();
  const caption = raw.prepare("SELECT * FROM studio_media_captions WHERE media_id=?").get(mediaId);
  assert.equal(caption.language, "fr-CA");
  assert.equal(caption.vtt_sha256, digest(vtt));
  const result = await deps.loadMediaReviewPayload("org_tngo", mediaId);
  assert.equal(result.items.length, 1);
  assert.equal(result.counts.playable, 0);
  assert.equal((await send(undefined, { route: 1, language: "en" })).status, 409);
});

test("built Trigger Worker verifies the Studio object in separate R2 and enforces the Mux rights gate", async (t) => {
  const subject = "fixture_owner";
  const fixture = await triggerWorker(t, [subject], {
    bindings: {
      TRIGGER_OWNER_SUBJECTS: subject,
      TNGO_STUDIO_DIRECTOR_ENABLED: "true",
      TNGO_STUDIO_HANDOFF_SECRET: secret,
    },
    env: {
      STUDIO_FIXTURE_FILES: { type: "r2", name: "studio-exports" },
      TNGO_STUDIO_READER: {
        type: "fetcher",
        handler: readerFor(async (key) => (await source.get(key))?.arrayBuffer()),
      },
    },
  });
  const db = await fixture.runtime.getD1Database("DB");
  await db
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status) VALUES('handoff-owner','org_tngo','owner@fixture.test',?,'owner','active')",
    )
    .bind("trigger:" + subject)
    .run();
  const channelId = await db.prepare("SELECT id FROM channels WHERE slug='pof-usa'").first("id");
  const source = await fixture.runtime.getR2Bucket("STUDIO_FIXTURE_FILES");
  const core = exportFilm(channelId);
  const manifestKey = base + ".handoff.json";
  await source.put(core.r2_video_key, video);
  await source.put(core.captions_srt_key, subtitle);
  await source.put(manifestKey, JSON.stringify(signed(core)));
  const browser = await launchBrowser(chromium, fixture.browserOptions);
  t.after(() => browser.close());
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await fixture.configure(context, subject);
  const post = (path, data) =>
    fixture.api(context, path, { method: "POST", headers: { origin: fixture.origin }, data });
  const response = await post("/api/studio/media-review/handoff", { channelId, manifestKey });
  assert.equal(response.status(), 201);
  const { assetId } = await response.json();
  const blocked = await post("/api/studio/media-processing/processing_" + assetId + "/submit", {});
  assert.equal(blocked.status(), 409);
  assert.equal((await blocked.json()).error, "PROCESSING_RIGHTS_BLOCKED");
  assert.equal((await post("/api/brand-studio/handoff", { channelId, manifestKey })).status(), 200);
});

test("published local film, channel artwork and event titles fill the public editorial surfaces", async (t) => {
  const owner = { route: "/studio", fixture: "tests/fixtures/pages/free-film-channel.sql" };
  const pages = [{ route: "/watch", fixture: "tests/fixtures/pages/zinzan-film.sql" }, owner];
  const worker = await startCheckerWorker(
    process.cwd(),
    pages,
    {},
    {
      async outbound(request) {
        const url = new URL(request.url);
        if (
          url.origin !== "https://image.mux.com" ||
          url.pathname !== "/CheckerFilm01/thumbnail.webp" ||
          !url.searchParams.has("token")
        )
          throw Error("Unknown fixture image");
        return new Response(await readFile("public/homepage/pof-flare.webp"), {
          headers: { "Content-Type": "image/webp" },
        });
      },
    },
  );
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
  });
  await context.addCookies([{ name: "tngo_age", value: "1", url: worker.origin }]);
  const page = await context.newPage();
  for (const route of [
    "/",
    "/brands",
    "/calendar",
    "/live-shopping",
    "/academy",
    "/news",
    "/watch",
  ]) {
    if (route === "/watch") {
      const admin = await browser.newContext({ ignoreHTTPSErrors: true });
      await worker.configure(admin, owner);
      const published = await worker
        .request(admin)
        .post("/api/studio/brand-public-profiles/pof-usa", {
          headers: { origin: worker.origin },
          data: { action: "publish", expectedVersion: 1 },
        });
      assert.equal(published.status(), 200);
      await admin.close();
    }
    const response = await page.goto(worker.origin + route, { waitUntil: "networkidle" });
    assert.equal(response.status(), 200, route);
    const facts = await page.evaluate(inspectPage);
    assert.deepEqual(
      facts.words.filter((w) => PLACEHOLDER_WORDS.includes(w)),
      [],
      route,
    );
    assert.equal(
      await page
        .locator("main [data-placecard=true], main .homeCardBackdrop, main .tv-neutral-box")
        .count(),
      0,
      route,
    );
    if (route === "/watch")
      assert.equal(await page.locator(".wxHeroTitle").textContent(), "Checker film");
    if (route === "/brands") {
      const cards = await page.locator(".brandCard").count();
      assert.ok(cards > 0);
      assert.equal(await page.locator(".brandCardBar img").count(), cards);
      assert.equal(await page.locator(".brandCard .photoCardMedia img").count(), cards);
    }
    if (route === "/calendar" || route === "/") {
      const titles = await page.locator(".calShow-fixtureTitle").allTextContents();
      assert.ok(titles.length > 0 && titles.every((title) => title.trim()), route);
    }
    const images = await page
      .locator(".homeHeroBackdrop img,.brandCard img,.wxHeroArt")
      .evaluateAll(async (imgs) => {
        await Promise.all(
          imgs.map((img) => {
            img.loading = "eager";
            return img.decode();
          }),
        );
        return imgs.map((img) => img.naturalWidth);
      });
    if (["/", "/watch", "/brands"].includes(route))
      assert.ok(images.length && images.every((w) => w > 0), route);
  }
});

// Use a disposable entry module around the unchanged built bundle. The R2 copy and
// D1 batch are real. Withdraw on the storage boundary without timing sleeps.
test("built Worker rolls back mid-copy withdrawal without orphaning R2 or damaging an authorized retry", async (t) => {
  const root = await mkdtemp(resolve(tmpdir(), "handoff-race-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = resolve(root, "dist/server");
  await cp("dist/server", dir, { recursive: true, filter: (path) => !path.endsWith(".map") });
  for (const path of ["drizzle", "dist/client"])
    await symlink(resolve(path), resolve(root, path), "dir");
  const config = JSON.parse(await readFile(dir + "/wrangler.json", "utf8"));
  await writeFile(
    dir + "/race.js",
    `
import worker from "./${config.main}";
export * from "./${config.main}";
import { withEnv } from "cloudflare:workers";

export default {
  fetch(request, env, ctx) {
    const mode = request.headers.get("x-withdraw");
    if (mode !== "yes" && mode !== "race") return worker.fetch(request, env, ctx);
    const bucket = new Proxy(env.BUCKET, {
      get(target, key) {
        if (key === "put") return async (...args) => {
          await env.DB.prepare("UPDATE organization_memberships SET status='revoked' WHERE id='race-owner'").run();
          const result = await target.put(...args);
          if (mode === "race") await fetch("https://race.fixture.invalid/commit");
          return result;
        };
        const value = target[key];
        return typeof value === "function" ? value.bind(target) : value;
      }
    });
    const scoped = { ...env, BUCKET: bucket };
    return withEnv(scoped, () => worker.fetch(request, scoped, ctx));
  }
};
 `,
  );
  await writeFile(dir + "/wrangler.json", JSON.stringify({ ...config, main: "race.js" }));
  const subject = "fixture_owner";
  const second = "fixture_backup";
  const issuer = isolatedTriggerIssuer([subject, second]);
  let commitOther;
  const runtime = await publicWorker(
    t,
    {
      ...issuer.bindings,
      TRIGGER_OWNER_SUBJECTS: subject + "," + second,
      TNGO_STUDIO_HANDOFF_SECRET: secret,
    },
    root,
    (request) =>
      request.url === "https://race.fixture.invalid/commit" ? commitOther() : issuer.fetch(request),
    {
      exports: { TriggerAuthState: { type: "durable-object", storage: "sqlite" } },
      env: {
        TRIGGER_AUTH_STATE: { type: "durable-object", worker: "", exportName: "TriggerAuthState" },
        STUDIO_FIXTURE_FILES: { type: "r2", name: "studio-exports" },
        TNGO_STUDIO_READER: {
          type: "fetcher",
          handler: readerFor(async (key) => (await source.get(key))?.arrayBuffer()),
        },
      },
    },
  );
  const db = await runtime.getD1Database("DB");
  await db
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status) VALUES('race-owner','org_tngo','owner@fixture.test',?,'owner','active')",
    )
    .bind("trigger:" + subject)
    .run();
  const channelId = await db.prepare("SELECT id FROM channels WHERE slug='pof-usa'").first("id");
  const other = await db.prepare("SELECT id FROM channels WHERE slug='hardy-rifles'").first("id");
  const source = await runtime.getR2Bucket("STUDIO_FIXTURE_FILES"),
    archive = await runtime.getR2Bucket("BUCKET");
  const core = exportFilm(channelId),
    manifestKey = base + ".handoff.json";
  await source.put(core.r2_video_key, video);
  await source.put(core.captions_srt_key, subtitle);
  await source.put(manifestKey, JSON.stringify(signed(core)));
  const dispatch = async (req) =>
    runtime.dispatchFetch(req.url, {
      method: req.method,
      redirect: "manual",
      headers: Object.fromEntries(req.headers),
      ...(req.body ? { body: await req.arrayBuffer() } : {}),
    });
  const { cookie } = await triggerFixtureLogin(dispatch, issuer, subject);
  const origin = "https://tngo.tv";
  const post = (id = channelId, withdraw = "no", session = cookie) =>
    dispatch(
      new Request(origin + "/api/brand-studio/handoff", {
        method: "POST",
        headers: {
          origin,
          cookie: session,
          "content-type": "application/json",
          "x-withdraw": withdraw,
        },
        body: JSON.stringify({ channelId: id, manifestKey }),
      }),
    );
  const counts = () =>
    db
      .prepare(
        "SELECT (SELECT count(*) FROM media_assets) AS assets,(SELECT count(*) FROM media_uploads) AS uploads,(SELECT count(*) FROM official_channel_media) AS films,(SELECT count(*) FROM studio_media_captions) AS captions,(SELECT count(*) FROM media_processing_jobs) AS jobs",
      )
      .first();
  const before = await counts();
  const rejected = await post(channelId, "yes");
  assert.equal(
    await db
      .prepare("SELECT status FROM organization_memberships WHERE id='race-owner'")
      .first("status"),
    "revoked",
  );
  assert.deepEqual(await counts(), before);
  assert.equal((await archive.list()).objects.length, 0);
  assert.equal(rejected.status, 403);
  assert.equal((await post()).status, 403);
  await db
    .prepare("UPDATE organization_memberships SET status='active' WHERE id='race-owner'")
    .run();
  assert.equal((await post(other)).status, 403);
  // Pause a second withdrawn upload after its real put. Commit an authorized
  // delivery before the loser reaches D1, then verify exactly which key survived.
  await db
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status) VALUES('race-backup','org_tngo','backup@fixture.test',?,'owner','active')",
    )
    .bind("trigger:" + second)
    .run();
  const backup = await triggerFixtureLogin(dispatch, issuer, second);
  let winnerStatus;
  commitOther = async () => {
    const winner = await post(channelId, "no", backup.cookie);
    winnerStatus = winner.status;
    await winner.arrayBuffer();
    return new Response(null, { status: 204 });
  };
  const raced = await post(channelId, "race");
  assert.equal(winnerStatus, 201);
  assert.equal(raced.status, 403);
  assert.equal((await post()).status, 403);
  assert.equal((await post(channelId, "no", backup.cookie)).status, 200);
  await db
    .prepare("UPDATE organization_memberships SET status='active' WHERE id='race-owner'")
    .run();
  assert.equal((await post()).status, 200);
  const objects = (await archive.list()).objects;
  assert.equal(objects.length, 1);
  const winnerKey = await db
    .prepare("SELECT storage_key FROM media_uploads WHERE initiated_by=?")
    .bind("trigger:" + second)
    .first("storage_key");
  assert.equal(objects[0].key, winnerKey);
  assert.equal(digest(new Uint8Array(await (await archive.get(winnerKey)).arrayBuffer())), sha256);
  assert.equal((await post(other)).status, 403);
  const after = await counts();
  for (const key of Object.keys(before)) assert.equal(after[key], before[key] + 1);
});

test("withdrawn producer consent after archive copy removes only this attempt", async (t) => {
  const { send, saved, deps, raw } = await setup(t);
  const service = deps.env.TNGO_STUDIO_READER;
  const fetch = service.fetch;
  let confirmations = 0;
  service.fetch = async (req) => {
    const { op } = JSON.parse(decodeURIComponent(req.headers.get("x-export")));
    if (op === "confirm" && saved.size) {
      confirmations++;
      return new Response(null, { status: 403 });
    }
    return fetch(req);
  };
  assert.equal((await send()).status, 403);
  assert.equal(confirmations, 1);
  assert.equal(saved.size, 0);
  assert.equal(raw.prepare("SELECT count(*) AS n FROM media_uploads").get().n, 0);
  service.fetch = fetch;
  assert.equal((await send()).status, 201);
});

test("service response version, caption digest, redirects and missing service fail before retention", async (t) => {
  const { send, deps, saved, raw } = await setup(t);
  const service = deps.env.TNGO_STUDIO_READER;
  const fetch = service.fetch;
  for (const [target, header, status] of [
    ["manifest", "x-export-version", 409],
    ["srt", "x-caption-sha256", 422],
    ["video", "x-export-version", 409],
    ["manifest", "redirect", 503],
  ]) {
    service.fetch = async (req) => {
      const response = await fetch(req);
      const { op } = JSON.parse(decodeURIComponent(req.headers.get("x-export")));
      if (op === target) {
        if (header === "redirect") return Response.redirect("https://fixture.invalid/");
        response.headers.set(header, "0".repeat(64));
      }
      return response;
    };
    assert.equal((await send()).status, status);
  }
  delete deps.env.TNGO_STUDIO_READER;
  assert.equal((await send()).status, 503);
  assert.equal(saved.size, 0);
  assert.equal(raw.prepare("SELECT count(*) AS n FROM media_uploads").get().n, 0);
});
