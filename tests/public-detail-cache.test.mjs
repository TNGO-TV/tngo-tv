import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const { cachedPublicPage } = await load(
  "worker/public-page-cache.ts",
  await load("app/viewport.ts"),
);
const routes = [
  "/news/published-article",
  "/calendar/event_123",
  "/watch",
  "/watch/films/film_123",
  "/creators/channel",
  "/academy/courses/course",
  "/academy/courses/course/preview/lesson_123",
  "/academy/upcoming/course",
  "/academy/teach",
  "/academy/teach/onboarding/account",
  "/academy/advanced-skills",
  "/academy/firearms-101",
  "/academy/gunsmith",
  "/academy/skills-and-training",
  "/academy/sport-shooting",
  "/shop/product",
];

function harness() {
  const entries = new Map();
  let generation = 1,
    renders = 0,
    reads = 0;
  const cache = {
    match: async (key) => entries.get(key.url)?.clone(),
    put: async (key, value) => entries.set(key.url, value),
  };
  const db = {
    withSession(hint) {
      assert.equal(hint, "first-primary");
      return {
        prepare: () => ({
          first: async () => {
            reads++;
            return { version: generation };
          },
        }),
      };
    },
  };
  return {
    publish() {
      generation++;
    },
    reads: () => reads,
    async visit(path, rsc, headers = {}, build = "build-1") {
      const type = rsc ? "text/x-component" : "text/html";
      const request = new Request("https://tngo.tv" + path + (rsc ? ".rsc?_rsc=navigation" : ""), {
        headers: { accept: type, ...(rsc && { rsc: "1" }), ...headers },
      });
      const pending = [];
      const response = await cachedPublicPage(
        request,
        cache,
        build,
        async () => new Response(String(++renders), { headers: { "content-type": type } }),
        (task) => pending.push(task),
        Date.now(),
        db,
      );
      await Promise.all(pending);
      return response;
    },
  };
}

for (const path of routes)
  test(`only signed-out ${path} variants share a build and publication generation`, async () => {
    const edge = harness();
    for (const rsc of [false, true]) {
      const first = await edge.visit(path, rsc);
      assert.equal(first.headers.get("x-tngo-edge"), "miss");
      assert.equal(await (await edge.visit(path, rsc)).text(), await first.text());
      const before = edge.reads();
      for (const headers of [
        { cookie: "ph_analytics=one; __session=private" },
        { cookie: "__session_tenant=private" },
        { cookie: "__session" },
        { cookie: "session=private" },
        { cookie: "unknown_session=private" },
        { authorization: "Bearer private" },
        { "oai-authenticated-user-id": "user" },
        { "oai-authenticated-user-email": "viewer@example.org" },
      ]) {
        const response = await edge.visit(path, rsc, headers);
        assert.equal(response.headers.get("x-tngo-edge"), null);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
      }
      assert.equal(edge.reads(), before);
      edge.publish();
      assert.equal((await edge.visit(path, rsc)).headers.get("x-tngo-edge"), "miss");
      assert.equal((await edge.visit(path, rsc, {}, "build-2")).headers.get("x-tngo-edge"), "miss");
    }
  });

test("private journeys and distinct RSC navigation headers stay isolated", async () => {
  const edge = harness();
  for (const path of [
    "/shop/orders",
    "/shop/cart",
    "/creators/onboarding",
    "/academy/library",
    "/academy/learn/course",
    "/academy/purchase/course",
    "/academy/certificates/certificate",
    "/academy/teach/onboarding",
  ]) {
    for (const rsc of [false, true])
      assert.equal((await edge.visit(path, rsc)).headers.get("x-tngo-edge"), null);
  }
  assert.equal(edge.reads(), 0);
  for (const header of [
    "next-router-state-tree",
    "x-vinext-mounted-slots",
    "x-vinext-rsc-render-mode",
    "x-vinext-interception-context",
  ]) {
    for (const value of ["first", "second"]) {
      assert.equal(
        (await edge.visit("/news/article", true, { [header]: value })).headers.get("x-tngo-edge"),
        "miss",
      );
    }
  }
});

test("publication, approval, price and withdrawal writes advance the affected generation transactionally", async () => {
  const tables = {
    home: ["home_media"],
    news: ["news_articles"],
    calendar: ["events"],
    shop: ["shop_products"],
    academy: [
      "course_channels",
      "courses",
      "lessons",
      "course_sections",
      "course_reviews",
      "enrolments",
    ],
    media: ["official_channel_media_presentation", "brand_flare_reactions"],
  };
  const db = new DatabaseSync(":memory:");
  try {
    for (const table of Object.values(tables).flat())
      db.exec(`CREATE TABLE ${table}(id INTEGER PRIMARY KEY, value INTEGER)`);
    db.exec(
      await readFile(new URL("../drizzle/0155_public_page_revisions.sql", import.meta.url), "utf8"),
    );
    for (const [group, names] of Object.entries(tables)) {
      const revision = () => db.prepare(`SELECT ${group} AS v FROM public_page_revisions`).get().v;
      for (const table of names) {
        for (const sql of [
          `INSERT INTO ${table} VALUES(1,1)`,
          `UPDATE ${table} SET value=2`,
          `DELETE FROM ${table}`,
        ]) {
          const previous = revision();
          db.exec("BEGIN");
          db.exec(sql);
          assert.equal(revision(), previous + 1, sql);
          db.exec("ROLLBACK");
          assert.equal(revision(), previous, sql);
          db.exec(sql);
          assert.equal(revision(), previous + 1, sql);
        }
      }
    }
  } finally {
    db.close();
  }
});
