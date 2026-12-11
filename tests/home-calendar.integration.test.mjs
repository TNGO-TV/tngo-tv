import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";
const media = await load("lib/domain/home-editorial.ts");
const calendar = await load("lib/domain/calendar.ts", media);
async function setup() {
  const raw = new DatabaseSync(":memory:");
  for (const f of ["0072_news_articles", "0073_news_hero_images", "0078_home_news_calendar"])
    raw.exec(await readFile(new URL("../drizzle/" + f + ".sql", import.meta.url), "utf8"));
  raw.exec(
    "CREATE TABLE audit_events(id TEXT,organization_id TEXT,actor_email TEXT,action TEXT,entity_type TEXT,entity_id TEXT,request_id TEXT,payload_json TEXT,created_at TEXT)",
  );
  const referralMigration = await readFile(
    new URL("../drizzle/0234_outbound_referrals.sql", import.meta.url),
    "utf8",
  );
  for (const statement of referralMigration.split("--> statement-breakpoint")) {
    if (/ALTER TABLE events/.test(statement)) raw.exec(statement);
  }
  const revisions = await readFile(
    new URL("../drizzle/0155_public_page_revisions.sql", import.meta.url),
    "utf8",
  );
  for (const statement of revisions.split("--> statement-breakpoint")) {
    if (
      /CREATE TABLE public_page_revisions|INSERT INTO public_page_revisions|CREATE TRIGGER public_page_events_/.test(
        statement,
      )
    )
      raw.exec(statement);
  }
  class S {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...a) {
      return new S(this.sql, a);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      const totalChanges = () => raw.prepare("SELECT total_changes() AS n").get().n;
      const before = totalChanges();
      const results = raw.prepare(this.sql).all(...this.args);
      return { results, meta: { changes: totalChanges() - before } };
    }
  }
  const db = {
    prepare: (sql) => new S(sql),
    batch: async (items) => {
      raw.exec("BEGIN");
      try {
        const results = [];
        for (const s of items) results.push(await s.run());
        raw.exec("COMMIT");
        return results;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return {
    raw,
    db,
    service: await load("lib/server/calendar.ts", {
      ...media,
      ...calendar,
      getD1: () => db,
    }),
  };
}
const draft = {
  id: "range-day",
  date: "2099-10-23",
  name: "Club range day",
  discipline: "Precision rifle",
  location: "Cape Town",
  image: "",
  imageWidth: null,
  imageHeight: null,
  link: "https://club.org/calendar",
  published: false,
  expectedVersion: 0,
};
test("calendar: drafts private; publish, next five, month, edit/unpublish, optimistic concurrency and audit", async () => {
  const { raw, service } = await setup();
  try {
    await service.saveCalendarEvent(
      {
        ...draft,
        organizerUrl: "https://tour.example/",
        registrationUrl: "https://tour.example/registration",
      },
      "owner",
    );
    assert.deepEqual(await service.listCalendarEvents(), []);
    assert.equal(await service.getCalendarEvent(draft.id), null);
    await service.saveCalendarEvent({ ...draft, published: true, expectedVersion: 1 }, "owner");
    assert.equal((await service.listCalendarEvents({ month: "2099-10" })).length, 1);
    assert.equal((await service.listCalendarEvents({ month: "2099-11" })).length, 0);
    const saved = await service.getCalendarEvent(draft.id);
    assert.equal(saved.version, 2);
    assert.equal(saved.organizerUrl, "https://tour.example/");
    assert.equal(saved.registrationUrl, "https://tour.example/registration");
    await assert.rejects(
      service.saveCalendarEvent({ ...draft, expectedVersion: 1 }, "owner"),
      (e) => e.status === 409,
    );
    assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n, 2);
    for (let i = 0; i < 6; i++)
      await service.saveCalendarEvent(
        {
          ...draft,
          id: "event-" + i,
          date: "2099-11-" + String(i + 1).padStart(2, "0"),
          published: true,
        },
        "owner",
      );
    const next = await service.listCalendarEvents({ upcoming: true, limit: 5 });
    assert.equal(next.length, 5);
    assert.deepEqual(
      next.map((e) => e.date),
      [...next.map((e) => e.date)].sort(),
    );
    await service.saveCalendarEvent({ ...draft, expectedVersion: 2 }, "owner");
    assert.equal(await service.getCalendarEvent(draft.id), null);
  } finally {
    raw.close();
  }
});
test("calendar: invalid dates, script URLs, wrong media shape, empty names and invalid version are rejected", () => {
  for (const change of [
    { date: "2099-02-30" },
    { link: "javascript:alert(1)" },
    { image: "https://club.org/photo.jpg", imageWidth: -1920, imageHeight: -1080 },
    {
      image: "https://club.org/square.jpg",
      imageWidth: 1080,
      imageHeight: 1080,
    },
    { name: "   " },
    { expectedVersion: -1 },
  ])
    assert.throws(
      () => calendar.validateCalendarEvent({ ...draft, ...change }),
      calendar.CalendarInputError,
    );
});
test("owner calendar API denies unauthenticated and cross-origin writes before DB reads", async () => {
  let touched = false;
  const route = await load("app/api/studio/calendar/route.ts", {
    ...calendar,
    requireStudioOwner: async (_r, o) => ({
      response: new Response(null, { status: o?.sameOrigin ? 403 : 401 }),
    }),
    listCalendarEvents: async () => {
      touched = true;
    },
    saveCalendarEvent: async () => {
      touched = true;
    },
  });
  assert.equal((await route.GET(new Request("https://tngo.tv/api/studio/calendar"))).status, 401);
  assert.equal(
    (await route.POST(new Request("https://tngo.tv/api/studio/calendar", { method: "POST" })))
      .status,
    403,
  );
  assert.equal(touched, false);
});
test("home media publication and exact shapes fail closed for every format", () => {
  const base = {
    slot: "films",
    image: "/media.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    published: 1,
    title: "",
    alt: "",
    href: "",
  };
  assert.equal(media.visibleHomeMedia([base]).length, 1);
  assert.equal(media.visibleHomeMedia([{ ...base, title: "Test: Type B" }]).length, 1);
  for (const m of [
    { ...base, published: 0 },
    { ...base, href: "javascript:alert(1)" },
    { ...base, slot: "stories" },
    { ...base, image: null },
    { ...base, image: "//elsewhere.test/photo" },
  ])
    assert.equal(media.visibleHomeMedia([m]).length, 0);
  assert.equal(
    media.visibleHomeMedia([{ ...base, slot: "stories", width: 1080, height: 1920 }]).length,
    1,
  );
  assert.equal(
    media.visibleHomeMedia([{ ...base, slot: "flares", width: 1080, height: 1350 }]).length,
    1,
  );
});
test("Section select overrides series, missing or unknown Section falls back to Feature", async () => {
  const img = await load("lib/domain/news-image.ts"),
    news = await load("lib/domain/news.ts", img);
  for (const [label, id] of [
    ["Sport", "sport"],
    ["Brand Spotlight", "brand-spotlight"],
    ["Industry Watch", "industry-watch"],
    [undefined, "feature"],
    ["Unrecognised", "feature"],
  ])
    assert.equal(news.newsSection(label), id);
});
test("Spotlight never exposes unreleased films, cross-brand media or unrelated shooting-day Flares", async () => {
  const service = await load("lib/server/news-spotlight.ts", {
    getPublicWatchFilm: async (id) =>
      id === "private"
        ? null
        : {
            id,
            channelSlug: id === "other" ? "other" : "pof-usa",
            shortForm: id !== "review",
          },
    listPublicFlares: async () => [
      { id: "linked", width: 1080, height: 1350 },
      { id: "unrelated", width: 1080, height: 1350 },
    ],
  });
  const result = await service.spotlightMedia({
    section: "brand-spotlight",
    brandSlug: "pof-usa",
    reviewFilmId: "private",
    storyIdsJson: '["other","linked","private"]',
    flareIdsJson: '["linked"]',
  });
  assert.equal(result.review, null);
  assert.deepEqual(
    result.stories.map((s) => s.id),
    ["linked"],
  );
  assert.deepEqual(
    result.flares.map((s) => s.id),
    ["linked"],
  );
});
test("Spotlight can use explicit approved article links without changing the Notion schema", async () => {
  const service = await load("lib/server/news-spotlight.ts", {
    getPublicWatchFilm: async (id) => ({
      id,
      channelSlug: "pof-usa",
      shortForm: id === "story",
    }),
    listPublicFlares: async () => [
      { id: "one", width: 1080, height: 1350 },
      { id: "two", width: 1080, height: 1350 },
    ],
  });
  const result = await service.spotlightMedia({
    section: "brand-spotlight",
    bodyJson: JSON.stringify([
      {
        type: "p",
        spans: [
          { t: "Brand channel", href: "https://tngo.tv/brands/pof-usa" },
          { t: "Review", href: "https://tngo.tv/watch/films/review" },
          { t: "Story", href: "https://tngo.tv/watch/films/story" },
          { t: "Flare", href: "https://tngo.tv/brands/pof-usa#flare-one" },
        ],
      },
    ]),
  });
  assert.equal(result.review.id, "review");
  assert.deepEqual(
    result.stories.map((s) => s.id),
    ["story"],
  );
  assert.deepEqual(
    result.flares.map((s) => s.id),
    ["one"],
  );
});
test("nonempty public titles accept every word", () => {
  assert.equal(media.publicTitle("TNGO Test — Range Day"), true);
  assert.equal(media.publicTitle("Demo channel"), true);
  assert.equal(media.publicTitle("A field test of the new rifle"), true);
});
