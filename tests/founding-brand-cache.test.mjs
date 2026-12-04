import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

test("media approval and withdrawal invalidate every cached brand representation", async () => {
  const fixture = await studiosFixture();
  try {
    const { withBrandPageCache } = await load("worker/brand-page-cache.ts");
    const { publicPageKey } = await load(
      "worker/public-page-cache.ts",
      await load("app/viewport.ts"),
    );
    const db = {
      prepare: (sql) => fixture.raw.prepare(sql),
      batch: async (statements) =>
        statements.map((statement) => ({ success: true, results: statement.all() })),
    };
    const entries = new Map();
    const cache = {
      match: async (key) => entries.get(key.url)?.clone(),
      put: async (key, value) => {
        entries.set(key.url, value);
      },
    };
    const base = "https://tngo.local/brands/pof-usa";
    const requests = [
      new Request(base, { headers: { accept: "text/html" } }),
      new Request(base, { headers: { accept: "text/html", "sec-ch-ua-mobile": "?1" } }),
      new Request(base, { headers: { accept: "text/html", cookie: "preference=1" } }),
      new Request(base + ".rsc?_rsc=frame"),
    ];
    let renders = 0;
    async function visit(request) {
      const key = publicPageKey(request, "build");
      const work = [];
      const response = await withBrandPageCache(
        request,
        db,
        cache,
        "build",
        async () =>
          new Response(String(++renders), {
            headers: { "content-type": key.headers.get("accept") },
          }),
        (task) => work.push(task),
        key,
      );
      await Promise.all(work);
      return response.text();
    }
    for (const approvedAt of [null, "2026-11-27T00:00:00Z", null]) {
      if (renders) {
        const update = fixture.raw.prepare(
          "UPDATE official_channel_media SET public_approved_at = ? WHERE id = 'media_ui_fixture'",
        );
        assert.equal(update.run(approvedAt).changes, 1);
      }
      for (const request of requests) {
        const next = String(renders + 1);
        assert.equal(await visit(request), next);
        assert.equal(await visit(request), next);
      }
    }
    assert.equal(renders, 12);
  } finally {
    fixture.close();
  }
});
