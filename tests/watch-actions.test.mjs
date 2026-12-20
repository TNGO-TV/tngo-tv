import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(
    "PRAGMA foreign_keys=ON; CREATE TABLE official_channel_media(id TEXT PRIMARY KEY); INSERT INTO official_channel_media VALUES('published');",
  );
  raw.exec(
    await readFile(new URL("../drizzle/0076_watch_film_actions.sql", import.meta.url), "utf8"),
  );
  const db = {
    prepare: (sql) => ({
      bind: (...args) => ({
        first: async () => raw.prepare(sql).get(...args) ?? null,
        run: async () => raw.prepare(sql).run(...args),
      }),
    }),
  };
  const route = await load("app/api/v1/watch/[itemId]/actions/route.ts", {
    getD1: () => db,
    sha256Hex: async (value) => "hash:" + value,
    requireViewer: async (request) =>
      request.headers.has("x-test-viewer")
        ? { principal: { accountUserId: request.headers.get("x-test-viewer") }, response: null }
        : { response: new Response(null, { status: 401 }) },
    requireSameOrigin: (request) =>
      request.headers.get("origin") === "https://tngo.tv"
        ? null
        : new Response(null, { status: 403 }),
    getPublicWatchFilm: async (id) => (id === "published" ? { id } : null),
  });
  const context = (id) => ({ params: Promise.resolve({ itemId: id }) });
  const request = (body, viewer = "first", origin = "https://tngo.tv") =>
    new Request("https://tngo.tv/api/v1/watch/published/actions", {
      method: "PUT",
      headers: {
        origin,
        "content-type": "application/json",
        ...(viewer ? { "x-test-viewer": viewer } : {}),
      },
      body: JSON.stringify(body),
    });
  return { raw, route, context, request };
}
test("film actions persist per viewer, Hit/Miss are exclusive and Bunker toggles independently", async () => {
  const f = await fixture();
  try {
    const act = async (kind, active, viewer) => {
      const r = await f.route.PUT(f.request({ kind, active }, viewer), f.context("published"));
      assert.equal(r.status, 200);
      return r.json();
    };
    assert.deepEqual(await act("hit", true), { reaction: "hit", bunker: false, flipped: false });
    assert.deepEqual(await act("bunker", true), { reaction: "hit", bunker: true, flipped: false });
    assert.deepEqual(await act("miss", true), { reaction: "miss", bunker: true, flipped: false });
    assert.deepEqual(await act("miss", false), { reaction: null, bunker: true, flipped: false });
    assert.deepEqual(await act("bunker", false), { reaction: null, bunker: false, flipped: false });
    await act("hit", true, "second");
    const own = await f.route.GET(
      new Request("https://tngo.tv", { headers: { "x-test-viewer": "first" } }),
      f.context("published"),
    );
    assert.equal((await own.json()).reaction, null);
    assert.match(own.headers.get("cache-control"), /private, no-store/);
  } finally {
    f.raw.close();
  }
});
test("film actions reject anonymous, cross-origin, unpublished and malformed writes before mutation", async () => {
  const f = await fixture();
  try {
    for (const [request, id, status] of [
      [f.request({ kind: "hit", active: true }, null), "published", 401],
      [
        f.request({ kind: "hit", active: true }, "first", "https://attacker.test"),
        "published",
        403,
      ],
      [f.request({ kind: "hit", active: true }), "private", 404],
      [f.request({ kind: "other", active: true }), "published", 400],
      [f.request({ kind: "hit", active: 1 }), "published", 400],
    ])
      assert.equal((await f.route.PUT(request, f.context(id))).status, status);
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM watch_film_actions").get().n, 0);
  } finally {
    f.raw.close();
  }
});
