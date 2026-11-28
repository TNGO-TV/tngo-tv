import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

const request = new Request("https://tngo.tv/");
const context = (values) => ({ params: Promise.resolve(values) });
const { apiError } = await load("lib/server/request.ts");

test("web and mobile analytics expose the same public configuration", async () => {
  const { publicAnalyticsConfig } = await load("lib/domain/product-analytics.ts");
  for (const path of [
    "app/api/v1/analytics/config/route.ts",
    "app/api/mobile/v1/analytics/route.ts",
  ]) {
    const env = {};
    const { GET } = await load(path, { env, publicAnalyticsConfig });
    const disabled = await GET();
    assert.deepEqual(await disabled.json(), { enabled: false });
    env.POSTHOG_PROJECT_KEY = "phc_publicfixture";
    const enabled = await GET();
    assert.equal(enabled.headers.get("referrer-policy"), "no-referrer");
    assert.equal(enabled.headers.get("cache-control"), "no-store");
    assert.deepEqual(await enabled.json(), publicAnalyticsConfig(env));
  }
});

test("mobile catalogue aliases preserve empty lists and return a safe service error", async () => {
  const empty = { brands: [], courses: [] };
  for (const prefix of ["brands", "catalogue"]) {
    let unavailable = false;
    const { GET } = await load(`app/api/mobile/v1/${prefix}/route.ts`, {
      apiError,
      loadMobileCatalogue: async () => {
        if (unavailable) throw Error("internal detail");
        return empty;
      },
    });
    const response = await GET();
    assert.deepEqual(await response.json(), empty);
    assert.equal(response.headers.get("cache-control"), "no-store");
    unavailable = true;
    const failure = await GET();
    assert.equal(failure.status, 503);
    assert.deepEqual(await failure.json(), {
      error: "MOBILE_CATALOGUE_UNAVAILABLE",
      message: "The catalogue is temporarily unavailable.",
    });
  }
});

test("mobile brand detail distinguishes unlisted and unavailable brands", async () => {
  const { GET } = await load("app/api/mobile/v1/brands/[slug]/route.ts", {
    apiError,
    loadMobileBrand: async (slug) => {
      if (slug === "unavailable") throw Error("private failure");
      return slug === "published" ? { slug, films: [], stories: [], flares: [] } : null;
    },
  });
  for (const [slug, status] of [
    ["published", 200],
    ["unlisted", 404],
    ["unavailable", 503],
  ]) {
    const response = await GET(request, context({ slug }));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    if (status === 200) assert.deepEqual(body, { slug, films: [], stories: [], flares: [] });
    else assert.doesNotMatch(JSON.stringify(body), /private failure/);
  }
});

test("creator film index queries films only for a published profile", async () => {
  const calls = [];
  const { GET } = await load("app/api/v1/creators/[slug]/films/route.ts", {
    getPublishedCreatorProfile: async (slug) => (slug === "published" ? { slug } : null),
    getPublicCreatorFilms: async (slug) => {
      calls.push(slug);
      return [];
    },
  });
  assert.equal((await GET(request, context({ slug: "unpublished" }))).status, 404);
  const ok = await GET(request, context({ slug: "published" }));
  assert.deepEqual(await ok.json(), { items: [] });
  assert.deepEqual(calls, ["published"]);
});

test("business film endpoints consistently withhold media outside the public catalogue", async () => {
  for (const suffix of ["captions", "playback", "thumbnail"]) {
    const { GET } = await load(`app/api/v1/business-films/[itemId]/${suffix}/route.ts`, {
      visitorPlaybackResponse: async () => null,
      getPublicBusinessPlayback: async (id) => {
        assert.equal(id, "withdrawn");
        return null;
      },
    });
    const response = await GET(request, context({ itemId: "withdrawn" }));
    assert.equal(response.status, 404, suffix);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  }
});

test("archived episode GET and HEAD check a playback session before touching object storage", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const { sha256Hex } = await load("lib/server/crypto.ts");
  const route = await load("app/api/v1/playback/content/[episodeId]/route.ts", {
    apiError,
    visitorPlaybackResponse: async () => null,
    getD1: () => f.db,
    sha256Hex,
    getMediaBucket: () => assert.fail("invalid sessions must not read storage"),
  });
  for (const method of ["GET", "HEAD"]) {
    for (const [query, code] of [
      ["", "INVALID_PLAYBACK_SESSION"],
      ["?session=expired-fixture", "PLAYBACK_SESSION_EXPIRED"],
    ]) {
      const response = await route[method](
        new Request("https://tngo.tv/" + query, { method }),
        context({ episodeId: "unpublished" }),
      );
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("cache-control"), "no-store");
      if (method === "GET") assert.equal((await response.json()).error, code);
    }
  }
});

test("News sitemap includes recent published headlines with valid XML escaping", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const news = await load("lib/server/news.ts");
  const domain = await load("lib/domain/news.ts");
  const { GET } = await load("app/news/sitemap.xml/route.ts", {
    getD1: () => f.db,
    readPublishedNews: news.readPublishedNews,
    canonicalArticleUrl: domain.canonicalArticleUrl,
  });
  const insert = f.raw.prepare(
    "INSERT INTO news_articles(slug,series,source_row_id,headline,edition_date,published_at,updated_at,state) VALUES(?, 'monday-muse', ?, ?, '2026-01-01', ?, ?, ?)",
  );
  const now = new Date().toISOString();
  for (const [slug, headline, date, state] of [
    ["recent-story", "A & B < C", now, "Published"],
    ["old-story", "Old", "2001-01-01", "Published"],
    ["withheld-story", "Withheld", now, "Draft"],
  ])
    insert.run(slug, slug, headline, date, date, state);
  const response = await GET();
  assert.match(response.headers.get("content-type"), /application\/xml/);
  const xml = await response.text();
  assert.match(xml, /<news:title>A &amp; B &lt; C<\/news:title>/);
  assert.ok(xml.includes(domain.canonicalArticleUrl("recent-story")));
  assert.doesNotMatch(xml, /old-story|withheld-story/);
});

test("news images require the current published fingerprint before storage access", async () => {
  const fingerprint = "0123456789abcdef.jpg";
  const current = "visible/" + fingerprint;
  const reads = [];
  const route = await load("app/news/images/[...key]/route.ts", {
    getNewsArticle: async (slug) => (slug === "visible" ? { heroImageKey: current } : null),
    env: {
      BUCKET: {
        get: async (key) => {
          reads.push(key);
          return { body: "photo", httpMetadata: { contentType: "image/jpeg" } };
        },
      },
    },
  });
  for (const key of [["draft", fingerprint], ["visible", "1111111111111111.jpg"], ["invalid"]]) {
    assert.equal((await route.GET(request, context({ key }))).status, 404);
  }
  assert.deepEqual(reads, []);
  const ok = await route.GET(request, context({ key: current.split("/") }));
  assert.deepEqual(reads, ["news/hero/" + current]);
  assert.equal(ok.headers.get("content-type"), "image/jpeg");
});

test("creator captions return only published VTT", async () => {
  const { GET } = await load("app/api/v1/creator-films/[itemId]/captions/route.ts", {
    getPublicCreatorCaptions: async (id) => (id === "published" ? "WEBVTT\n" : null),
  });
  assert.equal((await GET(request, context({ itemId: "withheld" }))).status, 404);
  const ok = await GET(request, context({ itemId: "published" }));
  assert.match(ok.headers.get("content-type"), /text\/vtt/);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.equal(await ok.text(), "WEBVTT\n");
});

test("Watch thumbnails check the current published revision before requesting a signed image", async () => {
  const { GET } = await load("app/api/v1/watch/[itemId]/thumbnail/route.ts", {
    getPublicWatchFilm: async (id) =>
      id === "published" ? { thumbnailPath: "/thumbnail?v=current" } : null,
    getD1: () => assert.fail("withdrawn and stale thumbnails must not request an asset"),
  });
  for (const itemId of ["published", "withdrawn"]) {
    const res = await GET(new Request("https://tngo.tv/thumbnail?v=old"), context({ itemId }));
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
});
