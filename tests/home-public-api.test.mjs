import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";
const media = await load("lib/domain/home-editorial.ts");
const calendar = await load("lib/domain/calendar.ts", media);
const projection = await load("lib/domain/public-home-api.ts", { ...media, ...calendar });
const { MASTER_CALENDAR_2027_EVENTS, ...schedule } = await loadD1Module(
  "lib/domain/calendar-schedule.ts",
).then(async (loaded) => ({
  ...loaded,
  ...(await loadD1Module("lib/domain/calendar-2027.ts")),
}));
/** Studio-only cases keep the confirmed schedule out, so they prove the Studio rules alone. */
const noSchedule = {
  SCHEDULED_CALENDAR_EVENTS: [],
  withSchedule: (events, filter) => schedule.withSchedule(events, filter, []),
};
const image = await load("lib/domain/news-image.ts");
const news = await load("lib/domain/news.ts", image);
const request = (path) => new Request("https://tngo.tv" + path);
async function fixture(calendarSchedule = noSchedule) {
  const raw = new DatabaseSync(":memory:");
  const migrations = new URL("../drizzle/", import.meta.url);
  const files = (await readdir(migrations)).filter((file) => /^\d{4}_.+\.sql$/.test(file)).sort();
  for (const file of files) raw.exec(await readFile(new URL(file, migrations), "utf8"));
  class Read {
    constructor(sql, args = []) {
      assert.match(sql, /^SELECT\b/i);
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Read(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
  }
  const db = { prepare: (sql) => new Read(sql) };
  const deps = {
    ...media,
    ...calendar,
    ...projection,
    ...news,
    ...calendarSchedule,
    muxPlaybackConfigured: () => true,
    getD1: () => db,
  };
  Object.assign(
    deps,
    await load("lib/server/calendar.ts", deps),
    await load("lib/server/home-editorial.ts", deps),
    await load("lib/server/news.ts", deps),
  );
  const content = { revision: "legacy-contract", sections: [] };
  const home = await load("app/api/v1/homepage/route.ts", {
    ...deps,
    publicHomepage: async () => content,
  });
  const list = await load("app/api/v1/calendar/route.ts", deps);
  const detail = await load("app/api/v1/calendar/[id]/route.ts", deps);
  const feed = await load("app/api/v1/news/route.ts", deps);
  const event = (id, date, published = 1) =>
    raw
      .prepare(
        "INSERT INTO events(id,date,name,discipline,location,link,published,updated_at,updated_by) VALUES(?,?,?,'PRS','Range','https://event.test',?,'now','private-owner')",
      )
      .run(id, date, "Approved " + id, published);
  const homeMedia = (slot, published = 1, width = 1920, height = 1080) =>
    raw
      .prepare(
        "INSERT INTO home_media(slot,image,width,height,published) VALUES(?,'/approved.webp',?,?,?)",
      )
      .run(slot, width, height, published);
  const article = (slug, section, subCategory) =>
    raw
      .prepare(
        "INSERT INTO news_articles(slug,series,source_row_id,headline,edition_date,published_at,updated_at,section,sub_category) VALUES(?,'monday-muse',?,'Approved headline','2026-10-12','now','now',?,?)",
      )
      .run(slug, slug, section, subCategory);
  return { raw, deps, home, list, detail, feed, content, event, homeMedia, article };
}
const eventKeys = [
  "date",
  "dates",
  "discipline",
  "id",
  "image",
  "imageHeight",
  "imageWidth",
  "level",
  "link",
  "location",
  "name",
  "organizer",
  "organizerLogo",
];
test("Homepage retains legacy content and adds only published, shaped media and the next five public events", async () => {
  const f = await fixture();
  try {
    f.homeMedia("hero");
    f.homeMedia("intro", 0);
    f.homeMedia("stories", 1, 1920, 1080);
    f.event("past", "2000-01-01");
    f.event("hidden", "2099-01-01", 0);
    for (let i = 7; i >= 1; i--) f.event("future-" + i, "2099-01-0" + i);
    const res = await f.home.GET();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const body = await res.json();
    assert.deepEqual(body.content, f.content);
    assert.deepEqual(Object.keys(body).sort(), ["content", "events", "media"]);
    assert.deepEqual(
      body.media.map((m) => m.slot),
      ["hero"],
    );
    assert.deepEqual(Object.keys(body.media[0]).sort(), [
      "alt",
      "height",
      "href",
      "image",
      "muxPlaybackId",
      "slot",
      "title",
      "width",
    ]);
    assert.deepEqual(
      body.events.map((e) => e.id),
      [1, 2, 3, 4, 5].map((i) => "future-" + i),
    );
    for (const e of body.events) assert.deepEqual(Object.keys(e).sort(), eventKeys);
    assert.doesNotMatch(JSON.stringify(body), /private-owner|updated_by|version|published/);
  } finally {
    f.raw.close();
  }
});
test("a published homepage film with only a Mux ID leaves its slot empty", async () => {
  const f = await fixture();
  try {
    f.homeMedia("hero");
    f.raw
      .prepare("UPDATE home_media SET mux_playback_id=? WHERE slot=?")
      .run("unsignedPlaybackId", "hero");
    const body = await (await f.home.GET()).json();
    assert.deepEqual(body.media, []);
  } finally {
    f.raw.close();
  }
});
test("homepage film slots expose only a signed endpoint and recheck publication on play", async () => {
  const f = await fixture();
  try {
    const playbackId = "signedHomepageRendition";
    f.homeMedia("hero");
    f.raw
      .prepare("INSERT INTO organizations (id,slug,name,kind) VALUES (?,?,?,?)")
      .run("org_tngo", "tngo", "TNGO", "platform");
    f.raw
      .prepare(
        "INSERT INTO media_assets (id,organization_id,kind,status,stream_access_policy,video_provider,provider_asset_id,filename,mime_type,created_by) VALUES (?,?,?,?,?,?,?,?,?,?)",
      )
      .run(
        "film",
        "org_tngo",
        "video",
        "ready",
        "signed_required",
        "mux",
        "homeMuxAsset",
        "film.mp4",
        "video/mp4",
        "owner",
      );
    f.raw
      .prepare(
        "INSERT INTO media_asset_mux_playback (asset_id,mux_asset_id,playback_id,status) VALUES (?,?,?,?)",
      )
      .run("film", "homeMuxAsset", playbackId, "ready");
    f.raw.prepare("UPDATE home_media SET mux_playback_id=? WHERE slot=?").run(playbackId, "hero");
    const signer = await load("lib/server/mux-playback.ts", { env: {} });
    const key = await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    );
    const encoded = Buffer.from(await crypto.subtle.exportKey("pkcs8", key.privateKey)).toString(
      "base64",
    );
    let signingCalls = 0;
    const service = await load("lib/server/home-editorial.ts", {
      getD1: f.deps.getD1,
      visibleHomeMedia: media.visibleHomeMedia,
      ...signer,
      signMuxPlaybackToken: (...args) => {
        signingCalls++;
        return signer.signMuxPlaybackToken(...args);
      },
      muxPlaybackConfigured: () => true,
      muxSigningKey: () => ({ keyId: "homepageKey123", privateKeyPkcs8Base64: encoded }),
    });
    let level = "visitor";
    const route = await load("app/api/v1/homepage/slots/[slot]/playback/route.ts", service);
    const { enforceRouteAccess } = await load("worker/access-gate.ts", {
      getCustomerContext: () => ({ user: { accountUserId: "viewer" } }),
      getAccess: async () => ({ level }),
    });
    const { routeAccess } = await loadD1Module("lib/domain/access.ts");
    const play = async (slot = "hero") => {
      const req = request("/api/v1/homepage/slots/" + slot + "/playback");
      return (
        (await enforceRouteAccess(req, routeAccess(new URL(req.url).pathname, req.method))) ??
        route.GET(req, { params: Promise.resolve({ slot }) })
      );
    };
    const denied = await play();
    assert.equal(denied.status, 403);
    assert.deepEqual(await denied.json(), { error: "MEMBERSHIP_REQUIRED" });
    level = "member_unverified";
    async function assertPlaceholder(slot) {
      const home = await (await f.home.GET()).json();
      assert.ok(!home.media.some((media) => media.slot === slot));
      const callsBefore = signingCalls;
      assert.equal((await play(slot)).status, 404);
      assert.equal(signingCalls, callsBefore);
    }
    await assertPlaceholder("hero");
    f.raw.exec(
      "INSERT INTO media_asset_video_metadata(asset_id,organization_id,provider_asset_id,width,height,duration_ms,verified_at) VALUES('film','org_tngo','homeMuxAsset',1280,720,30000,'now')",
    );
    await assertPlaceholder("hero");
    f.raw.exec("UPDATE media_asset_video_metadata SET width=1920,height=1080");
    const body = await (await f.home.GET()).json();
    assert.equal(body.media[0].playbackEndpoint, "/api/v1/homepage/slots/hero/playback");
    assert.doesNotMatch(JSON.stringify(body), /signedHomepageRendition|stream\.mux\.com/);
    const response = await play();
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const url = new URL((await response.json()).manifestUrl);
    assert.equal(url.pathname, "/" + playbackId + ".m3u8");
    const [head, payload, sig] = url.searchParams.get("token").split(".");
    assert.equal(JSON.parse(Buffer.from(payload, "base64url")).sub, playbackId);
    assert.ok(
      await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        key.publicKey,
        Buffer.from(sig, "base64url"),
        new TextEncoder().encode(head + "." + payload),
      ),
    );
    f.homeMedia("flares", 1, 1080, 1350);
    f.raw.prepare("UPDATE home_media SET mux_playback_id=? WHERE slot='flares'").run(playbackId);
    await assertPlaceholder("flares");
    f.homeMedia("stories", 1, 1080, 1920);
    f.raw.prepare("UPDATE home_media SET mux_playback_id=? WHERE slot='stories'").run(playbackId);
    await assertPlaceholder("stories");
    f.raw.exec("UPDATE media_asset_video_metadata SET width=1080,height=1920");
    await assertPlaceholder("hero");
    const stories = await (await f.home.GET()).json();
    assert.equal(
      stories.media.find((m) => m.slot === "stories").playbackEndpoint,
      "/api/v1/homepage/slots/stories/playback",
    );
    const storyResponse = await play("stories");
    assert.equal(storyResponse.status, 200);
    assert.ok(new URL((await storyResponse.json()).manifestUrl).searchParams.get("token"));
    assert.equal(signingCalls, 2);
    f.raw.exec("UPDATE media_asset_video_metadata SET width=1920,height=1080");
    f.raw.exec("UPDATE home_media SET published=0");
    assert.equal((await play()).status, 404);
    f.raw.exec(
      "UPDATE home_media SET published=1; UPDATE media_asset_mux_playback SET status='errored'",
    );
    assert.equal((await play()).status, 404);
  } finally {
    f.raw.close();
  }
});

test("empty public datasets stay empty, without seed or placeholder fallbacks", async () => {
  const f = await fixture();
  try {
    const body = await (await f.home.GET()).json();
    assert.deepEqual(body, { content: f.content, media: [], events: [] });
    assert.deepEqual(await (await f.list.GET(request("/api/v1/calendar"))).json(), { events: [] });
  } finally {
    f.raw.close();
  }
});
test("calendar HTTP list filters month, bounds results and never exposes unpublished or Studio fields", async () => {
  const f = await fixture();
  try {
    f.event("jan", "2099-01-01");
    f.event("feb-b", "2099-02-02");
    f.event("feb-a", "2099-02-01");
    f.event("draft", "2099-02-01", 0);
    const res = await f.list.GET(request("/api/v1/calendar?month=2099-02&limit=1&upcoming=true"));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(
      body.events.map((e) => e.id),
      ["feb-a"],
    );
    assert.deepEqual(Object.keys(body.events[0]).sort(), eventKeys);
    for (const query of [
      "month=2099-13",
      "month=",
      "limit=0",
      "limit=101",
      "limit=1.5",
      "limit=NaN",
      "upcoming=yes",
      "limit=Infinity",
    ])
      assert.equal((await f.list.GET(request("/api/v1/calendar?" + query))).status, 400, query);
    assert.equal(
      (await f.list.GET(request("/api/v1/calendar?month=2099-02&upcoming=false"))).status,
      200,
    );
    const ignoredAdminOptions = await (
      await f.list.GET(request("/api/v1/calendar?studio=true&published=0"))
    ).json();
    assert.equal(ignoredAdminOptions.events.length, 3);
    assert.ok(ignoredAdminOptions.events.every((event) => event.id !== "draft"));
    assert.equal(f.list.POST, undefined);
    assert.equal(f.detail.POST, undefined);
    assert.equal(f.home.POST, undefined);
  } finally {
    f.raw.close();
  }
});
test("calendar detail hides unknown/unpublished records and reflects withdrawal immediately", async () => {
  const f = await fixture();
  try {
    f.event("public-event", "2099-01-01");
    f.event("private-event", "2099-01-02", 0);
    const read = (id) =>
      f.detail.GET(request("/api/v1/calendar/" + id), { params: Promise.resolve({ id }) });
    const res = await read("public-event");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const { event } = await res.json();
    assert.deepEqual(Object.keys(event).sort(), eventKeys);
    for (const id of ["private-event", "missing-event", "bad/id"])
      assert.equal((await read(id)).status, 404);
    f.raw.prepare("UPDATE events SET published=0 WHERE id='public-event'").run();
    assert.equal((await read("public-event")).status, 404);
    assert.deepEqual(await (await f.list.GET(request("/api/v1/calendar"))).json(), { events: [] });
  } finally {
    f.raw.close();
  }
});
test("public event projection omits private fields and rejects wrong-shaped imagery without altering the event", () => {
  const record = {
    id: "event",
    date: "2099-01-01",
    name: "Approved event",
    discipline: "PRS",
    location: "Range",
    image: "/photo.jpg",
    imageWidth: 6000,
    imageHeight: 4000,
    link: "javascript:alert(1)",
    published: 1,
    version: 42,
    updatedBy: "private-owner",
  };
  const event = projection.publicCalendarEvent(record);
  assert.deepEqual(Object.keys(event).sort(), eventKeys);
  assert.equal(event.image, null);
  assert.equal(event.imageWidth, null);
  assert.equal(event.imageHeight, null);
  assert.equal(event.link, "");
  assert.equal(projection.publicCalendarEvent({ ...record, published: 0 }), null);
  assert.equal(projection.publicCalendarEvent({ ...record, date: "2099-02-30" }), null);
  assert.equal(
    projection.publicCalendarEvent({ ...record, imageWidth: 1920, imageHeight: 1080 }).image,
    "/photo.jpg",
  );
});
test("public Home adapters fail closed with generic 503 errors, never database details", async () => {
  const fail = async () => {
    throw Error("private database detail");
  };
  const home = await load("app/api/v1/homepage/route.ts", {
    ...projection,
    ...noSchedule,
    publicHomepage: fail,
    publishedHomeMedia: async () => [],
    listCalendarEvents: async () => [],
  });
  const list = await load("app/api/v1/calendar/route.ts", {
    ...projection,
    ...noSchedule,
    listCalendarEvents: fail,
  });
  const detail = await load("app/api/v1/calendar/[id]/route.ts", {
    ...projection,
    ...noSchedule,
    getCalendarEvent: fail,
  });
  for (const res of [
    await home.GET(),
    await list.GET(request("/api/v1/calendar")),
    await detail.GET(request("/api/v1/calendar/event"), {
      params: Promise.resolve({ id: "event" }),
    }),
  ]) {
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.doesNotMatch(await res.text(), /private database/);
  }
  for (const dataset of ["publishedHomeMedia", "listCalendarEvents"]) {
    const route = await load("app/api/v1/homepage/route.ts", {
      ...projection,
      ...noSchedule,
      publicHomepage: async () => ({}),
      publishedHomeMedia: async () => [],
      listCalendarEvents: async () => [],
      [dataset]: fail,
    });
    assert.equal((await route.GET()).status, 503, dataset);
  }
});
test("News list and latest serialize actual classification with Feature/empty subcategory fallbacks and old fields intact", async () => {
  const f = await fixture();
  try {
    f.raw.exec("DELETE FROM news_articles");
    for (const section of ["feature", "sport", "brand-spotlight", "industry-watch"])
      f.article("article-" + section, section, "Actual category");
    f.article("article-legacy", "", "");
    const res = await f.feed.GET(request("/api/v1/news?limit=10"));
    const items = await res.json();
    assert.equal(items.length, 5);
    for (const section of ["feature", "sport", "brand-spotlight", "industry-watch"]) {
      const item = items.find((i) => i.slug === "article-" + section);
      assert.equal(item.section, section);
      assert.equal(item.subCategory, "Actual category");
      assert.equal(item.series, "monday-muse");
      assert.equal(item.url, "https://tngo.tv/news/" + item.slug);
      assert.doesNotMatch(JSON.stringify(item), /source_row_id|bodyJson|reviewFilmId|storyIdsJson/);
    }
    assert.equal(items.find((i) => i.slug === "article-legacy").section, "feature");
    const latest = await load("app/api/v1/news/latest/route.ts", {
      ...news,
      getLatestHeadlineArticle: async () => ({
        slug: "approved-story",
        series: "monday-muse",
        section: "sport",
        subCategory: "PRS",
      }),
    });
    assert.equal(
      (await (await latest.GET(request("/api/v1/news/latest"))).json()).section,
      "sport",
    );
    const fallback = news.toFeedItem({
      slug: "legacy-story",
      series: "sport",
      section: "unknown",
      subCategory: null,
    });
    assert.equal(fallback.section, "feature");
    assert.equal(fallback.subCategory, "");
    assert.equal(fallback.series, "sport");
  } finally {
    f.raw.close();
  }
});

test("the phone calendar lists the same January and February events as the website, with organizer details", async () => {
  const f = await fixture(schedule);
  try {
    const month = async (value) =>
      (await (await f.list.GET(request("/api/v1/calendar?month=" + value))).json()).events;
    for (const [value, count] of [
      ["2027-01", 16],
      ["2027-02", 15],
    ]) {
      const events = await month(value);
      const website = MASTER_CALENDAR_2027_EVENTS.filter((event) => event.month === value);
      assert.equal(events.length, count, value);
      assert.deepEqual(events.map((event) => event.name).sort(), website.map((e) => e.name).sort());
      for (const event of events) {
        const shown = website.find((entry) => entry.id === event.id);
        assert.deepEqual(Object.keys(event).sort(), eventKeys);
        assert.equal(event.organizer, shown.organization);
        assert.equal(event.organizerLogo, shown.logo);
        assert.equal(event.dates, shown.dateDisplay);
        assert.equal(event.level, shown.status);
        assert.equal(event.location, shown.venue);
        assert.equal(event.link, shown.organizerUrl);
        assert.equal(event.image, null);
      }
    }
    const [first] = await month("2027-01");
    const detail = await f.detail.GET(request("/api/v1/calendar/" + first.id), {
      params: Promise.resolve({ id: first.id }),
    });
    assert.deepEqual((await detail.json()).event, first);
  } finally {
    f.raw.close();
  }
});
test("a Studio event replaces the schedule entry with its ID and is never listed twice", async () => {
  const f = await fixture(schedule);
  try {
    const id = "2027-01-08-blizzard-blast";
    f.event(id, "2027-01-09");
    const { events } = await (await f.list.GET(request("/api/v1/calendar?month=2027-01"))).json();
    assert.equal(events.length, 16);
    assert.deepEqual(
      events.filter((event) => event.id === id).map((event) => [event.date, event.name]),
      [["2027-01-09", "Approved " + id]],
    );
    assert.equal(
      (await (await f.list.GET(request("/api/v1/calendar?limit=3"))).json()).events.length,
      3,
    );
  } finally {
    f.raw.close();
  }
});
test("upcoming schedule entries start today and stay in date order", () => {
  const events = schedule.withSchedule([], { upcoming: true, limit: 5 }, undefined, "2027-01-16");
  assert.equal(events.length, 5);
  assert.ok(events.every((event) => event.date >= "2027-01-16"));
  assert.deepEqual(
    events.map((event) => event.date),
    events.map((event) => event.date).toSorted(),
  );
});
