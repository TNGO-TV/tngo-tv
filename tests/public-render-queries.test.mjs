import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

function database() {
  const raw = new DatabaseSync(":memory:");
  let reads = 0;
  const db = { prepare(sql) {
    const statement = raw.prepare(sql);
    function bound(args) {
      return { all: async () => { reads++; return { results: statement.all(...args) }; },
        first: async () => { reads++; return statement.get(...args); }, bind: (...values) => bound(values) };
    }
    return bound([]);
  } };
  return { raw, db, count: () => reads };
}

test("course cards fetch published lesson totals and channel names in one read", async () => {
  const { raw, db, count } = database();
  try {
    raw.exec(`CREATE TABLE course_channels(id TEXT, name TEXT);
      CREATE TABLE courses(id TEXT, slug TEXT, title TEXT, channel_id TEXT, organization_id TEXT, status TEXT, price_minor INTEGER);
      CREATE TABLE lessons(id TEXT, course_id TEXT, status TEXT, duration_seconds INTEGER);
      INSERT INTO course_channels VALUES ('c','Channel');
      INSERT INTO courses VALUES ('a','a','A','c','org_tngo','published',0),('b','b','B','c','org_tngo','published',400),
        ('private','private','Private','c','org_tngo','draft',0), ('other','other','Other','c','outside','published',0);
      INSERT INTO lessons VALUES ('l1','a','published',61),('l2','a','draft',900);`);
    const { listD1PublishedCourses } = await load("lib/server/academy-d1.ts", { getD1: () => db });
    const cards = await listD1PublishedCourses("c");
    assert.equal(count(), 1);
    assert.deepEqual(cards.map(c => [c.id, c.lessonCount, c.estimatedDurationMinutes, c.academyChannelName, c.priceMinor]),
      [["a", 1, 2, "Channel", 0], ["b", 0, null, "Channel", 400]]);
  } finally { raw.close(); }
});

test("news keeps fifty editions per section even when recent editions all belong to one section", async () => {
  const { raw, db, count } = database();
  try {
    raw.exec(`CREATE TABLE news_articles(slug TEXT, series, headline, blurb, lead_story, edition_date, hero_image_url, hero_image_key,
      hero_width, hero_height, image_alt, image_credit, story_ids_json, flare_ids_json, section, sub_category, review_film_id, brand_slug,
      published_at, updated_at);`);
    const insert = raw.prepare("INSERT INTO news_articles(slug,section,edition_date) VALUES(?,?,?)");
    for (let index = 0; index < 55; index++) insert.run(String(index), "sport", 100 + index);
    insert.run("lead", "feature", 1);
    const { listHomeNewsArticles } = await load("lib/server/news.ts", { getD1: () => db });
    const editions = await listHomeNewsArticles();
    assert.equal(count(), 1); assert.equal(editions.length, 51);
    assert.equal(editions[0].slug, "54"); assert.equal(editions.at(-1).slug, "lead");
  } finally { raw.close(); }
});

test("public pages keep the account SDK and analytics off the initial render", async () => {
  const { publicBrowsingPage } = await load("lib/domain/public-browsing.ts");
  for (const path of ["/", "/news/article", "/calendar/event", "/brands/channel", "/watch/films/film",
    "/creators/channel", "/academy/courses/course", "/shop/product"]) assert.equal(publicBrowsingPage(path), true, path);
  for (const path of ["/account", "/sign-in", "/shop/cart", "/shop/orders", "/academy/purchase/course",
    "/academy/learn/course", "/studio/commerce"]) assert.equal(publicBrowsingPage(path), false, path);
});

test("the Brands entry control works before hydration and with storage disabled", async () => {
  const { runInNewContext } = await import("node:vm");
  const { nativeBrandsEntry } = await load("app/brands/native-entry.ts");
  for (const initial of ["fresh", "confirmed", "unavailable"]) {
    const events = new Map();
    const window = {};
    let saved = initial === "confirmed" ? "yes" : null;
    const storage = {
      getItem() { if (initial === "unavailable") throw Error("Unavailable"); return saved; },
      setItem(_name, value) { if (initial === "unavailable") throw Error("Unavailable"); saved = value; },
    };
    const button = { disabled: true, addEventListener: (name, handle) => events.set(name, handle) };
    const focusTarget = { focus() {} };
    const gate = {
      open: true, querySelector: tag => tag === "button" ? button : focusTarget,
      close() { this.open = false; }, showModal() { this.open = true; },
      addEventListener: (name, handle) => events.set(name, handle),
    };
    const document = { querySelector: selector => selector.includes("dialog") ? gate : focusTarget };
    runInNewContext(`(${nativeBrandsEntry.toString()})()`, { document, window, sessionStorage: storage });
    if (initial !== "confirmed") {
      assert.equal(gate.open, true); assert.equal(button.disabled, false);
      let cancelled = false;
      events.get("cancel")({ preventDefault() { cancelled = true; } });
      assert.equal(cancelled, true);
      events.get("click")();
    }
    assert.equal(gate.open, false);
    assert.equal(window.tngoAgeConfirmed, true);
    if (initial !== "unavailable") assert.equal(saved, "yes");
  }
});
