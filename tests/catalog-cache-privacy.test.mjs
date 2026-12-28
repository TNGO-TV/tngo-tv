import assert from "node:assert/strict";
import test from "node:test";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const origin = "https://tngo.tv";
const catalog = "/api/v1/catalog/home";
const publicPolicy = "public, s-maxage=30, stale-while-revalidate=120";
function verify(response, policy) {
  assert.equal(response.headers.get("cache-control"), policy);
  for (const header of ["cookie", "authorization"])
    assert.ok(response.headers.get("vary")?.toLowerCase().split(/, */).includes(header));
}
async function fixture(t) {
  const rendered = [];
  const entries = new Map(),
    calls = [],
    pending = [];
  const cache = {
    match: async (key) => {
      calls.push("read");
      return entries.get(key.url)?.clone();
    },
    put: async (key, response) => {
      assert.deepEqual([...key.headers], []);
      calls.push("write");
      entries.set(key.url, response);
    },
  };
  const old = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: cache } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, "caches", old);
    else delete globalThis.caches;
  });
  let renders = 0,
    status = 200,
    extra = {};
  const { default: worker } = await loadD1Module("worker/index.ts", {
    applySecurityHeaders: () => {},
    issueCsrfToken: undefined,
    getCustomerContext: () => ({ user: { accountUserId: "synthetic-member" } }),
    getAccess: async () => ({ level: "member" }),
    ownerBackup: async () => null,
    handleCustomerAuthentication: (_r, _e, next) => next(),
    withPageRecovery: (_r, next) => next(),
    handler: {
      fetch: async (r) => {
        renders++;
        rendered.push(r.url);
        const api = new URL(r.url).pathname === catalog;
        return new Response(
          r.method === "HEAD" ? null : r.headers.get("cookie") || String(renders),
          { status, headers: { "content-type": api ? "application/json" : "text/html", ...extra } },
        );
      },
    },
  });
  return {
    entries,
    rendered,
    calls,
    change: (s, h) => {
      status = s;
      extra = h;
    },
    async get(path, headers = {}, method = "GET") {
      const response = await worker.fetch(
        new Request(origin + path, {
          headers: {
            accept: path.startsWith(catalog) ? "application/json" : "text/html",
            ...headers,
          },
          method,
        }),
        { DB: { prepare: () => ({ first: async () => ({ version: 1 }) }) } },
        { waitUntil: (p) => pending.push(p) },
      );
      await Promise.all(pending.splice(0));
      return response;
    },
  };
}
for (const path of ["/", "/brands", "/brands/test", catalog + "?limit=5"]) {
  test("Worker isolates two members after anonymous fill " + path, async (t) => {
    const f = await fixture(t);
    const first = await f.get(path);
    verify(first, publicPolicy);
    const body = await first.text();
    assert.equal(f.entries.size, 1);
    const before = f.calls.length;
    for (const cookie of [
      "session=one",
      "session=two",
      "preview=yes",
      "ambiguous",
      "_ga=ok, session=one",
    ]) {
      const res = await f.get(path, { cookie });
      verify(res, "private, no-store");
      assert.equal(await res.text(), cookie);
    }
    for (const headers of [
      { authorization: "" },
      { "x-tervory-user": "one" },
      { "cf-access-jwt-assertion": "one" },
      { "oai-authenticated-user-id": "two" },
      { rsc: "1" },
      { "accept-language": "fr" },
      { origin: "https://other.example" },
      { range: "bytes=0-5" },
    ]) {
      verify(await f.get(path, headers), "private, no-store");
    }
    verify(await f.get(path + (path.includes("?") ? "&" : "?") + "unknown=1"), "private, no-store");
    assert.equal(f.calls.length, before);
    const hit = await f.get(path + (path.includes("?") ? "&" : "?") + "utm_source=test");
    assert.equal(await hit.text(), body);
    assert.equal(f.calls.at(-1), "read");
    assert.equal((await f.get(path, {}, "HEAD")).body, null);
    assert.equal(f.entries.size, 1);
  });
}
test("public keys isolate phone and desktop and strip tracking before rendering", async (t) => {
  const f = await fixture(t);
  const desktop = await f.get("/?utm_source=secret-canary");
  const phone = await f.get("/", { "sec-ch-ua-mobile": "?1" });
  assert.notEqual(await desktop.text(), await phone.text());
  assert.deepEqual(f.rendered, [origin + "/", origin + "/"]);
  assert.equal(f.entries.size, 2);
  for (const key of f.entries.keys()) assert.doesNotMatch(key, /canary|utm_source/);
});
test("Worker rejects unsafe responses and HEAD never poisons GET", async (t) => {
  const f = await fixture(t);
  await f.get("/brands", {}, "HEAD");
  for (const [status, h] of [
    [200, { "set-cookie": "test=1" }],
    [200, { "cache-control": "private" }],
    [200, { "cache-control": "no-store" }],
    [200, { vary: "*" }],
    [404, {}],
    [503, {}],
  ]) {
    f.change(status, h);
    verify(await f.get("/brands"), "private, no-store");
  }
  assert.equal(f.calls.includes("write"), false);
});
test("catalogue handler paginates public metadata without progress, credentials or private cursors", async (t) => {
  const { studiosFixture } = await import("./helpers/studios-fixture.mjs");
  const f = await studiosFixture();
  t.after(() => f.close());
  const { GET } = await loadD1Module("app/api/v1/catalog/home/route.ts", {
    getD1: () => f.db,
    getCustomerContext: () => null,
  });
  for (const [query, headers] of [
    ["?cursor=viewer_scope", {}],
    ["?limit=4&limit=2", {}],
    ["", { cookie: "preview=1" }],
    ["", { authorization: "bad" }],
    ["", { "x-tervory-user": "one" }],
  ]) {
    const res = await GET(new Request(origin + catalog + query, { headers }));
    assert.equal(res.status, 401);
    verify(res, "private, no-store");
  }
  const res = await GET(new Request(origin + catalog + "?limit=2"));
  verify(res, publicPolicy);
  assert.equal(res.status, 200);
  assert.doesNotMatch(await res.text(), /continue-watching|accountUserId/);
});
test("only catalogue reads can enter the visitor path", async () => {
  const { routeAccess } = await loadD1Module("lib/domain/access.ts");
  for (const method of ["GET", "HEAD"]) assert.equal(routeAccess(catalog, method), "visitor");
  for (const method of ["POST", "PUT", "DELETE", "PATCH"])
    assert.equal(routeAccess(catalog, method), "member_unverified");
  assert.equal(routeAccess("/api/v1/watch/progress", "GET"), "member_unverified");
});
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
for (const schema of ["full journal", "through 0254"]) {
  test(
    "built HTTPS Worker isolates viewer progress twice after guest fill and refreshes HTML CSP: " +
      schema,
    async (t) => {
      const { startCheckerWorker, checkerAccountId, checkerSubject } =
        await import("./helpers/trigger-page-worker.mjs");
      const { triggerFixtureLogin } = await import("./support/trigger-identity-fixture.mjs");
      const { get } = await import("node:https");
      const members = ["fixture_alice", "fixture_bob"].map((id) => ({
        route: "/",
        identity: { id, email: id + "@tngo.test" },
      }));
      const start = () =>
        startCheckerWorker(
          process.cwd(),
          members,
          {},
          {
            seedDatabase(db) {
              if (schema === "through 0254") {
                assert.equal(
                  db
                    .prepare(
                      "SELECT COUNT(*) AS n FROM pragma_table_info('watch_time_sessions') WHERE name='last_event_id'",
                    )
                    .get().n,
                  0,
                );
                assert.equal(
                  db
                    .prepare(
                      "SELECT COUNT(*) AS n FROM pragma_table_info('account_deletions') WHERE name='lease_until'",
                    )
                    .get().n,
                  0,
                );
              }
              const now = "2026-12-15T00:00:00Z";
              for (const id of ["one", "two", "hidden"])
                seedEpisode(db, id, {
                  updatedAt: now,
                  createdAt: now,
                  rightsConfirmed: id === "hidden" ? 0 : 1,
                });
              members.forEach((m, i) =>
                db
                  .prepare(
                    "INSERT INTO playback_progress(id,user_email,account_user_id,episode_id,position_ms,duration_ms,completed,last_event_id,occurred_at,updated_at) VALUES(?,'',?,'one',?,600000,0,?,?,?)",
                  )
                  .run("pp" + i, checkerAccountId(m.identity), 10000 * (i + 1), "ev" + i, now, now),
              );
            },
          },
        );
      let w;
      if (schema === "full journal") w = await start();
      else {
        const { mkdtemp, mkdir, symlink, readdir, rm } = await import("node:fs/promises");
        const { tmpdir } = await import("node:os");
        const { join, resolve } = await import("node:path");
        // A second, disposable project mounts the unchanged bundle at the deployed
        // migration boundary. The full-journal Trigger test remains independent.
        const project = await mkdtemp(join(tmpdir(), "catalog-0254-"));
        t.after(() => rm(project, { recursive: true, force: true }));
        await symlink(resolve("dist"), join(project, "dist"), "dir");
        const ledger = join(project, "drizzle");
        await mkdir(ledger);
        const files = (await readdir("drizzle"))
          .filter((name) => /^\d{4}_.+\.sql$/.test(name) && name.slice(0, 4) <= "0254")
          .sort();
        assert.equal(files.length, 164);
        assert.equal(files.at(-1), "0254_shop_hotspots.sql");
        for (const name of files) await symlink(resolve("drizzle", name), join(ledger, name));

        // The native Trigger fixture resolves its bundle and migrations from cwd.
        // Only switch during setup in this test file's isolated Node process.
        const previous = process.cwd();
        try {
          process.chdir(project);
          w = await start();
        } finally {
          process.chdir(previous);
        }
      }
      t.after(() => w.close());
      const local = await w.runtime.ready;
      assert.equal(local.hostname, "127.0.0.1");
      const read = (path, headers = {}, method = "GET") =>
        new Promise((resolve, reject) => {
          get(
            new URL(path, local),
            {
              ca: w.httpsCert,
              servername: "tngo.tv",
              method,
              headers: {
                host: "tngo.tv",
                accept: path.startsWith("/api") ? "application/json" : "text/html",
                ...headers,
              },
            },
            (res) => {
              const chunks = [];
              res
                .on("data", (chunk) => chunks.push(chunk))
                .on("error", reject)
                .on("end", () =>
                  resolve({
                    status: res.statusCode,
                    headers: new Headers(res.headers),
                    body: Buffer.concat(chunks).toString(),
                  }),
                );
            },
          ).on("error", reject);
        });
      const sessions = [];
      for (const m of members)
        sessions.push(
          (await triggerFixtureLogin(w.dispatch, w.issuer, checkerSubject(m.identity))).cookie,
        );
      const first = await read(catalog + "?utm_campaign=a");
      assert.equal(first.status, 200);
      verify(first, publicPolicy);
      assert.equal(first.headers.get("x-tngo-edge"), "miss");
      const guest = JSON.parse(first.body);
      assert.deepEqual(
        guest.rails.map((r) => r.id),
        ["tngo-originals"],
      );
      assert.deepEqual(guest.rails[0].items.map((item) => item.id).sort(), ["one", "two"]);
      assert.ok(
        guest.rails[0].items.every((item) => item.resumePositionSeconds === 0 && !item.completed),
      );
      for (let pass = 0; pass < 2; pass++) {
        for (const [i, cookie] of sessions.entries()) {
          const response = await read(catalog, { cookie });
          assert.equal(response.status, 200);
          verify(response, "private, no-store");
          assert.equal(response.headers.has("x-tngo-edge"), false);
          assert.equal(
            JSON.parse(response.body).rails[0].items[0].resumePositionSeconds,
            10 * (i + 1),
          );
        }
        const hit = await read(catalog);
        assert.equal(hit.headers.get("x-tngo-edge"), "hit");
        assert.equal(hit.body, first.body);
      }
      const page = await read(catalog + "?limit=1");
      verify(page, publicPolicy);
      const result = JSON.parse(page.body);
      assert.equal(result.nextCursor, "public-1");
      const next = await read(catalog + "?limit=1&cursor=" + result.nextCursor);
      verify(next, publicPolicy);
      const last = JSON.parse(next.body);
      assert.equal(last.nextCursor, null);
      assert.deepEqual(
        [result, last].flatMap((x) => x.rails[0].items.map((item) => item.id)).sort(),
        ["one", "two"],
      );
      await w.localDatabase
        .prepare("DELETE FROM memberships WHERE account_user_id = ?")
        .bind(checkerAccountId(members[0].identity))
        .run();
      const expired = await read(catalog, { cookie: sessions[0] });
      assert.equal(expired.status, 403);
      verify(expired, "private, no-store");
      assert.equal(expired.headers.has("x-tngo-edge"), false);
      const pageOne = JSON.parse((await read(catalog + "?limit=1")).body);
      assert.equal(pageOne.nextCursor, "public-1");
      const pageTwo = JSON.parse((await read(catalog + "?cursor=public-1&limit=1")).body);
      assert.equal(pageTwo.nextCursor, null);
      assert.notEqual(pageOne.rails[0].items[0].id, pageTwo.rails[0].items[0].id);
      const head = await read(catalog, {}, "HEAD");
      assert.equal(head.status, 200);
      assert.equal(head.body, "");
      assert.equal(head.headers.get("x-tngo-edge"), "hit");
      for (const headers of [
        { cookie: "ambiguous" },
        { authorization: "invalid" },
        { "x-tervory-user": "synthetic" },
      ]) {
        const r = await read(catalog, headers);
        assert.equal(r.status, 401);
        verify(r, "private, no-store");
        assert.equal(r.headers.has("x-tngo-edge"), false);
      }
      for (const path of ["/", "/brands"]) {
        const seen = new Set();
        for (const headers of [{}, {}, ...sessions.map((cookie) => ({ cookie }))]) {
          const r = await read(path, headers);
          assert.equal(r.status, 200);
          assert.match(r.headers.get("cache-control"), /private, no-store/);
          assert.equal(r.headers.has("x-tngo-edge"), false);
          const nonce = r.headers.get("content-security-policy")?.match(/'nonce-([^']+)'/)?.[1];
          assert.ok(nonce && r.body.includes('nonce="' + nonce + '"'));
          assert.ok(!seen.has(nonce));
          seen.add(nonce);
        }
      }
    },
  );
}
