import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { studiosFixture, load } from "./helpers/studios-fixture.mjs";

const image = await load("lib/domain/news-image.ts");
const news = await load("lib/domain/news.ts", image);
const photo = await load("lib/server/news-photo.ts", image);
const sync = await load("lib/server/news-sync.ts", { ...news, ...image });
const schedule = await load("lib/server/news-schedule.ts");
const cache = await load(
  "worker/public-page-cache.ts",
  await load("app/viewport.ts"),
);
const input = {
  slug: "monday-muse-edition",
  headline: "Editorial fixture",
  blurb: "Standfirst",
  series: "monday-muse",
  section: "feature",
  brandSlug: "",
  imageAlt: "Image description",
  imageCredit: "Credit",
  body: [{ type: "p", text: "Paragraph" }],
};
const hero = {
  key: "monday-muse-edition/0123456789abcdef0123456789abcdef/1920.webp",
  width: 1920,
  height: 1080,
};
const rich = (s) => [{ plain_text: s }];
const sourceId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

async function setup(t) {
  const fixture = await studiosFixture();
  t.after(fixture.close);
  const reads = await load("lib/server/news.ts", {
    ...news,
    getD1: () => fixture.db,
  });
  const studio = await load("lib/server/newsroom.ts", {
    ...news,
    ...reads,
    ...schedule,
    getD1: () => fixture.db,
    launchManufacturerChannels: [{ slug: "pof-usa" }],
  });
  const rss = await load("app/news/rss.xml/route.ts", {
    ...news,
    ...reads,
    env: {
      BUCKET: {
        head: async () => ({
          size: 4000,
          httpMetadata: { contentType: "image/webp" },
        }),
      },
    },
  });
  return { ...fixture, reads, studio, rss };
}
function imageStorage() {
  const objects = new Map();
  return {
    objects,
    BUCKET: {
      put: async (k, data) =>
        objects.set(k, Buffer.from(await new Response(data).arrayBuffer())),
      get: async (k) => (objects.has(k) ? new Response(objects.get(k)) : null),
    },
    IMAGES: {
      input: (stream) => ({
        transform: (options) => ({
          output: async ({ format }) => {
            assert.equal(format, "image/webp");
            assert.equal(options.fit, "cover");
            const bytes = await sharp(
              Buffer.from(await new Response(stream).arrayBuffer()),
            )
              .resize(options.width, options.height, { fit: "cover" })
              .webp()
              .toBuffer();
            return { response: () => new Response(bytes) };
          },
        }),
      }),
    },
  };
}
function notionImport(f, storage, bytes, slug = input.slug) {
  const props = {
    Headline: { title: rich("Imported headline") },
    Slug: { rich_text: rich(slug) },
    "Edition date": { date: { start: "2026-11-21" } },
    "Hero image URL": { url: "https://files.example.org/photo.png" },
    Status: { select: { name: "Approved" } },
  };
  const fetchImpl = async (url, opts) => {
    if (url.endsWith("/query"))
      return Response.json({
        results: url.includes(
          news.findSeries("monday-muse").source.dataSourceId,
        )
          ? [{ id: sourceId, properties: props }]
          : [],
      });
    if (url.includes("/children"))
      return Response.json({
        results: [
          { type: "paragraph", paragraph: { rich_text: rich("Body") } },
        ],
      });
    if (url === props["Hero image URL"].url) return new Response(bytes);
    assert.equal(opts.method, "PATCH");
    return Response.json({});
  };
  return sync.syncNewsFromNotion({
    db: f.db,
    token: "fixture",
    mode: "live",
    minIntervalSeconds: 0,
    fetchImpl,
    preparePhoto: (slug, b) => photo.prepareNewsPhoto(storage, slug, b),
    storeImage: storage.BUCKET.put,
  });
}
const pixels = (width, height) =>
  sharp({ create: { width, height, channels: 3, background: "#456789" } })
    .png()
    .toBuffer();

test("an incomplete workflow migration never exposes Studio drafts through a legacy read", async (t) => {
  const f = await setup(t);
  f.raw.exec("DROP VIEW published_news");
  const [draft] = await f.studio.studioArticles();
  assert.equal(await f.reads.getNewsArticle(draft.slug), null);
  assert.deepEqual(await f.reads.listNewsSlugs(), []);
  assert.deepEqual(await f.reads.listNewsArticles(), []);
});

test("the approved copy deck opens as four private Studio drafts with only the eligible brand photos", async (t) => {
  const f = await setup(t);
  const deck = await readFile(new URL("../docs/copy/tngo-copy-deck.md", import.meta.url), "utf8");
  assert.match(deck, /^Status: Approved\b/);
  const drafts = await f.studio.studioArticles();
  assert.deepEqual(drafts.map(d => d.brandSlug).sort(), [
    "archon-firearms", "grayboe-rifle-stocks", "hardy-rifles", "pof-usa",
  ]);
  for (const draft of drafts) {
    const article = await f.studio.studioArticle(draft.slug);
    assert.equal(article.state, "Draft");
    assert.equal(article.source, "studio");
    assert.equal(article.series, "brand-spotlight");
    assert.ok(deck.includes(article.headline) && deck.includes(article.blurb));
    for (const block of JSON.parse(article.bodyJson)) {
      assert.ok(deck.includes(block.spans[0].t));
      assert.doesNotMatch(block.spans[0].t, /\[owner|Lead photo:/i);
    }
    assert.match(article.editorNote, /Lead photo:/);
    assert.equal(await f.reads.getNewsArticle(article.slug), null);
  }
  const storage = imageStorage();
  const requested = [];
  const env = { ...storage, DB: f.db, ASSETS: { fetch: async request => {
    const path = new URL(request.url).pathname;
    requested.push(path);
    return new Response(await readFile(new URL("../public" + path, import.meta.url)));
  } } };
  await photo.prepareLaunchDraftPhotos(env);
  await photo.prepareLaunchDraftPhotos(env);
  assert.deepEqual(requested, ["/hardy/carbon-hunter-hero.webp", "/brands/archon/media/archon-pistol-lineup-red-wide.webp"]);
  for (const article of await f.studio.studioArticles()) {
    const eligible = ["hardy-rifles", "archon-firearms"].includes(article.brandSlug);
    assert.equal(!!article.heroImageKey, eligible);
    assert.equal(article.state, "Draft");
  }
  assert.deepEqual(await f.reads.listNewsSlugs(), []);
});

test("Notion imports a 3:2 original and three 16:9 WebPs, logs portrait rejection, and repairs stored originals", async (t) => {
  const f = await setup(t),
    storage = imageStorage(),
    bytes = await pixels(2400, 1600);
  const result = await notionImport(f, storage, bytes);
  assert.deepEqual(result.imported, [input.slug], JSON.stringify(result));
  const a = await f.reads.getNewsArticle(input.slug);
  for (const width of image.HERO_WIDTHS) {
    const info = await sharp(
      storage.objects.get(
        "news/hero/" + photo.variantKey(a.heroImageKey, width),
      ),
    ).metadata();
    assert.deepEqual(
      [info.format, info.width, info.height],
      ["webp", width, (width * 9) / 16],
    );
  }
  assert.deepEqual(
    [...storage.objects].find(([k]) => k.startsWith("news/original/"))[1],
    bytes,
  );
  const failed = await notionImport(f, storage, await pixels(1200, 2000));
  assert.match(failed.skipped[0].reason, /landscape/);
  assert.deepEqual(failed.imported, []);
  assert.match(
    f.raw.prepare("SELECT last_error FROM news_sync_state").get().last_error,
    /landscape/,
  );
  await storage.BUCKET.put("news/hero/old.jpg", bytes);
  f.raw
    .prepare(
      "UPDATE news_articles SET hero_image_key='old.jpg',hero_width=2400,hero_height=1600",
    )
    .run();
  await photo.backfillNewsPhoto({ ...storage, DB: f.db });
  assert.equal((await f.reads.getNewsArticle(input.slug)).heroWidth, 1920);
});

test("drafts and reviews stay private through pages, feeds and cache transitions", async (t) => {
  const f = await setup(t);
  let article = await f.studio.saveStudioDraft(input, hero);
  const entries = new Map(),
    pending = [];
  const store = {
    match: async (k) => entries.get(k.url)?.clone(),
    put: async (k, v) => entries.set(k.url, v),
  };
  const routes = [
    "/",
    "/news",
    "/news/latest",
    "/news/" + input.slug,
    "/news/" + input.slug + ".rsc?_rsc=v",
  ];
  async function checkKeys() {
    for (const path of routes) {
      const rsc = path.includes(".rsc");
      await cache.cachedPublicPage(
        new Request("https://tngo.tv" + path, {
          headers: { accept: rsc ? "text/x-component" : "text/html" },
        }),
        store,
        "build",
        async () =>
          path === "/news/latest"
            ? new Response(null, {
                status: 302,
                headers: { location: "https://tngo.tv/news" },
              })
            : new Response("frame", {
                headers: {
                  "content-type": rsc ? "text/x-component" : "text/html",
                },
              }),
        (p) => pending.push(p),
        Date.now(),
        f.db,
      );
    }
    await Promise.all(pending.splice(0));
    return entries.size;
  }
  const advance = async (state, role = "writer") => {
    article = await f.studio.transitionArticle(
      article.slug,
      article.version,
      state,
      role,
    );
  };
  const visible = async (yes) => {
    assert.equal(!!(await f.reads.getNewsArticle(input.slug)), yes);
    assert.equal((await f.reads.listNewsArticles()).length, Number(yes));
    assert.equal((await f.reads.listNewsSlugs()).includes(input.slug), yes);
    assert.equal(
      (
        await (
          await f.rss.GET(new Request("https://tngo.tv/news/rss.xml"))
        ).text()
      ).includes(input.slug),
      yes,
    );
  };
  await visible(false);
  assert.equal(await checkKeys(), routes.length);
  await advance("In review");
  await visible(false);
  await assert.rejects(() => advance("Approved", "owner"), /editor/);
  await assert.rejects(() => advance("Approved"), /editor/);
  await advance("Approved", "editor");
  await visible(false);
  await advance("Published");
  await visible(true);
  assert.equal(await checkKeys(), routes.length * 2);
  await advance("Unpublished");
  await visible(false);
  assert.equal(await checkKeys(), routes.length * 3);
});
test("the two sources refuse slug collisions and a conflicting Notion rename retains its published row", async (t) => {
  const f = await setup(t),
    storage = imageStorage(),
    bytes = await pixels(1920, 1080);
  await f.studio.saveStudioDraft(input, hero);
  assert.match(
    (await notionImport(f, storage, bytes)).skipped[0].reason,
    /slug/,
  );
  assert.equal((await f.studio.studioArticle(input.slug)).state, "Draft");
  const other = "monday-muse-other";
  assert.deepEqual((await notionImport(f, storage, bytes, other)).imported, [
    other,
  ]);
  assert.match(
    (await notionImport(f, storage, bytes)).skipped[0].reason,
    /slug/,
  );
  await assert.rejects(
    () => f.studio.saveStudioDraft({ ...input, slug: other }, hero),
    /slug/,
  );
  await assert.rejects(
    () => f.studio.saveStudioDraft({ ...input, slug: other, version: 1 }, hero),
    /another source/,
  );
  assert.equal(
    (await f.reads.getNewsArticle(other)).headline,
    "Imported headline",
  );
});
test("approved scheduled articles become visible only when due and obsolete saves cannot overwrite them", async (t) => {
  const f = await setup(t);
  let a = await f.studio.saveStudioDraft(input, hero);
  a = await f.studio.transitionArticle(
    a.slug,
    a.version,
    "In review",
    "writer",
  );
  a = await f.studio.transitionArticle(a.slug, a.version, "Approved", "editor");
  a = await f.studio.transitionArticle(
    a.slug,
    a.version,
    "Published",
    "editor",
    new Date(Date.now() + 60000).toISOString(),
  );
  assert.equal(a.state, "Approved");
  assert.equal(await f.reads.getNewsArticle(a.slug), null);
  f.raw
    .prepare(
      "UPDATE news_articles SET scheduled_at='2020-01-01T00:00:00.000Z' WHERE slug=?",
    )
    .run(a.slug);
  assert.ok(await f.reads.getNewsArticle(a.slug));
  await schedule.publishScheduledNews(f.db);
  assert.equal((await f.studio.studioArticle(a.slug)).state, "Published");
  await assert.rejects(
    () => f.studio.saveStudioDraft({ ...input, version: 1 }),
    /draft changed/,
  );
});

test("brand rows are isolated and related news prefers series before brand", async (t) => {
  const f = await setup(t);
  const publish = async (slug, series, brand) => {
    let a = await f.studio.saveStudioDraft(
      { ...input, slug, series, brandSlug: brand },
      hero,
    );
    for (const state of ["In review", "Approved", "Published"]) {
      a = await f.studio.transitionArticle(a.slug, a.version, state, "editor");
    }
    return a;
  };
  const current = await publish("spotlight-one", "brand-spotlight", "pof-usa");
  const series = await publish("spotlight-two", "brand-spotlight", "");
  const brand = await publish("sport-one", "sport", "pof-usa");
  await publish("industry-one", "industry-watch", "");
  assert.deepEqual(
    (await f.reads.relatedNews(current, 3)).map((a) => a.slug),
    [series.slug, brand.slug],
  );
  assert.deepEqual(
    new Set(
      (await f.reads.listNewsArticles({ brandSlug: "pof-usa" })).map(
        (a) => a.slug,
      ),
    ),
    new Set([current.slug, brand.slug]),
  );
  assert.deepEqual(
    await f.reads.listNewsArticles({ brandSlug: "hardy-rifles" }),
    [],
  );
});

test("body images use site storage and follow the article's publication state", async (t) => {
  const f = await setup(t);
  const name = "abcdef0123456789abcdef0123456789.webp";
  const src = "/news/body-images/" + input.slug + "/" + name;
  const block = { type: "image", src, alt: "Colour field", credit: "Local" };
  assert.throws(
    () =>
      f.studio.studioBody([
        { ...block, src: "https://example.org/photo.webp" },
      ]),
    /upload|tngo.tv/i,
  );
  const article = await f.studio.saveStudioDraft(
    { ...input, body: [block] },
    hero,
  );
  const route = await load("app/news/body-images/[slug]/[file]/route.ts", {
    ...news,
    ...f.reads,
    env: {
      BUCKET: {
        get: async (key) => {
          assert.equal(key, "news/body/" + article.slug + "/" + name);
          return new Response(await pixels(16, 9));
        },
      },
    },
  });
  const get = (file = name) =>
    route.GET(new Request("https://tngo.tv" + src), {
      params: Promise.resolve({ slug: article.slug, file }),
    });
  assert.equal((await get()).status, 404);
  let a = article;
  for (const state of ["In review", "Approved", "Published"])
    a = await f.studio.transitionArticle(a.slug, a.version, state, "editor");
  assert.equal((await get()).status, 200);
  assert.equal(
    (await get("11111111111111111111111111111111.webp")).status,
    404,
  );
  await f.studio.transitionArticle(a.slug, a.version, "Unpublished", "editor");
  assert.equal((await get()).status, 404);
});

test("the newsroom keeps the shared revision triggers and scheduled publication changes cache keys at its due time", async (t) => {
  const f = await setup(t);
  const triggers = f.raw.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND tbl_name='news_articles' AND name LIKE 'public_page_news_articles_%' ORDER BY name").all();
  assert.deepEqual(triggers.map(row => row.name), ["public_page_news_articles_delete", "public_page_news_articles_insert", "public_page_news_articles_update"]);
  const generation = () => f.raw.prepare("SELECT news FROM public_page_revisions WHERE id=1").get().news;
  const start = generation();
  const draft = await f.studio.saveStudioDraft(input, hero);
  assert.equal(generation(), start + 1);
  const due = "2030-01-02T00:00:00.000Z";
  let now = "2030-01-01T00:00:00.000Z";
  f.raw.function("strftime", { varargs: true }, () => now);
  f.raw.prepare("UPDATE news_articles SET state='Approved', scheduled_at=? WHERE slug=?").run(due, draft.slug);
  assert.equal(generation(), start + 2);
  const revisions = () => Promise.all(["/", "/news", "/news/latest", "/news/" + draft.slug, "/brands/pof-usa"].map(
    path => cache.publicPageRevision(new Request("https://tngo.tv" + path), f.db),
  ));
  const before = await revisions();
  assert.deepEqual(await f.reads.listHomeNewsArticles(), []);
  now = due;
  const after = await revisions();
  assert.ok(after.every((revision, i) => revision !== before[i]));
  assert.equal(generation(), start + 2);
  assert.deepEqual((await f.reads.listHomeNewsArticles()).map(row => row.slug), [draft.slug]);
  f.raw.prepare("DELETE FROM news_articles WHERE slug=?").run(draft.slug);
  assert.equal(generation(), start + 3);
  assert.deepEqual(await f.reads.listHomeNewsArticles(), []);
});
